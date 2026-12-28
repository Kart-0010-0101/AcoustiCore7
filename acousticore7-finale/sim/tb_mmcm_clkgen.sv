`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.1.3 Self-Checking Testbench: Dual MMCM + Top
// Verifies exact 100.000 MHz clk_sys and 12.288000 MHz clk_aud from 24.000 MHz.
// =============================================================================
module tb_mmcm_clkgen;
    logic       clk_24mhz = 1'b0;
    logic [7:0] slide_sw  = 8'h00;
    logic [7:0] led;
    logic       lcd_rw, sram_ce_n, sram_oe_n, sram_we_n, sram_ub_n, sram_lb_n;
    logic       adc_cs, esp_cs, buzzer, relay_out;

    // 24.000 MHz clock -> half period = 20.833333 ns
    always #20.833333 clk_24mhz = ~clk_24mhz;

    acousticore7_top #(
        .SYS_HALF_SEC_TICKS (100), // Scaled for fast sim: 1 us half-period @ 100 MHz
        .AUD_HALF_SEC_TICKS (12)   // Scaled for fast sim: ~0.98 us half-period @ 12.288 MHz
    ) dut (.*);

    realtime t0, t1, per_sys, per_aud, f_sys_mhz, f_aud_mhz;

    initial begin
        $display("[TB 1.1.3] Starting dual-MMCM bring-up simulation...");

        // Verify mandatory safety ties immediately
        #5;
        if (lcd_rw !== 1'b0 || sram_ub_n !== 1'b0 || sram_lb_n !== 1'b0 ||
            sram_ce_n !== 1'b1 || adc_cs !== 1'b1 || esp_cs !== 1'b1) begin
            $fatal(1, "[FAIL] Hardware safety tie mismatch!");
        end

        // Wait for both MMCMs to lock (with timeout)
        fork
            begin
                wait (dut.mmcm_locked === 1'b1);
            end
            begin
                #100_000;
                $fatal(1, "[FAIL] Timed out waiting for dual MMCM lock!");
            end
        join_any
        disable fork;

        $display("[TB 1.1.3] Dual MMCM locked at t = %0.2f ns", $realtime);

        // Wait for both reset synchronizers to release
        wait (dut.rst_sys_n === 1'b1 && dut.rst_aud_n === 1'b1);
        $display("[TB 1.1.3] Both domain resets released cleanly.");

        // Measure clk_sys period over 10 cycles
        @(posedge dut.clk_sys);
        t0 = $realtime;
        repeat (10) @(posedge dut.clk_sys);
        t1 = $realtime;
        per_sys   = (t1 - t0) / 10.0;
        f_sys_mhz = 1000.0 / per_sys;

        // Measure clk_aud period over 10 cycles
        @(posedge dut.clk_aud);
        t0 = $realtime;
        repeat (10) @(posedge dut.clk_aud);
        t1 = $realtime;
        per_aud   = (t1 - t0) / 10.0;
        f_aud_mhz = 1000.0 / per_aud;

        $display("[TB 1.1.3] clk_sys = %0.4f MHz (period = %0.4f ns, expected 100.0000 MHz)", f_sys_mhz, per_sys);
        $display("[TB 1.1.3] clk_aud = %0.4f MHz (period = %0.4f ns, expected  12.2880 MHz)", f_aud_mhz, per_aud);

        if (f_sys_mhz < 99.9 || f_sys_mhz > 100.1)
            $fatal(1, "[FAIL] clk_sys out of spec: %0.4f MHz", f_sys_mhz);
        if (f_aud_mhz < 12.28 || f_aud_mhz > 12.295)
            $fatal(1, "[FAIL] clk_aud out of spec: %0.4f MHz", f_aud_mhz);

        // Verify both heartbeat LEDs toggle cleanly
        wait (led[1] === 1'b1);
        wait (led[2] === 1'b1);
        $display("[TB 1.1.3] Heartbeat LEDs (led[1], led[2]) toggled cleanly; led[0] locked = %b", led[0]);

        // Verify SS0=1 switch passthrough mode
        slide_sw = 8'b1010_0101;
        #20;
        if (led !== 8'b1010_0101)
            $fatal(1, "[FAIL] SS0=1 passthrough mismatch: got %b", led);

        $display("[PASS] Task 1.1.3 dual-MMCM + bring-up top verified!");
        $finish;
    end
endmodule
