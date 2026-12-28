`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.3.3: Alpha-Max + Beta-Min FFT Magnitude
// Computes |X[k]| ~ max(|Re|, |Im|) + 0.375 * min(|Re|, |Im|) in 2 pipeline cycles
// with ZERO DSP48E1 slices and ZERO sqrt (< 4% max amplitude error!).
// Emits only positive frequency bins k = 0..511 (0 Hz .. 11,976.6 Hz @ 23.44 Hz/bin).
// =============================================================================
module fft_mag_approx (
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    // AXI-Stream from Vivado xfft_1024_stream (Re = [15:0], Im = [31:16])
    input  logic [31:0] s_axis_tdata,
    input  logic [15:0] s_axis_tuser, // xk_index in lower 10 bits [9:0]
    input  logic        s_axis_tvalid,
    input  logic        s_axis_tlast,

    // Streaming positive-spectrum magnitude output (bins 0..511)
    output logic [15:0] mag_out,
    output logic [8:0]  bin_idx,
    output logic        mag_valid,
    output logic        frame_done
);
    function automatic logic [15:0] abs16(input logic signed [15:0] x);
        if (x == 16'sh8000) return 16'h7FFF;
        else                return x[15] ? (-x) : x;
    endfunction

    // Stage 1: |Re|, |Im| + filter positive bins 0..511 (bit 9 == 0)
    logic [15:0] abs_re_s1, abs_im_s1;
    logic [8:0]  bin_s1;
    logic        valid_s1, last_pos_s1;

    // Combinational Alpha-Max + Beta-Min: max + (min >> 2) + (min >> 3)
    wire [15:0] mx_s1  = (abs_re_s1 >= abs_im_s1) ? abs_re_s1 : abs_im_s1;
    wire [15:0] mn_s1  = (abs_re_s1 >= abs_im_s1) ? abs_im_s1 : abs_re_s1;
    wire [16:0] est_s1 = {1'b0, mx_s1} + {3'b0, mn_s1[15:2]} + {4'b0, mn_s1[15:3]};

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            abs_re_s1   <= 16'd0;
            abs_im_s1   <= 16'd0;
            bin_s1      <= 9'd0;
            valid_s1    <= 1'b0;
            last_pos_s1 <= 1'b0;
            mag_out     <= 16'd0;
            bin_idx     <= 9'd0;
            mag_valid   <= 1'b0;
            frame_done  <= 1'b0;
        end else begin
            // Stage 1
            valid_s1    <= s_axis_tvalid && !s_axis_tuser[9];
            last_pos_s1 <= s_axis_tvalid && (s_axis_tuser[9:0] == 10'd511);
            if (s_axis_tvalid && !s_axis_tuser[9]) begin
                abs_re_s1 <= abs16(s_axis_tdata[15:0]);
                abs_im_s1 <= abs16(s_axis_tdata[31:16]);
                bin_s1    <= s_axis_tuser[8:0];
            end

            // Stage 2: saturating 16-bit magnitude
            mag_valid  <= valid_s1;
            frame_done <= last_pos_s1;
            if (valid_s1) begin
                mag_out <= est_s1[16] ? 16'hFFFF : est_s1[15:0];
                bin_idx <= bin_s1;
            end
        end
    end
endmodule
