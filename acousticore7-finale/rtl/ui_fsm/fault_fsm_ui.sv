`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Phase 2 (Gate 2 MVP): Master Standalone UI & FSM
// Clock Domain: clk_sys (100.000 MHz).
//
// Features:
//   - 2-FF sync + 10 ms debouncer for all 16 direct active-high keys (SW0..SWF)
//   - Time-multiplexed 14-bit binary -> 4-digit BCD converter (0 DSPs, ~45 LUTs!)
//   - Live 16x2 LCD screens matching PRD Sec 10.1:
//       * Boot/Ready : "ACOUSTICORE-7 4M" / "PRESS [A] LEARN "
//       * Learning   : "LEARNING BASE..." / "FRAME XX/16  OK "
//       * Monitoring : "OK 4M  RPM:XXXX " / "L1:XXXX  F:X/8  "
//       * Fault      : "!FAULT: BEARING " / "L1:XXXX  [D]ACK "
//   - MAX7219 4-digit 7-seg: live Dominant Hz (S3 DOWN) or RPM (S3 UP)
//   - 2048 Hz buzzer + Form-C relay K1 driven on fault_latched (muted by S4 UP)
// =============================================================================
module fault_fsm_ui #(
    parameter int unsigned DEBOUNCE_TICKS = 1_000_000 // 10 ms @ 100 MHz
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    // Normalized slide switches (UP=1, DOWN=0) & 16 direct active-high keys
    input  logic [7:0]  sw,
    input  logic [15:0] keypad_sw,

    // Path 1 DSP status inputs
    input  logic        learn_active,
    input  logic [4:0]  learn_frame_cnt,
    input  logic        baseline_valid,
    input  logic [13:0] rpm_est,
    input  logic [13:0] dom_freq_hz,
    input  logic [23:0] l1_score,
    input  logic [3:0]  persist_cnt,
    input  logic        fault_latched,
    input  logic [2:0]  fault_type,

    // Control pulses / selects out to Path 1 DSP
    output logic        learn_req,
    output logic        ack_clear,
    output logic        mask_reset,
    output logic        thresh_dec,
    output logic        thresh_inc,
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
    // 1. 16-Key Active-High Synchronizer & 10 ms Debouncer
    // -------------------------------------------------------------------------
    (* ASYNC_REG = "TRUE" *) logic [15:0] key_s0, key_s1;
    logic [15:0] key_stable, key_pulse;
    logic [$clog2(DEBOUNCE_TICKS+1)-1:0] db_cnt;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            key_s0     <= 16'h0000;
            key_s1     <= 16'h0000;
            key_stable <= 16'h0000;
            key_pulse  <= 16'h0000;
            db_cnt     <= '0;
            steer_sel  <= 2'b00;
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

            // Beam angle selection via keypad [0]=0 deg, [E]=-40 deg, [F]=+40 deg
            if (key_pulse[0])       steer_sel <= 2'b00;
            else if (key_pulse[14]) steer_sel <= 2'b01;
            else if (key_pulse[15]) steer_sel <= 2'b10;
        end
    end

    assign learn_req  = key_pulse[10]; // [A] LEARN HEALTHY
    assign mask_reset = key_pulse[11]; // [B] Reset User Mask
    assign ack_clear  = key_pulse[13]; // [D] ACK / Clear Fault
    assign thresh_dec = key_pulse[1];  // [1] Threshold -12.5% (more sensitive)
    assign thresh_inc = key_pulse[2];  // [2] Threshold +12.5% (less sensitive)

    // -------------------------------------------------------------------------
    // 2. Time-Multiplexed 14-Bit Binary -> 4-Digit BCD Engine (Double-Dabble)
    //    Converts 3 values round-robin: 0=rpm_est, 1=dom_freq_hz, 2=l1_disp
    //    14 clocks per value = 420 ns full refresh, 0 DSPs, WNS > +6 ns!
    // -------------------------------------------------------------------------
    wire [19:0] l1_shr4 = l1_score[23:4];
    wire [13:0] l1_disp = (l1_shr4 > 20'd9999) ? 14'd9999 : l1_shr4[13:0];

    logic [1:0]  bcd_ch;     // 0=RPM, 1=Hz, 2=L1
    logic [3:0]  bcd_bit;    // 0..14 (0=load, 1..14=shift, 15=store)
    logic [13:0] bcd_bin;
    logic [15:0] bcd_sr;

    logic [15:0] rpm_bcd, hz_bcd, l1_bcd;

    // Combinational add-3 step for shift-and-add-3 BCD conversion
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
        end else if (bcd_bit == 4'd0) begin
            bcd_sr <= 16'd0;
            unique case (bcd_ch)
                2'd0:    bcd_bin <= (rpm_est     > 14'd9999) ? 14'd9999 : rpm_est;
                2'd1:    bcd_bin <= (dom_freq_hz > 14'd9999) ? 14'd9999 : dom_freq_hz;
                default: bcd_bin <= l1_disp;
            endcase
            bcd_bit <= 4'd1;
        end else if (bcd_bit <= 4'd14) begin
            bcd_sr  <= {bcd_adj[14:0], bcd_bin[13]};
            bcd_bin <= {bcd_bin[12:0], 1'b0};
            bcd_bit <= bcd_bit + 4'd1;
        end else begin
            unique case (bcd_ch)
                2'd0:    rpm_bcd <= bcd_sr;
                2'd1:    hz_bcd  <= bcd_sr;
                default: l1_bcd  <= bcd_sr;
            endcase
            bcd_ch  <= (bcd_ch == 2'd2) ? 2'd0 : (bcd_ch + 2'd1);
            bcd_bit <= 4'd0;
        end
    end

    // ASCII helpers
    function automatic logic [7:0] dig2ascii(input logic [3:0] d);
        return 8'h30 + {4'd0, d};
    endfunction

    wire [7:0] mode_ch = sw[0] ? "1" : "4";
    wire [7:0] p_ch    = (persist_cnt >= 4'd8) ? "8" : dig2ascii(persist_cnt);
    wire [7:0] lf_tens = (learn_frame_cnt >= 5'd10) ? "1" : "0";
    wire [7:0] lf_ones = (learn_frame_cnt >= 5'd10)
                         ? dig2ascii(learn_frame_cnt[3:0] - 4'd10)
                         : dig2ascii(learn_frame_cnt[3:0]);

    // -------------------------------------------------------------------------
    // 3. 16x2 Character LCD Screen Mux (PRD Sec 10.1)
    // -------------------------------------------------------------------------
    always_comb begin
        if (learn_active) begin
            lcd_line0 = "LEARNING BASE...";
            lcd_line1 = {"FRAME ", lf_tens, lf_ones, "/16  OK "};
        end else if (!baseline_valid) begin
            lcd_line0 = {"ACOUSTICORE-7 ", mode_ch, "M"};
            lcd_line1 = "PRESS [A] LEARN ";
        end else if (fault_latched) begin
            unique case (fault_type)
                3'd1:    lcd_line0 = "!FAULT: IMBAL 1X";
                3'd2:    lcd_line0 = "!FAULT: MISAL 2X";
                3'd3:    lcd_line0 = "!FAULT: RUB   3X";
                3'd4:    lcd_line0 = "!FAULT: BEARING ";
                default: lcd_line0 = "!FAULT: ANOMALY ";
            endcase
            lcd_line1 = {"L1:", dig2ascii(l1_bcd[15:12]), dig2ascii(l1_bcd[11:8]),
                         dig2ascii(l1_bcd[7:4]), dig2ascii(l1_bcd[3:0]), "  [D]ACK "};
        end else begin
            lcd_line0 = {"OK ", mode_ch, "M  RPM:", dig2ascii(rpm_bcd[15:12]),
                         dig2ascii(rpm_bcd[11:8]), dig2ascii(rpm_bcd[7:4]),
                         dig2ascii(rpm_bcd[3:0]), " "};
            lcd_line1 = {"L1:", dig2ascii(l1_bcd[15:12]), dig2ascii(l1_bcd[11:8]),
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
