`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.1.3: Exact Dual-MMCM Clock Generator
// Input : 24.000 MHz MEMS oscillator (ASDM1-24MHz, Pin D13)
// Output: clk_sys = 100.000000 MHz (VCO = 24 * 37.5 / 1 = 900 MHz, / 9.0)
//         clk_aud =  12.288000 MHz (VCO = 24 * 32.0 / 1 = 768 MHz, / 62.5)
// Both VCO frequencies sit cleanly inside Artix-7 -1 range [600, 1200] MHz (DS181).
// ponytail: Direct MMCME2_ADV primitives avoid Clocking Wizard GUI/IP churn.
// =============================================================================
module mmcm_clkgen (
    input  logic clk_24mhz,
    output logic clk_sys,     // Exact 100.000 MHz (Path 1/2/3 & UI)
    output logic clk_aud,     // Exact  12.288 MHz (4x INMP441 I2S: /4=3.072M, /256=48k)
    output logic locked,      // High when BOTH MMCMs are locked
    output logic rst_sys_n,   // Sync-deassert active-low reset in clk_sys domain
    output logic rst_aud_n    // Sync-deassert active-low reset in clk_aud domain
);
    logic clk_24m_ibuf;
    logic clk_24m_bufg;

    IBUF u_ibuf_clk24 (
        .I (clk_24mhz),
        .O (clk_24m_ibuf)
    );

    // Route single 24 MHz oscillator cleanly to both CMT/MMCM sites
    BUFG u_bufg_clk24 (
        .I (clk_24m_ibuf),
        .O (clk_24m_bufg)
    );

    // -------------------------------------------------------------------------
    // MMCM_0: 24.000 MHz x 37.5 / 1 = 900.000 MHz VCO -> / 9.0 = 100.000 MHz
    // -------------------------------------------------------------------------
    logic clk_sys_fb_raw, clk_sys_fb_buf;
    logic clk_sys_raw;
    logic locked_sys;

    MMCME2_ADV #(
        .BANDWIDTH            ("OPTIMIZED"),
        .COMPENSATION         ("ZHOLD"),
        .STARTUP_WAIT         ("FALSE"),
        .DIVCLK_DIVIDE        (1),
        .CLKFBOUT_MULT_F      (37.500),
        .CLKFBOUT_PHASE       (0.000),
        .CLKIN1_PERIOD        (41.667),
        .CLKOUT0_DIVIDE_F     (9.000),
        .CLKOUT0_DUTY_CYCLE   (0.500),
        .CLKOUT0_PHASE        (0.000)
    ) u_mmcm_sys (
        .CLKFBOUT             (clk_sys_fb_raw),
        .CLKFBOUTB            (),
        .CLKOUT0              (clk_sys_raw),
        .CLKOUT0B             (),
        .CLKOUT1              (),
        .CLKOUT1B             (),
        .CLKOUT2              (),
        .CLKOUT2B             (),
        .CLKOUT3              (),
        .CLKOUT3B             (),
        .CLKOUT4              (),
        .CLKOUT5              (),
        .CLKOUT6              (),
        .CLKFBIN              (clk_sys_fb_buf),
        .CLKIN1               (clk_24m_bufg),
        .CLKIN2               (1'b0),
        .CLKINSEL             (1'b1),
        .DADDR                (7'd0),
        .DCLK                 (1'b0),
        .DEN                  (1'b0),
        .DI                   (16'd0),
        .DO                   (),
        .DRDY                 (),
        .DWE                  (1'b0),
        .PSCLK                (1'b0),
        .PSEN                 (1'b0),
        .PSINCDEC             (1'b0),
        .PSDONE               (),
        .LOCKED               (locked_sys),
        .CLKINSTOPPED         (),
        .CLKFBSTOPPED         (),
        .PWRDWN               (1'b0),
        .RST                  (1'b0)
    );

    BUFG u_bufg_sys_fb  (.I(clk_sys_fb_raw), .O(clk_sys_fb_buf));
    BUFG u_bufg_clk_sys (.I(clk_sys_raw),    .O(clk_sys));

    // -------------------------------------------------------------------------
    // MMCM_1: 24.000 MHz x 32.0 / 1 = 768.000 MHz VCO -> / 62.5 = 12.288000 MHz
    // -------------------------------------------------------------------------
    logic clk_aud_fb_raw, clk_aud_fb_buf;
    logic clk_aud_raw;
    logic locked_aud;

    MMCME2_ADV #(
        .BANDWIDTH            ("OPTIMIZED"),
        .COMPENSATION         ("ZHOLD"),
        .STARTUP_WAIT         ("FALSE"),
        .DIVCLK_DIVIDE        (1),
        .CLKFBOUT_MULT_F      (32.000),
        .CLKFBOUT_PHASE       (0.000),
        .CLKIN1_PERIOD        (41.667),
        .CLKOUT0_DIVIDE_F     (62.500),
        .CLKOUT0_DUTY_CYCLE   (0.500),
        .CLKOUT0_PHASE        (0.000)
    ) u_mmcm_aud (
        .CLKFBOUT             (clk_aud_fb_raw),
        .CLKFBOUTB            (),
        .CLKOUT0              (clk_aud_raw),
        .CLKOUT0B             (),
        .CLKOUT1              (),
        .CLKOUT1B             (),
        .CLKOUT2              (),
        .CLKOUT2B             (),
        .CLKOUT3              (),
        .CLKOUT3B             (),
        .CLKOUT4              (),
        .CLKOUT5              (),
        .CLKOUT6              (),
        .CLKFBIN              (clk_aud_fb_buf),
        .CLKIN1               (clk_24m_bufg),
        .CLKIN2               (1'b0),
        .CLKINSEL             (1'b1),
        .DADDR                (7'd0),
        .DCLK                 (1'b0),
        .DEN                  (1'b0),
        .DI                   (16'd0),
        .DO                   (),
        .DRDY                 (),
        .DWE                  (1'b0),
        .PSCLK                (1'b0),
        .PSEN                 (1'b0),
        .PSINCDEC             (1'b0),
        .PSDONE               (),
        .LOCKED               (locked_aud),
        .CLKINSTOPPED         (),
        .CLKFBSTOPPED         (),
        .PWRDWN               (1'b0),
        .RST                  (1'b0)
    );

    BUFG u_bufg_aud_fb  (.I(clk_aud_fb_raw), .O(clk_aud_fb_buf));
    BUFG u_bufg_clk_aud (.I(clk_aud_raw),    .O(clk_aud));

    assign locked = locked_sys & locked_aud;

    // Async-assert, sync-deassert 2-FF reset synchronizers per clock domain
    (* ASYNC_REG = "TRUE" *) logic [1:0] rst_sys_sync = 2'b00;
    always_ff @(posedge clk_sys or negedge locked) begin
        if (!locked) rst_sys_sync <= 2'b00;
        else         rst_sys_sync <= {rst_sys_sync[0], 1'b1};
    end
    assign rst_sys_n = rst_sys_sync[1];

    (* ASYNC_REG = "TRUE" *) logic [1:0] rst_aud_sync = 2'b00;
    always_ff @(posedge clk_aud or negedge locked) begin
        if (!locked) rst_aud_sync <= 2'b00;
        else         rst_aud_sync <= {rst_aud_sync[0], 1'b1};
    end
    assign rst_aud_n = rst_aud_sync[1];
endmodule
