`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Phase 2 (Gate 2 MVP+): Master Standalone UI & FSM
// Clock Domain: clk_sys (100.000 MHz).
//
// Upgrades from live hardware bench testing:
//   - 0.5 s button-release settle before LEARN ("RELEASE [A]...") + 64-frame (1.37 s) LEARN!
//   - 1.5 s live sensitivity banner on LCD Row 1 when [1] or [2] pressed ("TH:XXXX  SENS+/-")!
//   - 0.6 s visual peak-hold on displayed F:X/8 digit so judges clearly see clap spike -> reset!
//   - 4-channel time-multiplexed 14-bit binary -> 4-digit BCD (RPM, Hz, L1, TH) @ 0 DSPs!
// =============================================================================
module fault_fsm_ui #(
    parameter int unsigned DEBOUNCE_TICKS   =   1_000_000, // 10 ms @ 100 MHz
    parameter int unsigned TH_BANNER_TICKS  = 150_000_000, // 1.5 s threshold banner on [1]/[2]
    parameter int unsigned F_HOLD_TICKS     =  60_000_000  // 0.6 s visual peak-hold on F:X/8
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    // Normalized slide switches (UP=1, DOWN=0) & 16 direct active-high keys
    input  logic [7:0]  sw,
    input  logic [15:0] keypad_sw,

    // Path 1 DSP status inputs
    input  logic        learn_settling,
    input  logic        learn_active,
    input  logic [6:0]  learn_frame_cnt,
    input  logic        baseline_valid,
    input  logic [13:0] rpm_est,
    input  logic [13:0] dom_freq_hz,
    input  logic [23:0] l1_score,
    input  logic [23:0] l1_thresh,
    input  logic [3:0]  persist_cnt,
    input  logic        fault_latched,
    input  logic [2:0]  fault_type,

    // Phase 4 SPIm remote feedback (from ESP32-C3 WebSocket UI)
    input  logic        spim_mask_updated,
    input  logic        spim_mask_reset,
    input  logic        spim_steer_wr,
    input  logic [1:0]  spim_steer_val,

    // Control pulses / selects out to Path 1, Sec 8.3 DDS, & Path 3 SRAM/SD
    output logic        learn_req,
    output logic        unlearn_req,
    output logic        ack_clear,
    output logic        mask_reset,
    output logic        manual_dump_req,
    output logic        dds_clap_trig,
    output logic        thresh_dec,
    output logic        thresh_inc,
    output logic [1:0]  mic_sel,
    output logic [1:0]  steer_sel,

    // Display & actuator outputs
    output logic [127:0] lcd_line0,
    output logic [127:0] lcd_line1,
    output logic [3:0]   seg_d3,
    output logic [3:0]   seg_d2,
    output logic [3:0]   seg_d1,
    output logic [3:0]   seg_d0,
    output logic [3:0]   seg_dp,
    output logic         buzzer_en,
    output logic         relay_en
);
    // -------------------------------------------------------------------------
    // 1. 16-Key Active-High Synchronizer & 10 ms Debouncer + Visual Hold Timers
    // -------------------------------------------------------------------------
    (* ASYNC_REG = "TRUE" *) logic [15:0] key_s0, key_s1;
    logic [15:0] key_stable, key_pulse;
    logic [$clog2(DEBOUNCE_TICKS+1)-1:0] db_cnt;

    logic [27:0] th_banner_cnt;
    logic        th_last_dir;    // 0 = [1] more sensitive (-TH), 1 = [2] less sensitive (+TH)
    logic [27:0] mask_banner_cnt;
    logic        mask_was_reset;
    logic [25:0] f_hold_cnt;
    logic [3:0]  persist_disp;   // Visual peak-hold of persist_cnt for readable LCD claps

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            key_s0        <= 16'h0000;
            key_s1        <= 16'h0000;
            key_stable    <= 16'h0000;
            key_pulse     <= 16'h0000;
            db_cnt        <= '0;
            mic_sel       <= 2'b00;
            steer_sel     <= 2'b00;
            th_banner_cnt   <= 28'd0;
            th_last_dir     <= 1'b0;
            mask_banner_cnt <= 28'd0;
            mask_was_reset  <= 1'b0;
            f_hold_cnt      <= 26'd0;
            persist_disp  <= 4'd0;
        end else begin
            key_s0    <= keypad_sw;
            key_s1    <= key_s0;
            key_pulse <= 16'h0000;

            if (db_cnt >= DEBOUNCE_TICKS - 1) begin
                db_cnt     <= '0;
                key_stable <= key_s1;
                key_pulse  <= key_s1 & ~key_stable;
            end else begin
                db_cnt <= db_cnt + 1'b1;
            end

            // Beam angle selection via keypad [0]=0 deg, [E]=-40 deg, [F]=+40 deg, or WebSocket UI!
            if (spim_steer_wr)      steer_sel <= spim_steer_val;
            else if (key_pulse[0])  steer_sel <= 2'b00;
            else if (key_pulse[14]) steer_sel <= 2'b01;
            else if (key_pulse[15]) steer_sel <= 2'b10;

            // 1.5 s confirmation banner when WebSocket applies/resets frequency mask
            if (spim_mask_updated) begin
                mask_banner_cnt <= TH_BANNER_TICKS[27:0];
                mask_was_reset  <= 1'b0;
            end else if (spim_mask_reset || key_pulse[11]) begin
                mask_banner_cnt <= TH_BANNER_TICKS[27:0];
                mask_was_reset  <= 1'b1;
            end else if (mask_banner_cnt != 28'd0) begin
                mask_banner_cnt <= mask_banner_cnt - 28'd1;
            end

            // Mentor 4:1 single-mic noise MUX selection via keypad [4]=M0 .. [7]=M3
            if (key_pulse[4])      mic_sel <= 2'b00;
            else if (key_pulse[5]) mic_sel <= 2'b01;
            else if (key_pulse[6]) mic_sel <= 2'b10;
            else if (key_pulse[7]) mic_sel <= 2'b11;

            // 1.5 s threshold banner trigger when [1] or [2] pressed
            if (key_pulse[1]) begin
                th_banner_cnt <= TH_BANNER_TICKS[27:0];
                th_last_dir   <= 1'b0; // Lower TH = More sensitive
            end else if (key_pulse[2]) begin
                th_banner_cnt <= TH_BANNER_TICKS[27:0];
                th_last_dir   <= 1'b1; // Higher TH = Less sensitive
            end else if (th_banner_cnt != 28'd0) begin
                th_banner_cnt <= th_banner_cnt - 28'd1;
            end

            // 0.6 s visual peak-hold on displayed F:X/8 (real Layer 3 stays instant!)
            if (learn_active || learn_settling) begin
                persist_disp <= 4'd0;
                f_hold_cnt   <= 26'd0;
            end else if (persist_cnt >= persist_disp && persist_cnt != 4'd0) begin
                persist_disp <= persist_cnt;
                f_hold_cnt   <= F_HOLD_TICKS[25:0];
            end else if (f_hold_cnt != 26'd0) begin
                f_hold_cnt <= f_hold_cnt - 26'd1;
            end else begin
                persist_disp <= persist_cnt;
            end
        end
    end

    assign learn_req       = key_pulse[10]; // [A] LEARN HEALTHY (0.5 s settle + 64 frames)
    assign unlearn_req     = key_pulse[3];  // [3] UNLEARN / clear saved baseline waveform
    assign mask_reset      = key_pulse[11]; // [B] Reset User Mask
    assign manual_dump_req = key_pulse[12]; // [C] Manual SRAM freeze + microSD dump
    assign ack_clear       = key_pulse[13]; // [D] ACK / Clear Fault + resume SRAM
    assign dds_clap_trig   = key_pulse[9];  // [9] Fire 40 ms clap burst in Sec 8.3 DDS mode
    assign thresh_dec      = key_pulse[1];  // [1] Threshold -25% (more sensitive)
    assign thresh_inc      = key_pulse[2];  // [2] Threshold +25% (less sensitive)

    // -------------------------------------------------------------------------
    // 2. Time-Multiplexed 14-Bit Binary -> 4-Digit BCD Engine (Double-Dabble)
    //    Converts 4 values round-robin: 0=RPM, 1=Hz, 2=L1, 3=TH (same >>4 scale!)
    // -------------------------------------------------------------------------
    wire [19:0] l1_shr4 = l1_score[23:4];
    wire [13:0] l1_disp = (l1_shr4 > 20'd9999) ? 14'd9999 : l1_shr4[13:0];
    wire [19:0] th_shr4 = l1_thresh[23:4];
    wire [13:0] th_disp = (th_shr4 > 20'd9999) ? 14'd9999 : th_shr4[13:0];

    logic [1:0]  bcd_ch;     // 0=RPM, 1=Hz, 2=L1, 3=TH
    logic [3:0]  bcd_bit;    // 0..14 (0=load, 1..14=shift, 15=store)
    logic [13:0] bcd_bin;
    logic [15:0] bcd_sr;

    logic [15:0] rpm_bcd, hz_bcd, l1_bcd, th_bcd;

    wire [3:0] d0_adj = (bcd_sr[3:0]   >= 4'd5) ? (bcd_sr[3:0]   + 4'd3) : bcd_sr[3:0];
    wire [3:0] d1_adj = (bcd_sr[7:4]   >= 4'd5) ? (bcd_sr[7:4]   + 4'd3) : bcd_sr[7:4];
    wire [3:0] d2_adj = (bcd_sr[11:8]  >= 4'd5) ? (bcd_sr[11:8]  + 4'd3) : bcd_sr[11:8];
    wire [3:0] d3_adj = (bcd_sr[15:12] >= 4'd5) ? (bcd_sr[15:12] + 4'd3) : bcd_sr[15:12];
    wire [15:0] bcd_adj = {d3_adj, d2_adj, d1_adj, d0_adj};

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            bcd_ch  <= 2'd0;
            bcd_bit <= 4'd0;
            bcd_bin <= 14'd0;
            bcd_sr  <= 16'd0;
            rpm_bcd <= 16'd0;
            hz_bcd  <= 16'd0;
            l1_bcd  <= 16'd0;
            th_bcd  <= 16'd0;
        end else if (bcd_bit == 4'd0) begin
            bcd_sr <= 16'd0;
            unique case (bcd_ch)
                2'd0: bcd_bin <= (rpm_est     > 14'd9999) ? 14'd9999 : rpm_est;
                2'd1: bcd_bin <= (dom_freq_hz > 14'd9999) ? 14'd9999 : dom_freq_hz;
                2'd2: bcd_bin <= l1_disp;
                2'd3: bcd_bin <= th_disp;
            endcase
            bcd_bit <= 4'd1;
        end else if (bcd_bit <= 4'd14) begin
            bcd_sr  <= {bcd_adj[14:0], bcd_bin[13]};
            bcd_bin <= {bcd_bin[12:0], 1'b0};
            bcd_bit <= bcd_bit + 4'd1;
        end else begin
            unique case (bcd_ch)
                2'd0: rpm_bcd <= bcd_sr;
                2'd1: hz_bcd  <= bcd_sr;
                2'd2: l1_bcd  <= bcd_sr;
                2'd3: th_bcd  <= bcd_sr;
            endcase
            bcd_ch  <= bcd_ch + 2'd1;
            bcd_bit <= 4'd0;
        end
    end

    // ASCII helpers
    function automatic logic [7:0] dig2ascii(input logic [3:0] d);
        return 8'h30 + {4'd0, d};
    endfunction

    // Fast 2-digit decimal split for 0..64 learn_frame_cnt (0 DSPs)
    logic [3:0] lf_t, lf_o;
    always_comb begin
        if (learn_frame_cnt >= 7'd60)      begin lf_t = 4'd6; lf_o = learn_frame_cnt - 7'd60; end
        else if (learn_frame_cnt >= 7'd50) begin lf_t = 4'd5; lf_o = learn_frame_cnt - 7'd50; end
        else if (learn_frame_cnt >= 7'd40) begin lf_t = 4'd4; lf_o = learn_frame_cnt - 7'd40; end
        else if (learn_frame_cnt >= 7'd30) begin lf_t = 4'd3; lf_o = learn_frame_cnt - 7'd30; end
        else if (learn_frame_cnt >= 7'd20) begin lf_t = 4'd2; lf_o = learn_frame_cnt - 7'd20; end
        else if (learn_frame_cnt >= 7'd10) begin lf_t = 4'd1; lf_o = learn_frame_cnt - 7'd10; end
        else                               begin lf_t = 4'd0; lf_o = learn_frame_cnt[3:0];    end
    end

    wire [7:0]  mode_ch = sw[0] ? "1" : "4";
    wire [7:0]  mic_ch  = 8'h30 + {6'd0, mic_sel};
    wire [23:0] mode_3c = sw[7] ? "DDS" : (sw[0] ? {"1M", mic_ch} : "4M ");
    wire [7:0]  p_ch      = (persist_disp >= 4'd8) ? "8" : dig2ascii(persist_disp);
    wire        show_th   = (th_banner_cnt != 28'd0);
    wire        show_mask = (mask_banner_cnt != 28'd0);

    // -------------------------------------------------------------------------
    // 3. 16x2 Character LCD Screen Mux (30 Hz flicker-free refresh!)
    // -------------------------------------------------------------------------
    always_comb begin
        if (learn_settling) begin
            lcd_line0 = "LEARN STARTING..";
            lcd_line1 = "RELEASE [A] NOW ";
        end else if (learn_active) begin
            lcd_line0 = "LEARNING BASE...";
            lcd_line1 = {"FRAME ", dig2ascii(lf_t), dig2ascii(lf_o), "/64  OK "};
        end else if (show_mask) begin
            lcd_line0 = mask_was_reset ? "FREQ MASK RESET " : "MASK UPDATED OK ";
            lcd_line1 = mask_was_reset ? "FACTORY 1X BANDS" : "FPGA BRAM ACTIVE";
        end else if (!baseline_valid) begin
            lcd_line0 = sw[7] ? "DDS FALLBACK 8.3" : {"ACOUSTICORE ", mode_3c, " "};
            lcd_line1 = show_th
                        ? {"TH:", dig2ascii(th_bcd[15:12]), dig2ascii(th_bcd[11:8]),
                           dig2ascii(th_bcd[7:4]), dig2ascii(th_bcd[3:0]),
                           th_last_dir ? "  SENS - " : "  SENS + "}
                        : "PRESS [A] LEARN ";
        end else if (fault_latched) begin
            unique case (fault_type)
                3'd1:    lcd_line0 = "!FAULT: IMBAL 1X";
                3'd2:    lcd_line0 = "!FAULT: MISAL 2X";
                3'd3:    lcd_line0 = "!FAULT: RUB   3X";
                3'd4:    lcd_line0 = "!FAULT: BEARING ";
                default: lcd_line0 = "!FAULT: ANOMALY ";
            endcase
            lcd_line1 = show_th
                        ? {"TH:", dig2ascii(th_bcd[15:12]), dig2ascii(th_bcd[11:8]),
                           dig2ascii(th_bcd[7:4]), dig2ascii(th_bcd[3:0]),
                           th_last_dir ? "  SENS - " : "  SENS + "}
                        : {"L1:", dig2ascii(l1_bcd[15:12]), dig2ascii(l1_bcd[11:8]),
                           dig2ascii(l1_bcd[7:4]), dig2ascii(l1_bcd[3:0]), "  [D]ACK "};
        end else begin
            lcd_line0 = {"OK ", mode_3c, " RPM:", dig2ascii(rpm_bcd[15:12]),
                         dig2ascii(rpm_bcd[11:8]), dig2ascii(rpm_bcd[7:4]),
                         dig2ascii(rpm_bcd[3:0]), " "};
            lcd_line1 = show_th
                        ? {"TH:", dig2ascii(th_bcd[15:12]), dig2ascii(th_bcd[11:8]),
                           dig2ascii(th_bcd[7:4]), dig2ascii(th_bcd[3:0]),
                           th_last_dir ? "  SENS - " : "  SENS + "}
                        : {"L1:", dig2ascii(l1_bcd[15:12]), dig2ascii(l1_bcd[11:8]),
                           dig2ascii(l1_bcd[7:4]), dig2ascii(l1_bcd[3:0]),
                           "  F:", p_ch, "/8  "};
        end
    end

    // -------------------------------------------------------------------------
    // 4. MAX7219 4-Digit 7-Seg Output (S3 DOWN = Dominant Hz, S3 UP = RPM)
    // -------------------------------------------------------------------------
    wire [15:0] active_bcd = sw[2] ? rpm_bcd : hz_bcd;
    assign seg_d3 = active_bcd[15:12];
    assign seg_d2 = active_bcd[11:8];
    assign seg_d1 = active_bcd[7:4];
    assign seg_d0 = active_bcd[3:0];
    assign seg_dp = 4'b0000;

    // -------------------------------------------------------------------------
    // 5. Buzzer (2048 Hz) & Relay K1 Actuators (Auto-muted when S4 UP!)
    // -------------------------------------------------------------------------
    assign buzzer_en = fault_latched;
    assign relay_en  = fault_latched;
endmodule
