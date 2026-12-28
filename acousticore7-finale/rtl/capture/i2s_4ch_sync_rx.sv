`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.2.1: 4-Channel Lockstep INMP441 I2S Receiver
// Clock Domain: clk_aud = 12.288000 MHz (0.000% exact)
//   - i2s_sck = clk_aud / 4   = 3.072 MHz (64 BCLKs per stereo frame)
//   - i2s_ws  = clk_aud / 256 = 48.000 kHz (0 = Left M0/M2, 1 = Right M1/M3)
// Exact INMP441 Philips I2S Timing:
//   - WS transitions on SCK falling edge (bclk 0 -> WS=0, bclk 32 -> WS=1).
//   - Explicit 1-BCLK MSB delay: bclk 0 & 32 are dummy delay slots.
//   - 24-bit signed MSB-first sampled on SCK rising edge at:
//       Left  (M0 on sd0, M2 on sd1): bclk 1..24
//       Right (M1 on sd0, M3 on sd1): bclk 33..56
//   - Converts 24-bit signed -> Q1.15 with round-half-up + symmetric saturation.
//   - Flags mic_fault[3:0] if any channel is stuck at 0x000000 / 0xFFFFFF / rails.
// =============================================================================
module i2s_4ch_sync_rx #(
    parameter int unsigned STUCK_THRESH_FRAMES = 4096, // ~85 ms @ 48 kHz (override small in sim)
    parameter int unsigned GAIN_SHIFT          = 0     // Optional digital pre-gain (0..4 bits)
)(
    input  logic        clk_aud,
    input  logic        rst_aud_n,

    // Physical J16 PMOD I2S pins (4 external GPIOs total: P3, N4, P4, P5)
    output logic        i2s_sck,     // P3 (3.072 MHz)
    output logic        i2s_ws,      // N4 (48.000 kHz)
    input  logic        i2s_sd0,     // P4 (M0 Left + M1 Right, 100k pull-down)
    input  logic        i2s_sd1,     // P5 (M2 Left + M3 Right, 100k pull-down)

    // Decoded 4-channel Q1.15 frame outputs (clk_aud domain)
    output logic signed [15:0] ch0,  // M0: 0.00 cm (sd0, Left)
    output logic signed [15:0] ch1,  // M1: 3.33 cm (sd0, Right)
    output logic signed [15:0] ch2,  // M2: 6.67 cm (sd1, Left)
    output logic signed [15:0] ch3,  // M3: 10.00 cm (sd1, Right)
    output logic               frame_valid, // 1-cycle pulse at 48 kHz
    output logic        [3:0]  mic_fault    // Bit i=1 if mic i is stuck/disconnected
);
    // -------------------------------------------------------------------------
    // 2-FF input synchronizers on external PMOD SD0/SD1 (safe vs board skew)
    // At 12.288 MHz (81.4 ns), 2-FF adds 162.8 ns = 0.5 BCLK; INMP441 drives SD
    // on SCK falling edge and holds for 325.5 ns, so sampling on SCK rising edge
    // (phase == 2'b10) lands cleanly in the middle of the valid data eye!
    // Wait: let's sample synchronized SD at phase == 2'b11 (right after SCK rises
    // + 2-FF latency) -> let's trace exact cycle alignment!
    //   phase 0 (bclk N):   SCK drives 0, WS updates (INMP441 outputs bit N shortly after)
    //   phase 1 (bclk N):   SCK stays 0  (sd_sync0 captures bit N)
    //   phase 2 (bclk N):   SCK drives 1 (sd_sync1 has stable bit N!)
    //   phase 3 (bclk N):   SCK stays 1  (we sample sd_sync1 cleanly here -> 0 bit slip!)
    // -------------------------------------------------------------------------
    (* ASYNC_REG = "TRUE" *) logic sd0_s0, sd0_s1;
    (* ASYNC_REG = "TRUE" *) logic sd1_s0, sd1_s1;

    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin
            sd0_s0 <= 1'b0; sd0_s1 <= 1'b0;
            sd1_s0 <= 1'b0; sd1_s1 <= 1'b0;
        end else begin
            sd0_s0 <= i2s_sd0; sd0_s1 <= sd0_s0;
            sd1_s0 <= i2s_sd1; sd1_s1 <= sd1_s0;
        end
    end

    // -------------------------------------------------------------------------
    // 8-bit master frame counter: [7:2] = bclk_idx (0..63), [1:0] = sub-phase (0..3)
    // -------------------------------------------------------------------------
    logic [7:0] bit_phase;
    wire  [5:0] bclk_idx = bit_phase[7:2];
    wire  [1:0] sub_ph   = bit_phase[1:0];

    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) bit_phase <= 8'd0;
        else            bit_phase <= bit_phase + 8'd1;
    end

    // Registered clean I2S outputs (glitch-free on PMOD pins)
    // bclk_idx 0..31 -> WS=0 (Left), bclk_idx 32..63 -> WS=1 (Right)
    // sub_ph   0..1  -> SCK=0,       sub_ph   2..3   -> SCK=1
    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin
            i2s_sck <= 1'b0;
            i2s_ws  <= 1'b0;
        end else begin
            i2s_sck <= sub_ph[1];
            i2s_ws  <= bclk_idx[5];
        end
    end

    // -------------------------------------------------------------------------
    // Helper: Convert 24-bit signed two's-complement -> Q1.15 with rounding & saturation
    // -------------------------------------------------------------------------
    function automatic logic signed [15:0] round_sat_24_to_16(input logic signed [23:0] s24);
        logic signed [27:0] shifted;
        logic signed [27:0] rounded;
        logic signed [19:0] trunc20;
        begin
            shifted = $signed({{4{s24[23]}}, s24}) <<< GAIN_SHIFT;
            // Round half toward +inf (+128 before >> 8)
            rounded = shifted + 28'sd128;
            trunc20 = rounded[27:8];
            if (trunc20 > 20'sd32767)       round_sat_24_to_16 = 16'sh7FFF;
            else if (trunc20 < -20'sd32768) round_sat_24_to_16 = 16'sh8000;
            else                            round_sat_24_to_16 = trunc20[15:0];
        end
    endfunction

    // -------------------------------------------------------------------------
    // 24-bit Shift Registers (Left: bclk 1..24, Right: bclk 33..56)
    // Sample at sub_ph == 2'd3 (accounts for 1-clk output reg + 2-FF input sync!)
    // Exact pipeline math:
    //   bit_phase = {N, 0}: i2s_sck reg -> 0 on next edge (bit_phase = {N, 1})
    //   INMP441 sees SCK fall at {N, 1} and drives bit N on SD.
    //   sd_s0 captures bit N at {N, 2}; sd_s1 holds bit N at {N, 3}!
    //   Wait: if INMP441 has tDD ~ 30 ns after SCK fall, {N, 1} + 30 ns is BEFORE
    //   edge {N, 2} (81.4 ns later!), so sd_s0 latches bit N at {N, 2}, sd_s1
    //   latches bit N at {N, 3}, and we sample sd_s1 on edge {N+1, 0}!
    //   Let's sample at sub_ph == 2'd0 of bclk_idx N+1 (i.e. 2..25 and 34..57) so
    //   full 2-FF sync + 30 ns INMP441 tDD is 100% deterministic with >50 ns margin!
    // -------------------------------------------------------------------------
    logic [23:0] shift_l0, shift_l2;
    logic [23:0] shift_r1, shift_r3;
    logic [23:0] raw24 [0:3];
    logic [15:0] stuck_cnt [0:3];

    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin
            shift_l0    <= 24'd0;
            shift_l2    <= 24'd0;
            shift_r1    <= 24'd0;
            shift_r3    <= 24'd0;
            ch0         <= 16'sd0;
            ch1         <= 16'sd0;
            ch2         <= 16'sd0;
            ch3         <= 16'sd0;
            frame_valid <= 1'b0;
            mic_fault   <= 4'b0000;
            for (int i = 0; i < 4; i++) begin
                raw24[i]     <= 24'd0;
                stuck_cnt[i] <= 16'd0;
            end
        end else begin
            frame_valid <= 1'b0;

            // Sample 2-FF synchronized SD0/SD1 at sub_ph == 0 for bclk_idx 2..25 (Left bits 23..0)
            // and bclk_idx 34..57 (Right bits 23..0) -> exact 1-BCLK MSB delay after WS edge!
            if (sub_ph == 2'd0) begin
                if (bclk_idx >= 6'd2 && bclk_idx <= 6'd25) begin
                    shift_l0 <= {shift_l0[22:0], sd0_s1};
                    shift_l2 <= {shift_l2[22:0], sd1_s1};
                end else if (bclk_idx >= 6'd34 && bclk_idx <= 6'd57) begin
                    shift_r1 <= {shift_r1[22:0], sd0_s1};
                    shift_r3 <= {shift_r3[22:0], sd1_s1};
                end
            end

            // Commit all 4 channels simultaneously in lockstep right after Right LSB latches!
            if (bclk_idx == 6'd58 && sub_ph == 2'd0) begin
                raw24[0] <= shift_l0;
                raw24[1] <= shift_r1;
                raw24[2] <= shift_l2;
                raw24[3] <= shift_r3;

                ch0 <= round_sat_24_to_16($signed(shift_l0));
                ch1 <= round_sat_24_to_16($signed(shift_r1));
                ch2 <= round_sat_24_to_16($signed(shift_l2));
                ch3 <= round_sat_24_to_16($signed(shift_r3));
                frame_valid <= 1'b1;

                // Per-channel stuck/disconnected fault detection
                for (int i = 0; i < 4; i++) begin
                    logic [23:0] cur_s;
                    case (i)
                        0: cur_s = shift_l0;
                        1: cur_s = shift_r1;
                        2: cur_s = shift_l2;
                        default: cur_s = shift_r3;
                    endcase

                    if (cur_s == 24'h000000 || cur_s == 24'hFFFFFF ||
                        cur_s == 24'h7FFFFF || cur_s == 24'h800000) begin
                        if (stuck_cnt[i] < STUCK_THRESH_FRAMES[15:0])
                            stuck_cnt[i] <= stuck_cnt[i] + 16'd1;
                        if (stuck_cnt[i] + 16'd1 >= STUCK_THRESH_FRAMES[15:0])
                            mic_fault[i] <= 1'b1;
                    end else begin
                        stuck_cnt[i] <= 16'd0;
                        mic_fault[i] <= 1'b0;
                    end
                end
            end
        end
    end
endmodule
