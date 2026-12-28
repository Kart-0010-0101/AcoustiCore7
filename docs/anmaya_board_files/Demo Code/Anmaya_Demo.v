`timescale 1ns / 1ps

// =========================================================================
// STEPPER MOTOR SUBMODULE  (formerly step.v)
// Dual-coil full-step drive, self-contained sequencer.
// STEP_TICKS = 120 000  →  one step every 5 ms  →  ~50 RPM at 24 MHz
// =========================================================================
module stepper #(
    parameter STEP_TICKS = 12_000_000
)(
    input  wire clk,        // 24 MHz  (pin D13)
    output reg  SIG1,       // Orange  → SM1  (E12)
    output reg  SIG2,       // Pink    → SM2  (E13)
    output reg  SIG3,       // Yellow  → SM3  (E11)
    output reg  SIG4        // Blue    → SM4  (D11)
);

    // ------------------------------------------------------------------
    //  Power-on reset: hold outputs low for 1024 clock cycles
    // ------------------------------------------------------------------
    reg [9:0] por = 10'h3FF;
    always @(posedge clk)
        if (por != 0) por <= por - 1;

    wire rst = (por != 0);

    // ------------------------------------------------------------------
    //  Counters
    // ------------------------------------------------------------------
    reg [23:0] tick = 0;
    reg  [1:0] step = 0;

    // ------------------------------------------------------------------
    //  Sequencer  -  dual-coil full-step pattern
    //    step 0 : 1100  Orange + Pink
    //    step 1 : 0110  Pink   + Yellow
    //    step 2 : 0011  Yellow + Blue
    //    step 3 : 1001  Blue   + Orange
    // ------------------------------------------------------------------
    always @(posedge clk) begin
        if (rst) begin
            tick <= 0;
            step <= 0;
            {SIG1, SIG2, SIG3, SIG4} <= 4'b0000;
        end else begin
            case (step)
                2'd0: {SIG1,SIG2,SIG3,SIG4} <= 4'b1100;
                2'd1: {SIG1,SIG2,SIG3,SIG4} <= 4'b0110;
                2'd2: {SIG1,SIG2,SIG3,SIG4} <= 4'b0011;
                2'd3: {SIG1,SIG2,SIG3,SIG4} <= 4'b1001;
            endcase

            if (tick >= STEP_TICKS - 1) begin
                tick <= 0;
                step <= step + 1;   // 2-bit: auto-wraps 3→0
            end else begin
                tick <= tick + 1;
            end
        end
    end

endmodule


// =========================================================================
// BUZZER CLOCK-DIVIDER SUBMODULE  (unchanged from original)
// Generates a ~2048 Hz square wave from the 24 MHz system clock.
// =========================================================================
module clock_divider_2048Hz (
    input  wire clk_in,     // 24 MHz input clock
    input  wire reset,      // Active-high asynchronous reset
    output reg  clk_out     // ~2048 Hz output clock
);
    reg [12:0] counter;

    always @(posedge clk_in or posedge reset) begin
        if (reset) begin
            counter <= 13'd0;
            clk_out <= 1'b0;
        end else begin
            if (counter == 13'd5858) begin
                counter <= 13'd0;
                clk_out <= ~clk_out;
            end else begin
                counter <= counter + 1'b1;
            end
        end
    end
endmodule


// =========================================================================
// TOP-LEVEL MODULE  -  master_board
// Integrates: 16-bit OR gate/LEDs, PMOD, DC motor, relay, buzzer (2048 Hz),
//             stepper motor (full-step sequencer), DAC sine wave, ADC reader,
//             MAX7219 7-segment display, and 16×2 LCD.
// =========================================================================
module master_board(
    input wire clk_24mhz,

    // Pushbuttons, Slide Switches & LEDs
    input  wire [15:0] keypad_sw,  // 16 pushbuttons SW0-SW9,SWA-SWF
    input  wire [7:0]  slide_sw,   // 8 slide switches SS0-SS7
    output wire [7:0]  led,        // 8 LEDs LED1-LED8

    // PMOD (16 pins)
    output wire [15:0] pmod,

    // DC Motor, Relay, Buzzer
    output wire dc_in1,
    output wire dc_in2,
    output reg  relay_out,
    output wire buzzer,

    // Stepper Motor  (driven by stepper submodule)
    output wire step1, step2, step3, step4,

    // DAC & ADC
    output wire dac_clk, dac_mode,
    output reg [13:0] dac_data,
    output reg adc_cs, adc_sck, adc_mosi,
    input  wire adc_miso,

    // 7-Segment (MAX7219)
    output reg seg_cs, seg_clk, seg_din,

    // LCD (16×2 Character, 8-bit mode)
    output reg  lcd_rs, lcd_en,
    output wire lcd_rw,
    output reg  [7:0] lcd_d
);

    // =====================================================================
    // SECTION 1: 16-BIT AND GATE  →  LEDs
    // =====================================================================
    // Only 8 physical LEDs and 8 slide switches exist, so the AND-demo
    // uses the first 8 of the 16 pushbuttons (SW0-SW7) paired with SS0-SS7.
    assign led = keypad_sw[7:0] & slide_sw;

    // =====================================================================
    // SECTION 2: DIRECT / STATIC ASSIGNMENTS
    // =====================================================================
    assign pmod    = 16'hFFFF;  // All PMOD pins HIGH
    assign dc_in1  = 1'b1;      // DC Motor forward
    assign dc_in2  = 1'b0;
    assign dac_clk = clk_24mhz; // DAC clock = system clock
    assign dac_mode = 1'b0;     // DAC unsigned binary mode
    assign lcd_rw  = 1'b0;      // LCD write-only

    // =====================================================================
    // SECTION 3: TIMERS & CLOCK DIVIDERS
    // =====================================================================

    // 1 Hz toggle  (relay, buzzer gate)
    reg [26:0] timer_1hz  = 0;
    reg        toggle_1hz = 0;

    // ~48 Hz count tick for the 7-segment counter speed
    reg [19:0] timer_count = 0;
    reg        count_tick  = 0;

    always @(posedge clk_24mhz) begin
        // 1 Hz
        if (timer_1hz < 23_999_999) timer_1hz <= timer_1hz + 1;
        else begin timer_1hz <= 0; toggle_1hz <= ~toggle_1hz; end

        // Count tick
        if (timer_count < 500_000) timer_count <= timer_count + 1;
        else begin timer_count <= 0; count_tick <= ~count_tick; end
    end

    always @(*) relay_out = toggle_1hz;

    // =====================================================================
    // SECTION 4: STEPPER MOTOR  -  proper full-step sequencer
    // =====================================================================
    // The original master_board tied all four step outputs to toggle_1hz
    // (all four pins toggling in unison - not a valid stepper sequence).
    // We now instantiate the dedicated stepper submodule which produces
    // the correct dual-coil full-step pattern (1100 → 0110 → 0011 → 1001).
    // Pin assignments remain identical to both original constraint files:
    //   SIG1/step1 → E12,  SIG2/step2 → E13,
    //   SIG3/step3 → E11,  SIG4/step4 → D11
    stepper #(
        .STEP_TICKS(12_000_000)    // 5 ms per step → ~50 RPM
    ) u_stepper (
        .clk  (clk_24mhz),
        .SIG1 (step1),
        .SIG2 (step2),
        .SIG3 (step3),
        .SIG4 (step4)
    );

    // =====================================================================
    // SECTION 5: BUZZER  -  2048 Hz tone, gated by 1 Hz toggle
    // =====================================================================
    wire buzzer_tone;

    clock_divider_2048Hz buzzer_gen (
        .clk_in (clk_24mhz),
        .reset  (1'b0),
        .clk_out(buzzer_tone)
    );

    // Gate the 2048 Hz tone with the 1 Hz toggle → rhythmic beep
    assign buzzer = toggle_1hz ? buzzer_tone : 1'b0;

    // =====================================================================
    // SECTION 6: DAC  -  1 kHz sine wave (32-point LUT)
    // =====================================================================
    reg [4:0] dac_idx   = 0;
    reg [9:0] dac_timer = 0;

    always @(posedge clk_24mhz) begin
        if (dac_timer < 749) dac_timer <= dac_timer + 1;
        else begin dac_timer <= 0; dac_idx <= dac_idx + 1; end
    end

    always @(*) begin
        case (dac_idx)
             0: dac_data = 14'd8192;   1: dac_data = 14'd9790;
             2: dac_data = 14'd11321;  3: dac_data = 14'd12743;
             4: dac_data = 14'd13984;  5: dac_data = 14'd14999;
             6: dac_data = 14'd15753;  7: dac_data = 14'd16226;
             8: dac_data = 14'd16383;  9: dac_data = 14'd16226;
            10: dac_data = 14'd15753; 11: dac_data = 14'd14999;
            12: dac_data = 14'd13984; 13: dac_data = 14'd12743;
            14: dac_data = 14'd11321; 15: dac_data = 14'd9790;
            16: dac_data = 14'd8192;  17: dac_data = 14'd6594;
            18: dac_data = 14'd5063;  19: dac_data = 14'd3641;
            20: dac_data = 14'd2400;  21: dac_data = 14'd1385;
            22: dac_data = 14'd631;   23: dac_data = 14'd158;
            24: dac_data = 14'd0;     25: dac_data = 14'd158;
            26: dac_data = 14'd631;   27: dac_data = 14'd1385;
            28: dac_data = 14'd2400;  29: dac_data = 14'd3641;
            30: dac_data = 14'd5063;  31: dac_data = 14'd6594;
            default: dac_data = 14'd8192;
        endcase
    end

    // =====================================================================
    // SECTION 7: 7-SEGMENT DISPLAY  -  MAX7219, counts 0000-9999
    // =====================================================================
    reg [13:0] count_9999 = 0;
    reg  [3:0] d0 = 0, d1 = 0, d2 = 0, d3 = 0;

    always @(posedge count_tick) begin
        if (count_9999 >= 9999) begin
            count_9999 <= 0; d0<=0; d1<=0; d2<=0; d3<=0;
        end else begin
            count_9999 <= count_9999 + 1;
            if (d0 == 9) begin d0 <= 0;
                if (d1 == 9) begin d1 <= 0;
                    if (d2 == 9) begin d2 <= 0; d3 <= d3 + 1; end
                    else d2 <= d2 + 1;
                end else d1 <= d1 + 1;
            end else d0 <= d0 + 1;
        end
    end

    // 1 MHz tick for safe SPI communication with MAX7219
    reg [4:0] seg_tick_div = 0;
    wire      seg_tick     = (seg_tick_div == 23);

    always @(posedge clk_24mhz) begin
        if (seg_tick) seg_tick_div <= 0;
        else          seg_tick_div <= seg_tick_div + 1;
    end

    reg [5:0] seg_state = 0;
    reg [15:0] seg_shift = 0;
    reg  [2:0] curr_dig  = 0;

    always @(posedge clk_24mhz) begin
        if (seg_tick) begin
            if (seg_state == 0) begin
                seg_cs  <= 0; seg_clk <= 0;
                case (curr_dig)
                    0: seg_shift <= 16'h0C01; // Normal operation
                    1: seg_shift <= 16'h09FF; // Code-B decode all digits
                    2: seg_shift <= 16'h0A08; // Intensity mid
                    3: seg_shift <= 16'h0B03; // Scan limit = 4 digits
                    4: seg_shift <= {8'h01, 1'b1, 3'b000, d0};
                    5: seg_shift <= {8'h02, 1'b1, 3'b000, d1};
                    6: seg_shift <= {8'h03, 1'b1, 3'b000, d2};
                    7: seg_shift <= {8'h04, 1'b1, 3'b000, d3};
                endcase
                seg_state <= 1;
            end
            else if (seg_state <= 32) begin
                if (seg_state[0] == 1) begin
                    seg_din <= seg_shift[15]; seg_clk <= 0;
                end else begin
                    seg_clk   <= 1;
                    seg_shift <= {seg_shift[14:0], 1'b0};
                end
                seg_state <= seg_state + 1;
            end
            else begin
                seg_cs  <= 1; seg_clk <= 0;
                curr_dig  <= (curr_dig < 7) ? curr_dig + 1 : 3'd4;
                seg_state <= 0;
            end
        end
    end

    // =====================================================================
    // SECTION 8: LCD DISPLAY  -  16×2 character, 8-bit mode
    //            Line 1: "HELLO ANMAYA"   Line 2: "TECHNOLOGIES!"
    // =====================================================================
    reg [23:0] lcd_delay = 0;
    reg  [6:0] lcd_state = 0;

    always @(posedge clk_24mhz) begin
        lcd_delay <= lcd_delay + 1;
        if (lcd_delay == 24'd2_500_000) begin   // ~100 ms at 24 MHz
            lcd_delay <= 0;
            case (lcd_state)
                // --- Initialisation ---
                0:  begin lcd_rs<=0; lcd_d<=8'h38; lcd_en<=1; lcd_state<= 1; end
                1:  begin lcd_en<=0;                           lcd_state<= 2; end
                2:  begin lcd_rs<=0; lcd_d<=8'h0C; lcd_en<=1; lcd_state<= 3; end
                3:  begin lcd_en<=0;                           lcd_state<= 4; end
                4:  begin lcd_rs<=0; lcd_d<=8'h06; lcd_en<=1; lcd_state<= 5; end
                5:  begin lcd_en<=0;                           lcd_state<= 6; end
                6:  begin lcd_rs<=0; lcd_d<=8'h01; lcd_en<=1; lcd_state<= 7; end
                7:  begin lcd_en<=0;                           lcd_state<= 8; end
                8:  begin lcd_rs<=0; lcd_d<=8'h80; lcd_en<=1; lcd_state<= 9; end
                9:  begin lcd_en<=0;                           lcd_state<=10; end
                // --- Line 1: "HELLO ANMAYA" ---
                10: begin lcd_rs<=1; lcd_d<="H"; lcd_en<=1; lcd_state<=11; end
                11: begin lcd_en<=0;               lcd_state<=12; end
                12: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; lcd_state<=13; end
                13: begin lcd_en<=0;               lcd_state<=14; end
                14: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; lcd_state<=15; end
                15: begin lcd_en<=0;               lcd_state<=16; end
                16: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; lcd_state<=17; end
                17: begin lcd_en<=0;               lcd_state<=18; end
                18: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; lcd_state<=19; end
                19: begin lcd_en<=0;               lcd_state<=20; end
                20: begin lcd_rs<=1; lcd_d<=" "; lcd_en<=1; lcd_state<=21; end
                21: begin lcd_en<=0;               lcd_state<=22; end
                22: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; lcd_state<=23; end
                23: begin lcd_en<=0;               lcd_state<=24; end
                24: begin lcd_rs<=1; lcd_d<="N"; lcd_en<=1; lcd_state<=25; end
                25: begin lcd_en<=0;               lcd_state<=26; end
                26: begin lcd_rs<=1; lcd_d<="M"; lcd_en<=1; lcd_state<=27; end
                27: begin lcd_en<=0;               lcd_state<=28; end
                28: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; lcd_state<=29; end
                29: begin lcd_en<=0;               lcd_state<=30; end
                30: begin lcd_rs<=1; lcd_d<="Y"; lcd_en<=1; lcd_state<=31; end
                31: begin lcd_en<=0;               lcd_state<=32; end
                32: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; lcd_state<=33; end
                33: begin lcd_en<=0;               lcd_state<=34; end
                // --- Move to Line 2 ---
                34: begin lcd_rs<=0; lcd_d<=8'hC0; lcd_en<=1; lcd_state<=35; end
                35: begin lcd_en<=0;                            lcd_state<=36; end
                // --- Line 2: "TECHNOLOGIES!" ---
                36: begin lcd_rs<=1; lcd_d<="T"; lcd_en<=1; lcd_state<=37; end
                37: begin lcd_en<=0;               lcd_state<=38; end
                38: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; lcd_state<=39; end
                39: begin lcd_en<=0;               lcd_state<=40; end
                40: begin lcd_rs<=1; lcd_d<="C"; lcd_en<=1; lcd_state<=41; end
                41: begin lcd_en<=0;               lcd_state<=42; end
                42: begin lcd_rs<=1; lcd_d<="H"; lcd_en<=1; lcd_state<=43; end
                43: begin lcd_en<=0;               lcd_state<=44; end
                44: begin lcd_rs<=1; lcd_d<="N"; lcd_en<=1; lcd_state<=45; end
                45: begin lcd_en<=0;               lcd_state<=46; end
                46: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; lcd_state<=47; end
                47: begin lcd_en<=0;               lcd_state<=48; end
                48: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; lcd_state<=49; end
                49: begin lcd_en<=0;               lcd_state<=50; end
                50: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; lcd_state<=51; end
                51: begin lcd_en<=0;               lcd_state<=52; end
                52: begin lcd_rs<=1; lcd_d<="G"; lcd_en<=1; lcd_state<=53; end
                53: begin lcd_en<=0;               lcd_state<=54; end
                54: begin lcd_rs<=1; lcd_d<="I"; lcd_en<=1; lcd_state<=55; end
                55: begin lcd_en<=0;               lcd_state<=56; end
                56: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; lcd_state<=57; end
                57: begin lcd_en<=0;               lcd_state<=58; end
                58: begin lcd_rs<=1; lcd_d<="S"; lcd_en<=1; lcd_state<=59; end
                59: begin lcd_en<=0;               lcd_state<=60; end
                60: begin lcd_rs<=1; lcd_d<="!"; lcd_en<=1; lcd_state<=61; end
                61: begin lcd_en<=0;               lcd_state<=61; end  // Hold forever
                default: lcd_state <= 61;
            endcase
        end
    end

    // =====================================================================
    // SECTION 9: ADC BACKGROUND READER  (SPI, 1 MHz tick)
    // =====================================================================
    reg [4:0] adc_tick_div = 0;
    wire      adc_tick     = (adc_tick_div == 23);

    always @(posedge clk_24mhz) begin
        if (adc_tick) adc_tick_div <= 0;
        else          adc_tick_div <= adc_tick_div + 1;
    end

    reg  [5:0] adc_state = 0;
    reg [11:0] adc_dummy = 0;
    reg [15:0] adc_delay = 0;

    always @(posedge clk_24mhz) begin
        if (adc_tick) begin
            if (adc_state == 0) begin
                adc_cs <= 1; adc_sck <= 0; adc_mosi <= 0;
                if (adc_delay < 1000) adc_delay <= adc_delay + 1;
                else begin adc_delay <= 0; adc_state <= 1; end
            end
            else if (adc_state <= 34) begin
                adc_cs <= 0;
                if (adc_state[0] == 1) begin
                    adc_sck <= 0;
                    if      (adc_state == 1) adc_mosi <= 1'b1;
                    else if (adc_state == 3) adc_mosi <= 1'b1;
                    else if (adc_state == 5) adc_mosi <= 1'b0;
                    else if (adc_state == 7) adc_mosi <= 1'b1;
                    else                     adc_mosi <= 1'b0;
                end else begin
                    adc_sck <= 1;
                    if (adc_state >= 12 && adc_state <= 34)
                        adc_dummy <= {adc_dummy[10:0], adc_miso};
                end
                adc_state <= adc_state + 1;
            end
            else begin adc_cs <= 1; adc_sck <= 0; adc_state <= 0; end
        end
    end

endmodule