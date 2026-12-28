`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 2.1.1: Dynamic RPM & Harmonic Order Tracker
// Clock Domain: clk_sys (100.000 MHz), streams FFT positive bins 0..511 (23.44 Hz/bin).
//
// Features:
//   - Tracks dominant shaft fundamental k1 in bins [2..22] (47 Hz .. 516 Hz)
//   - Slew-limited +-1 bin/frame once locked so sudden claps never pull RPM lock
//   - Computes exact dominant frequency (Hz = bin * 23.4375) & RPM (k1 * 1406, clamped 9999)
//   - Accumulates 4 band energies: 1x (k1+-1), 2x (2k1+-1), 3x (3k1+-1), Bearing (2-10 kHz)
//   - Outputs band_energy_ok flag (used by Path 2 TDOA gate & outlier detector)
// =============================================================================
module rpm_order_tracker #(
    parameter logic [8:0]  K1_MIN_BIN    = 9'd2,    //  46.9 Hz
    parameter logic [8:0]  K1_MAX_BIN    = 9'd22,   // 515.6 Hz
    parameter logic [8:0]  BRG_MIN_BIN   = 9'd85,   // 1,992 Hz (~2 kHz)
    parameter logic [8:0]  BRG_MAX_BIN   = 9'd426,  // 9,984 Hz (~10 kHz)
    parameter logic [15:0] LOCK_MIN_MAG  = 16'd80,  // Min peak to track k1
    parameter logic [23:0] ENERGY_FLOOR  = 24'd512  // Min total spectrum energy for TDOA gate
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    input  logic [15:0] mag_in,
    input  logic [8:0]  bin_idx,
    input  logic        mag_valid,
    input  logic        frame_done,

    output logic [8:0]  k1_bin,         // Slew-limited fundamental bin
    output logic        k1_locked,
    output logic [13:0] rpm_est,        // 0..9999 RPM (for 4-digit 7-seg)
    output logic [13:0] dom_freq_hz,    // 0..9999 Hz overall dominant bin frequency
    output logic [23:0] band_1x,
    output logic [23:0] band_2x,
    output logic [23:0] band_3x,
    output logic [23:0] band_bearing,
    output logic [23:0] total_energy,
    output logic        band_energy_ok
);
    // Per-frame running search & band accumulators
    logic [8:0]  cur_k1_bin, cur_dom_bin;
    logic [15:0] cur_k1_mag, cur_dom_mag;
    logic [23:0] acc_1x, acc_2x, acc_3x, acc_brg, acc_tot;

    // Reference harmonics derived from currently locked k1_bin (or bin 6 = 140 Hz before lock)
    wire [8:0] ref_k1 = k1_locked ? k1_bin : 9'd6;
    wire [9:0] ref_k2 = {ref_k1, 1'b0};             // 2 * k1
    wire [9:0] ref_k3 = {1'b0, ref_k1} + {ref_k1, 1'b0}; // 3 * k1

    wire [9:0] b10 = {1'b0, bin_idx};
    wire in_1x  = (b10 + 10'd1 >= {1'b0, ref_k1}) && (b10 <= {1'b0, ref_k1} + 10'd1);
    wire in_2x  = (b10 + 10'd1 >= ref_k2)         && (b10 <= ref_k2 + 10'd1);
    wire in_3x  = (b10 + 10'd1 >= ref_k3)         && (b10 <= ref_k3 + 10'd1);
    wire in_brg = (bin_idx >= BRG_MIN_BIN)        && (bin_idx <= BRG_MAX_BIN);

    // Combinational next-frame frequency/RPM calculations (shift-add, 0 DSP needed)
    // Hz = bin * 23.4375 = (bin * 375) >> 4
    logic [8:0] next_k1;
    always_comb begin
        if (cur_k1_mag >= LOCK_MIN_MAG) begin
            if (!k1_locked) begin
                next_k1 = cur_k1_bin;
            end else if (cur_k1_bin > k1_bin) begin
                next_k1 = k1_bin + 9'd1; // Slew limit +1 bin/frame
            end else if (cur_k1_bin < k1_bin) begin
                next_k1 = k1_bin - 9'd1; // Slew limit -1 bin/frame
            end else begin
                next_k1 = k1_bin;
            end
        end else begin
            next_k1 = k1_bin;
        end
    end

    // 2-stage pipelined RPM & Hz multiply (keeps 100 MHz timing > +3 ns WNS!)
    logic        frame_done_d1, frame_done_d2;
    logic        k1_valid_d1, k1_valid_d2;
    logic [8:0]  dom_bin_d1;
    logic [19:0] rpm_prod_d2, hz_prod_d2;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            cur_k1_bin     <= 9'd6;
            cur_k1_mag     <= 16'd0;
            cur_dom_bin    <= 9'd0;
            cur_dom_mag    <= 16'd0;
            acc_1x         <= 24'd0;
            acc_2x         <= 24'd0;
            acc_3x         <= 24'd0;
            acc_brg        <= 24'd0;
            acc_tot        <= 24'd0;
            k1_bin         <= 9'd6;
            k1_locked      <= 1'b0;
            frame_done_d1  <= 1'b0;
            frame_done_d2  <= 1'b0;
            k1_valid_d1    <= 1'b0;
            k1_valid_d2    <= 1'b0;
            dom_bin_d1     <= 9'd0;
            rpm_prod_d2    <= 20'd0;
            hz_prod_d2     <= 20'd0;
            rpm_est        <= 14'd0;
            dom_freq_hz    <= 14'd0;
            band_1x        <= 24'd0;
            band_2x        <= 24'd0;
            band_3x        <= 24'd0;
            band_bearing   <= 24'd0;
            total_energy   <= 24'd0;
            band_energy_ok <= 1'b0;
        end else begin
            frame_done_d1 <= frame_done;
            frame_done_d2 <= frame_done_d1;
            k1_valid_d2   <= k1_valid_d1;

            if (mag_valid) begin
                // Reset per-frame accumulators cleanly on bin 0
                if (bin_idx == 9'd0) begin
                    cur_k1_bin  <= K1_MIN_BIN;
                    cur_k1_mag  <= 16'd0;
                    cur_dom_bin <= 9'd0;
                    cur_dom_mag <= 16'd0;
                    acc_1x      <= 24'd0;
                    acc_2x      <= 24'd0;
                    acc_3x      <= 24'd0;
                    acc_brg     <= 24'd0;
                    acc_tot     <= 24'd0;
                end else begin
                    // Ignore DC bins 0..1 for peak searches & total energy
                    if (bin_idx >= 9'd2) begin
                        acc_tot <= acc_tot + {8'd0, mag_in};
                        if (mag_in > cur_dom_mag) begin
                            cur_dom_mag <= mag_in;
                            cur_dom_bin <= bin_idx;
                        end
                    end
                    if (bin_idx >= K1_MIN_BIN && bin_idx <= K1_MAX_BIN) begin
                        if (mag_in > cur_k1_mag) begin
                            cur_k1_mag <= mag_in;
                            cur_k1_bin <= bin_idx;
                        end
                    end
                    if (in_1x)  acc_1x  <= acc_1x  + {8'd0, mag_in};
                    if (in_2x)  acc_2x  <= acc_2x  + {8'd0, mag_in};
                    if (in_3x)  acc_3x  <= acc_3x  + {8'd0, mag_in};
                    if (in_brg) acc_brg <= acc_brg + {8'd0, mag_in};
                end
            end

            // Stage 1 (on frame_done): latch slew-limited k1_bin, dom_bin & band scores
            if (frame_done) begin
                k1_bin         <= next_k1;
                dom_bin_d1     <= cur_dom_bin;
                k1_valid_d1    <= (cur_k1_mag >= LOCK_MIN_MAG) || k1_locked;
                if (cur_k1_mag >= LOCK_MIN_MAG) k1_locked <= 1'b1;
                band_1x        <= acc_1x;
                band_2x        <= acc_2x;
                band_3x        <= acc_3x;
                band_bearing   <= acc_brg;
                total_energy   <= acc_tot;
                band_energy_ok <= (acc_tot >= ENERGY_FLOOR);
            end

            // Stage 2 (10 ns later): isolated multiply -> absorbed cleanly into DSP48E1 PREG!
            if (frame_done_d1) begin
                rpm_prod_d2 <= {11'd0, k1_bin} * 20'd1406;
                hz_prod_d2  <= ({11'd0, dom_bin_d1} * 20'd375) >> 4;
            end

            // Stage 3 (10 ns later): clamp to 0..9999 for 4-digit 7-seg & LCD
            if (frame_done_d2) begin
                dom_freq_hz <= (hz_prod_d2  > 20'd9999) ? 14'd9999 : hz_prod_d2[13:0];
                rpm_est     <= k1_valid_d2
                               ? ((rpm_prod_d2 > 20'd9999) ? 14'd9999 : rpm_prod_d2[13:0])
                               : 14'd0;
            end
        end
    end
endmodule
