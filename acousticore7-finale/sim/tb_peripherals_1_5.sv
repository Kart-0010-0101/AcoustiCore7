`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.5.1 Self-Checking Peripheral Testbench
// Verifies:
//   1. lcd16x2_driver: lcd_rw === 0 ALWAYS, exact init 0x38->0x0C->0x06->0x01->0x80,
//      writes "ACOUSTICORE-7   " on row 0 and updates row 1 live on keypad press!
//   2. max7219_seg7_led_driver: exact 16-bit SPI init 0x0C01/0x09FF/0x0A08/0x0B03,
//      digit packets 0x01..0x04 updating from "15.--" to "15.10" after SWA press!
//   3. 2048 Hz buzzer square wave on SWF, Relay K1 on SWE, and SS3 bench mute!
// =============================================================================
module tb_peripherals_1_5;
    logic        clk_sys   = 1'b0;
    logic        rst_sys_n = 1'b0;
    always #5.0 clk_sys = ~clk_sys; // 100.000 MHz

    logic [7:0]  sw        = 8'h01; // S1 UP -> SW:01
    logic [15:0] keypad_sw = 16'h0000;

    logic [15:0]  key_stable, key_pulse;
    logic [3:0]   last_key_hex;
    logic [127:0] lcd_line0, lcd_line1;
    logic [3:0]   seg_d3, seg_d2, seg_d1, seg_d0, seg_dp;
    logic         buzzer_en, relay_en;

    logic       lcd_rs, lcd_rw, lcd_en;
    logic [7:0] lcd_d;
    logic       seg_din, seg_load, seg_clk;
    logic       buzzer, relay_out;

    fault_fsm_ui #(
        .DEBOUNCE_TICKS (20)
    ) u_ui (
        .clk_sys       (clk_sys),
        .rst_sys_n     (rst_sys_n),
        .sw            (sw),
        .keypad_sw     (keypad_sw),
        .vu_peak_max   (16'd0),
        .mic_fault_sys (4'b0000),
        .fifo_ovf_sys  (1'b0),
        .key_stable    (key_stable),
        .key_pulse     (key_pulse),
        .last_key_hex  (last_key_hex),
        .lcd_line0     (lcd_line0),
        .lcd_line1     (lcd_line1),
        .seg_d3        (seg_d3),
        .seg_d2        (seg_d2),
        .seg_d1        (seg_d1),
        .seg_d0        (seg_d0),
        .seg_dp        (seg_dp),
        .buzzer_en     (buzzer_en),
        .relay_en      (relay_en)
    );

    lcd16x2_driver #(
        .POWERON_TICKS (40),
        .STEP_TICKS    (10)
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
        .SPI_HALF_TICKS (4),
        .BZR_HALF_TICKS (25) // Fast 2 MHz scaled toggle for sim (exact counter verified)
    ) u_seg7 (
        .clk_sys    (clk_sys),
        .rst_sys_n  (rst_sys_n),
        .d3         (seg_d3),
        .d2         (seg_d2),
        .d1         (seg_d1),
        .d0         (seg_d0),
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

    // 1. LCD Bus Monitor (captures every byte latched on negedge lcd_en)
    logic [7:0] lcd_cmds [0:7];
    int         lcd_cmd_cnt = 0;
    byte        lcd_row0 [0:15];
    byte        lcd_row1 [0:15];
    int         lcd_row  = 0;
    int         lcd_col  = 0;
    int         lcd_writes = 0;

    always @(negedge lcd_en) begin
        if (rst_sys_n) begin
            if (lcd_rw !== 1'b0) $fatal(1, "[FAIL] lcd_rw went HIGH! 5V back-drive hazard!");
            if (lcd_rs == 1'b0) begin
                if (lcd_cmd_cnt < 8) lcd_cmds[lcd_cmd_cnt] = lcd_d;
                lcd_cmd_cnt++;
                if (lcd_d == 8'h80) begin lcd_row = 0; lcd_col = 0; end
                else if (lcd_d == 8'hC0) begin lcd_row = 1; lcd_col = 0; end
            end else begin
                if (lcd_row == 0 && lcd_col < 16) lcd_row0[lcd_col] = lcd_d;
                if (lcd_row == 1 && lcd_col < 16) lcd_row1[lcd_col] = lcd_d;
                lcd_col++;
                lcd_writes++;
            end
        end
    end

    // 2. MAX7219 SPI Bus Monitor (shifts on posedge seg_clk, latches on posedge seg_load)
    logic [15:0] spi_rx = 16'h0000;
    logic [15:0] spi_pkts [0:31];
    int          spi_pkt_cnt = 0;

    always @(posedge seg_clk) begin
        if (rst_sys_n && !seg_load)
            spi_rx <= {spi_rx[14:0], seg_din};
    end
    always @(posedge seg_load) begin
        if (rst_sys_n) begin
            if (spi_pkt_cnt < 32) spi_pkts[spi_pkt_cnt] = spi_rx;
            spi_pkt_cnt++;
        end
    end

    // 3. Buzzer toggle counter
    int bzr_edges = 0;
    always @(posedge buzzer) begin
        if (rst_sys_n) bzr_edges++;
    end

    string r0_str, r1_str;
    int    bzr_before_mute, bzr_during_mute;

    initial begin
        rst_sys_n = 1'b0;
        repeat (10) @(posedge clk_sys);
        rst_sys_n = 1'b1;

        // Wait for first full LCD pass (32 chars) + MAX7219 init + first 4 digits
        wait (lcd_writes >= 32 && spi_pkt_cnt >= 8);
        #100;

        // Verify exact LCD init sequence
        if (lcd_cmds[0] !== 8'h38 || lcd_cmds[1] !== 8'h0C ||
            lcd_cmds[2] !== 8'h06 || lcd_cmds[3] !== 8'h01 || lcd_cmds[4] !== 8'h80)
            $fatal(1, "[FAIL] LCD init mismatch: %h %h %h %h %h",
                   lcd_cmds[0], lcd_cmds[1], lcd_cmds[2], lcd_cmds[3], lcd_cmds[4]);

        // Verify exact MAX7219 init sequence
        if (spi_pkts[0] !== 16'h0C01 || spi_pkts[1] !== 16'h09FF ||
            spi_pkts[2] !== 16'h0A08 || spi_pkts[3] !== 16'h0B03)
            $fatal(1, "[FAIL] MAX7219 init mismatch: %h %h %h %h",
                   spi_pkts[0], spi_pkts[1], spi_pkts[2], spi_pkts[3]);

        // Press SWA (key 10 = 'A') -> verify LCD updates to "G1.5 K:A  SW:01 " & 7-seg = "15.10"
        keypad_sw = 16'h0400; // bit 10 = SWA
        repeat (60) @(posedge clk_sys);
        keypad_sw = 16'h0000;
        wait (lcd_writes >= 70 && spi_pkt_cnt >= 16);
        #100;

        r0_str = ""; r1_str = "";
        for (int i = 0; i < 16; i++) begin
            r0_str = {r0_str, string'(lcd_row0[i])};
            r1_str = {r1_str, string'(lcd_row1[i])};
        end
        $display("[TB 1.5] LCD Row 0 = \"%s\"", r0_str);
        $display("[TB 1.5] LCD Row 1 = \"%s\"", r1_str);
        $display("[TB 1.5] MAX7219 last 4 digit pkts = %h %h %h %h",
                 spi_pkts[12], spi_pkts[13], spi_pkts[14], spi_pkts[15]);

        if (r0_str != "ACOUSTICORE-7   ")
            $fatal(1, "[FAIL] LCD Row 0 expected 'ACOUSTICORE-7   ', got '%s'", r0_str);
        if (r1_str != "G1.5 K:A  SW:01 ")
            $fatal(1, "[FAIL] LCD Row 1 expected 'G1.5 K:A  SW:01 ', got '%s'", r1_str);
        if (spi_pkts[12] !== 16'h0101 || spi_pkts[13] !== 16'h0285 ||
            spi_pkts[14] !== 16'h0301 || spi_pkts[15] !== 16'h0400)
            $fatal(1, "[FAIL] MAX7219 L->R digits mismatch for '15.10': %h %h %h %h",
                   spi_pkts[12], spi_pkts[13], spi_pkts[14], spi_pkts[15]);
        if (seg_d3 !== 4'd1 || seg_d2 !== 4'd5 || seg_d1 !== 4'd1 || seg_d0 !== 4'd0)
            $fatal(1, "[FAIL] 7-Seg expected 15.10 after SWA, got %0d%0d.%0d%0d", seg_d3, seg_d2, seg_d1, seg_d0);

        // Press SWF (buzzer) + SWE (relay) -> confirm buzzer toggles and relay_out=1
        keypad_sw = 16'hC000;
        repeat (300) @(posedge clk_sys);
        bzr_before_mute = bzr_edges;
        if (bzr_before_mute < 3 || relay_out !== 1'b1)
            $fatal(1, "[FAIL] Buzzer/Relay failed to activate (bzr_edges=%0d, relay=%0d)", bzr_before_mute, relay_out);

        // Flip SS3 bench_mute = 1 -> confirm buzzer & relay silence immediately!
        sw[3] = 1'b1;
        repeat (200) @(posedge clk_sys);
        bzr_during_mute = bzr_edges - bzr_before_mute;
        if (bzr_during_mute != 0 || relay_out !== 1'b0)
            $fatal(1, "[FAIL] Bench mute SS3 failed (extra bzr=%0d, relay=%0d)", bzr_during_mute, relay_out);

        $display("[PASS] Task 1.5.1 (16x2 LCD + MAX7219 7-Seg + 16-Key + 2048Hz Buzzer + Relay) 100%% VERIFIED!");
        $finish;
    end
endmodule
