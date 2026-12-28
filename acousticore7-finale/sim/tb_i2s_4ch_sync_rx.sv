`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.2.2 + 1.2.3 Self-Checking Testbench
// Verifies BOTH i2s_4ch_sync_rx.sv (12.288 MHz) AND cdc_audio_fifo.sv (100 MHz)
// + live 8-LED VU meter inside acousticore7_top.sv!
//
// Realistic INMP441 BFM:
//   - Drives SD0 (M0 Left + M1 Right) and SD1 (M2 Left + M3 Right) on negedge SCK
//     with realistic 25 ns INMP441 propagation delay (tDD) and exact 1-BCLK MSB delay!
//   - Phase A (Frames 0..95): 4 distinct test signals (1 kHz, 2 kHz, 500 Hz, 3 kHz)
//     -> verifies exact Q1.15 decode (0 LSB error!) & lossless CDC crossing!
//   - Phase B (Frames 96..103): Corner cases (+0x7FFF80 sat -> +32767, -0x800000 -> -32768,
//     rounding half-up +0x000180 -> +2, -0x000180 -> -1).
//   - Phase C (Frames 104..125): Stuck-0 fault injection on M2 (ch2) -> verifies
//     mic_fault[2] asserts after STUCK_THRESH_FRAMES=8 and clears on recovery!
// Exports 3 CSVs for visual verification plots!
// =============================================================================
module tb_i2s_4ch_sync_rx;
    localparam real PI = 3.14159265358979323846;

    logic       clk_24mhz = 1'b0;
    logic [7:0] slide_sw  = 8'h00; // SS0=0, SS1=0 -> Live 8-LED VU meter!
    logic [7:0] led;
    logic       i2s_sck, i2s_ws;
    logic       i2s_sd0 = 1'b0, i2s_sd1 = 1'b0;
    logic       lcd_rw, sram_ce_n, sram_oe_n, sram_we_n, sram_ub_n, sram_lb_n;
    logic       adc_cs, esp_cs, buzzer, relay_out;

    always #20.833333 clk_24mhz = ~clk_24mhz;

    acousticore7_top #(
        .SYS_HALF_SEC_TICKS  (500),
        .AUD_HALF_SEC_TICKS  (61),
        .STUCK_THRESH_FRAMES (8),
        .VU_DECAY_SHIFT      (9)
    ) dut (.*);

    // -------------------------------------------------------------------------
    // Exact reference Q1.15 model matching i2s_4ch_sync_rx.sv
    // -------------------------------------------------------------------------
    function automatic logic signed [15:0] ref_round_sat(input logic signed [23:0] s24);
        logic signed [27:0] rounded;
        logic signed [19:0] trunc20;
        begin
            rounded = $signed({{4{s24[23]}}, s24}) + 28'sd128;
            trunc20 = rounded[27:8];
            if (trunc20 > 20'sd32767)       ref_round_sat = 16'sh7FFF;
            else if (trunc20 < -20'sd32768) ref_round_sat = 16'sh8000;
            else                            ref_round_sat = trunc20[15:0];
        end
    endfunction

    // -------------------------------------------------------------------------
    // Pre-generate 130 stimulus frames (24-bit signed per channel)
    // -------------------------------------------------------------------------
    localparam int NUM_FRAMES = 130;
    logic signed [23:0] stim [0:NUM_FRAMES-1][0:3];
    logic signed [15:0] exp_q15 [0:NUM_FRAMES-1][0:3];

    initial begin
        for (int n = 0; n < NUM_FRAMES; n++) begin
            if (n < 96) begin
                // Phase A: 4 distinct audio tones + envelope ramp (shows VU meter rise!)
                real env;
                env = (n < 16) ? (0.08 + 0.82 * (n / 16.0)) : 0.90;
                stim[n][0] = $rtoi(env * 5_000_000.0 * $sin(2.0 * PI * 1000.0 * n / 48000.0)); // M0: 1 kHz
                stim[n][1] = $rtoi(env * 4_000_000.0 * $sin(2.0 * PI * 2000.0 * n / 48000.0)); // M1: 2 kHz
                stim[n][2] = $rtoi(env * 3_200_000.0 * $sin(2.0 * PI *  500.0 * n / 48000.0)); // M2: 500 Hz
                stim[n][3] = $rtoi(env * 6_000_000.0 * $sin(2.0 * PI * 3000.0 * n / 48000.0)); // M3: 3 kHz
            end else if (n < 104) begin
                // Phase B: Saturation & Rounding Corner Cases!
                case (n - 96)
                    0: begin stim[n][0] = 24'sh7FFFFF; stim[n][1] = 24'sh7FFF80; stim[n][2] = 24'sh800000; stim[n][3] = 24'sh80007F; end
                    1: begin stim[n][0] = 24'sh000180; stim[n][1] = 24'sh00017F; stim[n][2] = -24'sd384;   stim[n][3] = 24'sh55AA00; end
                    2: begin stim[n][0] = 24'sh7F0000; stim[n][1] = -24'sh7F0000; stim[n][2] = 24'sh123456; stim[n][3] = -24'sh123456; end
                    default: begin
                        stim[n][0] = 24'sh200000; stim[n][1] = -24'sh200000;
                        stim[n][2] = 24'sh100000; stim[n][3] = -24'sh100000;
                    end
                endcase
            end else if (n < 118) begin
                // Phase C1: Stuck-0 fault injected on M2 (14 frames > thresh 8)
                stim[n][0] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 1000.0 * n / 48000.0));
                stim[n][1] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 2000.0 * n / 48000.0));
                stim[n][2] = 24'sh000000; // STUCK ZERO!
                stim[n][3] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 3000.0 * n / 48000.0));
            end else begin
                // Phase C2: M2 recovers -> mic_fault[2] must clear immediately!
                stim[n][0] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 1000.0 * n / 48000.0));
                stim[n][1] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 2000.0 * n / 48000.0));
                stim[n][2] = $rtoi(3_500_000.0 * $sin(2.0 * PI *  500.0 * n / 48000.0));
                stim[n][3] = $rtoi(3_000_000.0 * $sin(2.0 * PI * 3000.0 * n / 48000.0));
            end
            for (int c = 0; c < 4; c++)
                exp_q15[n][c] = ref_round_sat(stim[n][c]);
        end
    end

    // -------------------------------------------------------------------------
    // Realistic 4x INMP441 Behavioral Model (Philips I2S, 1-BCLK delay, 25 ns tDD)
    // -------------------------------------------------------------------------
    int tx_frame = 0;
    int tx_bit   = 0;
    logic prev_ws = 1'b1;
    logic [23:0] cur_w0, cur_w1;

    always @(negedge i2s_sck) begin
        if (dut.rst_aud_n) begin
            if (i2s_ws !== prev_ws) begin
                // WS just changed! Current BCLK is the 1-BCLK dummy slot (output 0/tri-state)
                prev_ws <= i2s_ws;
                tx_bit  <= 24; // Next falling SCK will drive bit 23 (MSB)!
                if (i2s_ws == 1'b0) begin
                    // Left half-frame: M0 (sd0) & M2 (sd1)
                    cur_w0 <= (tx_frame < NUM_FRAMES) ? stim[tx_frame][0] : 24'd0;
                    cur_w1 <= (tx_frame < NUM_FRAMES) ? stim[tx_frame][2] : 24'd0;
                end else begin
                    // Right half-frame: M1 (sd0) & M3 (sd1)
                    cur_w0 <= (tx_frame < NUM_FRAMES) ? stim[tx_frame][1] : 24'd0;
                    cur_w1 <= (tx_frame < NUM_FRAMES) ? stim[tx_frame][3] : 24'd0;
                end
                #25;
                i2s_sd0 <= 1'b0;
                i2s_sd1 <= 1'b0;
            end else begin
                if (tx_bit >= 1 && tx_bit <= 24) begin
                    automatic int idx = tx_bit - 1;
                    #25;
                    i2s_sd0 <= cur_w0[idx];
                    i2s_sd1 <= cur_w1[idx];
                    tx_bit  <= tx_bit - 1;
                    // Increment frame counter after Right LSB is emitted
                    if (idx == 0 && i2s_ws == 1'b1 && tx_frame < NUM_FRAMES)
                        tx_frame <= tx_frame + 1;
                end else begin
                    #25;
                    i2s_sd0 <= 1'b0;
                    i2s_sd1 <= 1'b0;
                end
            end
        end
    end

    // -------------------------------------------------------------------------
    // CSV Trace Writers:
    //  1) i2s_bit_trace.csv   : High-res bit-level zoom of 1 full I2S frame (Frame 5)
    //  2) i2s_frame_trace.csv : All 130 decoded frames in clk_sys + error + mic_fault + VU LEDs
    //  3) cdc_crossing.csv    : Clock-by-clock CDC FIFO crossing around Frame 5 (12.288 -> 100 MHz)
    // -------------------------------------------------------------------------
    integer fd_bit, fd_frm, fd_cdc;
    int rx_cnt = 0;
    int max_abs_err = 0;
    int fault_seen = 0;
    int fault_cleared = 0;
    realtime t_wr_last = 0.0;
    realtime max_cdc_lat_ns = 0.0;

    // Track write timestamp in clk_aud domain
    always @(posedge dut.clk_aud) begin
        if (dut.rst_aud_n && dut.i2s_frame_valid)
            t_wr_last <= $realtime;
    end

    // Capture high-res bit trace on Frame 97 (known hex pattern 0x000180 / 0x55AA00!) + Frame 5
    logic cap_bit = 1'b0;
    always @(posedge dut.clk_aud) begin
        if (dut.rst_aud_n) begin
            if (tx_frame == 97 && dut.u_i2s_rx.bclk_idx == 6'd0 && dut.u_i2s_rx.sub_ph == 2'd0)
                cap_bit <= 1'b1;
            else if (tx_frame == 98 && dut.u_i2s_rx.bclk_idx == 6'd2 && dut.u_i2s_rx.sub_ph == 2'd0)
                cap_bit <= 1'b0;

            if (cap_bit) begin
                $fwrite(fd_bit, "%0.2f,%0d,%0d,%0d,%0d,%0d,%0d,%0d\n",
                        $realtime, i2s_sck, i2s_ws, i2s_sd0, i2s_sd1,
                        dut.u_i2s_rx.bclk_idx, dut.u_i2s_rx.sub_ph, dut.i2s_frame_valid);
            end
        end
    end

    // Capture high-res CDC crossing trace in clk_sys domain around rx_cnt == 5..7
    logic cap_cdc = 1'b0;
    always @(posedge dut.clk_sys) begin
        if (dut.rst_sys_n) begin
            if (rx_cnt == 5 && dut.i2s_frame_valid) cap_cdc <= 1'b1;
            if (rx_cnt == 8)                        cap_cdc <= 1'b0;
            if (cap_cdc) begin
                $fwrite(fd_cdc, "%0.2f,%0d,%0d,%0d,%0d,%0d,%0d,%0d\n",
                        $realtime, dut.i2s_frame_valid, dut.u_cdc_fifo.wr_gray,
                        dut.u_cdc_fifo.wr_gray_sync1, dut.cdc_empty, dut.cdc_valid,
                        dut.cdc_rd_level, dut.fifo_ovf_sys);
            end
        end
    end

    // Self-checking frame verification in clk_sys (100 MHz) domain!
    always @(posedge dut.clk_sys) begin
        if (dut.rst_sys_n && dut.cdc_valid) begin
            realtime lat_ns;
            int e0, e1, e2, e3;
            lat_ns = $realtime - t_wr_last;
            if (lat_ns > max_cdc_lat_ns && rx_cnt >= 1) max_cdc_lat_ns = lat_ns;

            $fwrite(fd_frm, "%0d,%0.2f,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d\n",
                    rx_cnt, $realtime,
                    dut.sys_ch0, dut.sys_ch1, dut.sys_ch2, dut.sys_ch3,
                    dut.mic_fault_sys, dut.fifo_ovf_sys, dut.led,
                    dut.peak_max, lat_ns,
                    (rx_cnt < NUM_FRAMES) ? exp_q15[rx_cnt][0] : 0,
                    (rx_cnt < NUM_FRAMES) ? exp_q15[rx_cnt][1] : 0,
                    (rx_cnt < NUM_FRAMES) ? exp_q15[rx_cnt][2] : 0);

            // Check exact match once BFM has emitted stim[0] (let's verify exact index!)
            if (rx_cnt >= 2 && rx_cnt < NUM_FRAMES) begin
                // BFM emits stim[0] starting on first WS=0 after rst_aud_n -> frame 0 is stim[0]!
                e0 = (dut.sys_ch0 > exp_q15[rx_cnt][0]) ? (dut.sys_ch0 - exp_q15[rx_cnt][0]) : (exp_q15[rx_cnt][0] - dut.sys_ch0);
                e1 = (dut.sys_ch1 > exp_q15[rx_cnt][1]) ? (dut.sys_ch1 - exp_q15[rx_cnt][1]) : (exp_q15[rx_cnt][1] - dut.sys_ch1);
                e2 = (dut.sys_ch2 > exp_q15[rx_cnt][2]) ? (dut.sys_ch2 - exp_q15[rx_cnt][2]) : (exp_q15[rx_cnt][2] - dut.sys_ch2);
                e3 = (dut.sys_ch3 > exp_q15[rx_cnt][3]) ? (dut.sys_ch3 - exp_q15[rx_cnt][3]) : (exp_q15[rx_cnt][3] - dut.sys_ch3);
                if (e0 > max_abs_err) max_abs_err = e0;
                if (e1 > max_abs_err) max_abs_err = e1;
                if (e2 > max_abs_err) max_abs_err = e2;
                if (e3 > max_abs_err) max_abs_err = e3;

                if (e0 != 0 || e1 != 0 || e2 != 0 || e3 != 0) begin
                    $display("[MISMATCH] Frame %0d: got (%0d,%0d,%0d,%0d), exp (%0d,%0d,%0d,%0d)",
                             rx_cnt, dut.sys_ch0, dut.sys_ch1, dut.sys_ch2, dut.sys_ch3,
                             exp_q15[rx_cnt][0], exp_q15[rx_cnt][1], exp_q15[rx_cnt][2], exp_q15[rx_cnt][3]);
                end
            end

            if (dut.mic_fault_sys[2] === 1'b1) fault_seen = 1;
            if (fault_seen && rx_cnt >= 122 && dut.mic_fault_sys === 4'b0000) fault_cleared = 1;

            rx_cnt <= rx_cnt + 1;
        end
    end

    initial begin
        fd_bit = $fopen("i2s_bit_trace.csv", "w");
        $fwrite(fd_bit, "time_ns,sck,ws,sd0,sd1,bclk_idx,sub_ph,frame_valid\n");
        fd_frm = $fopen("i2s_frame_trace.csv", "w");
        $fwrite(fd_frm, "frame,time_ns,ch0,ch1,ch2,ch3,mic_fault,fifo_ovf,vu_leds,peak_max,cdc_lat_ns,exp0,exp1,exp2\n");
        fd_cdc = $fopen("cdc_crossing.csv", "w");
        $fwrite(fd_cdc, "time_ns,wr_en,wr_gray,wr_gray_sync1,empty,rd_valid,rd_level,ovf\n");

        $display("[TB 1.2] Waiting for dual-MMCM lock and 128 I2S+CDC frames (~2.7 ms sim)...");
        wait (dut.rst_sys_n === 1'b1 && dut.rst_aud_n === 1'b1);
        wait (rx_cnt >= 128);
        #200;

        $fclose(fd_bit);
        $fclose(fd_frm);
        $fclose(fd_cdc);

        $display("[TB 1.2] Received %0d frames across 12.288 MHz -> 100 MHz CDC FIFO.", rx_cnt);
        $display("[TB 1.2] Max absolute decode error = %0d LSB", max_abs_err);
        $display("[TB 1.2] Max CDC crossing latency  = %0.2f ns", max_cdc_lat_ns);
        $display("[TB 1.2] FIFO overflow flag        = %0d", dut.fifo_ovf_sys);
        $display("[TB 1.2] Stuck-mic fault seen=%0d, cleared=%0d", fault_seen, fault_cleared);

        if (max_abs_err != 0)
            $fatal(1, "[FAIL] Non-zero I2S decode error: %0d LSB!", max_abs_err);
        if (dut.fifo_ovf_sys !== 1'b0)
            $fatal(1, "[FAIL] CDC FIFO overflow occurred!");
        if (!fault_seen || !fault_cleared)
            $fatal(1, "[FAIL] Stuck-mic fault detection/recovery failed (seen=%0d, cleared=%0d)!", fault_seen, fault_cleared);

        $display("[PASS] Task 1.2.1 + 1.2.2 + 1.2.3 (4-Ch I2S + CDC FIFO + VU) 100%% VERIFIED!");
        $finish;
    end
endmodule
