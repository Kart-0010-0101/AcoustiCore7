`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.2b: Glitch-Free Registered Audio Input MUX
// Selects live 4x INMP441 I2S audio (sel_fallback=0) OR Rulebook Sec 8.3
// internal digital DDS fallback (sel_fallback=1, S8 UP).
// =============================================================================
module input_mux (
    input  logic               clk_sys,
    input  logic               rst_sys_n,
    input  logic               sel_fallback,

    input  logic signed [15:0] i2s_ch0, i2s_ch1, i2s_ch2, i2s_ch3,
    input  logic               i2s_valid,

    input  logic signed [15:0] fb_ch0, fb_ch1, fb_ch2, fb_ch3,
    input  logic               fb_valid,

    output logic signed [15:0] mux_ch0, mux_ch1, mux_ch2, mux_ch3,
    output logic               mux_valid
);
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            mux_ch0   <= 16'sd0;
            mux_ch1   <= 16'sd0;
            mux_ch2   <= 16'sd0;
            mux_ch3   <= 16'sd0;
            mux_valid <= 1'b0;
        end else if (sel_fallback) begin
            mux_valid <= fb_valid;
            if (fb_valid) begin
                mux_ch0 <= fb_ch0; mux_ch1 <= fb_ch1;
                mux_ch2 <= fb_ch2; mux_ch3 <= fb_ch3;
            end
        end else begin
            mux_valid <= i2s_valid;
            if (i2s_valid) begin
                mux_ch0 <= i2s_ch0; mux_ch1 <= i2s_ch1;
                mux_ch2 <= i2s_ch2; mux_ch3 <= i2s_ch3;
            end
        end
    end
endmodule
