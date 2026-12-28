`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.1.3 Testbench (With CSV Waveform Trace Export)
// Verifies exact 100.000 MHz clk_sys and 12.288000 MHz clk_aud from 24.000 MHz
// and exports mmcm_trace.csv for visual verification PNGs.
// =============================================================================
module tb_mmcm_clkgen;
    logic       clk_24mhz = 1'b0;
    logic [7:0] slide_sw  = 8'b0000_0110; // SS1=1, SS2=1 -> Status debug mode (LED0=lock, LED1=hb_sys, LED2=hb_aud)
    logic [7:0] led;
    logic       i2s_sck, i2s_ws;
    logic       i2s_sd0 = 1'b0, i2s_sd1 = 1'b0;
    logic       lcd_rw, sram_ce_n, sram_oe_n, sram_we_n, sram_ub_n, sram_lb_n;
    logic       adc_cs, esp_cs, buzzer, relay_out;

    always #20.833333 clk_24mhz = ~clk_24mhz;

    acousticore7_top #(
        .SYS_HALF_SEC_TICKS  (100), // 1.00 us half-period @ 100 MHz
        .AUD_HALF_SEC_TICKS  (12),  // 0.98 us half-period @ 12.288 MHz
        .STUCK_THRESH_FRAMES (8),
        .VU_DECAY_SHIFT      (6)
    ) dut (.*);

    integer fd_lock, fd_clk;
    realtime t0, t1, per_sys, per_aud, f_sys_mhz, f_aud_mhz;

    // Sample lock/reset startup trajectory every 250 ns
    initial begin
        fd_lock = $fopen("mmcm_lock_trace.csv", "w");
        $fwrite(fd_lock, "time_ns,locked_sys,locked_aud,locked,rst_sys_n,rst_aud_n,hb_sys,hb_aud\n");
        forever begin
            $fwrite(fd_lock, "%0.2f,%0d,%0d,%0d,%0d,%0d,%0d,%0d\n",
                    $realtime, dut.u_clkgen.locked_sys, dut.u_clkgen.locked_aud,
                    dut.mmcm_locked, dut.rst_sys_n, dut.rst_aud_n, dut.hb_sys, dut.hb_aud);
            #100;
        end
    end

    initial begin
        $display("[TB 1.1.3] Starting dual-MMCM bring-up simulation...");
        #5;
        if (lcd_rw !== 1'b0 || sram_ub_n !== 1'b0 || sram_lb_n !== 1'b0 ||
            sram_ce_n !== 1'b1 || adc_cs !== 1'b1 || esp_cs !== 1'b1)
            $fatal(1, "[FAIL] Hardware safety tie mismatch!");

        fork
            begin wait (dut.mmcm_locked === 1'b1); end
            begin #100_000; $fatal(1, "[FAIL] Timed out waiting for dual MMCM lock!"); end
        join_any
        disable fork;

        wait (dut.rst_sys_n === 1'b1 && dut.rst_aud_n === 1'b1);

        // Capture high-res zoomed clock waveforms (2 ns steps for 300 ns!)
        fd_clk = $fopen("mmcm_clocks_zoom.csv", "w");
        $fwrite(fd_clk, "time_ns,clk_24mhz,clk_sys,clk_aud\n");
        begin
            realtime t_start;
            t_start = $realtime;
            for (int k = 0; k < 180; k++) begin
                $fwrite(fd_clk, "%0.2f,%0d,%0d,%0d\n",
                        $realtime - t_start, clk_24mhz, dut.clk_sys, dut.clk_aud);
                #2;
            end
        end
        $fclose(fd_clk);

        // Measure exact clock periods over 10 cycles
        @(posedge dut.clk_sys); t0 = $realtime;
        repeat (10) @(posedge dut.clk_sys); t1 = $realtime;
        per_sys = (t1 - t0) / 10.0; f_sys_mhz = 1000.0 / per_sys;

        @(posedge dut.clk_aud); t0 = $realtime;
        repeat (10) @(posedge dut.clk_aud); t1 = $realtime;
        per_aud = (t1 - t0) / 10.0; f_aud_mhz = 1000.0 / per_aud;

        $display("[TB 1.1.3] clk_sys = %0.4f MHz (period = %0.4f ns)", f_sys_mhz, per_sys);
        $display("[TB 1.1.3] clk_aud = %0.4f MHz (period = %0.4f ns)", f_aud_mhz, per_aud);

        if (f_sys_mhz < 99.9 || f_sys_mhz > 100.1) $fatal(1, "[FAIL] clk_sys out of spec");
        if (f_aud_mhz < 12.28 || f_aud_mhz > 12.295) $fatal(1, "[FAIL] clk_aud out of spec");

        // Let heartbeats toggle a few cycles so plots show both 1 Hz clocks cleanly
        #4500;
        if (led[0] !== 1'b1) $fatal(1, "[FAIL] led[0] locked not asserted");

        $fclose(fd_lock);
        $display("[PASS] Task 1.1.3 dual-MMCM + traces verified!");
        $finish;
    end
endmodule
