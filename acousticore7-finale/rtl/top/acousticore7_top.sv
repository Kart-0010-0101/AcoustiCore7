`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Top-Level Module (Stage 1.2.3: Dual-MMCM + 4-Ch I2S + CDC + Live VU)
// Hardware Proof on Anmaya Compact Board (XC7A15T-FTG256-1, pin-compatible w/ 35T):
//   - SS0 = 1         : Direct switch passthrough (LED1..8 = SS0..7)
//   - SS0 = 0, SS1 = 0: Live 8-LED Peak VU Meter of all 4 INMP441 mics (clap -> LEDs jump!)
//   - SS0 = 0, SS1 = 1, SS2 = 0: Per-mic 2-LED indicator (LED1-2=M0, 3-4=M1, 5-6=M2, 7-8=M3)
//   - SS0 = 0, SS1 = 1, SS2 = 1: Status debug (LED1=locked, LED2=1Hz sys, LED3=1Hz aud,
//                                LED4=fifo_ovf, LED5..8 = mic_fault[3:0]!)
// =============================================================================
module acousticore7_top #(
    parameter int unsigned SYS_HALF_SEC_TICKS  = 50_000_000, // 0.5 s @ 100.000 MHz
    parameter int unsigned AUD_HALF_SEC_TICKS  =  6_144_000, // 0.5 s @  12.288 MHz
    parameter int unsigned STUCK_THRESH_FRAMES =       4096, // ~85 ms @ 48 kHz
    parameter int unsigned VU_DECAY_SHIFT      =         12  // Peak hold decay (~40 ms)
)(
    input  logic       clk_24mhz,
    input  logic [7:0] slide_sw,
    output logic [7:0] led,

    // J16 PMOD 4x INMP441 I2S Array (4 FPGA GPIOs: P3, N4, P4, P5)
    output logic       i2s_sck,
    output logic       i2s_ws,
    input  logic       i2s_sd0,
    input  logic       i2s_sd1,

    // Mandatory Day-1 hardware safety pins
    output logic       lcd_rw,
    output logic       sram_ce_n,
    output logic       sram_oe_n,
    output logic       sram_we_n,
    output logic       sram_ub_n,
    output logic       sram_lb_n,
    output logic       adc_cs,
    output logic       esp_cs,
    output logic       buzzer,
    output logic       relay_out
);
    // -------------------------------------------------------------------------
    // Mandatory Day-1 Safety Ties
    // -------------------------------------------------------------------------
    assign lcd_rw    = 1'b0;
    assign sram_ce_n = 1'b1;
    assign sram_oe_n = 1'b1;
    assign sram_we_n = 1'b1;
    assign sram_ub_n = 1'b0;
    assign sram_lb_n = 1'b0;
    assign adc_cs    = 1'b1;
    assign esp_cs    = 1'b1;
    assign buzzer    = 1'b0;
    assign relay_out = 1'b0;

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
        .rd_en         (~cdc_empty), // Pull immediately @ 100 MHz (2083 clks/sample)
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
    // 4. Live 4-Channel Peak-Hold VU Meter (clk_sys = 100 MHz)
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

    // 3-stage pipelined peak-hold (keeps 100 MHz timing > +5 ns WNS)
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

            // Stage 1: absolute values
            if (cdc_valid) begin
                abs_ch[0] <= abs16(sys_ch0);
                abs_ch[1] <= abs16(sys_ch1);
                abs_ch[2] <= abs16(sys_ch2);
                abs_ch[3] <= abs16(sys_ch3);
            end

            // Stage 2: per-channel peaks + pairwise max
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

            // Stage 3: overall 4-channel max peak
            if (max_valid) begin
                logic [15:0] amax;
                amax = (max_01 > max_23) ? max_01 : max_23;
                if (amax > peak_max) peak_max <= amax;
            end else if (&vu_decay_cnt) begin
                peak_max <= peak_max - (peak_max >> 4) - (|peak_max ? 16'd1 : 16'd0);
            end
        end
    end

    // Log-spaced 8-LED VU bar (sensitive down to quiet speech/motor hum!)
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

    // Per-channel 2-LED live activity check (proves ALL 4 mics hear a clap!)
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
    // 5. Dual-Domain 1 Hz Heartbeats (proves both MMCMs live)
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
    // 6. Onboard LED Mode Mux
    // -------------------------------------------------------------------------
    always_comb begin
        if (slide_sw[0]) begin
            led = slide_sw;
        end else if (!slide_sw[1]) begin
            led = vu_bar;
        end else if (!slide_sw[2]) begin
            led = per_mic_leds;
        end else begin
            led = {mic_fault_sys, fifo_ovf_sys, hb_aud, hb_sys, mmcm_locked};
        end
    end
endmodule
