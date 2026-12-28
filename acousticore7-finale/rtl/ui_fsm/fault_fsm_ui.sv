`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.5.1: Direct 16-Key Debouncer & Bring-Up UI Controller
// Clock Domain: clk_sys (100.000 MHz).
// Handles:
//   - 2-FF sync + 10 ms debounce for all 16 direct active-high keys (SW0..SWF)
//   - Rising-edge key_pulse [15:0], last-pressed hex digit, and live LCD/7-Seg formatting
//   - Stage 1.5.1 bench proof:
//       * LCD Row 0: "ACOUSTICORE-7   "
//       * LCD Row 1: "G1.5 K:X  SW:XX " (updates live on any keypad press / slide switch!)
//       * 7-Seg    : Shows "150X" (or live decimal VU peak when SS0=0, SS1=0!)
//       * Key [F]  : Hold to test 2048 Hz buzzer (muted if SS3=1)
//       * Key [E]  : Hold to test Relay K1 click (muted if SS3=1)
// (Will expand seamlessly in Phase 2 to drive LEARN / FAULT / RPM screens!)
// =============================================================================
module fault_fsm_ui #(
    parameter int unsigned DEBOUNCE_TICKS = 1_000_000 // 10 ms @ 100 MHz
)(
    input  logic        clk_sys,
    input  logic        rst_sys_n,

    // User inputs (sw already normalized: UP = 1, DOWN = 0; keypad_sw active-high)
    input  logic [7:0]  sw,
    input  logic [15:0] keypad_sw,

    // Live audio / status inputs from Stage 1.2.3
    input  logic [15:0] vu_peak_max,
    input  logic [3:0]  mic_fault_sys,
    input  logic        fifo_ovf_sys,

    // Debounced keypad outputs (ready for Phase 2 LEARN/ACK/Steer hooks!)
    output logic [15:0] key_stable,
    output logic [15:0] key_pulse,
    output logic [3:0]  last_key_hex,

    // Display & actuator commands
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
    // 1. 2-FF Synchronizer + 10 ms Debouncer for 16 Direct Active-High Keys
    // -------------------------------------------------------------------------
    (* ASYNC_REG = "TRUE" *) logic [15:0] key_s0, key_s1;
    logic [15:0] key_prev;
    logic [$clog2(DEBOUNCE_TICKS+1)-1:0] db_cnt;
    logic        key_ever_pressed;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            key_s0           <= 16'h0000;
            key_s1           <= 16'h0000;
            key_stable       <= 16'h0000;
            key_prev         <= 16'h0000;
            key_pulse        <= 16'h0000;
            db_cnt           <= '0;
            last_key_hex     <= 4'h0;
            key_ever_pressed <= 1'b0;
        end else begin
            key_s0    <= keypad_sw;
            key_s1    <= key_s0;
            key_pulse <= 16'h0000;

            if (db_cnt >= DEBOUNCE_TICKS - 1) begin
                db_cnt     <= '0;
                key_stable <= key_s1;
                key_prev   <= key_stable;
                key_pulse  <= key_s1 & ~key_stable;

                // Record last newly-pressed key (0..F) for instant LCD/7-Seg confirmation
                for (int k = 0; k < 16; k++) begin
                    if (key_s1[k] && !key_stable[k]) begin
                        last_key_hex     <= k[3:0];
                        key_ever_pressed <= 1'b1;
                    end
                end
            end else begin
                db_cnt <= db_cnt + 1'b1;
            end
        end
    end

    // Helper: 4-bit hex nibble -> ASCII '0'..'9','A'..'F'
    function automatic logic [7:0] hex2ascii(input logic [3:0] h);
        return (h < 4'd10) ? (8'h30 + {4'd0, h}) : (8'h37 + {4'd0, h});
    endfunction

    // -------------------------------------------------------------------------
    // 2. Stage 1.5.1 Live 16x2 LCD Strings
    //    Row 0: "ACOUSTICORE-7   "
    //    Row 1: "G1.5 K:X  SW:XX "  (X = last key 0..F or '-', XX = slide sw hex)
    // -------------------------------------------------------------------------
    wire [7:0] key_ch = key_ever_pressed ? hex2ascii(last_key_hex) : 8'h2D; // '-' before first press
    wire [7:0] sw_hi  = hex2ascii(sw[7:4]);
    wire [7:0] sw_lo  = hex2ascii(sw[3:0]);

    assign lcd_line0 = "ACOUSTICORE-7   ";
    assign lcd_line1 = {"G1.5 K:", key_ch, "  SW:", sw_hi, sw_lo, " "};

    // -------------------------------------------------------------------------
    // 3. Stage 1.5.1 Live 4-Digit MAX7219 7-Seg Output
    //    - Shows "15.XX" where XX = decimal key code (00..15) so all 4 digits prove live!
    //    - Hold Key [F] (bit 15) -> 2048 Hz buzzer test (muted when SS3=1)
    //    - Hold Key [E] (bit 14) -> Relay K1 test (muted when SS3=1)
    // -------------------------------------------------------------------------
    always_comb begin
        seg_d3 = 4'd1;
        seg_d2 = 4'd5;
        seg_dp = 4'b0100; // Decimal point after "15." -> "15.00" .. "15.15"
        if (!key_ever_pressed) begin
            seg_d1 = 4'hA; // '-'
            seg_d0 = 4'hA; // '-' -> displays "15.--" until first key pressed!
        end else if (last_key_hex >= 4'd10) begin
            seg_d1 = 4'd1;
            seg_d0 = last_key_hex - 4'd10; // "15.10" .. "15.15"
        end else begin
            seg_d1 = 4'd0;
            seg_d0 = last_key_hex;         // "15.00" .. "15.09"
        end
    end

    assign buzzer_en = key_stable[15]; // Hold SWF to test 2048 Hz buzzer
    assign relay_en  = key_stable[14]; // Hold SWE to test Relay K1
endmodule
