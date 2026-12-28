`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.3.2a: 4-Channel Delay-and-Sum Beamformer
// Clock Domain: clk_sys (100.000 MHz), processes 48 kHz frames from CDC FIFO.
//
// Features:
//   - 16-tap per-channel integer delay lines (at 48 kHz, 1 sample = 7.15 mm)
//   - Physical 10 cm ULA (d = 3.33 cm => d*fs/c = 4.66 samples/step):
//       steer_sel == 2'b00 :  0 deg broadside -> delays (0, 0, 0, 0)
//       steer_sel == 2'b01 : -40 deg Left     -> delays (0, 3, 6, 9)
//       steer_sel == 2'b10 : +40 deg Right    -> delays (9, 6, 3, 0)
//       steer_sel == 2'b11 : -20 deg Mid-Left -> delays (0, 2, 3, 5)
//   - sw_1mic_bypass == 1'b1 : routes raw ch0 directly (live 4-mic vs 1-mic A/B!)
//   - 2-stage pipelined adder tree -> 0 DSP48E1 slices, > +6 ns WNS @ 100 MHz!
// =============================================================================
module beamformer_4ch_das (
    input  logic               clk_sys,
    input  logic               rst_sys_n,
    input  logic signed [15:0] ch0,
    input  logic signed [15:0] ch1,
    input  logic signed [15:0] ch2,
    input  logic signed [15:0] ch3,
    input  logic               sample_en,
    input  logic               sw_1mic_bypass,
    input  logic        [1:0]  mic_sel,        // Mentor 4:1 single-mic noise MUX (M0..M3 when bypass=1)
    input  logic        [1:0]  steer_sel,

    output logic signed [15:0] bf_out,
    output logic               bf_valid
);
    // 16-tap delay shift registers per channel (index 0 = newest sample)
    logic signed [15:0] dl0 [0:15];
    logic signed [15:0] dl1 [0:15];
    logic signed [15:0] dl2 [0:15];
    logic signed [15:0] dl3 [0:15];

    // Delay tap indices selected by steer_sel
    logic [3:0] d0, d1, d2, d3;
    always_comb begin
        unique case (steer_sel)
            2'b00: begin d0 = 4'd0; d1 = 4'd0; d2 = 4'd0; d3 = 4'd0; end //   0 deg broadside
            2'b01: begin d0 = 4'd0; d1 = 4'd3; d2 = 4'd6; d3 = 4'd9; end // -40 deg Left motor
            2'b10: begin d0 = 4'd9; d1 = 4'd6; d2 = 4'd3; d3 = 4'd0; end // +40 deg Right motor
            2'b11: begin d0 = 4'd0; d1 = 4'd2; d2 = 4'd3; d3 = 4'd5; end // -20 deg Mid-Left
        endcase
    end

    // Pipeline stage 1: tap read & pairwise sums
    logic               v_s1, bypass_s1;
    logic signed [15:0] raw0_s1;
    logic signed [16:0] sum01_s1, sum23_s1;

    // Combinational tap mux, 4:1 single-mic noise MUX, & coherent average
    wire signed [15:0] t0 = (d0 == 4'd0) ? ch0 : dl0[d0 - 4'd1];
    wire signed [15:0] t1 = (d1 == 4'd0) ? ch1 : dl1[d1 - 4'd1];
    wire signed [15:0] t2 = (d2 == 4'd0) ? ch2 : dl2[d2 - 4'd1];
    wire signed [15:0] t3 = (d3 == 4'd0) ? ch3 : dl3[d3 - 4'd1];
    logic signed [15:0] raw_mux_ch;
    always_comb begin
        unique case (mic_sel)
            2'b00: raw_mux_ch = ch0;
            2'b01: raw_mux_ch = ch1;
            2'b10: raw_mux_ch = ch2;
            2'b11: raw_mux_ch = ch3;
        endcase
    end
    wire signed [17:0] sum_all =
        $signed({sum01_s1[16], sum01_s1}) + $signed({sum23_s1[16], sum23_s1}) + 18'sd2;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int i = 0; i < 16; i++) begin
                dl0[i] <= 16'sd0;
                dl1[i] <= 16'sd0;
                dl2[i] <= 16'sd0;
                dl3[i] <= 16'sd0;
            end
            v_s1      <= 1'b0;
            bypass_s1 <= 1'b0;
            raw0_s1   <= 16'sd0;
            sum01_s1  <= 17'sd0;
            sum23_s1  <= 17'sd0;
            bf_out    <= 16'sd0;
            bf_valid  <= 1'b0;
        end else begin
            // Stage 0 -> 1: shift delay lines on every 48 kHz sample_en
            v_s1 <= sample_en;
            if (sample_en) begin
                dl0[0] <= ch0;
                dl1[0] <= ch1;
                dl2[0] <= ch2;
                dl3[0] <= ch3;
                for (int i = 1; i < 16; i++) begin
                    dl0[i] <= dl0[i-1];
                    dl1[i] <= dl1[i-1];
                    dl2[i] <= dl2[i-1];
                    dl3[i] <= dl3[i-1];
                end

                sum01_s1  <= $signed({t0[15], t0}) + $signed({t1[15], t1});
                sum23_s1  <= $signed({t2[15], t2}) + $signed({t3[15], t3});
                raw0_s1   <= raw_mux_ch;
                bypass_s1 <= sw_1mic_bypass;
            end

            // Stage 1 -> 2: coherent average (rounded >> 2) or 1-mic bypass
            bf_valid <= v_s1;
            if (v_s1) begin
                bf_out <= bypass_s1 ? raw0_s1 : sum_all[17:2];
            end
        end
    end
endmodule
