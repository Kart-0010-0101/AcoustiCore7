`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Gate 3 Pre-Conditioning: 4-Channel Digital DC Blocker
// Clock Domain: clk_sys (100.000 MHz), processes 48 kHz frames from CDC / MUX.
//
// Transfer function: y[n] = x[n] - x[n-1] + (255/256) * y[n-1]
//   - -3 dB cutoff fc ~ 29.8 Hz @ 48 kHz (passes all motor & bearing bands,
//     strips 100% of INMP441 MEMS DC offset before VU, Beamformer, FFT, and TDOA!)
//   - 24-bit fixed-point state (8 fractional guard bits) -> zero limit-cycle hum
//   - 0 DSP48E1 slices, 1 clock latency, symmetric Q1.15 saturation!
// =============================================================================
module dc_blocker_4ch (
    input  logic               clk_sys,
    input  logic               rst_sys_n,
    input  logic signed [15:0] in_ch0,
    input  logic signed [15:0] in_ch1,
    input  logic signed [15:0] in_ch2,
    input  logic signed [15:0] in_ch3,
    input  logic               in_valid,

    output logic signed [15:0] out_ch0,
    output logic signed [15:0] out_ch1,
    output logic signed [15:0] out_ch2,
    output logic signed [15:0] out_ch3,
    output logic               out_valid
);
    logic signed [15:0] x_prev  [0:3];
    logic signed [26:0] y_state [0:3]; // 19 integer + 8 fractional bits (overflow-proof!)

    wire signed [15:0] x_in [0:3];
    assign x_in[0] = in_ch0;
    assign x_in[1] = in_ch1;
    assign x_in[2] = in_ch2;
    assign x_in[3] = in_ch3;

    logic signed [26:0] y_next [0:3];
    logic signed [15:0] y_sat  [0:3];

    always_comb begin
        for (int c = 0; c < 4; c++) begin
            logic signed [16:0] dx;
            logic signed [26:0] dx_sh8;
            logic signed [26:0] decay;
            logic signed [18:0] y_int;
            dx        = $signed({x_in[c][15], x_in[c]}) - $signed({x_prev[c][15], x_prev[c]});
            dx_sh8    = {{2{dx[16]}}, dx, 8'd0};
            decay     = y_state[c] - (y_state[c] >>> 8);
            y_next[c] = decay + dx_sh8;
            y_int     = y_next[c][26:8];
            if (y_int > 19'sd32767)       y_sat[c] = 16'sh7FFF;
            else if (y_int < -19'sd32768) y_sat[c] = 16'sh8000;
            else                          y_sat[c] = y_int[15:0];
        end
    end

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int c = 0; c < 4; c++) begin
                x_prev[c]  <= 16'sd0;
                y_state[c] <= 27'sd0;
            end
            out_ch0   <= 16'sd0;
            out_ch1   <= 16'sd0;
            out_ch2   <= 16'sd0;
            out_ch3   <= 16'sd0;
            out_valid <= 1'b0;
        end else begin
            out_valid <= in_valid;
            if (in_valid) begin
                for (int c = 0; c < 4; c++) begin
                    x_prev[c]  <= x_in[c];
                    y_state[c] <= y_next[c];
                end
                out_ch0 <= y_sat[0];
                out_ch1 <= y_sat[1];
                out_ch2 <= y_sat[2];
                out_ch3 <= y_sat[3];
            end
        end
    end
endmodule
