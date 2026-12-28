`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Top-Level Module (Stage 1.5.1: Gate 1 Bring-Up Complete)
// Hardware Proof on Anmaya Compact Board (XC7A15T-FTG256-1, pin-compatible w/ 35T):
//   * Slide switches S1..S8 are inverted internally (sw = ~slide_sw) so UP = ON (1)!
//   - S1 (sw[0]) = UP (1)              : Direct switch passthrough (L1..L8 = S1..S8)
//   - S1=DOWN, S2=DOWN                 : Live 8-LED Peak VU Meter of 4x INMP441 mics
//   - S1=DOWN, S2=UP, S3=DOWN          : Per-mic 2-LED indicator (L1-2=M0 .. L7-8=M3)
//   - S1=DOWN, S2=UP, S3=UP            : Clock/status debug (L1=locked, L2=1Hz sys,
//                                        L3=1Hz aud, L4=ovf, L5..8=mic_fault[3:0])
//   - S4 (sw[3]) = UP (1)              : Bench Mute (silences buzzer & relay)
//   - 16x2 LCD                         : "ACOUSTICORE-7   " / "G1.5 K:X  SW:XX "
//   - MAX7219 4-Digit 7-Seg            : "15.--" -> updates to "15.00".."15.15" on key!
//   - Keypad [F] / [E]                 : Hold [F]=2048 Hz buzzer test, [E]=Relay K1 test
// =============================================================================
module acousticore7_top #(
    parameter int unsigned SYS_HALF_SEC_TICKS  = 50_000_000, // 0.5 s @ 100.000 MHz
    parameter int unsigned AUD_HALF_SEC_TICKS  =  6_144_000, // 0.5 s @  12.288 MHz
    parameter int unsigned STUCK_THRESH_FRAMES =       4096, // ~85 ms @ 48 kHz
    parameter int unsigned VU_DECAY_SHIFT      =         12, // Peak hold decay (~40 ms)
    parameter int unsigned LCD_POWERON_TICKS   =  5_000_000, // 50 ms @ 100 MHz
    parameter int unsigned LCD_STEP_TICKS      =    250_000, // 2.5 ms @ 100 MHz
    parameter int unsigned SEG_SPI_HALF_TICKS  =         50, // 1.000 MHz MAX7219 SPI
    parameter int unsigned BZR_HALF_TICKS      =     24_414, // 2048.0 Hz square wave
    parameter int unsigned KEY_DEBOUNCE_TICKS  =  1_000_000  // 10 ms @ 100 MHz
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

    // Mandatory Day-1 hardware safety pins + Buzzer & Relay
    output logic        sram_ce_n,
    output logic        sram_oe_n,
    output logic        sram_we_n,
    output logic        sram_ub_n,
    output logic        sram_lb_n,
    output logic        adc_cs,
    output logic        esp_cs,
    output logic        buzzer,
    output logic        relay_out
);
    // -------------------------------------------------------------------------
    // Normalize Anmaya Slide Switches: UP (toward LEDs) = 1 (ON), DOWN = 0 (OFF)
    // -------------------------------------------------------------------------
    wire [7:0] sw = ~slide_sw;

    // -------------------------------------------------------------------------
    // Mandatory Day-1 Safety Ties (Inactive peripherals parked safely)
    // -------------------------------------------------------------------------
    assign sram_ce_n = 1'b1;
    assign sram_oe_n = 1'b1;
    assign sram_we_n = 1'b1;
    assign sram_ub_n = 1'b0;
    assign sram_lb_n = 1'b0;
    assign adc_cs    = 1'b1;
    assign esp_cs    = 1'b1;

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
    // 2. 4-Channel Lockstep I2S Receiver (clk_aud = 12.288 MHz)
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

    // Sync slow status flags (mic_fault, overflow) into clk_sys for LED debug
    logic fifo_full, fifo_ovf_aud;
    (* ASYNC_REG = "TRUE" *) logic [4:0] stat_sync0, stat_sync1;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            stat_sync0 <= 5'd0;
            stat_sync1 <= 5'd0;
        end else begin
            stat_sync0 <= {mic_fault_aud, fifo_ovf_aud};
            stat_sync1 <= stat_sync0;
        end
    end
    wire [3:0] mic_fault_sys = stat_sync1[4:1];
    wire       fifo_ovf_sys  = stat_sync1[0];

    // -------------------------------------------------------------------------
    // 3. Dual-Clock Gray-Coded BRAM CDC Audio FIFO (12.288 MHz -> 100.000 MHz)
    // -------------------------------------------------------------------------
    logic [63:0] cdc_dout;
    logic        cdc_valid;
    logic        cdc_empty;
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

    wire signed [15:0] sys_ch0 = cdc_dout[15:0];
    wire signed [15:0] sys_ch1 = cdc_dout[31:16];
    wire signed [15:0] sys_ch2 = cdc_dout[47:32];
    wire signed [15:0] sys_ch3 = cdc_dout[63:48];

    // -------------------------------------------------------------------------
    // 4. Live 4-Channel Peak-Hold VU Meter (3-stage pipelined @ 100 MHz)
    // -------------------------------------------------------------------------
    function automatic logic [15:0] abs16(input logic signed [15:0] x);
        if (x == 16'sh8000) return 16'h7FFF;
        else                return x[15] ? (-x) : x;
    endfunction

    logic [15:0] abs_ch  [0:3];
    logic [15:0] max_01, max_23;
    logic        abs_valid, max_valid;
    logic [15:0] peak_ch [0:3];
    logic [15:0] peak_max;
    logic [VU_DECAY_SHIFT-1:0] vu_decay_cnt;

    wire [15:0] amax_s3 = (max_01 > max_23) ? max_01 : max_23;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int i = 0; i < 4; i++) begin
                abs_ch[i]  <= 16'd0;
                peak_ch[i] <= 16'd0;
            end
            max_01       <= 16'd0;
            max_23       <= 16'd0;
            abs_valid    <= 1'b0;
            max_valid    <= 1'b0;
            peak_max     <= 16'd0;
            vu_decay_cnt <= '0;
        end else begin
            vu_decay_cnt <= vu_decay_cnt + 1'b1;
            abs_valid    <= cdc_valid;
            max_valid    <= abs_valid;

            if (cdc_valid) begin
                abs_ch[0] <= abs16(sys_ch0);
                abs_ch[1] <= abs16(sys_ch1);
                abs_ch[2] <= abs16(sys_ch2);
                abs_ch[3] <= abs16(sys_ch3);
            end

            if (abs_valid) begin
                for (int i = 0; i < 4; i++) begin
                    if (abs_ch[i] > peak_ch[i]) peak_ch[i] <= abs_ch[i];
                end
                max_01 <= (abs_ch[0] > abs_ch[1]) ? abs_ch[0] : abs_ch[1];
                max_23 <= (abs_ch[2] > abs_ch[3]) ? abs_ch[2] : abs_ch[3];
            end else if (&vu_decay_cnt) begin
                for (int i = 0; i < 4; i++)
                    peak_ch[i] <= peak_ch[i] - (peak_ch[i] >> 4) - (|peak_ch[i] ? 16'd1 : 16'd0);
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

    logic [7:0] per_mic_leds;
    always_comb begin
        per_mic_leds[0] = (peak_ch[0] >= 16'd128);
        per_mic_leds[1] = (peak_ch[0] >= 16'd1024);
        per_mic_leds[2] = (peak_ch[1] >= 16'd128);
        per_mic_leds[3] = (peak_ch[1] >= 16'd1024);
        per_mic_leds[4] = (peak_ch[2] >= 16'd128);
        per_mic_leds[5] = (peak_ch[2] >= 16'd1024);
        per_mic_leds[6] = (peak_ch[3] >= 16'd128);
        per_mic_leds[7] = (peak_ch[3] >= 16'd1024);
    end

    // -------------------------------------------------------------------------
    // 5. Dual-Domain 1 Hz Heartbeats
    // -------------------------------------------------------------------------
    logic [25:0] cnt_sys;
    logic        hb_sys;
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            cnt_sys <= 26'd0; hb_sys <= 1'b0;
        end else if (cnt_sys == SYS_HALF_SEC_TICKS - 1) begin
            cnt_sys <= 26'd0; hb_sys <= ~hb_sys;
        end else begin
            cnt_sys <= cnt_sys + 26'd1;
        end
    end

    logic [22:0] cnt_aud;
    logic        hb_aud;
    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin
            cnt_aud <= 23'd0; hb_aud <= 1'b0;
        end else if (cnt_aud == AUD_HALF_SEC_TICKS - 1) begin
            cnt_aud <= 23'd0; hb_aud <= ~hb_aud;
        end else begin
            cnt_aud <= cnt_aud + 23'd1;
        end
    end

    // -------------------------------------------------------------------------
    // 6. Task 1.5.1 Onboard Peripherals: 16-Key UI + 16x2 LCD + MAX7219 + Buzzer/Relay
    // -------------------------------------------------------------------------
    logic [15:0]  key_stable, key_pulse;
    logic [3:0]   last_key_hex;
    logic [127:0] lcd_line0, lcd_line1;
    logic [3:0]   seg_d3, seg_d2, seg_d1, seg_d0, seg_dp;
    logic         buzzer_en, relay_en;

    fault_fsm_ui #(
        .DEBOUNCE_TICKS (KEY_DEBOUNCE_TICKS)
    ) u_ui_fsm (
        .clk_sys       (clk_sys),
        .rst_sys_n     (rst_sys_n),
        .sw            (sw),
        .keypad_sw     (keypad_sw),
        .vu_peak_max   (peak_max),
        .mic_fault_sys (mic_fault_sys),
        .fifo_ovf_sys  (fifo_ovf_sys),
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

    // -------------------------------------------------------------------------
    // 7. Onboard LED Mode Mux (using normalized UP=1 switches!)
    // -------------------------------------------------------------------------
    always_comb begin
        if (sw[0]) begin
            led = sw;
        end else if (!sw[1]) begin
            led = vu_bar;
        end else if (!sw[2]) begin
            led = per_mic_leds;
        end else begin
            led = {mic_fault_sys, fifo_ovf_sys, hb_aud, hb_sys, mmcm_locked};
        end
    end
endmodule
