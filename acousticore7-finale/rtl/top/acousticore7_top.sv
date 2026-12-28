`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Top-Level Module (Phase 3 / Gate 3 Full Hardware Lock!)
// Target: Anmaya Compact Board (XC7A15T-FTG256-1, pin-compatible w/ XC7A35T)
//
// Complete 3-Path Standalone Hardware Pipeline:
//   - Input: Dual-MMCM (100 MHz + 12.288 MHz) -> 4-Ch I2S RX -> RAMB36E1 CDC FIFO
//            -> Sec 8.3 Internal DDS Fallback MUX (S8) -> 4-Ch Digital DC Blocker (~30 Hz)
//   - Path 1: 4-Ch DAS Beamformer (+ 4:1 Single-Mic MUX [4]..[7]) -> 2x Decim/Hann
//             -> PG109 1024-pt FFT -> Alpha-Max Mag -> RPM Tracker -> 64f LEARN +
//             512x2b User Mask + Deadband L1 Scorer + Layer 3 F8 Persistence Gate!
//   - Path 2: Full 48 kHz 3-Pair TDOA Cross-Correlator (1 DSP48E1) -> 8-LED Bearing!
//   - Path 3: 2.0 s External Async SRAM Black-Box (U3 IS61WV25616EDBLL) +
//             Dedicated J6 microSD SPI Raw-Sector Dumper (750 sectors @ LBA 2048)!
//
// Physical Slide Switches (Normalized: UP = ON = 1, DOWN = OFF = 0):
//   - S1 (sw[0]): 1-Mic Bypass (DOWN = 4M, UP = 1M0..1M3 selected via [4]..[7]!)
//   - S2 (sw[1]): 8-LED Mode (DOWN = TDOA Bearing, UP+S5=DN = VU bar, UP+S5=UP = Debug)
//   - S3 (sw[2]): 7-Seg Mode (DOWN = Dominant Hz, UP = Motor RPM)
//   - S4 (sw[3]): Bench Mute (UP = silences 2048 Hz buzzer & Relay K1)
//   - S5 (sw[4]): Debug sub-mode when S2=UP
//   - S6 (sw[5]): Sec 8.3 DDS Bearing Fault Inject (2.8 kHz @ -40 deg Left when S8=UP)
//   - S7 (sw[6]): Force Default Mask (UP = bypass custom frequency mask)
//   - S8 (sw[7]): Rulebook Sec 8.3 Internal DDS Fallback Select (UP = DDS active!)
// =============================================================================
module acousticore7_top #(
    parameter int unsigned SYS_HALF_SEC_TICKS  = 50_000_000, // 0.5 s @ 100.000 MHz
    parameter int unsigned AUD_HALF_SEC_TICKS  =  6_144_000, // 0.5 s @  12.288 MHz
    parameter int unsigned STUCK_THRESH_FRAMES =       4096, // ~85 ms @ 48 kHz
    parameter int unsigned VU_DECAY_SHIFT      =         12, // Peak hold decay (~40 ms)
    parameter int unsigned LCD_POWERON_TICKS   =  5_000_000, // 50 ms @ 100 MHz
    parameter int unsigned LCD_STEP_TICKS      =     50_000, // 0.5 ms @ 100 MHz (~30 Hz refresh)
    parameter int unsigned SEG_SPI_HALF_TICKS  =         50, // 1.000 MHz MAX7219 SPI
    parameter int unsigned BZR_HALF_TICKS      =     24_414, // 2048.0 Hz square wave
    parameter int unsigned KEY_DEBOUNCE_TICKS  =  1_000_000, // 10 ms @ 100 MHz
    parameter string       HANN_MEM_FILE       = "hann_1024_q15.mem",
    parameter bit          TDOA_FLIP_LR        = 1'b0        // Flip to 1 if L/R reversed on bench
)(
    input  logic        clk_24mhz,
    input  logic [7:0]  slide_sw,
    input  logic [15:0] keypad_sw,
    output logic [7:0]  led,

    // J16 PMOD 4x INMP441 I2S Array (4 FPGA GPIOs: P3, N4, P4, P5)
    output logic        i2s_sck,
    output logic        i2s_ws,
    input  logic        i2s_sd0,
    input  logic        i2s_sd1,

    // 16x2 Character LCD (8-Bit Write-Only; lcd_rw=H3 tied 0 ALWAYS!)
    output logic        lcd_rs,
    output logic        lcd_rw,
    output logic        lcd_en,
    output logic [7:0]  lcd_d,

    // MAX7219 4-Digit 7-Segment Display (3-Pin SPI)
    output logic        seg_din,
    output logic        seg_load,
    output logic        seg_clk,

    // Path 3: U3 External 256K x 16 Async SRAM
    output logic [17:0] sram_a,
    inout  wire  [15:0] sram_d,
    output logic        sram_ce_n,
    output logic        sram_oe_n,
    output logic        sram_we_n,
    output logic        sram_ub_n,
    output logic        sram_lb_n,

    // Path 3: Dedicated J6 microSD SPI Slot (Separate from SPIm H14!)
    output logic        sd_sck,
    output logic        sd_cmd,
    input  logic        sd_d0,
    output logic        sd_d3,
    input  logic        sd_det,

    // Shared SPIm Bus (ESP32-C3 + MCP3202 CS interlock) + Buzzer & Relay
    output logic        spi_sck,
    output logic        spi_mosi,
    input  logic        spi_miso,
    output logic        adc_cs,
    output logic        esp_cs,
    output logic        buzzer,
    output logic        relay_out
);
    // Normalize Anmaya Slide Switches: UP (toward LEDs) = 1 (ON), DOWN = 0 (OFF)
    wire [7:0] sw = ~slide_sw;

    // -------------------------------------------------------------------------
    // 1. Dual-MMCM Clock Generation (100.000 MHz + 12.288000 MHz)
    // -------------------------------------------------------------------------
    logic clk_sys, clk_aud;
    logic mmcm_locked;
    logic rst_sys_n, rst_aud_n;

    mmcm_clkgen u_clkgen (
        .clk_24mhz (clk_24mhz),
        .clk_sys   (clk_sys),
        .clk_aud   (clk_aud),
        .locked    (mmcm_locked),
        .rst_sys_n (rst_sys_n),
        .rst_aud_n (rst_aud_n)
    );

    // -------------------------------------------------------------------------
    // 2. 4-Channel Lockstep I2S Receiver + RAMB36E1 CDC FIFO
    // -------------------------------------------------------------------------
    logic signed [15:0] i2s_ch0, i2s_ch1, i2s_ch2, i2s_ch3;
    logic               i2s_frame_valid;
    logic        [3:0]  mic_fault_aud;

    i2s_4ch_sync_rx #(
        .STUCK_THRESH_FRAMES (STUCK_THRESH_FRAMES),
        .GAIN_SHIFT          (0)
    ) u_i2s_rx (
        .clk_aud     (clk_aud),
        .rst_aud_n   (rst_aud_n),
        .i2s_sck     (i2s_sck),
        .i2s_ws      (i2s_ws),
        .i2s_sd0     (i2s_sd0),
        .i2s_sd1     (i2s_sd1),
        .ch0         (i2s_ch0),
        .ch1         (i2s_ch1),
        .ch2         (i2s_ch2),
        .ch3         (i2s_ch3),
        .frame_valid (i2s_frame_valid),
        .mic_fault   (mic_fault_aud)
    );

    logic fifo_full, fifo_ovf_aud;
    (* ASYNC_REG = "TRUE" *) logic [4:0] stat_sync0, stat_sync1;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            stat_sync0 <= 5'd0; stat_sync1 <= 5'd0;
        end else begin
            stat_sync0 <= {mic_fault_aud, fifo_ovf_aud};
            stat_sync1 <= stat_sync0;
        end
    end
    wire [3:0] mic_fault_sys = stat_sync1[4:1];
    wire       fifo_ovf_sys  = stat_sync1[0];

    logic [63:0] cdc_dout;
    logic        cdc_valid, cdc_empty;
    logic [9:0]  cdc_rd_level;

    cdc_audio_fifo #(
        .DATA_WIDTH (64),
        .ADDR_BITS  (9)
    ) u_cdc_fifo (
        .wr_clk        (clk_aud),
        .wr_rst_n      (rst_aud_n),
        .wr_en         (i2s_frame_valid),
        .din           ({i2s_ch3, i2s_ch2, i2s_ch1, i2s_ch0}),
        .full          (fifo_full),
        .overflow_flag (fifo_ovf_aud),
        .rd_clk        (clk_sys),
        .rd_rst_n      (rst_sys_n),
        .rd_en         (~cdc_empty),
        .dout          (cdc_dout),
        .dout_valid    (cdc_valid),
        .empty         (cdc_empty),
        .rd_level_est  (cdc_rd_level)
    );

    wire signed [15:0] raw_ch0 = cdc_dout[15:0];
    wire signed [15:0] raw_ch1 = cdc_dout[31:16];
    wire signed [15:0] raw_ch2 = cdc_dout[47:32];
    wire signed [15:0] raw_ch3 = cdc_dout[63:48];

    // -------------------------------------------------------------------------
    // 3. Rulebook Sec 8.3 Internal DDS Fallback + Input MUX + 4-Ch DC Blocker
    // -------------------------------------------------------------------------
    logic               dds_clap_trig;
    logic signed [15:0] fb_ch0, fb_ch1, fb_ch2, fb_ch3;
    logic               fb_valid;
    logic signed [15:0] mux_ch0, mux_ch1, mux_ch2, mux_ch3;
    logic               mux_valid;
    logic signed [15:0] aud_ch0, aud_ch1, aud_ch2, aud_ch3;
    logic               aud_valid;

    dac_adc_fallback u_dds_fallback (
        .clk_sys      (clk_sys),
        .rst_sys_n    (rst_sys_n),
        .sample_en    (cdc_valid),
        .fault_inject (sw[5]),         // S6 UP -> 2.8 kHz bearing fault @ -40 deg
        .clap_trigger (dds_clap_trig), // Keypad [9] -> 40 ms clap impulse
        .fb_ch0       (fb_ch0), .fb_ch1 (fb_ch1), .fb_ch2 (fb_ch2), .fb_ch3 (fb_ch3),
        .fb_valid     (fb_valid)
    );

    input_mux u_input_mux (
        .clk_sys      (clk_sys),
        .rst_sys_n    (rst_sys_n),
        .sel_fallback (sw[7]),         // S8 UP -> Sec 8.3 DDS fallback!
        .i2s_ch0      (raw_ch0), .i2s_ch1 (raw_ch1), .i2s_ch2 (raw_ch2), .i2s_ch3 (raw_ch3),
        .i2s_valid    (cdc_valid),
        .fb_ch0       (fb_ch0),  .fb_ch1  (fb_ch1),  .fb_ch2  (fb_ch2),  .fb_ch3  (fb_ch3),
        .fb_valid     (fb_valid),
        .mux_ch0      (mux_ch0), .mux_ch1 (mux_ch1), .mux_ch2 (mux_ch2), .mux_ch3 (mux_ch3),
        .mux_valid    (mux_valid)
    );

    dc_blocker_4ch u_dc_blocker (
        .clk_sys   (clk_sys),
        .rst_sys_n (rst_sys_n),
        .in_ch0    (mux_ch0), .in_ch1 (mux_ch1), .in_ch2 (mux_ch2), .in_ch3 (mux_ch3),
        .in_valid  (mux_valid),
        .out_ch0   (aud_ch0), .out_ch1 (aud_ch1), .out_ch2 (aud_ch2), .out_ch3 (aud_ch3),
        .out_valid (aud_valid)
    );

    // -------------------------------------------------------------------------
    // 4. Path 1 Spectral & Fault Detection Pipeline (100.000 MHz)
    // -------------------------------------------------------------------------
    logic signed [15:0] decim_out;
    logic               decim_valid;
    logic        [15:0] fft_mag;
    logic        [8:0]  fft_bin;
    logic               fft_mag_valid, fft_frame_done;

    logic        [8:0]  k1_bin;
    logic               k1_locked;
    logic        [13:0] rpm_est, dom_freq_hz;
    logic        [23:0] band_1x, band_2x, band_3x, band_bearing, total_energy;
    logic               band_energy_ok;

    logic               learn_req, unlearn_req, ack_clear, mask_reset, manual_dump_req, thresh_dec, thresh_inc;
    logic        [1:0]  mic_sel, steer_sel;
    logic               learn_settling, learn_active, baseline_valid, fault_latched, custom_mask_active;
    logic        [6:0]  learn_frame_cnt;
    logic        [23:0] l1_score, l1_thresh;
    logic        [3:0]  persist_cnt;
    logic        [2:0]  fault_type;
    logic        [7:0]  mask_crc8;

    // Phase 4 SPIm <-> ESP32-C3 full-duplex command signals
    logic               spim_mask_wr_en;
    logic        [8:0]  spim_mask_wr_addr;
    logic        [1:0]  spim_mask_wr_w;
    logic               spim_mask_reset, spim_mask_updated;
    logic               spim_steer_wr;
    logic        [1:0]  spim_steer_val;
    logic               spim_learn_req, spim_ack_clear, spim_unlearn_req;
    logic               spim_dump_req, spim_thresh_dec, spim_thresh_inc;
    logic        [7:0]  spim_active_crc8;

    path1_fft_frontend #(
        .HANN_MEM_FILE (HANN_MEM_FILE)
    ) u_path1_fe (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (aud_ch0), .ch1 (aud_ch1), .ch2 (aud_ch2), .ch3 (aud_ch3),
        .sample_en      (aud_valid),
        .sw_1mic_bypass (sw[0]),
        .mic_sel        (mic_sel),
        .steer_sel      (steer_sel),
        .decim_out      (decim_out),
        .decim_valid    (decim_valid),
        .mag_out        (fft_mag),
        .bin_idx        (fft_bin),
        .mag_valid      (fft_mag_valid),
        .frame_done     (fft_frame_done)
    );

    rpm_order_tracker u_rpm_tracker (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .mag_in         (fft_mag),
        .bin_idx        (fft_bin),
        .mag_valid      (fft_mag_valid),
        .frame_done     (fft_frame_done),
        .k1_bin         (k1_bin),
        .k1_locked      (k1_locked),
        .rpm_est        (rpm_est),
        .dom_freq_hz    (dom_freq_hz),
        .band_1x        (band_1x),
        .band_2x        (band_2x),
        .band_3x        (band_3x),
        .band_bearing   (band_bearing),
        .total_energy   (total_energy),
        .band_energy_ok (band_energy_ok)
    );

    baseline_scorer #(
        .LEARN_SETTLE_FRAMES (24),  // ~0.51 s button-release settle before LEARN
        .LEARN_FRAMES        (64),  // ~1.37 s multi-cycle healthy baseline capture
        .LEARN_SHIFT         (6),
        .PERSIST_TARGET      (8),
        .MIN_L1_THRESH       (24'd4000)
    ) u_baseline_scorer (
        .clk_sys            (clk_sys),
        .rst_sys_n          (rst_sys_n),
        .mag_in             (fft_mag),
        .bin_idx            (fft_bin),
        .mag_valid          (fft_mag_valid),
        .frame_done         (fft_frame_done),
        .k1_bin             (k1_bin),
        .learn_req          (learn_req   | spim_learn_req),
        .unlearn_req        (unlearn_req | spim_unlearn_req),
        .ack_clear          (ack_clear   | spim_ack_clear),
        .mask_reset         (mask_reset  | spim_mask_reset),
        .force_default_mask (sw[6]),
        .thresh_dec         (thresh_dec  | spim_thresh_dec),
        .thresh_inc         (thresh_inc  | spim_thresh_inc),
        .mask_wr_en         (spim_mask_wr_en),
        .mask_wr_addr       (spim_mask_wr_addr),
        .mask_wr_w          (spim_mask_wr_w),
        .learn_settling     (learn_settling),
        .learn_active       (learn_active),
        .learn_frame_cnt    (learn_frame_cnt),
        .baseline_valid     (baseline_valid),
        .l1_score           (l1_score),
        .l1_thresh          (l1_thresh),
        .persist_cnt        (persist_cnt),
        .fault_latched      (fault_latched),
        .fault_type         (fault_type),
        .custom_mask_active (custom_mask_active),
        .mask_crc8          (mask_crc8)
    );

    // -------------------------------------------------------------------------
    // 5. Path 2: Live 48 kHz 3-Pair TDOA Cross-Correlator & 8-LED Bearing LUT
    // -------------------------------------------------------------------------
    logic signed [4:0] tdoa_lag;
    logic              tdoa_valid;
    logic signed [7:0] tdoa_angle_deg;
    logic        [7:0] tdoa_leds;

    tdoa_3pair_correlator #(
        .BLOCK_SAMPLES (1024),
        .FLIP_LR       (TDOA_FLIP_LR)
    ) u_tdoa (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (aud_ch0), .ch1 (aud_ch1), .ch2 (aud_ch2), .ch3 (aud_ch3),
        .sample_en      (aud_valid),
        .band_energy_ok (band_energy_ok),
        .best_lag       (tdoa_lag),
        .tdoa_valid     (tdoa_valid)
    );

    tdoa_angle_led_lut u_tdoa_lut (
        .best_lag      (tdoa_lag),
        .signal_active (band_energy_ok),
        .angle_deg     (tdoa_angle_deg),
        .led_onehot    (tdoa_leds)
    );

    // -------------------------------------------------------------------------
    // 6. Path 3: 2.0 s External Async SRAM Black-Box + Dedicated J6 microSD Dump
    // -------------------------------------------------------------------------
    logic        sram_rd_req, sram_rd_valid, sram_frozen, sram_post_cap;
    logic [17:0] sram_rd_idx;
    logic [15:0] sram_rd_data;
    logic [15:0] sram_d_out;
    logic        sram_d_oe;
    logic        sd_dump_busy, sd_dump_done, sd_err;

    assign sram_d = sram_d_oe ? sram_d_out : 16'hZZZZ;

    // Edge-detect fault_latched & sram_frozen for clean auto-freeze -> auto-SD-dump
    logic fault_d1, frozen_d1;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            fault_d1  <= 1'b0;
            frozen_d1 <= 1'b0;
        end else begin
            fault_d1  <= fault_latched;
            frozen_d1 <= sram_frozen;
        end
    end
    wire sram_freeze_trig = (fault_latched && !fault_d1) || manual_dump_req || spim_dump_req;
    wire sd_dump_trig     = (sram_frozen && !frozen_d1);

    sram_blackbox_ctrl #(
        .RING_WORDS (192_000), // 2.000 s @ 4-ch 24 kHz
        .POST_WORDS ( 48_000)  // 0.500 s post-trigger
    ) u_sram_bb (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (aud_ch0), .ch1 (aud_ch1), .ch2 (aud_ch2), .ch3 (aud_ch3),
        .sample_en      (aud_valid),
        .freeze_req     (sram_freeze_trig),
        .resume_req     ((ack_clear || spim_ack_clear) && !sd_dump_busy),
        .rd_req         (sram_rd_req),
        .rd_idx         (sram_rd_idx),
        .rd_data        (sram_rd_data),
        .rd_valid       (sram_rd_valid),
        .sram_frozen    (sram_frozen),
        .post_capturing (sram_post_cap),
        .sram_a         (sram_a),
        .sram_d_out     (sram_d_out),
        .sram_d_in      (sram_d),
        .sram_d_oe      (sram_d_oe),
        .sram_ce_n      (sram_ce_n),
        .sram_oe_n      (sram_oe_n),
        .sram_we_n      (sram_we_n),
        .sram_ub_n      (sram_ub_n),
        .sram_lb_n      (sram_lb_n)
    );

    sd_spi_dumper #(
        .START_SECTOR (32'd2048),
        .NUM_SECTORS  (750),
        .SLOW_DIV     (125),
        .FAST_DIV     (8)
    ) u_sd_dumper (
        .clk_sys       (clk_sys),
        .rst_sys_n     (rst_sys_n),
        .dump_start    (sd_dump_trig),
        .dump_busy     (sd_dump_busy),
        .dump_done     (sd_dump_done),
        .sd_err        (sd_err),
        .sram_rd_req   (sram_rd_req),
        .sram_rd_idx   (sram_rd_idx),
        .sram_rd_data  (sram_rd_data),
        .sram_rd_valid (sram_rd_valid),
        .sd_sck        (sd_sck),
        .sd_cmd        (sd_cmd),
        .sd_d0         (sd_d0),
        .sd_d3         (sd_d3)
    );

    // -------------------------------------------------------------------------
    // 7. Live DC-Blocked Peak-Hold VU Meter (3-stage pipelined @ 100 MHz)
    // -------------------------------------------------------------------------
    function automatic logic [15:0] abs16(input logic signed [15:0] x);
        if (x == 16'sh8000) return 16'h7FFF;
        else                return x[15] ? (-x) : x;
    endfunction

    logic [15:0] abs_ch  [0:3];
    logic [15:0] max_01, max_23;
    logic        abs_valid, max_valid;
    logic [15:0] peak_max;
    logic [VU_DECAY_SHIFT-1:0] vu_decay_cnt;

    wire [15:0] amax_s3 = (max_01 > max_23) ? max_01 : max_23;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int i = 0; i < 4; i++) abs_ch[i] <= 16'd0;
            max_01 <= 16'd0; max_23 <= 16'd0;
            abs_valid <= 1'b0; max_valid <= 1'b0;
            peak_max <= 16'd0; vu_decay_cnt <= '0;
        end else begin
            vu_decay_cnt <= vu_decay_cnt + 1'b1;
            abs_valid    <= aud_valid;
            max_valid    <= abs_valid;

            if (aud_valid) begin
                abs_ch[0] <= abs16(aud_ch0);
                abs_ch[1] <= abs16(aud_ch1);
                abs_ch[2] <= abs16(aud_ch2);
                abs_ch[3] <= abs16(aud_ch3);
            end
            if (abs_valid) begin
                max_01 <= (abs_ch[0] > abs_ch[1]) ? abs_ch[0] : abs_ch[1];
                max_23 <= (abs_ch[2] > abs_ch[3]) ? abs_ch[2] : abs_ch[3];
            end
            if (max_valid) begin
                if (amax_s3 > peak_max) peak_max <= amax_s3;
            end else if (&vu_decay_cnt) begin
                peak_max <= peak_max - (peak_max >> 4) - (|peak_max ? 16'd1 : 16'd0);
            end
        end
    end

    logic [7:0] vu_bar;
    always_comb begin
        vu_bar[0] = (peak_max >= 16'd64);
        vu_bar[1] = (peak_max >= 16'd160);
        vu_bar[2] = (peak_max >= 16'd384);
        vu_bar[3] = (peak_max >= 16'd896);
        vu_bar[4] = (peak_max >= 16'd2048);
        vu_bar[5] = (peak_max >= 16'd4608);
        vu_bar[6] = (peak_max >= 16'd10240);
        vu_bar[7] = (peak_max >= 16'd20480);
    end

    // -------------------------------------------------------------------------
    // 8. Dual-Domain 1 Hz Heartbeats
    // -------------------------------------------------------------------------
    logic [25:0] cnt_sys; logic hb_sys;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin cnt_sys <= 26'd0; hb_sys <= 1'b0; end
        else if (cnt_sys == SYS_HALF_SEC_TICKS - 1) begin cnt_sys <= 26'd0; hb_sys <= ~hb_sys; end
        else cnt_sys <= cnt_sys + 26'd1;
    end

    logic [22:0] cnt_aud; logic hb_aud;
    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin cnt_aud <= 23'd0; hb_aud <= 1'b0; end
        else if (cnt_aud == AUD_HALF_SEC_TICKS - 1) begin cnt_aud <= 23'd0; hb_aud <= ~hb_aud; end
        else cnt_aud <= cnt_aud + 23'd1;
    end

    // -------------------------------------------------------------------------
    // 9. Standalone UI, 16x2 LCD, MAX7219 7-Seg, 2048 Hz Buzzer & Relay K1
    // -------------------------------------------------------------------------
    logic [127:0] lcd_line0, lcd_line1;
    logic [3:0]   seg_d3, seg_d2, seg_d1, seg_d0, seg_dp;
    logic         buzzer_en, relay_en;

    fault_fsm_ui #(
        .DEBOUNCE_TICKS (KEY_DEBOUNCE_TICKS)
    ) u_ui_fsm (
        .clk_sys         (clk_sys),
        .rst_sys_n       (rst_sys_n),
        .sw              (sw),
        .keypad_sw       (keypad_sw),
        .learn_settling  (learn_settling),
        .learn_active    (learn_active),
        .learn_frame_cnt (learn_frame_cnt),
        .baseline_valid  (baseline_valid),
        .rpm_est         (rpm_est),
        .dom_freq_hz     (dom_freq_hz),
        .l1_score        (l1_score),
        .l1_thresh       (l1_thresh),
        .persist_cnt     (persist_cnt),
        .fault_latched     (fault_latched),
        .fault_type        (fault_type),
        .spim_mask_updated (spim_mask_updated),
        .spim_mask_reset   (spim_mask_reset),
        .spim_steer_wr     (spim_steer_wr),
        .spim_steer_val    (spim_steer_val),
        .learn_req         (learn_req),
        .unlearn_req     (unlearn_req),
        .ack_clear       (ack_clear),
        .mask_reset      (mask_reset),
        .manual_dump_req (manual_dump_req),
        .dds_clap_trig   (dds_clap_trig),
        .thresh_dec      (thresh_dec),
        .thresh_inc      (thresh_inc),
        .mic_sel         (mic_sel),
        .steer_sel       (steer_sel),
        .lcd_line0       (lcd_line0),
        .lcd_line1       (lcd_line1),
        .seg_d3          (seg_d3), .seg_d2 (seg_d2), .seg_d1 (seg_d1), .seg_d0 (seg_d0),
        .seg_dp          (seg_dp),
        .buzzer_en       (buzzer_en),
        .relay_en        (relay_en)
    );

    lcd16x2_driver #(
        .POWERON_TICKS (LCD_POWERON_TICKS),
        .STEP_TICKS    (LCD_STEP_TICKS)
    ) u_lcd (
        .clk_sys   (clk_sys),
        .rst_sys_n (rst_sys_n),
        .line0     (lcd_line0),
        .line1     (lcd_line1),
        .lcd_rs    (lcd_rs),
        .lcd_rw    (lcd_rw),
        .lcd_en    (lcd_en),
        .lcd_d     (lcd_d)
    );

    max7219_seg7_led_driver #(
        .SPI_HALF_TICKS (SEG_SPI_HALF_TICKS),
        .BZR_HALF_TICKS (BZR_HALF_TICKS)
    ) u_seg7_bzr (
        .clk_sys    (clk_sys),
        .rst_sys_n  (rst_sys_n),
        .d3         (seg_d3), .d2 (seg_d2), .d1 (seg_d1), .d0 (seg_d0),
        .dp         (seg_dp),
        .buzzer_en  (buzzer_en),
        .relay_en   (relay_en),
        .bench_mute (sw[3]),
        .seg_din    (seg_din),
        .seg_load   (seg_load),
        .seg_clk    (seg_clk),
        .buzzer     (buzzer),
        .relay_out  (relay_out)
    );

    // -------------------------------------------------------------------------
    // 9B. Phase 4 Shared SPIm <-> ESP32-C3 Full-Duplex Telemetry & Mask Engine
    // -------------------------------------------------------------------------
    spim_esp32_adc_arbiter #(
        .FRAME_INTERVAL_TICKS (6_666_667), // 15.0 Hz @ 100 MHz
        .SPI_HALF_TICKS       (25)         // 2.000 MHz Mode 0 SPI
    ) u_spim_esp32 (
        .clk_sys            (clk_sys),
        .rst_sys_n          (rst_sys_n),
        .fft_mag            (fft_mag),
        .fft_bin            (fft_bin),
        .fft_mag_valid      (fft_mag_valid),
        .fault_latched      (fault_latched),
        .learn_active       (learn_active),
        .baseline_valid     (baseline_valid),
        .sw_1mic            (sw[0]),
        .sw_fallback        (sw[7]),
        .sram_frozen        (sram_frozen),
        .sram_post_cap      (sram_post_cap),
        .sd_dump_busy       (sd_dump_busy),
        .sd_err             (sd_err),
        .custom_mask_active (custom_mask_active),
        .steer_sel_in       (steer_sel),
        .fault_type         (fault_type),
        .rpm_est            (rpm_est),
        .dom_freq_hz        (dom_freq_hz),
        .l1_score           (l1_score),
        .tdoa_angle_deg     (tdoa_angle_deg),
        .tdoa_lag           (tdoa_lag),
        .persist_cnt        (persist_cnt),
        .mic_fault          (mic_fault_sys),
        .hw_mask_reset      (mask_reset),
        .mask_wr_en         (spim_mask_wr_en),
        .mask_wr_addr       (spim_mask_wr_addr),
        .mask_wr_w          (spim_mask_wr_w),
        .cmd_mask_reset     (spim_mask_reset),
        .cmd_mask_updated   (spim_mask_updated),
        .cmd_steer_wr       (spim_steer_wr),
        .cmd_steer_val      (spim_steer_val),
        .cmd_learn_req      (spim_learn_req),
        .cmd_ack_clear      (spim_ack_clear),
        .cmd_unlearn_req    (spim_unlearn_req),
        .cmd_dump_req       (spim_dump_req),
        .cmd_thresh_dec     (spim_thresh_dec),
        .cmd_thresh_inc     (spim_thresh_inc),
        .active_mask_crc8   (spim_active_crc8),
        .spi_sck            (spi_sck),
        .spi_mosi           (spi_mosi),
        .spi_miso           (spi_miso),
        .esp_cs             (esp_cs),
        .adc_cs             (adc_cs)
    );

    // -------------------------------------------------------------------------
    // 10. Locked-In 8-LED Mode Mux (UP = ON!)
    //     - S2=DOWN             : Path 2 TDOA 8-LED Bearing (Demo Default!)
    //     - S2=UP, S5=DOWN      : Live DC-Blocked 8-LED VU Bar
    //     - S2=UP, S5=UP        : Clock/CDC/Mic-Fault Debug
    // -------------------------------------------------------------------------
    always_comb begin
        if (!sw[1]) begin
            led = tdoa_leds;
        end else if (!sw[4]) begin
            led = vu_bar;
        end else begin
            led = {mic_fault_sys, fifo_ovf_sys, hb_aud, hb_sys, mmcm_locked};
        end
    end
endmodule
