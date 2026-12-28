`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.3.2: Dedicated J6 microSD SPI Raw-Sector Dumper
// Pins: sd_sck=C11, sd_cmd=B12 (MOSI), sd_d0=D8 (MISO), sd_d3=B11 (CS), sd_det=C12
// (Completely separate from SPIm/ADC H14 — NEVER stalls Path 1 or Path 2!)
//
// Protocol (SDHC 16 GB FAT32 compatible, SPI Mode 0):
//   1. 80 dummy clocks @ 400 kHz with CS=1
//   2. CMD0  (0x40, 0x00000000, CRC 0x95) -> wait R1 == 0x01
//   3. CMD8  (0x48, 0x000001AA, CRC 0x87) -> read R1 + 4 bytes
//   4. Loop CMD55 (0x77) + ACMD41 (0x69, 0x40000000) -> wait R1 == 0x00
//   5. Switch SPI clock to 6.25 MHz -> write NUM_SECTORS (750 = 384 KB = 2.0 s)
//      starting at START_SECTOR (2048) via CMD24 single-block writes!
//   6. Graceful timeout -> asserts sd_err without hanging if no card inserted!
// =============================================================================
module sd_spi_dumper #(
    parameter logic [31:0] START_SECTOR = 32'd2048,
    parameter int unsigned NUM_SECTORS  = 750,   // 750 * 512B = 384,000B = 192,000 x 16b words
    parameter int unsigned SLOW_DIV     = 125,   // 100 MHz / (2*125) = 400 kHz init clock
    parameter int unsigned FAST_DIV     = 8      // 100 MHz / (2*8)   = 6.25 MHz write clock
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    input  logic        dump_start,  // 1-clock pulse when sram_frozen == 1
    output logic        dump_busy,
    output logic        dump_done,
    output logic        sd_err,

    // Read interface to sram_blackbox_ctrl
    output logic        sram_rd_req,
    output logic [17:0] sram_rd_idx,
    input  logic [15:0] sram_rd_data,
    input  logic        sram_rd_valid,

    // Dedicated J6 microSD SPI pins
    output logic        sd_sck,      // C11
    output logic        sd_cmd,      // B12 (MOSI)
    input  logic        sd_d0,       // D8  (MISO)
    output logic        sd_d3        // B11 (CS_n, active-low)
);
    // -------------------------------------------------------------------------
    // 1. Byte-Level SPI Mode-0 Engine (MSB-first, selectable slow/fast clock)
    // -------------------------------------------------------------------------
    logic       spi_fast;
    logic       spi_start;
    logic [7:0] spi_tx_byte;
    logic [7:0] spi_rx_byte;
    logic       spi_busy, spi_done;

    logic [7:0] spi_div_cnt;
    logic [3:0] spi_bit_cnt;
    logic [7:0] spi_sh_tx, spi_sh_rx;
    logic       spi_clk_r;

    wire [7:0] cur_div = spi_fast ? FAST_DIV[7:0] : SLOW_DIV[7:0];

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            spi_busy    <= 1'b0;
            spi_done    <= 1'b0;
            spi_div_cnt <= 8'd0;
            spi_bit_cnt <= 4'd0;
            spi_sh_tx   <= 8'hFF;
            spi_sh_rx   <= 8'hFF;
            spi_rx_byte <= 8'hFF;
            spi_clk_r   <= 1'b0;
            sd_cmd      <= 1'b1;
        end else begin
            spi_done <= 1'b0;
            if (!spi_busy) begin
                spi_clk_r <= 1'b0;
                if (spi_start) begin
                    spi_busy    <= 1'b1;
                    spi_sh_tx   <= spi_tx_byte;
                    sd_cmd      <= spi_tx_byte[7];
                    spi_div_cnt <= 8'd0;
                    spi_bit_cnt <= 4'd0;
                end
            end else begin
                if (spi_div_cnt >= cur_div - 8'd1) begin
                    spi_div_cnt <= 8'd0;
                    if (!spi_clk_r) begin
                        // Rising edge: sample MISO
                        spi_clk_r <= 1'b1;
                        spi_sh_rx <= {spi_sh_rx[6:0], sd_d0};
                    end else begin
                        // Falling edge: shift next MOSI bit
                        spi_clk_r <= 1'b0;
                        if (spi_bit_cnt == 4'd7) begin
                            spi_busy    <= 1'b0;
                            spi_done    <= 1'b1;
                            spi_rx_byte <= spi_sh_rx;
                            sd_cmd      <= 1'b1;
                        end else begin
                            spi_bit_cnt <= spi_bit_cnt + 4'd1;
                            spi_sh_tx   <= {spi_sh_tx[6:0], 1'b1};
                            sd_cmd      <= spi_sh_tx[6];
                        end
                    end
                end else begin
                    spi_div_cnt <= spi_div_cnt + 8'd1;
                end
            end
        end
    end
    assign sd_sck = spi_clk_r;

    // -------------------------------------------------------------------------
    // 2. SDHC Init + CMD24 Sector-Write FSM
    // -------------------------------------------------------------------------
    typedef enum logic [4:0] {
        ST_IDLE       = 5'd0,
        ST_DUMMY80    = 5'd1,
        ST_SEND_CMD   = 5'd2,
        ST_WAIT_R1    = 5'd3,
        ST_SKIP_BYTES = 5'd4,
        ST_AFTER_CMD  = 5'd5,
        ST_WR_TOKEN   = 5'd6,
        ST_SRAM_REQ   = 5'd7,
        ST_SRAM_WAIT  = 5'd8,
        ST_WR_LO      = 5'd9,
        ST_WR_HI      = 5'd10,
        ST_WR_CRC0    = 5'd11,
        ST_WR_CRC1    = 5'd12,
        ST_WR_RESP    = 5'd13,
        ST_WR_BUSY    = 5'd14,
        ST_NEXT_SEC   = 5'd15,
        ST_FAIL       = 5'd16
    } sd_st_t;

    sd_st_t      st;
    logic [2:0]  phase;       // 0=CMD0, 1=CMD8, 2=CMD55, 3=ACMD41, 4=CMD24
    logic [7:0]  cmd_buf [0:5];
    logic [2:0]  cmd_idx;
    logic [3:0]  sub_cnt;
    logic [15:0] retry_cnt;
    logic [9:0]  sec_cnt;     // 0..NUM_SECTORS-1
    logic [7:0]  word_in_sec; // 0..255 (256 x 16-bit = 512 bytes)
    logic [15:0] cur_word;
    logic [7:0]  last_r1;

    wire [31:0] cur_lba = START_SECTOR + {22'd0, sec_cnt};

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            st          <= ST_IDLE;
            phase       <= 3'd0;
            cmd_idx     <= 3'd0;
            sub_cnt     <= 4'd0;
            retry_cnt   <= 16'd0;
            sec_cnt     <= 10'd0;
            word_in_sec <= 8'd0;
            cur_word    <= 16'd0;
            last_r1     <= 8'hFF;
            spi_fast    <= 1'b0;
            spi_start   <= 1'b0;
            spi_tx_byte <= 8'hFF;
            sd_d3       <= 1'b1; // CS deasserted HIGH
            dump_busy   <= 1'b0;
            dump_done   <= 1'b0;
            sd_err      <= 1'b0;
            sram_rd_req <= 1'b0;
            sram_rd_idx <= 18'd0;
        end else begin
            spi_start   <= 1'b0;
            sram_rd_req <= 1'b0;

            unique case (st)
                ST_IDLE: begin
                    sd_d3     <= 1'b1;
                    dump_busy <= 1'b0;
                    if (dump_start) begin
                        dump_busy <= 1'b1;
                        dump_done <= 1'b0;
                        sd_err    <= 1'b0;
                        spi_fast  <= 1'b0;
                        sub_cnt   <= 4'd0;
                        sec_cnt   <= 10'd0;
                        sram_rd_idx <= 18'd0;
                        st        <= ST_DUMMY80;
                    end
                end

                // Send 10 dummy 0xFF bytes (80 clocks) with CS=1
                ST_DUMMY80: begin
                    if (!spi_busy && !spi_start) begin
                        if (sub_cnt == 4'd10) begin
                            // Load CMD0
                            sd_d3      <= 1'b0;
                            phase      <= 3'd0;
                            cmd_buf[0] <= 8'h40; cmd_buf[1] <= 8'h00; cmd_buf[2] <= 8'h00;
                            cmd_buf[3] <= 8'h00; cmd_buf[4] <= 8'h00; cmd_buf[5] <= 8'h95;
                            cmd_idx    <= 3'd0;
                            retry_cnt  <= 16'd0;
                            st         <= ST_SEND_CMD;
                        end else begin
                            spi_tx_byte <= 8'hFF;
                            spi_start   <= 1'b1;
                            sub_cnt     <= sub_cnt + 4'd1;
                        end
                    end
                end

                ST_SEND_CMD: begin
                    if (!spi_busy && !spi_start) begin
                        if (cmd_idx == 3'd6) begin
                            retry_cnt <= 16'd0;
                            st        <= ST_WAIT_R1;
                        end else begin
                            spi_tx_byte <= cmd_buf[cmd_idx];
                            spi_start   <= 1'b1;
                            cmd_idx     <= cmd_idx + 3'd1;
                        end
                    end
                end

                ST_WAIT_R1: begin
                    if (spi_done) begin
                        if (spi_rx_byte[7] == 1'b0) begin
                            last_r1 <= spi_rx_byte;
                            if (phase == 3'd1) begin
                                sub_cnt <= 4'd4; // CMD8 returns 4 extra R7 bytes
                                st      <= ST_SKIP_BYTES;
                            end else begin
                                st      <= ST_AFTER_CMD;
                            end
                        end else if (retry_cnt >= 16'd200) begin
                            st <= ST_FAIL;
                        end
                    end else if (!spi_busy && !spi_start) begin
                        spi_tx_byte <= 8'hFF;
                        spi_start   <= 1'b1;
                        retry_cnt   <= retry_cnt + 16'd1;
                    end
                end

                ST_SKIP_BYTES: begin
                    if (!spi_busy && !spi_start) begin
                        if (sub_cnt == 4'd0) begin
                            st <= ST_AFTER_CMD;
                        end else begin
                            spi_tx_byte <= 8'hFF;
                            spi_start   <= 1'b1;
                            sub_cnt     <= sub_cnt - 4'd1;
                        end
                    end
                end

                ST_AFTER_CMD: begin
                    unique case (phase)
                        3'd0: begin // After CMD0 -> send CMD8
                            if (last_r1 != 8'h01) begin
                                st <= ST_FAIL;
                            end else begin
                                phase      <= 3'd1;
                                cmd_buf[0] <= 8'h48; cmd_buf[1] <= 8'h00; cmd_buf[2] <= 8'h00;
                                cmd_buf[3] <= 8'h01; cmd_buf[4] <= 8'hAA; cmd_buf[5] <= 8'h87;
                                cmd_idx    <= 3'd0;
                                st         <= ST_SEND_CMD;
                            end
                        end
                        3'd1: begin // After CMD8 -> send CMD55
                            phase      <= 3'd2;
                            cmd_buf[0] <= 8'h77; cmd_buf[1] <= 8'h00; cmd_buf[2] <= 8'h00;
                            cmd_buf[3] <= 8'h00; cmd_buf[4] <= 8'h00; cmd_buf[5] <= 8'h65;
                            cmd_idx    <= 3'd0;
                            st         <= ST_SEND_CMD;
                        end
                        3'd2: begin // After CMD55 -> send ACMD41 (HCS=1 for SDHC)
                            phase      <= 3'd3;
                            cmd_buf[0] <= 8'h69; cmd_buf[1] <= 8'h40; cmd_buf[2] <= 8'h00;
                            cmd_buf[3] <= 8'h00; cmd_buf[4] <= 8'h00; cmd_buf[5] <= 8'h77;
                            cmd_idx    <= 3'd0;
                            st         <= ST_SEND_CMD;
                        end
                        3'd3: begin // After ACMD41 -> if ready (0x00), switch fast & start CMD24!
                            if (last_r1 == 8'h00) begin
                                spi_fast   <= 1'b1;
                                phase      <= 3'd4;
                                cmd_buf[0] <= 8'h58; // CMD24 WRITE_BLOCK
                                cmd_buf[1] <= cur_lba[31:24];
                                cmd_buf[2] <= cur_lba[23:16];
                                cmd_buf[3] <= cur_lba[15:8];
                                cmd_buf[4] <= cur_lba[7:0];
                                cmd_buf[5] <= 8'hFF;
                                cmd_idx    <= 3'd0;
                                st         <= ST_SEND_CMD;
                            end else if (retry_cnt >= 16'd2000) begin
                                st <= ST_FAIL;
                            end else begin
                                phase      <= 3'd2; // Loop CMD55 + ACMD41
                                cmd_buf[0] <= 8'h77; cmd_buf[1] <= 8'h00; cmd_buf[2] <= 8'h00;
                                cmd_buf[3] <= 8'h00; cmd_buf[4] <= 8'h00; cmd_buf[5] <= 8'h65;
                                cmd_idx    <= 3'd0;
                                st         <= ST_SEND_CMD;
                            end
                        end
                        3'd4: begin // After CMD24 -> send 0xFE start-block token
                            if (last_r1 != 8'h00) begin
                                st <= ST_FAIL;
                            end else begin
                                word_in_sec <= 8'd0;
                                st          <= ST_WR_TOKEN;
                            end
                        end
                        default: st <= ST_FAIL;
                    endcase
                end

                ST_WR_TOKEN: begin
                    if (!spi_busy && !spi_start) begin
                        spi_tx_byte <= 8'hFE;
                        spi_start   <= 1'b1;
                        st          <= ST_SRAM_REQ;
                    end
                end

                ST_SRAM_REQ: begin
                    if (spi_done) begin
                        sram_rd_req <= 1'b1;
                        st          <= ST_SRAM_WAIT;
                    end
                end

                ST_SRAM_WAIT: begin
                    if (sram_rd_valid) begin
                        cur_word    <= sram_rd_data;
                        spi_tx_byte <= sram_rd_data[7:0]; // Little-endian LSB first (WAV order!)
                        spi_start   <= 1'b1;
                        st          <= ST_WR_LO;
                    end
                end

                ST_WR_LO: begin
                    if (spi_done) begin
                        spi_tx_byte <= cur_word[15:8];    // MSB second
                        spi_start   <= 1'b1;
                        st          <= ST_WR_HI;
                    end
                end

                ST_WR_HI: begin
                    if (spi_done) begin
                        sram_rd_idx <= sram_rd_idx + 18'd1;
                        if (word_in_sec == 8'd255) begin
                            spi_tx_byte <= 8'hFF; // Dummy CRC byte 0
                            spi_start   <= 1'b1;
                            st          <= ST_WR_CRC0;
                        end else begin
                            word_in_sec <= word_in_sec + 8'd1;
                            sram_rd_req <= 1'b1;
                            st          <= ST_SRAM_WAIT;
                        end
                    end
                end

                ST_WR_CRC0: begin
                    if (spi_done) begin
                        spi_tx_byte <= 8'hFF; // Dummy CRC byte 1
                        spi_start   <= 1'b1;
                        st          <= ST_WR_CRC1;
                    end
                end

                ST_WR_CRC1: begin
                    if (spi_done) begin
                        spi_tx_byte <= 8'hFF; // Clock out data response token
                        spi_start   <= 1'b1;
                        st          <= ST_WR_RESP;
                    end
                end

                ST_WR_RESP: begin
                    if (spi_done) begin
                        if ((spi_rx_byte & 8'h1F) != 8'h05) begin
                            st <= ST_FAIL;
                        end else begin
                            retry_cnt <= 16'd0;
                            st        <= ST_WR_BUSY;
                        end
                    end
                end

                ST_WR_BUSY: begin
                    if (spi_done) begin
                        if (spi_rx_byte != 8'h00) begin
                            st <= ST_NEXT_SEC;
                        end else if (retry_cnt >= 16'd50000) begin
                            st <= ST_FAIL;
                        end
                    end else if (!spi_busy && !spi_start) begin
                        spi_tx_byte <= 8'hFF;
                        spi_start   <= 1'b1;
                        retry_cnt   <= retry_cnt + 16'd1;
                    end
                end

                ST_NEXT_SEC: begin
                    if (sec_cnt >= NUM_SECTORS - 1) begin
                        sd_d3     <= 1'b1;
                        dump_done <= 1'b1;
                        dump_busy <= 1'b0;
                        st        <= ST_IDLE;
                    end else begin
                        sec_cnt    <= sec_cnt + 10'd1;
                        phase      <= 3'd4;
                        cmd_buf[0] <= 8'h58; // CMD24 next LBA
                        cmd_buf[1] <= (START_SECTOR + {22'd0, sec_cnt} + 32'd1) >> 24;
                        cmd_buf[2] <= (START_SECTOR + {22'd0, sec_cnt} + 32'd1) >> 16;
                        cmd_buf[3] <= (START_SECTOR + {22'd0, sec_cnt} + 32'd1) >> 8;
                        cmd_buf[4] <= (START_SECTOR + {22'd0, sec_cnt} + 32'd1);
                        cmd_buf[5] <= 8'hFF;
                        cmd_idx    <= 3'd0;
                        st         <= ST_SEND_CMD;
                    end
                end

                ST_FAIL: begin
                    sd_d3     <= 1'b1;
                    sd_err    <= 1'b1;
                    dump_busy <= 1'b0;
                    st        <= ST_IDLE;
                end

                default: st <= ST_IDLE;
            endcase
        end
    end
endmodule
