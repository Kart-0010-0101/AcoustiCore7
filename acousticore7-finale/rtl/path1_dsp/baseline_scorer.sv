`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 2.1.2: One-Button LEARN + 512x2b User Frequency
// Mask BRAM + Streaming L1 Anomaly Scorer + Layer 3 Temporal Persistence (F8)
// Clock Domain: clk_sys (100.000 MHz).
//
// Features:
//   - LEARN mode (16 clean frames averaged >> 4 into 512x16 BRAM, clap outlier guard)
//   - 512 x 2-bit user frequency mask w_k (00=Ignore 0x, 01=Normal 1x, 10=Watch 2x, 11=Crit 4x)
//     with live external write port (for Phase 4 ESP32 WebSocket UI), hardware default reset,
//     force_default_mask switch (SS6), and live mask_crc8 echo!
//   - Streaming L1 distance completes 2 clocks after bin 511 (< 6 us!)
//   - Layer 3 Persistence Gate: claps (1..7 frames) reset cleanly to 0; sustained faults
//     latch fault_latched at persist_cnt == PERSIST_TARGET (8 frames ~ 170 ms)!
//   - Auto-scaled + bench-tunable threshold (thresh_inc / thresh_dec pulses!)
// =============================================================================
module baseline_scorer #(
    parameter int unsigned LEARN_SETTLE_FRAMES = 24,  // ~0.51 s button-release settle before LEARN
    parameter int unsigned LEARN_FRAMES        = 64,  // Power of 2 (shift = 6) -> ~1.37 s capture
    parameter int unsigned LEARN_SHIFT         = 6,   // log2(LEARN_FRAMES)
    parameter int unsigned PERSIST_TARGET      = 8,   // 8 frames * 21.33 ms = 170.7 ms
    parameter logic [23:0] MIN_L1_THRESH       = 24'd4000
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    // Streaming FFT positive-frequency magnitudes (bins 0..511)
    input  logic [15:0] mag_in,
    input  logic [8:0]  bin_idx,
    input  logic        mag_valid,
    input  logic        frame_done,
    input  logic [8:0]  k1_bin,

    // Hardware control buttons / switches
    input  logic        learn_req,          // 1-clock pulse (Keypad SWA)
    input  logic        unlearn_req,        // 1-clock pulse (Keypad SW3: clear learned baseline!)
    input  logic        ack_clear,          // 1-clock pulse (Keypad SWD)
    input  logic        mask_reset,         // 1-clock pulse (Keypad SWB)
    input  logic        force_default_mask, // Slide switch SS6
    input  logic        thresh_dec,         // Keypad SW1: lower threshold (more sensitive)
    input  logic        thresh_inc,         // Keypad SW2: raise threshold (less sensitive)

    // External User Frequency Mask write port (Phase 4 SPIm / Testbench)
    input  logic        mask_wr_en,
    input  logic [8:0]  mask_wr_addr,
    input  logic [1:0]  mask_wr_w,

    // Diagnostic outputs
    output logic        learn_settling,     // 1 during 0.5s post-press settle ("RELEASE [A]...")
    output logic        learn_active,
    output logic [6:0]  learn_frame_cnt,    // 0..64 for live LCD progress
    output logic        baseline_valid,     // 1 once LEARN has saved a healthy baseline
    output logic [23:0] l1_score,
    output logic [23:0] l1_thresh,
    output logic [3:0]  persist_cnt,        // 0..10 (latches at 8)
    output logic        fault_latched,
    output logic [2:0]  fault_type,         // 0=OK, 1=1x, 2=2x, 3=3x, 4=BEARING, 5=MULTI
    output logic        custom_mask_active,
    output logic [7:0]  mask_crc8
);
    // -------------------------------------------------------------------------
    // 1. BRAM Storage (Reset-free always_ff -> clean RAMB18E1 inference!)
    //    - base_mem  : 512 x 16-bit learned healthy baseline (1x RAMB18E1)
    //    - learn_acc : 512 x 20-bit 16-frame accumulator     (1x RAMB18E1)
    //    - mask_mem  : 512 x  2-bit user frequency weights   (16 LUTRAMs, 0 BRAM!)
    // -------------------------------------------------------------------------
    (* ram_style = "block" *)       logic [15:0] base_mem  [0:511];
    (* ram_style = "block" *)       logic [21:0] learn_acc [0:511];
    (* ram_style = "distributed" *) logic [1:0]  mask_mem  [0:511];

    // Pre-initialize memories for clean power-on / simulation defaults
    initial begin
        for (int i = 0; i < 512; i++) begin
            base_mem[i]  = 16'd0;
            learn_acc[i] = 22'd0;
            mask_mem[i]  = (i < 2) ? 2'b00 : 2'b01; // DC bins 0..1 ignored, 2..511 = 1x
        end
    end

    // Reset/clear sweep for user frequency mask (512 cycles = 5.12 us)
    logic       mask_rst_busy;
    logic [8:0] mask_rst_addr;
    wire        mask_port_we   = mask_rst_busy || mask_wr_en;
    wire [8:0]  mask_port_addr = mask_rst_busy ? mask_rst_addr : mask_wr_addr;
    wire [1:0]  mask_port_din  = mask_rst_busy ? ((mask_rst_addr < 9'd2) ? 2'b00 : 2'b01) : mask_wr_w;

    always_ff @(posedge clk_sys) begin
        if (mask_port_we) begin
            mask_mem[mask_port_addr] <= mask_port_din;
        end
    end

    // -------------------------------------------------------------------------
    // 2. 2-Stage Streaming Read + Accumulate Pipeline (100 MHz timing-clean!)
    //    Stage 0 (mag_valid) : Issue BRAM/mask read @ bin_idx
    //    Stage 1 (s1_valid)  : Have base_rd, acc_rd, mask_rd, s1_mag, s1_bin
    //                          -> Write learn_acc / base_mem (if LEARN)
    //                          -> Compute weighted abs_diff (if RUN)
    //    Stage 2 (s2_valid)  : Accumulate into frame_l1 + 4 band-delta counters
    // -------------------------------------------------------------------------
    logic        s1_valid, s1_last, s2_valid, s2_last;
    logic [15:0] s1_mag;
    logic [8:0]  s1_bin;
    logic [15:0] base_rd;
    logic [21:0] acc_rd;
    logic [1:0]  mask_rd;

    // Reset-free BRAM read ports (Stage 0 -> 1)
    always_ff @(posedge clk_sys) begin
        if (mag_valid) begin
            base_rd <= base_mem[bin_idx];
            acc_rd  <= learn_acc[bin_idx];
            mask_rd <= mask_mem[bin_idx];
        end
    end

    // LEARN state registers
    logic       learn_pending;  // Armed by learn_req; enters settle on next bin 0!
    logic [5:0] settle_cnt;     // Counts 0..LEARN_SETTLE_FRAMES-1 (~0.5 s release guard)
    logic [6:0] learn_idx;      // 0..63 current frame being accumulated
    logic [23:0] learn_cur_sum;
    logic [23:0] learn_ref_sum; // Frame 0 energy for 3x clap outlier guard
    logic       learn_skip_frame;
    logic [1:0] learn_restarts; // Cap outlier restarts at 2 so LEARN never hangs in loud hall!
    logic [23:0] base_energy_acc;

    // Write enables computed cleanly in Stage 1
    wire        do_learn_wr   = s1_valid && learn_active && !learn_skip_frame;
    wire [21:0] next_acc_val  = (learn_idx == 7'd0) ? {6'd0, s1_mag} : (acc_rd + {6'd0, s1_mag});
    wire        is_last_learn = (learn_idx == LEARN_FRAMES - 1);

    // Reset-free BRAM write ports (Stage 1)
    always_ff @(posedge clk_sys) begin
        if (do_learn_wr) begin
            learn_acc[s1_bin] <= next_acc_val;
            if (is_last_learn) begin
                base_mem[s1_bin] <= next_acc_val[15 + LEARN_SHIFT : LEARN_SHIFT]; // Exact /64 average!
            end
        end
    end

    // Effective weight w_k (honors SS6 force_default_mask!)
    wire [1:0] eff_w = force_default_mask ? ((s1_bin < 9'd2) ? 2'b00 : 2'b01) : mask_rd;

    // Combinational |mag - base| with Rayleigh noise-floor deadband + 2-bit shift weight
    // Soft-threshold deadband ignores < 25% + 16 random hall-noise jitter per bin so
    // healthy L1 sits near 0 while real motor/bearing peaks pop cleanly above threshold!
    wire [15:0] raw_diff = (s1_mag >= base_rd) ? (s1_mag - base_rd) : (base_rd - s1_mag);
    wire [15:0] bin_dbnd = {2'b00, base_rd[15:2]} + 16'd16; // 25% of baseline + 16 floor
    wire [15:0] adj_diff = (raw_diff > bin_dbnd) ? (raw_diff - bin_dbnd) : 16'd0;
    logic [17:0] w_diff_s1;
    always_comb begin
        unique case (eff_w)
            2'b00: w_diff_s1 = 18'd0;                   // IGNORE / MASKED OUT (0x)
            2'b01: w_diff_s1 = {2'b00, adj_diff};       // KEEP NORMAL (1x)
            2'b10: w_diff_s1 = {1'b0, adj_diff, 1'b0};  // WATCH (2x)
            2'b11: w_diff_s1 = {adj_diff, 2'b00};       // CRITICAL (4x)
        endcase
    end

    // Stage 2 pipeline registers
    logic [17:0] s2_wdiff;
    logic [8:0]  s2_bin;

    // Frame accumulators (Stage 2)
    logic [23:0] acc_l1, acc_d1x, acc_d2x, acc_d3x, acc_dbrg;

    wire [9:0] s2_b10 = {1'b0, s2_bin};
    wire [9:0] k1_10  = {1'b0, k1_bin};
    wire [9:0] k2_10  = {k1_bin, 1'b0};
    wire [9:0] k3_10  = {1'b0, k1_bin} + {k1_bin, 1'b0};
    wire s2_in_1x  = (s2_b10 + 10'd1 >= k1_10) && (s2_b10 <= k1_10 + 10'd1);
    wire s2_in_2x  = (s2_b10 + 10'd1 >= k2_10) && (s2_b10 <= k2_10 + 10'd1);
    wire s2_in_3x  = (s2_b10 + 10'd1 >= k3_10) && (s2_b10 <= k3_10 + 10'd1);
    wire s2_in_brg = (s2_bin >= 9'd85) && (s2_bin <= 9'd426);

    // Fault classifier helper (picks dominant anomalous band on F8)
    logic [2:0] dom_fault_type;
    always_comb begin
        if (acc_dbrg >= acc_d1x && acc_dbrg >= acc_d2x && acc_dbrg >= acc_d3x && acc_dbrg > 24'd0)
            dom_fault_type = 3'd4; // BEARING BAND (2-10 kHz)
        else if (acc_d1x >= acc_d2x && acc_d1x >= acc_d3x && acc_d1x > 24'd0)
            dom_fault_type = 3'd1; // IMBALANCE (1x)
        else if (acc_d2x >= acc_d3x && acc_d2x > 24'd0)
            dom_fault_type = 3'd2; // MISALIGN (2x)
        else if (acc_d3x > 24'd0)
            dom_fault_type = 3'd3; // RUB / LOOSENESS (3x)
        else
            dom_fault_type = 3'd5; // MULTI / BROADBAND
    end

    // Final-bin-inclusive L1 score at s2_last (includes bin 511!)
    wire [23:0] final_l1 = acc_l1 + {6'd0, s2_wdiff};

    // Threshold scale adjustment (0.25x steps via SW1 / SW2 on bench)
    logic [23:0] base_thresh;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            mask_rst_busy      <= 1'b0;
            mask_rst_addr      <= 9'd0;
            custom_mask_active <= 1'b0;
            mask_crc8          <= 8'hA5; // Factory default signature
            s1_valid           <= 1'b0;
            s1_last            <= 1'b0;
            s1_mag             <= 16'd0;
            s1_bin             <= 9'd0;
            s2_valid           <= 1'b0;
            s2_last            <= 1'b0;
            s2_wdiff           <= 18'd0;
            s2_bin             <= 9'd0;
            learn_pending      <= 1'b0;
            learn_settling     <= 1'b0;
            settle_cnt         <= 6'd0;
            learn_active       <= 1'b0;
            learn_idx          <= 7'd0;
            learn_frame_cnt    <= 7'd0;
            learn_cur_sum      <= 24'd0;
            learn_ref_sum      <= 24'd0;
            learn_skip_frame   <= 1'b0;
            learn_restarts     <= 2'd0;
            base_energy_acc    <= 24'd0;
            baseline_valid     <= 1'b0;
            acc_l1             <= 24'd0;
            acc_d1x            <= 24'd0;
            acc_d2x            <= 24'd0;
            acc_d3x            <= 24'd0;
            acc_dbrg           <= 24'd0;
            l1_score           <= 24'd0;
            base_thresh        <= MIN_L1_THRESH;
            l1_thresh          <= MIN_L1_THRESH;
            persist_cnt        <= 4'd0;
            fault_latched      <= 1'b0;
            fault_type         <= 3'd0;
        end else begin
            // 1. User Mask Reset Sweep & Live CRC8 signature
            if (mask_reset && !mask_rst_busy) begin
                mask_rst_busy      <= 1'b1;
                mask_rst_addr      <= 9'd0;
                custom_mask_active <= 1'b0;
                mask_crc8          <= 8'hA5;
            end else if (mask_rst_busy) begin
                if (mask_rst_addr == 9'd511)
                    mask_rst_busy <= 1'b0;
                else
                    mask_rst_addr <= mask_rst_addr + 9'd1;
            end else if (mask_wr_en) begin
                custom_mask_active <= 1'b1;
                // Running CRC8-like rolling hash over (addr, weight) for WebSocket ACK
                mask_crc8 <= {mask_crc8[6:0], mask_crc8[7]} ^ mask_wr_addr[7:0] ^ {6'd0, mask_wr_w};
            end

            // 2. Live bench threshold nudging (SW1 = -25% more sensitive, SW2 = +25% less sensitive)
            if (thresh_dec && l1_thresh > 24'd400) begin
                l1_thresh <= l1_thresh - (l1_thresh >> 2);
            end else if (thresh_inc && l1_thresh < 24'd12_000_000) begin
                l1_thresh <= l1_thresh + (l1_thresh >> 2);
            end

            // 3. LEARN / UNLEARN / ACK handling
            if (unlearn_req) begin
                learn_pending   <= 1'b0;
                learn_settling  <= 1'b0;
                learn_active    <= 1'b0;
                learn_idx       <= 7'd0;
                learn_frame_cnt <= 7'd0;
                baseline_valid  <= 1'b0;
                fault_latched   <= 1'b0;
                fault_type      <= 3'd0;
                persist_cnt     <= 4'd0;
                l1_score        <= 24'd0;
            end else if (learn_req && !learn_active && !learn_settling) begin
                learn_pending  <= 1'b1;
                learn_restarts <= 2'd0;
                fault_latched  <= 1'b0;
                fault_type     <= 3'd0;
                persist_cnt    <= 4'd0;
            end
            if (ack_clear) begin
                fault_latched <= 1'b0;
                fault_type    <= 3'd0;
                persist_cnt   <= 4'd0;
            end

            // Start 0.5 s button-release settle (or immediate LEARN if LEARN_SETTLE_FRAMES==0) on bin 0
            if (mag_valid && bin_idx == 9'd0) begin
                if (learn_pending) begin
                    learn_pending    <= 1'b0;
                    learn_idx        <= 7'd0;
                    learn_frame_cnt  <= 7'd0;
                    learn_ref_sum    <= 24'd0;
                    learn_skip_frame <= 1'b0;
                    base_energy_acc  <= 24'd0;
                    if (LEARN_SETTLE_FRAMES == 0) begin
                        learn_settling <= 1'b0;
                        learn_active   <= 1'b1;
                    end else begin
                        learn_settling <= 1'b1;
                        settle_cnt     <= 6'd0;
                    end
                end
                learn_cur_sum <= 24'd0;
            end else if (mag_valid && bin_idx >= 9'd2) begin
                learn_cur_sum <= learn_cur_sum + {8'd0, mag_in};
            end

            // Stage 0 -> 1
            s1_valid <= mag_valid;
            s1_last  <= frame_done;
            if (mag_valid) begin
                s1_mag <= mag_in;
                s1_bin <= bin_idx;
            end

            // Track learned baseline total energy on final LEARN frame
            if (do_learn_wr && is_last_learn && s1_bin >= 9'd2) begin
                base_energy_acc <= base_energy_acc + {8'd0, next_acc_val[15 + LEARN_SHIFT : LEARN_SHIFT]};
            end

            // Stage 1 -> 2
            s2_valid <= s1_valid;
            s2_last  <= s1_last;
            if (s1_valid) begin
                s2_wdiff <= w_diff_s1;
                s2_bin   <= s1_bin;
            end

            // Stage 2: Accumulate L1 & per-band deltas
            if (s2_valid) begin
                if (s2_bin == 9'd0) begin
                    acc_l1   <= {6'd0, s2_wdiff};
                    acc_d1x  <= 24'd0;
                    acc_d2x  <= 24'd0;
                    acc_d3x  <= 24'd0;
                    acc_dbrg <= 24'd0;
                end else begin
                    acc_l1 <= acc_l1 + {6'd0, s2_wdiff};
                    if (s2_in_1x)  acc_d1x  <= acc_d1x  + {6'd0, s2_wdiff};
                    if (s2_in_2x)  acc_d2x  <= acc_d2x  + {6'd0, s2_wdiff};
                    if (s2_in_3x)  acc_d3x  <= acc_d3x  + {6'd0, s2_wdiff};
                    if (s2_in_brg) acc_dbrg <= acc_dbrg + {6'd0, s2_wdiff};
                end
            end

            // End-of-Frame Decision (fires 2 clocks after bin 511!)
            if (s2_last) begin
                if (learn_settling) begin
                    if (settle_cnt >= LEARN_SETTLE_FRAMES - 1) begin
                        learn_settling <= 1'b0;
                        learn_active   <= 1'b1;
                        learn_idx      <= 7'd0;
                    end else begin
                        settle_cnt <= settle_cnt + 6'd1;
                    end
                end else if (learn_active) begin
                    if (learn_idx == 7'd0) begin
                        // Frame 0 sets energy reference for outlier guard
                        learn_ref_sum   <= learn_cur_sum;
                        learn_idx       <= 7'd1;
                        learn_frame_cnt <= 7'd1;
                    end else if (!learn_skip_frame &&
                                 learn_restarts < 2'd2 &&
                                 learn_ref_sum > 24'd2000 &&
                                 learn_cur_sum > ((learn_ref_sum << 1) + learn_ref_sum)) begin
                        // Clap outlier (> 3x healthy energy) -> restart clean capture (max 2 retries!)
                        learn_restarts  <= learn_restarts + 2'd1;
                        learn_idx       <= 7'd0;
                        learn_frame_cnt <= 7'd0;
                        base_energy_acc <= 24'd0;
                    end else if (is_last_learn) begin
                        // All 64 clean frames averaged into base_mem!
                        learn_active    <= 1'b0;
                        learn_frame_cnt <= LEARN_FRAMES[6:0];
                        baseline_valid  <= 1'b1;
                        // Auto-scale threshold = max(MIN_L1_THRESH, baseline_energy / 2)
                        base_thresh     <= ((base_energy_acc >> 1) > MIN_L1_THRESH)
                                           ? (base_energy_acc >> 1) : MIN_L1_THRESH;
                        l1_thresh       <= ((base_energy_acc >> 1) > MIN_L1_THRESH)
                                           ? (base_energy_acc >> 1) : MIN_L1_THRESH;
                        persist_cnt     <= 4'd0;
                        l1_score        <= 24'd0;
                    end else begin
                        learn_idx       <= learn_idx + 7'd1;
                        learn_frame_cnt <= learn_idx + 7'd1;
                    end
                end else if (baseline_valid) begin
                    // RUN MODE: Latch L1 score & run Layer 3 Temporal Persistence Gate
                    l1_score <= final_l1;
                    if (final_l1 > l1_thresh) begin
                        if (persist_cnt < 4'd10)
                            persist_cnt <= persist_cnt + 4'd1;
                        if (persist_cnt + 4'd1 >= PERSIST_TARGET[3:0]) begin
                            fault_latched <= 1'b1;
                            if (!fault_latched)
                                fault_type <= dom_fault_type;
                        end
                    end else begin
                        // Clean frame resets persistence immediately (claps reset at F1..F3!)
                        persist_cnt <= 4'd0;
                    end
                end
            end
        end
    end
endmodule
