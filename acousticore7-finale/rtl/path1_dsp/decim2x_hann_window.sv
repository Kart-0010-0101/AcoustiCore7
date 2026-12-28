`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.3.2b: 2x Decimation FIR + 50% Overlap Hann Window
// Clock Domain: clk_sys (100.000 MHz)
//
// Pipeline:
//   1. 15-tap symmetric low-pass anti-aliasing FIR (fc = 10 kHz @ 48 kHz, sum = 32768)
//      time-multiplexed in 1 DSP48E1 (8 clocks/sample) -> decimates 48 kHz -> 24 kHz.
//   2. 1024-sample circular BRAM ring buffer (1x RAMB18E1) + 1024-pt Hann ROM (1x RAMB18E1).
//   3. Every 512 decimated samples (21.33 ms = 50% overlap), streams 1024 Hann-windowed
//      samples over AXI-Stream at 1 sample/clock (10.24 us burst!) with full tready stall.
// =============================================================================
module decim2x_hann_window #(
    parameter string HANN_MEM_FILE = "hann_1024_q15.mem"
)(
    input  logic               clk_sys,
    input  logic               rst_sys_n,

    // 48 kHz beamformed audio stream
    input  logic signed [15:0] bf_in,
    input  logic               bf_valid,

    // 24 kHz decimated output tap (useful for Path 3 SRAM / debug)
    output logic signed [15:0] decim_out,
    output logic               decim_valid,

    // AXI-Stream master to Vivado xfft_1024_stream (Re = [15:0], Im = [31:16] = 0)
    output logic        [31:0] fft_s_tdata,
    output logic               fft_s_tvalid,
    input  logic               fft_s_tready,
    output logic               fft_s_tlast
);
    // -------------------------------------------------------------------------
    // 1. 15-Tap Symmetric Low-Pass Anti-Aliasing FIR (48 kHz -> 24 kHz, 1 DSP)
    //    h[0..7] = {31, 218, 136, -986, -1576, 2152, 9597, 13624}, exact DC sum = 32768
    //    2-stage pipelined MAC (mux+pre-add -> registered multiply+acc) for WNS > +2 ns!
    // -------------------------------------------------------------------------
    logic signed [15:0] fir_x [0:14];
    logic               decim_phase;
    logic               fir_active;
    logic [2:0]         fir_tap;
    logic signed [16:0] fir_pair_r;
    logic signed [15:0] fir_coef_r;
    logic               fir_mac_en, fir_mac_clr, fir_mac_last;
    logic signed [35:0] fir_acc;
    logic               fir_done_d1;

    function automatic logic signed [15:0] fir_coeff(input logic [2:0] idx);
        unique case (idx)
            3'd0: return  16'sd31;
            3'd1: return  16'sd218;
            3'd2: return  16'sd136;
            3'd3: return -16'sd986;
            3'd4: return -16'sd1576;
            3'd5: return  16'sd2152;
            3'd6: return  16'sd9597;
            3'd7: return  16'sd13624;
        endcase
    endfunction

    logic signed [16:0] fir_pair_sum;
    always_comb begin
        if (fir_tap == 3'd7)
            fir_pair_sum = $signed({fir_x[7][15], fir_x[7]});
        else
            fir_pair_sum = $signed({fir_x[fir_tap][15], fir_x[fir_tap]}) +
                           $signed({fir_x[4'd14 - {1'b0, fir_tap}][15], fir_x[4'd14 - {1'b0, fir_tap}]});
    end

    wire signed [35:0] fir_rounded = fir_acc + 36'sd16384;
    wire signed [20:0] fir_scaled  = fir_rounded[35:15];

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            for (int i = 0; i < 15; i++) fir_x[i] <= 16'sd0;
            decim_phase  <= 1'b0;
            fir_active   <= 1'b0;
            fir_tap      <= 3'd0;
            fir_pair_r   <= 17'sd0;
            fir_coef_r   <= 16'sd0;
            fir_mac_en   <= 1'b0;
            fir_mac_clr  <= 1'b0;
            fir_mac_last <= 1'b0;
            fir_acc      <= 36'sd0;
            fir_done_d1  <= 1'b0;
            decim_out    <= 16'sd0;
            decim_valid  <= 1'b0;
        end else begin
            fir_mac_en   <= 1'b0;
            fir_mac_clr  <= 1'b0;
            fir_mac_last <= 1'b0;
            fir_done_d1  <= fir_mac_last;
            decim_valid  <= 1'b0;

            // Stage A: shift delay line & register folded pair + coeff
            if (bf_valid) begin
                fir_x[0] <= bf_in;
                for (int i = 1; i < 15; i++) fir_x[i] <= fir_x[i-1];
                decim_phase <= ~decim_phase;
                if (decim_phase) begin
                    fir_active <= 1'b1;
                    fir_tap    <= 3'd0;
                end
            end else if (fir_active) begin
                fir_pair_r   <= fir_pair_sum;
                fir_coef_r   <= fir_coeff(fir_tap);
                fir_mac_en   <= 1'b1;
                fir_mac_clr  <= (fir_tap == 3'd0);
                fir_mac_last <= (fir_tap == 3'd7);
                if (fir_tap == 3'd7)
                    fir_active <= 1'b0;
                else
                    fir_tap <= fir_tap + 3'd1;
            end

            // Stage B: isolated multiply-accumulate (clean DSP48E1 PREG!)
            if (fir_mac_en) begin
                if (fir_mac_clr)
                    fir_acc <= fir_pair_r * fir_coef_r;
                else
                    fir_acc <= fir_acc + (fir_pair_r * fir_coef_r);
            end

            // Stage C: round & saturate Q1.15 decimated sample
            if (fir_done_d1) begin
                if (fir_scaled > 21'sd32767)       decim_out <= 16'sh7FFF;
                else if (fir_scaled < -21'sd32768) decim_out <= 16'sh8000;
                else                               decim_out <= fir_scaled[15:0];
                decim_valid <= 1'b1;
            end
        end
    end

    // -------------------------------------------------------------------------
    // 2. 1024-Sample Ring Buffer & 1024-pt Hann ROM (2x RAMB18E1 = 1x BRAM36)
    //    Reset-free always_ff blocks guarantee Vivado BRAM inference!
    // -------------------------------------------------------------------------
    (* ram_style = "block" *) logic signed [15:0] ring_buf [0:1023];
    (* ram_style = "block" *) logic        [15:0] hann_rom [0:1023];

    initial begin
        $readmemh(HANN_MEM_FILE, hann_rom);
    end

    logic [9:0] wr_ptr;
    logic [8:0] hop_cnt;
    logic       primed;       // Goes high once >= 1024 samples are buffered
    logic       first_half;

    logic       burst_active;
    logic [9:0] burst_start;
    logic [9:0] rd_idx;

    wire advance = !fft_s_tvalid || fft_s_tready;
    wire [9:0] rd_ring_addr = burst_start + rd_idx;

    // Reset-free BRAM write port
    always_ff @(posedge clk_sys) begin
        if (decim_valid) begin
            ring_buf[wr_ptr] <= decim_out;
        end
    end

    // Reset-free BRAM read ports (ring + Hann ROM)
    logic signed [15:0] s1_sample;
    logic        [15:0] s1_hann;
    always_ff @(posedge clk_sys) begin
        if (advance) begin
            s1_sample <= ring_buf[rd_ring_addr];
            s1_hann   <= hann_rom[rd_idx];
        end
    end

    // Stage 2: Pipelined Hann multiply (infers 1x DSP48E1 cleanly)
    logic signed [32:0] s2_prod;
    logic               s1_valid, s1_last;
    logic               s2_valid, s2_last;

    always_ff @(posedge clk_sys) begin
        if (advance) begin
            s2_prod <= s1_sample * $signed({1'b0, s1_hann});
        end
    end

    wire signed [32:0] w_rnd = s2_prod + 33'sd16384;

    // Control FSM & pipeline valid/last propagation
    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            wr_ptr       <= 10'd0;
            hop_cnt      <= 9'd0;
            primed       <= 1'b0;
            first_half   <= 1'b0;
            burst_active <= 1'b0;
            burst_start  <= 10'd0;
            rd_idx       <= 10'd0;
            s1_valid     <= 1'b0;
            s1_last      <= 1'b0;
            s2_valid     <= 1'b0;
            s2_last      <= 1'b0;
            fft_s_tdata  <= 32'd0;
            fft_s_tvalid <= 1'b0;
            fft_s_tlast  <= 1'b0;
        end else begin
            // Ring buffer writer & 512-sample (50% overlap) hop trigger
            if (decim_valid) begin
                wr_ptr  <= wr_ptr + 10'd1;
                hop_cnt <= hop_cnt + 9'd1;

                if (hop_cnt == 9'd511) begin
                    if (!first_half) begin
                        first_half <= 1'b1;
                    end else begin
                        primed <= 1'b1;
                        // Oldest sample in 1024-sample window is (wr_ptr + 1) mod 1024!
                        burst_active <= 1'b1;
                        burst_start  <= wr_ptr + 10'd1;
                        rd_idx       <= 10'd0;
                    end
                end
            end

            // AXI-Stream burst pipeline (1 sample/clock with full tready stall)
            if (advance) begin
                // Stage 0 -> 1
                s1_valid <= burst_active;
                s1_last  <= burst_active && (rd_idx == 10'd1023);
                if (burst_active) begin
                    if (rd_idx == 10'd1023) begin
                        burst_active <= 1'b0;
                    end else begin
                        rd_idx <= rd_idx + 10'd1;
                    end
                end

                // Stage 1 -> 2
                s2_valid <= s1_valid;
                s2_last  <= s1_last;

                // Stage 2 -> 3 (round Q1.15 -> AXI-Stream out)
                fft_s_tvalid <= s2_valid;
                fft_s_tlast  <= s2_last;
                if (s2_valid) begin
                    fft_s_tdata <= {16'sd0, w_rnd[30:15]};
                end
            end
        end
    end
endmodule
