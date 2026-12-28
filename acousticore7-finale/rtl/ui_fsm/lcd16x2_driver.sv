`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.5.1: 16x2 Character LCD Driver (DS1WC1602A)
// Clock Domain: clk_sys (100.000 MHz), 8-bit Write-Only Mode (lcd_rw = 0 ALWAYS!).
// Matches verified Anmaya lcd16x2.v init sequence (0x38->0x0C->0x06->0x01)
// and continuously refreshes 2x16 ASCII lines without flicker (no clear in loop).
// =============================================================================
module lcd16x2_driver #(
    parameter int unsigned POWERON_TICKS = 5_000_000, // 50 ms @ 100 MHz (HD44780 power-on)
    parameter int unsigned STEP_TICKS    =    50_000, // 0.5 ms per EN half-phase (~30 Hz refresh!)
    parameter int unsigned CLEAR_TICKS   =   300_000  // 3.0 ms after one-time 0x01 clear cmd (> 1.52 ms)
)(
    input  logic         clk_sys,
    input  logic         rst_sys_n,
    input  logic [127:0] line0, // 16 ASCII bytes, MSB = col 0 ("ACOUSTICORE-7   ")
    input  logic [127:0] line1, // 16 ASCII bytes, MSB = col 0

    output logic         lcd_rs,
    output logic         lcd_rw,
    output logic         lcd_en,
    output logic [7:0]   lcd_d
);
    // CRITICAL HARDWARE SAFETY: permanently write-only so 5V LCD never drives 3.3V FPGA!
    assign lcd_rw = 1'b0;

    // Step index:
    //   0..3   : Init commands (0x38, 0x0C, 0x06, 0x01)
    //   4      : Set DDRAM row 0 (0x80)
    //   5..20  : Row 0 chars [0..15]
    //   21     : Set DDRAM row 1 (0xC0)
    //   22..37 : Row 1 chars [0..15] -> wraps back to 4!
    logic [22:0] wait_cnt;
    logic        boot_done;
    logic [5:0]  step_idx;
    logic        en_phase; // 0 = setup data & EN=1, 1 = drop EN=0 & advance step

    // Combinational lookup of current byte & RS
    logic       cur_rs;
    logic [7:0] cur_byte;
    logic [3:0] col0_idx, col1_idx;
    always_comb begin
        cur_rs   = 1'b0;
        cur_byte = 8'h20;
        col0_idx = step_idx[3:0] - 4'd5;
        col1_idx = step_idx - 6'd22;
        if (step_idx == 6'd0)      begin cur_rs = 1'b0; cur_byte = 8'h38; end // 8-bit, 2-line, 5x8
        else if (step_idx == 6'd1) begin cur_rs = 1'b0; cur_byte = 8'h0C; end // Display ON, cursor OFF
        else if (step_idx == 6'd2) begin cur_rs = 1'b0; cur_byte = 8'h06; end // Entry mode inc
        else if (step_idx == 6'd3) begin cur_rs = 1'b0; cur_byte = 8'h01; end // Clear display
        else if (step_idx == 6'd4) begin cur_rs = 1'b0; cur_byte = 8'h80; end // Row 0 col 0
        else if (step_idx <= 6'd20) begin
            cur_rs   = 1'b1;
            cur_byte = line0[(4'd15 - col0_idx) * 8 +: 8];
        end
        else if (step_idx == 6'd21) begin cur_rs = 1'b0; cur_byte = 8'hC0; end // Row 1 col 0
        else begin
            cur_rs   = 1'b1;
            cur_byte = line1[(4'd15 - col1_idx) * 8 +: 8];
        end
    end

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            wait_cnt  <= 23'd0;
            boot_done <= 1'b0;
            step_idx  <= 6'd0;
            en_phase  <= 1'b0;
            lcd_rs    <= 1'b0;
            lcd_en    <= 1'b0;
            lcd_d     <= 8'h00;
        end else if (!boot_done) begin
            if (wait_cnt >= POWERON_TICKS - 1) begin
                wait_cnt  <= 23'd0;
                boot_done <= 1'b1;
            end else begin
                wait_cnt <= wait_cnt + 23'd1;
            end
        end else begin
            if (wait_cnt >= ((step_idx == 6'd4 && !en_phase) ? (CLEAR_TICKS - 1) : (STEP_TICKS - 1))) begin
                wait_cnt <= 23'd0;
                if (!en_phase) begin
                    lcd_rs   <= cur_rs;
                    lcd_d    <= cur_byte;
                    lcd_en   <= 1'b1;
                    en_phase <= 1'b1;
                end else begin
                    lcd_en   <= 1'b0;
                    en_phase <= 1'b0;
                    if (step_idx == 6'd37)
                        step_idx <= 6'd4; // Refresh rows cleanly without blinking clear!
                    else
                        step_idx <= step_idx + 6'd1;
                end
            end else begin
                wait_cnt <= wait_cnt + 23'd1;
            end
        end
    end
endmodule
