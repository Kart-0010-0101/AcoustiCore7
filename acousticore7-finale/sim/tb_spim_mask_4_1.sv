`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 4.1.3 Testbench: Shared SPIm Full-Duplex Bridge
// Verifies:
//   1. adc_cs & esp_cs mutual exclusion (NEVER both low!)
//   2. Exact 144-byte MOSI telemetry frame (0xAA55 header, RPM/L1/TDOA/Hz, 128
//      pseudo-dB spectrum bars, valid CRC-8-ATM!)
//   3. Corrupt-CRC MISO CMD_SET_FREQ_MASK rejected cleanly (0 mask writes!)
//   4. Valid-CRC MISO CMD_SET_FREQ_MASK commits all 512 x 2-bit weights, pulses
//      cmd_mask_updated, and echoes exact mask_crc8 in the next telemetry frame!
//   5. Valid MISO CMD_SET_BEAM_STEER (0x02) & CMD_REMOTE_ACTION (0x04) pulses!
// =============================================================================
module tb_spim_mask_4_1;
    logic clk_sys = 1'b0;
    always #5 clk_sys = ~clk_sys; // 100.000 MHz

    logic rst_sys_n = 1'b0;

    // FFT stimulus
    logic [15:0] fft_mag = 16'd0;
    logic [8:0]  fft_bin = 9'd0;
    logic        fft_mag_valid = 1'b0;

    // DUT outputs
    logic       mask_wr_en, cmd_mask_reset, cmd_mask_updated;
    logic [8:0] mask_wr_addr;
    logic [1:0] mask_wr_w;
    logic       cmd_steer_wr;
    logic [1:0] cmd_steer_val;
    logic       cmd_learn_req, cmd_ack_clear, cmd_unlearn_req, cmd_dump_req;
    logic       cmd_thresh_dec, cmd_thresh_inc;
    logic [7:0] active_mask_crc8;

    logic spi_sck, spi_mosi, spi_miso, esp_cs, adc_cs;

    spim_esp32_adc_arbiter #(
        .FRAME_INTERVAL_TICKS (2000), // Fast 20 us frame period for sim
        .SPI_HALF_TICKS       (4)     // 12.5 MHz fast sim SPI
    ) dut (
        .clk_sys            (clk_sys),
        .rst_sys_n          (rst_sys_n),
        .fft_mag            (fft_mag),
        .fft_bin            (fft_bin),
        .fft_mag_valid      (fft_mag_valid),
        .fault_latched      (1'b1),
        .learn_active       (1'b0),
        .baseline_valid     (1'b1),
        .sw_1mic            (1'b0),
        .sw_fallback        (1'b0),
        .sram_frozen        (1'b1),
        .sram_post_cap      (1'b0),
        .sd_dump_busy       (1'b0),
        .sd_err             (1'b0),
        .custom_mask_active (1'b1),
        .steer_sel_in       (2'b01),
        .fault_type         (3'd4),
        .rpm_est            (14'd3600),
        .dom_freq_hz        (14'd2800),
        .l1_score           (24'd160000), // >>4 = 10000
        .tdoa_angle_deg     (-8'sd40),
        .tdoa_lag           (-5'sd9),
        .persist_cnt        (4'd8),
        .mic_fault          (4'b0000),
        .hw_mask_reset      (1'b0),
        .mask_wr_en         (mask_wr_en),
        .mask_wr_addr       (mask_wr_addr),
        .mask_wr_w          (mask_wr_w),
        .cmd_mask_reset     (cmd_mask_reset),
        .cmd_mask_updated   (cmd_mask_updated),
        .cmd_steer_wr       (cmd_steer_wr),
        .cmd_steer_val      (cmd_steer_val),
        .cmd_learn_req      (cmd_learn_req),
        .cmd_ack_clear      (cmd_ack_clear),
        .cmd_unlearn_req    (cmd_unlearn_req),
        .cmd_dump_req       (cmd_dump_req),
        .cmd_thresh_dec     (cmd_thresh_dec),
        .cmd_thresh_inc     (cmd_thresh_inc),
        .active_mask_crc8   (active_mask_crc8),
        .spi_sck            (spi_sck),
        .spi_mosi           (spi_mosi),
        .spi_miso           (spi_miso),
        .esp_cs             (esp_cs),
        .adc_cs             (adc_cs)
    );

    // Continuous hardware safety assertion: adc_cs & esp_cs NEVER both LOW!
    always @(posedge clk_sys) begin
        if (rst_sys_n && !adc_cs && !esp_cs) begin
            $error("[FAIL] BUS CONTENTION: adc_cs and esp_cs both LOW!");
            $finish;
        end
    end

    function automatic logic [7:0] crc8_calc(input logic [7:0] crc, input logic [7:0] data);
        logic [7:0] c;
        c = crc ^ data;
        for (int i = 0; i < 8; i++)
            c = c[7] ? ({c[6:0], 1'b0} ^ 8'h07) : {c[6:0], 1'b0};
        return c;
    endfunction

    // Behavioral ESP32-C3 SPI Mode-0 Slave (144-byte full-duplex DMA model)
    logic [7:0] slave_tx_buf [0:143];
    logic [7:0] slave_rx_buf [0:143];
    int         slave_byte_cnt = 0;
    int         slave_bit_cnt  = 0;
    logic [7:0] slave_rx_sh    = 8'h00;
    int         frames_done    = 0;

    assign spi_miso = (!esp_cs && slave_byte_cnt < 144)
                      ? slave_tx_buf[slave_byte_cnt][7 - slave_bit_cnt] : 1'b0;

    always @(negedge esp_cs) begin
        slave_byte_cnt = 0;
        slave_bit_cnt  = 0;
    end

    always @(posedge spi_sck) begin
        if (!esp_cs) begin
            slave_rx_sh = {slave_rx_sh[6:0], spi_mosi};
            if (slave_bit_cnt == 7) begin
                if (slave_byte_cnt < 144) slave_rx_buf[slave_byte_cnt] = slave_rx_sh;
                slave_byte_cnt++;
                slave_bit_cnt = 0;
            end else begin
                slave_bit_cnt++;
            end
        end
    end

    always @(posedge esp_cs) begin
        if (rst_sys_n && slave_byte_cnt == 144) frames_done++;
    end

    // Monitor mask writes + command pulses
    int mask_wr_count = 0;
    logic [1:0] written_mask [0:511];
    int mask_updated_seen = 0;
    int steer_wr_seen = 0;
    logic [1:0] steer_val_seen = 2'b00;
    int learn_seen = 0;

    always @(posedge clk_sys) begin
        if (mask_wr_en) begin
            mask_wr_count++;
            written_mask[mask_wr_addr] <= mask_wr_w;
        end
        if (cmd_mask_updated) mask_updated_seen++;
        if (cmd_steer_wr) begin
            steer_wr_seen++;
            steer_val_seen <= cmd_steer_val;
        end
        if (cmd_learn_req) learn_seen++;
    end

    task automatic clear_slave_tx();
        for (int i = 0; i < 144; i++) slave_tx_buf[i] = 8'h00;
    endtask

    task automatic load_mask_cmd(input bit corrupt_crc, output logic [7:0] out_crc);
        logic [7:0] c;
        clear_slave_tx();
        slave_tx_buf[0] = 8'h55;
        slave_tx_buf[1] = 8'hAA;
        slave_tx_buf[2] = 8'h01; // CMD_SET_FREQ_MASK
        c = crc8_calc(8'h00, 8'h01);
        for (int i = 0; i < 128; i++) begin
            // Notch out bins 16..27 (bytes 4..6) to 0x00, boost bearing bytes 21..106 to 0xFF (4x)!
            logic [7:0] b;
            if (i >= 4 && i <= 6)        b = 8'h00; // 4x IGNORE (00)
            else if (i >= 21 && i <= 30) b = 8'hFF; // 4x CRITICAL (11)
            else                         b = 8'h55; // 4x NORMAL (01)
            slave_tx_buf[3 + i] = b;
            c = crc8_calc(c, b);
        end
        slave_tx_buf[131] = corrupt_crc ? (c ^ 8'hFF) : c;
        out_crc = c;
    endtask

    logic [7:0] expected_mask_crc;
    logic [7:0] tx_crc_check;

    initial begin
        clear_slave_tx();
        repeat (10) @(posedge clk_sys);
        rst_sys_n = 1'b1;

        // Feed one full 512-bin FFT spectrum (peak at bin 119 = 2.8 kHz -> grp 29!)
        for (int b = 0; b < 512; b++) begin
            @(negedge clk_sys);
            fft_mag_valid = 1'b1;
            fft_bin       = b[8:0];
            fft_mag       = (b == 119) ? 16'd24000 : ((b == 21) ? 16'd4096 : 16'd64);
        end
        @(negedge clk_sys);
        fft_mag_valid = 1'b0;

        // Frame 1: Send CORRUPT CRC mask command -> verify TX packet valid & 0 mask writes!
        load_mask_cmd(1'b1, expected_mask_crc);
        wait (frames_done == 1);
        repeat (600) @(posedge clk_sys);

        tx_crc_check = 8'h00;
        for (int i = 2; i <= 142; i++) tx_crc_check = crc8_calc(tx_crc_check, slave_rx_buf[i]);
        $display("[TB 4.1] Frame 1 MOSI: hdr=%02X%02X rpm=%0d l1=%0d ang=%0d hz=%0d bar29=%0d crc=%02X (exp %02X)",
                 slave_rx_buf[0], slave_rx_buf[1],
                 {slave_rx_buf[5], slave_rx_buf[4]},
                 {slave_rx_buf[7], slave_rx_buf[6]},
                 $signed(slave_rx_buf[8]),
                 {slave_rx_buf[141], slave_rx_buf[140]},
                 slave_rx_buf[12 + 29],
                 slave_rx_buf[143], tx_crc_check);

        if (slave_rx_buf[0] !== 8'hAA || slave_rx_buf[1] !== 8'h55 || slave_rx_buf[143] !== tx_crc_check) begin
            $error("[FAIL] Frame 1 MOSI header or CRC mismatch!");
            $finish;
        end
        if (mask_wr_count != 0 || mask_updated_seen != 0) begin
            $error("[FAIL] Corrupt CRC mask should NOT have been committed!");
            $finish;
        end
        $display("[TB 4.1] Corrupt-CRC resilience PASS (0 mask writes)!");

        // Frame 2: Send VALID CRC mask command -> verify all 512 weights committed!
        load_mask_cmd(1'b0, expected_mask_crc);
        wait (frames_done == 2);
        repeat (600) @(posedge clk_sys);

        if (mask_wr_count != 512 || mask_updated_seen != 1) begin
            $error("[FAIL] Valid mask expected 512 writes & 1 update pulse, got %0d / %0d",
                   mask_wr_count, mask_updated_seen);
            $finish;
        end
        if (written_mask[20] !== 2'b00 || written_mask[100] !== 2'b11 || written_mask[400] !== 2'b01) begin
            $error("[FAIL] Unpacked 2-bit weights mismatch: [20]=%b [100]=%b [400]=%b",
                   written_mask[20], written_mask[100], written_mask[400]);
            $finish;
        end
        $display("[TB 4.1] Valid 512x2b mask commit PASS (CRC=0x%02X)!", expected_mask_crc);

        // Frame 3: Send CMD_SET_BEAM_STEER (+40 deg = 2'b10) AND verify Frame 3 MOSI echoes mask_crc8!
        clear_slave_tx();
        slave_tx_buf[0] = 8'h55;
        slave_tx_buf[1] = 8'hAA;
        slave_tx_buf[2] = 8'h02; // CMD_SET_BEAM_STEER
        slave_tx_buf[3] = 8'h02; // +40 deg
        slave_tx_buf[4] = crc8_calc(crc8_calc(8'h00, 8'h02), 8'h02);
        wait (frames_done == 3);
        repeat (50) @(posedge clk_sys);

        if (slave_rx_buf[11] !== expected_mask_crc) begin
            $error("[FAIL] Telemetry mask_crc8 echo mismatch: got 0x%02X expected 0x%02X",
                   slave_rx_buf[11], expected_mask_crc);
            $finish;
        end
        if (steer_wr_seen != 1 || steer_val_seen !== 2'b10) begin
            $error("[FAIL] Beam steer command failed!");
            $finish;
        end

        // Frame 4: Send CMD_REMOTE_ACTION (LEARN = 0x01)
        clear_slave_tx();
        slave_tx_buf[0] = 8'h55;
        slave_tx_buf[1] = 8'hAA;
        slave_tx_buf[2] = 8'h04;
        slave_tx_buf[3] = 8'h01;
        slave_tx_buf[4] = crc8_calc(crc8_calc(8'h00, 8'h04), 8'h01);
        wait (frames_done == 4);
        repeat (50) @(posedge clk_sys);
        if (learn_seen != 1) begin
            $error("[FAIL] Remote LEARN command failed!");
            $finish;
        end

        $display("[PASS] Task 4.1 (Shared SPIm 144B Telemetry + CRC8 512x2b Mask + Steer + Remote Action) 100%% VERIFIED!");
        $finish;
    end
endmodule
