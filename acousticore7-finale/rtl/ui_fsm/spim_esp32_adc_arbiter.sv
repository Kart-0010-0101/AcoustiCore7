`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Tasks 4.1.1 & 4.1.2: Shared SPIm Full-Duplex Arbiter
// Clock Domain: clk_sys (100.000 MHz).
// Pins: spi_sck=G11, spi_mosi=G12, spi_miso=G14, esp_cs=F14, adc_cs=H14.
//
// Mandatory Lab Safety Interlock (Training Slide 16):
//   - adc_cs (H14) and esp_cs (F14) are STRICTLY mutually exclusive in hardware!
//   - Only one chip select may ever go LOW at any cycle.
//
// Full-Duplex 144-Byte Protocol @ 2.0 MHz SPI Mode 0 (576 us burst @ 15 Hz):
//   TX (MOSI -> ESP32-C3):
//     [0..1]   : 0xAA, 0x55
//     [2]      : flags = {steer[1:0], custom_mask, sram_frozen, fallback, 1mic, learn, fault}
//     [3]      : {5'd0, fault_type[2:0]}
//     [4..5]   : rpm_est (uint16 LE)
//     [6..7]   : l1_score >> 4 clamped 65535 (uint16 LE)
//     [8]      : tdoa_angle_deg (int8, -60..+60)
//     [9]      : tdoa_lag (int8, -14..+14)
//     [10]     : {4'd0, persist_cnt[3:0]}
//     [11]     : mask_crc8 (exact CRC-8-ATM ACK of last committed mask, 0xA5=default)
//     [12..139]: 128 pseudo-dB spectrum bars (max of 4 FFT bins -> 0..255)
//     [140..141]: dom_freq_hz (uint16 LE)
//     [142]    : {mic_fault[3:0], sram_post_cap, baseline_valid, sd_dump_busy, sd_err}
//     [143]    : CRC-8-ATM (poly 0x07, init 0x00) over bytes [2..142]
//
//   RX (MISO <- ESP32-C3, simultaneous inside same 144-byte SPI transfer!):
//     Header [0..1] == 0x55, 0xAA; [2] == cmd_id:
//       0x01 CMD_SET_FREQ_MASK (132B): [3..130] = 128B (512x2b weights), [131] = CRC8([2..130])
//       0x02 CMD_SET_BEAM_STEER (5B) : [3] = steer[1:0], [4] = CRC8([2..3])
//       0x03 CMD_RESET_MASK     (5B) : [3] = 0x00,       [4] = CRC8([2..3])
//       0x04 CMD_REMOTE_ACTION  (5B) : [3] = 1:LEARN, 2:ACK, 3:UNLEARN, 4:DUMP, 5:TH-, 6:TH+
//                                      [4] = CRC8([2..3])
//     Zero dropped frames: mask commits to baseline_scorer in 512 clocks (5.12 us) ONLY on CRC pass!
// =============================================================================
module spim_esp32_adc_arbiter #(
    parameter int unsigned FRAME_INTERVAL_TICKS = 6_666_667, // 66.67 ms = 15.0 Hz @ 100 MHz
    parameter int unsigned SPI_HALF_TICKS       = 25         // 100 MHz / (2*25) = 2.000 MHz SPI
)(
    input  logic               clk_sys,
    input  logic               rst_sys_n,

    // Live FFT positive spectrum stream (bins 0..511 @ 23.44 Hz/bin)
    input  logic        [15:0] fft_mag,
    input  logic        [8:0]  fft_bin,
    input  logic               fft_mag_valid,

    // Telemetry status inputs from Path 1/2/3 & UI
    input  logic               fault_latched,
    input  logic               learn_active,
    input  logic               baseline_valid,
    input  logic               sw_1mic,
    input  logic               sw_fallback,
    input  logic               sram_frozen,
    input  logic               sram_post_cap,
    input  logic               sd_dump_busy,
    input  logic               sd_err,
    input  logic               custom_mask_active,
    input  logic        [1:0]  steer_sel_in,
    input  logic        [2:0]  fault_type,
    input  logic        [13:0] rpm_est,
    input  logic        [13:0] dom_freq_hz,
    input  logic        [23:0] l1_score,
    input  logic signed [7:0]  tdoa_angle_deg,
    input  logic signed [4:0]  tdoa_lag,
    input  logic        [3:0]  persist_cnt,
    input  logic        [3:0]  mic_fault,
    input  logic               hw_mask_reset,  // Sync mask_crc8 back to 0xA5 on [B] press

    // Validated outputs to baseline_scorer & fault_fsm_ui
    output logic               mask_wr_en,
    output logic        [8:0]  mask_wr_addr,
    output logic        [1:0]  mask_wr_w,
    output logic               cmd_mask_reset,
    output logic               cmd_mask_updated, // 1-clk pulse -> LCD "MASK UPDATED OK"
    output logic               cmd_steer_wr,
    output logic        [1:0]  cmd_steer_val,
    output logic               cmd_learn_req,
    output logic               cmd_ack_clear,
    output logic               cmd_unlearn_req,
    output logic               cmd_dump_req,
    output logic               cmd_thresh_dec,
    output logic               cmd_thresh_inc,
    output logic        [7:0]  active_mask_crc8,

    // Shared SPIm Hardware Pins (G11/G12/G14 + F14/H14)
    output logic               spi_sck,
    output logic               spi_mosi,
    input  logic               spi_miso,
    output logic               esp_cs,
    output logic               adc_cs
);
    // -------------------------------------------------------------------------
    // 1. CRC-8-ATM Helper (poly = 0x07, MSB-first, 1 byte per clock!)
    // -------------------------------------------------------------------------
    function automatic logic [7:0] crc8_step(input logic [7:0] crc, input logic [7:0] data);
        logic [7:0] c;
        c = crc ^ data;
        for (int i = 0; i < 8; i++) begin
            if (c[7]) c = {c[6:0], 1'b0} ^ 8'h07;
            else      c = {c[6:0], 1'b0};
        end
        return c;
    endfunction

    // -------------------------------------------------------------------------
    // 2. Pseudo-dB (Log2) Compressor: 16-bit magnitude -> 8-bit 0..255 bar (0 DSPs)
    //    4-bit exponent (0..15) + 4-bit mantissa -> ~48 dB clean visual range!
    // -------------------------------------------------------------------------
    function automatic logic [7:0] mag16_to_log8(input logic [15:0] m);
        if (m == 16'd0)       return 8'd0;
        else if (m[15])       return {4'd15, m[14:11]};
        else if (m[14])       return {4'd14, m[13:10]};
        else if (m[13])       return {4'd13, m[12:9]};
        else if (m[12])       return {4'd12, m[11:8]};
        else if (m[11])       return {4'd11, m[10:7]};
        else if (m[10])       return {4'd10, m[9:6]};
        else if (m[9])        return {4'd9,  m[8:5]};
        else if (m[8])        return {4'd8,  m[7:4]};
        else if (m[7])        return {4'd7,  m[6:3]};
        else if (m[6])        return {4'd6,  m[5:2]};
        else if (m[5])        return {4'd5,  m[4:1]};
        else if (m[4])        return {4'd4,  m[3:0]};
        else if (m[3])        return {4'd3,  m[2:0], 1'b0};
        else if (m[2])        return {4'd2,  m[1:0], 2'b0};
        else if (m[1])        return {4'd1,  m[0],   3'b0};
        else                  return 8'd8;
    endfunction

    // -------------------------------------------------------------------------
    // 3. 128-Bar Spectrum Downsampler (Max of 4 bins -> 128 x 8-bit LUTRAM)
    //    Freezes updates during active 576 us SPI burst so frames never tear!
    // -------------------------------------------------------------------------
    (* ram_style = "distributed" *) logic [7:0] spec_mem [0:127];
    logic [15:0] grp_max;
    logic        tx_busy;

    initial begin
        for (int i = 0; i < 128; i++) spec_mem[i] = 8'd0;
    end

    wire [15:0] grp_cand = (fft_bin[1:0] == 2'd0)
                           ? fft_mag
                           : ((fft_mag > grp_max) ? fft_mag : grp_max);

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            grp_max <= 16'd0;
        end else if (fft_mag_valid) begin
            grp_max <= grp_cand;
        end
    end

    always_ff @(posedge clk_sys) begin
        if (fft_mag_valid && (fft_bin[1:0] == 2'd3) && !tx_busy) begin
            spec_mem[fft_bin[8:2]] <= mag16_to_log8(grp_cand);
        end
    end

    // -------------------------------------------------------------------------
    // 4. 128-Byte Staging Buffer for Incoming MISO CMD_SET_FREQ_MASK (LUTRAM)
    // -------------------------------------------------------------------------
    (* ram_style = "distributed" *) logic [7:0] rx_mask_buf [0:127];
    logic       rx_buf_we;
    logic [6:0] rx_buf_waddr;
    logic [7:0] rx_buf_wdata;

    always_ff @(posedge clk_sys) begin
        if (rx_buf_we) rx_mask_buf[rx_buf_waddr] <= rx_buf_wdata;
    end

    // -------------------------------------------------------------------------
    // 5. Telemetry Snapshot Registers (Latched cleanly at start of 144B frame)
    // -------------------------------------------------------------------------
    logic [7:0]  snap_flags, snap_ftype, snap_ang, snap_lag, snap_pers, snap_mcrc, snap_aux;
    logic [15:0] snap_rpm, snap_l1, snap_hz;

    wire [19:0] l1_shr4   = l1_score[23:4];
    wire [15:0] l1_clamped = (l1_shr4 > 20'd65535) ? 16'd65535 : l1_shr4[15:0];

    // -------------------------------------------------------------------------
    // 6. Master 15 Hz Full-Duplex SPI Mode-0 Engine + MISO Command Parser
    // -------------------------------------------------------------------------
    typedef enum logic [2:0] {
        ST_IDLE      = 3'd0,
        ST_CS_SETUP  = 3'd1,
        ST_LOAD_BYTE = 3'd2,
        ST_XFER_BIT  = 3'd3,
        ST_BYTE_END  = 3'd4,
        ST_CS_HOLD   = 3'd5,
        ST_COMMIT    = 3'd6
    } spim_st_t;

    spim_st_t    st;
    logic [23:0] frame_cnt;
    logic [7:0]  byte_idx;      // 0..143
    logic [2:0]  bit_idx;       // 0..7
    logic [7:0]  div_cnt;
    logic        sck_r;
    logic [7:0]  tx_sh, rx_sh;
    logic [7:0]  tx_crc;

    // 2-FF synchronizer on spi_miso (clean capture across PCB trace delay)
    (* ASYNC_REG = "TRUE" *) logic miso_s0, miso_s1;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin miso_s0 <= 1'b0; miso_s1 <= 1'b0; end
        else            begin miso_s0 <= spi_miso; miso_s1 <= miso_s0; end
    end

    // MISO RX Parser state
    logic       rx_hdr_ok;
    logic [7:0] rx_cmd_id;
    logic [7:0] rx_arg0;
    logic [7:0] rx_crc;
    logic [7:0] pending_mask_crc;
    logic       commit_mask_pend;
    logic [8:0] commit_idx;     // 0..511

    // Combinational TX byte selector for byte_idx 0..143
    logic [7:0] next_tx_byte;
    wire  [6:0] spec_rd_idx = byte_idx - 8'd12;
    always_comb begin
        unique case (byte_idx)
            8'd0:    next_tx_byte = 8'hAA;
            8'd1:    next_tx_byte = 8'h55;
            8'd2:    next_tx_byte = snap_flags;
            8'd3:    next_tx_byte = snap_ftype;
            8'd4:    next_tx_byte = snap_rpm[7:0];
            8'd5:    next_tx_byte = snap_rpm[15:8];
            8'd6:    next_tx_byte = snap_l1[7:0];
            8'd7:    next_tx_byte = snap_l1[15:8];
            8'd8:    next_tx_byte = snap_ang;
            8'd9:    next_tx_byte = snap_lag;
            8'd10:   next_tx_byte = snap_pers;
            8'd11:   next_tx_byte = snap_mcrc;
            8'd140:  next_tx_byte = snap_hz[7:0];
            8'd141:  next_tx_byte = snap_hz[15:8];
            8'd142:  next_tx_byte = snap_aux;
            8'd143:  next_tx_byte = tx_crc;
            default: next_tx_byte = (byte_idx >= 8'd12 && byte_idx <= 8'd139)
                                    ? spec_mem[spec_rd_idx] : 8'h00;
        endcase
    end

    // Unpack 2-bit weight from rx_mask_buf during 512-cycle commit burst
    wire [7:0] commit_byte = rx_mask_buf[commit_idx[8:2]];
    logic [1:0] commit_w2;
    always_comb begin
        unique case (commit_idx[1:0])
            2'd0: commit_w2 = commit_byte[1:0];
            2'd1: commit_w2 = commit_byte[3:2];
            2'd2: commit_w2 = commit_byte[5:4];
            2'd3: commit_w2 = commit_byte[7:6];
        endcase
    end

    // Hardware mutual-exclusion guarantee: adc_cs stays HIGH whenever esp_cs is active!
    logic esp_cs_r;
    assign esp_cs  = esp_cs_r;
    assign adc_cs  = 1'b1; // Parked HIGH in Phase 4 (internal Sec 8.3 DDS needs 0 ADC access!)
    assign spi_sck = sck_r;
    assign tx_busy = (st != ST_IDLE);

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            st               <= ST_IDLE;
            frame_cnt        <= 24'd0;
            byte_idx         <= 8'd0;
            bit_idx          <= 3'd0;
            div_cnt          <= 8'd0;
            sck_r            <= 1'b0;
            spi_mosi         <= 1'b0;
            esp_cs_r         <= 1'b1;
            tx_sh            <= 8'h00;
            rx_sh            <= 8'h00;
            tx_crc           <= 8'h00;
            snap_flags       <= 8'd0;
            snap_ftype       <= 8'd0;
            snap_rpm         <= 16'd0;
            snap_l1          <= 16'd0;
            snap_ang         <= 8'd0;
            snap_lag         <= 8'd0;
            snap_pers        <= 8'd0;
            snap_mcrc        <= 8'hA5;
            snap_hz          <= 16'd0;
            snap_aux         <= 8'd0;
            rx_hdr_ok        <= 1'b0;
            rx_cmd_id        <= 8'd0;
            rx_arg0          <= 8'd0;
            rx_crc           <= 8'd0;
            rx_buf_we        <= 1'b0;
            rx_buf_waddr     <= 7'd0;
            rx_buf_wdata     <= 8'd0;
            pending_mask_crc <= 8'hA5;
            commit_mask_pend <= 1'b0;
            commit_idx       <= 9'd0;
            mask_wr_en       <= 1'b0;
            mask_wr_addr     <= 9'd0;
            mask_wr_w        <= 2'b01;
            cmd_mask_reset   <= 1'b0;
            cmd_mask_updated <= 1'b0;
            cmd_steer_wr     <= 1'b0;
            cmd_steer_val    <= 2'b00;
            cmd_learn_req    <= 1'b0;
            cmd_ack_clear    <= 1'b0;
            cmd_unlearn_req  <= 1'b0;
            cmd_dump_req     <= 1'b0;
            cmd_thresh_dec   <= 1'b0;
            cmd_thresh_inc   <= 1'b0;
            active_mask_crc8 <= 8'hA5;
        end else begin
            // Clear 1-clock command pulses every cycle
            rx_buf_we        <= 1'b0;
            mask_wr_en       <= 1'b0;
            cmd_mask_reset   <= 1'b0;
            cmd_mask_updated <= 1'b0;
            cmd_steer_wr     <= 1'b0;
            cmd_learn_req    <= 1'b0;
            cmd_ack_clear    <= 1'b0;
            cmd_unlearn_req  <= 1'b0;
            cmd_dump_req     <= 1'b0;
            cmd_thresh_dec   <= 1'b0;
            cmd_thresh_inc   <= 1'b0;

            if (hw_mask_reset) active_mask_crc8 <= 8'hA5;

            unique case (st)
                ST_IDLE: begin
                    esp_cs_r <= 1'b1;
                    sck_r    <= 1'b0;
                    if (frame_cnt >= FRAME_INTERVAL_TICKS - 1) begin
                        frame_cnt <= 24'd0;
                        // Latch atomic snapshot of all telemetry fields
                        snap_flags <= {steer_sel_in, custom_mask_active, sram_frozen,
                                       sw_fallback, sw_1mic, learn_active, fault_latched};
                        snap_ftype <= {5'd0, fault_type};
                        snap_rpm   <= {2'd0, rpm_est};
                        snap_l1    <= l1_clamped;
                        snap_ang   <= tdoa_angle_deg;
                        snap_lag   <= {{3{tdoa_lag[4]}}, tdoa_lag};
                        snap_pers  <= {4'd0, persist_cnt};
                        snap_mcrc  <= active_mask_crc8;
                        snap_hz    <= {2'd0, dom_freq_hz};
                        snap_aux   <= {mic_fault, sram_post_cap, baseline_valid, sd_dump_busy, sd_err};

                        byte_idx         <= 8'd0;
                        bit_idx          <= 3'd0;
                        div_cnt          <= 8'd0;
                        tx_crc           <= 8'h00;
                        rx_hdr_ok        <= 1'b0;
                        rx_cmd_id        <= 8'h00;
                        rx_crc           <= 8'h00;
                        commit_mask_pend <= 1'b0;
                        esp_cs_r         <= 1'b0; // Assert ESP32 CS LOW
                        st               <= ST_CS_SETUP;
                    end else begin
                        frame_cnt <= frame_cnt + 24'd1;
                    end
                end

                // Give ESP32-C3 SPI slave DMA ~1 us CS setup before first SCLK edge
                ST_CS_SETUP: begin
                    if (div_cnt >= 8'd100) begin
                        div_cnt <= 8'd0;
                        st      <= ST_LOAD_BYTE;
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                // 1-clock clean byte preload using updated byte_idx & tx_crc
                ST_LOAD_BYTE: begin
                    tx_sh    <= next_tx_byte;
                    spi_mosi <= next_tx_byte[7];
                    bit_idx  <= 3'd0;
                    div_cnt  <= 8'd0;
                    st       <= ST_XFER_BIT;
                end

                ST_XFER_BIT: begin
                    if (div_cnt >= SPI_HALF_TICKS[7:0] - 8'd1) begin
                        div_cnt <= 8'd0;
                        if (!sck_r) begin
                            // Rising SCLK edge: sample MISO
                            sck_r <= 1'b1;
                            rx_sh <= {rx_sh[6:0], miso_s1};
                        end else begin
                            // Falling SCLK edge: shift out next MOSI bit
                            sck_r <= 1'b0;
                            if (bit_idx == 3'd7) begin
                                st <= ST_BYTE_END;
                            end else begin
                                bit_idx  <= bit_idx + 3'd1;
                                tx_sh    <= {tx_sh[6:0], 1'b0};
                                spi_mosi <= tx_sh[6];
                            end
                        end
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                // Byte completed: update TX CRC, parse MISO RX byte, queue next TX byte
                ST_BYTE_END: begin
                    // 1. Update TX CRC over payload bytes 2..142
                    if (byte_idx >= 8'd2 && byte_idx <= 8'd142) begin
                        tx_crc <= crc8_step(tx_crc, next_tx_byte);
                    end

                    // 2. Parse incoming MISO byte from ESP32-C3
                    if (byte_idx == 8'd0) begin
                        rx_hdr_ok <= (rx_sh == 8'h55);
                    end else if (byte_idx == 8'd1) begin
                        rx_hdr_ok <= rx_hdr_ok && (rx_sh == 8'hAA);
                    end else if (rx_hdr_ok) begin
                        if (byte_idx == 8'd2) begin
                            rx_cmd_id <= rx_sh;
                            rx_crc    <= crc8_step(8'h00, rx_sh);
                        end else if (rx_cmd_id == 8'h01) begin
                            // CMD_SET_FREQ_MASK: bytes 3..130 = 128B mask, byte 131 = CRC8
                            if (byte_idx >= 8'd3 && byte_idx <= 8'd130) begin
                                rx_buf_we    <= 1'b1;
                                rx_buf_waddr <= byte_idx - 8'd3;
                                rx_buf_wdata <= rx_sh;
                                rx_crc       <= crc8_step(rx_crc, rx_sh);
                            end else if (byte_idx == 8'd131) begin
                                if (rx_sh == rx_crc) begin
                                    commit_mask_pend <= 1'b1;
                                    pending_mask_crc <= rx_sh;
                                end
                            end
                        end else if (rx_cmd_id == 8'h02 || rx_cmd_id == 8'h03 || rx_cmd_id == 8'h04) begin
                            // 5-byte short commands: byte 3 = arg0, byte 4 = CRC8
                            if (byte_idx == 8'd3) begin
                                rx_arg0 <= rx_sh;
                                rx_crc  <= crc8_step(rx_crc, rx_sh);
                            end else if (byte_idx == 8'd4 && rx_sh == rx_crc) begin
                                if (rx_cmd_id == 8'h02) begin
                                    cmd_steer_wr  <= 1'b1;
                                    cmd_steer_val <= rx_arg0[1:0];
                                end else if (rx_cmd_id == 8'h03) begin
                                    cmd_mask_reset   <= 1'b1;
                                    active_mask_crc8 <= 8'hA5;
                                end else if (rx_cmd_id == 8'h04) begin
                                    unique case (rx_arg0)
                                        8'd1: cmd_learn_req   <= 1'b1;
                                        8'd2: cmd_ack_clear   <= 1'b1;
                                        8'd3: cmd_unlearn_req <= 1'b1;
                                        8'd4: cmd_dump_req    <= 1'b1;
                                        8'd5: cmd_thresh_dec  <= 1'b1;
                                        8'd6: cmd_thresh_inc  <= 1'b1;
                                        default: ;
                                    endcase
                                end
                            end
                        end
                    end

                    // 3. Advance to next byte or end frame
                    if (byte_idx == 8'd143) begin
                        div_cnt <= 8'd0;
                        st      <= ST_CS_HOLD;
                    end else begin
                        byte_idx <= byte_idx + 8'd1;
                        st       <= ST_LOAD_BYTE;
                    end
                end

                ST_CS_HOLD: begin
                    if (div_cnt >= 8'd50) begin
                        esp_cs_r <= 1'b1;
                        if (commit_mask_pend) begin
                            commit_idx <= 9'd0;
                            st         <= ST_COMMIT;
                        end else begin
                            st <= ST_IDLE;
                        end
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                // Commit 512 x 2-bit weights to baseline_scorer BRAM in 5.12 us (0 dropped audio!)
                ST_COMMIT: begin
                    mask_wr_en   <= 1'b1;
                    mask_wr_addr <= commit_idx;
                    mask_wr_w    <= commit_w2;
                    if (commit_idx == 9'd511) begin
                        active_mask_crc8 <= pending_mask_crc;
                        cmd_mask_updated <= 1'b1;
                        st               <= ST_IDLE;
                    end else begin
                        commit_idx <= commit_idx + 9'd1;
                    end
                end

                default: st <= ST_IDLE;
            endcase
        end
    end
endmodule
