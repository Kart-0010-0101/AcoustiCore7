`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Top-Level Module (Stage 1.1.3 Bring-Up)
// Hardware Proof on Anmaya Compact Board (XC7A35T-FTG256-1, 0 external wires):
//   - SS0 = 0 (Normal): LED1 = MMCM locked, LED2 = 1 Hz (100 MHz), LED3 = 1 Hz (12.288 MHz),
//                       LED4..LED8 = SS3..SS7 direct test.
//   - SS0 = 1 (Sanity): LED1..LED8 = SS0..SS7 direct passthrough (Training Slide 10).
// Enforces all mandatory Day-1 hardware safety ties (lcd_rw=0, sram_ub/lb=0, CS high).
// =============================================================================
module acousticore7_top #(
    parameter int unsigned SYS_HALF_SEC_TICKS = 50_000_000, // 0.5 s @ 100.000 MHz
    parameter int unsigned AUD_HALF_SEC_TICKS =  6_144_000  // 0.5 s @  12.288 MHz
)(
    input  logic       clk_24mhz,
    input  logic [7:0] slide_sw,
    output logic [7:0] led,

    // Mandatory Day-1 hardware safety pins
    output logic       lcd_rw,
    output logic       sram_ce_n,
    output logic       sram_oe_n,
    output logic       sram_we_n,
    output logic       sram_ub_n,
    output logic       sram_lb_n,
    output logic       adc_cs,
    output logic       esp_cs,
    output logic       buzzer,
    output logic       relay_out
);
    // -------------------------------------------------------------------------
    // Mandatory Day-1 Safety Ties
    // -------------------------------------------------------------------------
    assign lcd_rw    = 1'b0; // Write-only 5V LCD protection (NEVER drive 1!)
    assign sram_ce_n = 1'b1; // SRAM deselected until Path 3
    assign sram_oe_n = 1'b1;
    assign sram_we_n = 1'b1;
    assign sram_ub_n = 1'b0; // Byte lanes permanently enabled (per manual)
    assign sram_lb_n = 1'b0;
    assign adc_cs    = 1'b1; // Keep shared SPIm slaves deselected
    assign esp_cs    = 1'b1;
    assign buzzer    = 1'b0;
    assign relay_out = 1'b0;

    // -------------------------------------------------------------------------
    // Dual-MMCM Clock Generation (100.000 MHz + 12.288000 MHz)
    // -------------------------------------------------------------------------
    logic clk_sys, clk_aud;
    logic mmcm_locked;
    logic rst_sys_n, rst_aud_n;

    mmcm_clkgen u_clkgen (
        .clk_24mhz (clk_24mhz),
        .clk_sys   (clk_sys),
        .clk_aud   (clk_aud),
        .locked    (mmcm_locked),
        .rst_sys_n (rst_sys_n),
        .rst_aud_n (rst_aud_n)
    );

    // -------------------------------------------------------------------------
    // 1 Hz Heartbeat in clk_sys (100.000 MHz) Domain -> LED2 (led[1])
    // -------------------------------------------------------------------------
    logic [25:0] cnt_sys;
    logic        hb_sys;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            cnt_sys <= 26'd0;
            hb_sys  <= 1'b0;
        end else if (cnt_sys == SYS_HALF_SEC_TICKS - 1) begin
            cnt_sys <= 26'd0;
            hb_sys  <= ~hb_sys;
        end else begin
            cnt_sys <= cnt_sys + 26'd1;
        end
    end

    // -------------------------------------------------------------------------
    // 1 Hz Heartbeat in clk_aud (12.288000 MHz) Domain -> LED3 (led[2])
    // Blinks in exact 1 Hz lockstep with LED2 to prove exact 12.288 MHz lock!
    // -------------------------------------------------------------------------
    logic [22:0] cnt_aud;
    logic        hb_aud;

    always_ff @(posedge clk_aud or negedge rst_aud_n) begin
        if (!rst_aud_n) begin
            cnt_aud <= 23'd0;
            hb_aud  <= 1'b0;
        end else if (cnt_aud == AUD_HALF_SEC_TICKS - 1) begin
            cnt_aud <= 23'd0;
            hb_aud  <= ~hb_aud;
        end else begin
            cnt_aud <= cnt_aud + 23'd1;
        end
    end

    // -------------------------------------------------------------------------
    // Onboard LED Status Mux (SS0=1 -> direct switch check, SS0=0 -> MMCM proof)
    // -------------------------------------------------------------------------
    always_comb begin
        if (slide_sw[0]) begin
            led = slide_sw;
        end else begin
            led[0]   = mmcm_locked;
            led[1]   = hb_sys;
            led[2]   = hb_aud;
            led[7:3] = slide_sw[7:3];
        end
    end
endmodule
