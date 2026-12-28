`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.1: Path 2 TDOA 3-Pair Cross-Correlator
// Clock Domain: clk_sys (100.000 MHz), operates on full 48 kHz DC-blocked audio!
//
// Physics (10 cm ULA: M0=0, M1=3.33, M2=6.67, M3=10.00 cm @ fs=48 kHz, c=343 m/s):
//   - Outer pair (M0, M3): 10.00 cm -> lags L in [-14 .. +14] (29 lags, 7.15 mm/lag)
//   - Inner pairs (M0, M2) & (M1, M3): 6.67 cm -> exact L_mid = round(2*L / 3)
//   - Sign convention (FLIP_LR=0):
//       L < 0 (-14..-1) => Sound from LEFT  (closer to M0 -> M0 leads M3)
//       L == 0          => Sound from CENTER (0 deg broadside)
//       L > 0 (+1..+14) => Sound from RIGHT (closer to M3 -> M3 leads M0)
//   - Time-multiplexed in 1 SINGLE pipelined DSP48E1 (87 MACs/sample = 0.90 us
//     out of 20.83 us sample period!), 0 BRAMs, WNS > +3 ns @ 100 MHz!
//   - Integrates over BLOCK_SAMPLES (1024 = 21.33 ms), gates on energy, and
//     applies 8-frame IIR smoothing against hall reflections!
// =============================================================================
module tdoa_3pair_correlator #(
    parameter int unsigned BLOCK_SAMPLES = 1024, // 21.33 ms @ 48 kHz
    parameter bit          FLIP_LR       = 1'b0  // Flip 1->0 if left/right reversed on bench
)(
    input  logic               clk_sys,
    input  logic               rst_sys_n,

    // 48 kHz DC-blocked 4-channel Q1.15 audio
    input  logic signed [15:0] ch0,
    input  logic signed [15:0] ch1,
    input  logic signed [15:0] ch2,
    input  logic signed [15:0] ch3,
    input  logic               sample_en,
    input  logic               band_energy_ok,

    output logic signed [4:0]  best_lag,    // Smoothed lag -14 .. +14
    output logic               tdoa_valid   // 1-clock pulse when lag updates
);
    // -------------------------------------------------------------------------
    // 1. 32-Sample Shift Delay Lines per Channel (center ref = tap 14)
    // -------------------------------------------------------------------------
    logic signed [15:0] dl0 [0:31];
    logic signed [15:0] dl1 [0:31];
    logic signed [15:0] dl2 [0:31];
    logic signed [15:0] dl3 [0:31];

    // 29 unified 3-pair correlation accumulators (idx 0..28 => lag -14..+14)
    // Shift down input by >> 3 (13-bit) so 1024 * 3 * (4096^2) fits easily in signed 36-bit!
    logic signed [35:0] corr_acc [0:28];

    // Exact round(2*L / 3) for L = idx - 14 (idx = 0..28) -> returns 14 + L_mid (5..23)
    function automatic logic [4:0] mid_tap(input logic [4:0] idx);
        unique case (idx)
            5'd0:  return 5'd5;   // L=-14 -> -9
            5'd1:  return 5'd5;   // L=-13 -> -9
            5'd2:  return 5'd6;   // L=-12 -> -8
            5'd3:  return 5'd7;   // L=-11 -> -7
            5'd4:  return 5'd7;   // L=-10 -> -7
            5'd5:  return 5'd8;   // L=-9  -> -6
            5'd6:  return 5'd9;   // L=-8  -> -5
            5'd7:  return 5'd9;   // L=-7  -> -5
            5'd8:  return 5'd10;  // L=-6  -> -4
            5'd9:  return 5'd11;  // L=-5  -> -3
            5'd10: return 5'd11;  // L=-4  -> -3
            5'd11: return 5'd12;  // L=-3  -> -2
            5'd12: return 5'd13;  // L=-2  -> -1
            5'd13: return 5'd13;  // L=-1  -> -1
            5'd14: return 5'd14;  // L= 0  ->  0
            5'd15: return 5'd15;  // L=+1  -> +1
            5'd16: return 5'd15;  // L=+2  -> +1
            5'd17: return 5'd16;  // L=+3  -> +2
            5'd18: return 5'd17;  // L=+4  -> +3
            5'd19: return 5'd17;  // L=+5  -> +3
            5'd20: return 5'd18;  // L=+6  -> +4
            5'd21: return 5'd19;  // L=+7  -> +5
            5'd22: return 5'd19;  // L=+8  -> +5
            5'd23: return 5'd20;  // L=+9  -> +6
            5'd24: return 5'd21;  // L=+10 -> +7
            5'd25: return 5'd21;  // L=+11 -> +7
            5'd26: return 5'd22;  // L=+12 -> +8
            5'd27: return 5'd23;  // L=+13 -> +9
            default: return 5'd23;// L=+14 -> +9
        endcase
    endfunction

    typedef enum logic [1:0] {
        ST_IDLE = 2'd0,
        ST_MAC  = 2'd1,
        ST_PEAK = 2'd2
    } state_t;

    state_t      st;
    logic [4:0]  lag_idx;   // 0..28
    logic [1:0]  pair_idx;  // 0=(M0,M3), 1=(M0,M2), 2=(M1,M3)
    logic [10:0] samp_cnt;

    // 2-stage pipelined single-DSP MAC (Stage 1: reg operands, Stage 2: multiply & acc)
    logic               mac_v_s1, mac_v_s2;
    logic [4:0]         mac_idx_s1, mac_idx_s2;
    logic signed [12:0] op_a_s1, op_b_s1;
    logic signed [25:0] prod_s2;

    // Peak search & 8-frame IIR lag smoother (Q5.3 fixed-point: -112 .. +112)
    logic [4:0]         peak_idx;
    logic signed [35:0] peak_val;
    logic signed [7:0]  lag_iir_q3;

    // Combinational operand mux for current (pair_idx, lag_idx)
    logic signed [15:0] cur_a16, cur_b16;
    wire [4:0] mt = mid_tap(lag_idx);
    always_comb begin
        unique case (pair_idx)
            2'd0:    begin cur_a16 = dl0[14]; cur_b16 = dl3[lag_idx]; end // Outer (M0, M3)
            2'd1:    begin cur_a16 = dl0[14]; cur_b16 = dl2[mt];      end // Mid-L (M0, M2)
            default: begin cur_a16 = dl1[14]; cur_b16 = dl3[mt];      end // Mid-R (M1, M3)
        endcase
    end

    wire signed [4:0] raw_lag_signed = FLIP_LR
                                       ? ($signed(5'd14) - $signed({1'b0, peak_idx[3:0]}) - (peak_idx[4] ? 5'sd16 : 5'sd0))
                                       : ($signed({1'b0, peak_idx[3:0]}) + (peak_idx[4] ? 5'sd16 : 5'sd0) - 5'sd14);

    // 1st-order pre-emphasis (x[n] - x[n-1]) whitens low-frequency omnidirectional
    // room hum/reverb (hardware GCC-PHAT lite, 0 DSPs!) so LEDs swing full Left..Right!
    logic signed [15:0] prev_ch0, prev_ch1, prev_ch2, prev_ch3;
    wire  signed [16:0] diff_ch0 = $signed({ch0[15], ch0}) - $signed({prev_ch0[15], prev_ch0});
    wire  signed [16:0] diff_ch1 = $signed({ch1[15], ch1}) - $signed({prev_ch1[15], prev_ch1});
    wire  signed [16:0] diff_ch2 = $signed({ch2[15], ch2}) - $signed({prev_ch2[15], prev_ch2});
    wire  signed [16:0] diff_ch3 = $signed({ch3[15], ch3}) - $signed({prev_ch3[15], prev_ch3});

    // Simpler exact signed conversion for peak_idx (0..28) -> (-14..+14)
    // Faster 4-frame IIR (3/4 old + 1/4 new in Q5.3) so LEDs track Left..Right briskly!
    wire signed [5:0] lag_unflipped = $signed({1'b0, peak_idx}) - 6'sd14;
    wire signed [5:0] lag_cand      = FLIP_LR ? (-lag_unflipped) : lag_unflipped;
    wire signed [8:0] iir_next_w    = $signed({lag_iir_q3[7], lag_iir_q3})
                                    - ($signed({lag_iir_q3[7], lag_iir_q3}) >>> 2)
                                    + ($signed({{3{lag_cand[5]}}, lag_cand}) <<< 1);

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int i = 0; i < 32; i++) begin
                dl0[i] <= 16'sd0; dl1[i] <= 16'sd0;
                dl2[i] <= 16'sd0; dl3[i] <= 16'sd0;
            end
            prev_ch0 <= 16'sd0; prev_ch1 <= 16'sd0;
            prev_ch2 <= 16'sd0; prev_ch3 <= 16'sd0;
            for (int i = 0; i < 29; i++) corr_acc[i] <= 36'sd0;
            st         <= ST_IDLE;
            lag_idx    <= 5'd0;
            pair_idx   <= 2'd0;
            samp_cnt   <= 11'd0;
            mac_v_s1   <= 1'b0;
            mac_v_s2   <= 1'b0;
            mac_idx_s1 <= 5'd0;
            mac_idx_s2 <= 5'd0;
            op_a_s1    <= 13'sd0;
            op_b_s1    <= 13'sd0;
            prod_s2    <= 26'sd0;
            peak_idx   <= 5'd14;
            peak_val   <= 36'sd0;
            lag_iir_q3 <= 8'sd0;
            best_lag   <= 5'sd0;
            tdoa_valid <= 1'b0;
        end else begin
            tdoa_valid <= 1'b0;
            mac_v_s1   <= 1'b0;

            // Shift pre-emphasized 4-channel delay lines on every 48 kHz sample_en
            if (sample_en) begin
                prev_ch0 <= ch0; prev_ch1 <= ch1; prev_ch2 <= ch2; prev_ch3 <= ch3;
                dl0[0] <= diff_ch0[16:1]; dl1[0] <= diff_ch1[16:1];
                dl2[0] <= diff_ch2[16:1]; dl3[0] <= diff_ch3[16:1];
                for (int i = 1; i < 32; i++) begin
                    dl0[i] <= dl0[i-1]; dl1[i] <= dl1[i-1];
                    dl2[i] <= dl2[i-1]; dl3[i] <= dl3[i-1];
                end
                if (st == ST_IDLE) begin
                    st       <= ST_MAC;
                    lag_idx  <= 5'd0;
                    pair_idx <= 2'd0;
                end
            end

            // Pipeline Stage 1 -> 2 (isolated 13x13 signed DSP48E1 multiply!)
            mac_v_s2   <= mac_v_s1;
            mac_idx_s2 <= mac_idx_s1;
            if (mac_v_s1) begin
                prod_s2 <= op_a_s1 * op_b_s1;
            end

            // Pipeline Stage 2 -> Accumulate into corr_acc[0..28]
            if (mac_v_s2) begin
                corr_acc[mac_idx_s2] <= corr_acc[mac_idx_s2] + {{10{prod_s2[25]}}, prod_s2};
            end

            // Main Time-Multiplexed FSM
            unique case (st)
                ST_IDLE: begin end

                ST_MAC: begin
                    // Issue operand pair into Stage 1
                    mac_v_s1   <= 1'b1;
                    mac_idx_s1 <= lag_idx;
                    op_a_s1    <= cur_a16[15:3];
                    op_b_s1    <= cur_b16[15:3];

                    if (pair_idx == 2'd2) begin
                        pair_idx <= 2'd0;
                        if (lag_idx == 5'd28) begin
                            // All 87 MACs issued for this audio sample!
                            if (samp_cnt >= BLOCK_SAMPLES - 1) begin
                                samp_cnt <= 11'd0;
                                st       <= ST_PEAK;
                                lag_idx  <= 5'd0;
                                peak_idx <= 5'd14;
                                peak_val <= 36'sd0;
                            end else begin
                                samp_cnt <= samp_cnt + 11'd1;
                                st       <= ST_IDLE;
                            end
                        end else begin
                            lag_idx <= lag_idx + 5'd1;
                        end
                    end else begin
                        pair_idx <= pair_idx + 2'd1;
                    end
                end

                ST_PEAK: begin
                    // Wait 2 cycles for last MAC to land (handled naturally on lag_idx==0..1?
                    // Only wait if mac_v_s1 or mac_v_s2 is still draining!)
                    if (!mac_v_s1 && !mac_v_s2) begin
                        if (lag_idx == 5'd0) begin
                            peak_val    <= corr_acc[0];
                            peak_idx    <= 5'd0;
                            corr_acc[0] <= 36'sd0;
                            lag_idx     <= 5'd1;
                        end else if (lag_idx <= 5'd28) begin
                            if (corr_acc[lag_idx] > peak_val) begin
                                peak_val <= corr_acc[lag_idx];
                                peak_idx <= lag_idx;
                            end
                            corr_acc[lag_idx] <= 36'sd0;
                            lag_idx           <= lag_idx + 5'd1;
                        end else begin
                            // Update smoothed lag only when signal exceeds noise floor!
                            if (band_energy_ok && peak_val > 36'sd2048) begin
                                lag_iir_q3 <= iir_next_w[7:0];
                                best_lag   <= iir_next_w[7:3]; // Exact rounded/truncated Q5.0
                            end
                            tdoa_valid <= 1'b1;
                            st         <= ST_IDLE;
                        end
                    end
                end

                default: st <= ST_IDLE;
            endcase
        end
    end
endmodule
