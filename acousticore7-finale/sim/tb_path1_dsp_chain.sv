`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.3 Self-Checking Testbench
// End-to-end Path 1 verification:
//   beamformer_4ch_das -> decim2x_hann_window -> xfft_1024_stream -> fft_mag_approx
//
// Proves 3 critical milestones on real Vivado PG109 xfft_1024_stream IP:
//   Test 1 (Frame 0) : On-axis 1,000 Hz sine -> exact FFT peak at bin 43 (1007.8 Hz)
//   Test 2 (F2 vs F4): 1,000 Hz target + 2,500 Hz off-axis interferer (4-Mic vs 1-Mic A/B)
//                      -> proves > 25 dB spatial interferer rejection in 4-Mic mode!
//   Test 3 (Frame 6) : 500 Hz motor + 2,800 Hz bearing fault -> exact peaks at bins 21 & 119!
// Also measures exact hardware DSP frame-to-score latency at 100.000 MHz!
// =============================================================================
module tb_path1_dsp_chain;
    localparam real PI = 3.14159265358979323846;
    localparam real FS = 48000.0;

    logic clk_sys   = 1'b0;
    logic rst_sys_n = 1'b0;
    always #5.0 clk_sys = ~clk_sys; // Exact 100.000 MHz

    // Stimulus signals
    logic signed [15:0] ch0, ch1, ch2, ch3;
    logic               sample_en;
    logic               sw_1mic_bypass;
    logic        [1:0]  steer_sel;

    // Interconnect wires
    logic signed [15:0] bf_out;
    logic               bf_valid;
    logic signed [15:0] decim_out;
    logic               decim_valid;
    logic        [31:0] fft_s_tdata;
    logic               fft_s_tvalid, fft_s_tready, fft_s_tlast;
    logic        [31:0] fft_m_tdata;
    logic        [15:0] fft_m_tuser;
    logic               fft_m_tvalid, fft_m_tlast;
    logic        [15:0] mag_out;
    logic        [8:0]  bin_idx;
    logic               mag_valid, frame_done;

    // FFT configuration: FWD=1, SCALE_SCH=10'b01_10_10_10_10 (/512) -> 16'h0355
    logic        [15:0] cfg_tdata  = 16'h0355;
    logic               cfg_tvalid = 1'b0;
    logic               cfg_tready;

    // 1. 4-Channel Delay-and-Sum Beamformer
    beamformer_4ch_das u_bf (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (ch0),
        .ch1            (ch1),
        .ch2            (ch2),
        .ch3            (ch3),
        .sample_en      (sample_en),
        .sw_1mic_bypass (sw_1mic_bypass),
        .steer_sel      (steer_sel),
        .bf_out         (bf_out),
        .bf_valid       (bf_valid)
    );

    // 2. 2x Decimator (15-tap FIR) + 1024-pt 50% Overlap Hann Window
    decim2x_hann_window #(
        .HANN_MEM_FILE ("hann_1024_q15.mem")
    ) u_decim_hann (
        .clk_sys      (clk_sys),
        .rst_sys_n    (rst_sys_n),
        .bf_in        (bf_out),
        .bf_valid     (bf_valid),
        .decim_out    (decim_out),
        .decim_valid  (decim_valid),
        .fft_s_tdata  (fft_s_tdata),
        .fft_s_tvalid (fft_s_tvalid),
        .fft_s_tready (fft_s_tready),
        .fft_s_tlast  (fft_s_tlast)
    );

    // 3. AMD/Xilinx PG109 1024-pt Radix-4 Burst I/O FFT IP
    xfft_1024_stream u_fft (
        .aclk                        (clk_sys),
        .aresetn                     (rst_sys_n),
        .s_axis_config_tdata         (cfg_tdata),
        .s_axis_config_tvalid        (cfg_tvalid),
        .s_axis_config_tready        (cfg_tready),
        .s_axis_data_tdata           (fft_s_tdata),
        .s_axis_data_tvalid          (fft_s_tvalid),
        .s_axis_data_tready          (fft_s_tready),
        .s_axis_data_tlast           (fft_s_tlast),
        .m_axis_data_tdata           (fft_m_tdata),
        .m_axis_data_tuser           (fft_m_tuser),
        .m_axis_data_tvalid          (fft_m_tvalid),
        .m_axis_data_tready          (1'b1),
        .m_axis_data_tlast           (fft_m_tlast),
        .event_frame_started         (),
        .event_tlast_unexpected      (),
        .event_tlast_missing         (),
        .event_status_channel_halt   (),
        .event_data_in_channel_halt  (),
        .event_data_out_channel_halt ()
    );

    // 4. Alpha-Max + Beta-Min Magnitude Approximation (bins 0..511)
    fft_mag_approx u_mag (
        .clk_sys       (clk_sys),
        .rst_sys_n     (rst_sys_n),
        .s_axis_tdata  (fft_m_tdata),
        .s_axis_tuser  (fft_m_tuser),
        .s_axis_tvalid (fft_m_tvalid),
        .s_axis_tlast  (fft_m_tlast),
        .mag_out       (mag_out),
        .bin_idx       (bin_idx),
        .mag_valid     (mag_valid),
        .frame_done    (frame_done)
    );

    // Spectrum capture storage per FFT frame
    logic [15:0] spec [0:7][0:511];
    int          frame_cnt = 0;
    realtime     t_burst_start = 0.0;
    realtime     last_lat_us   = 0.0;
    realtime     max_lat_us    = 0.0;

    always @(posedge clk_sys) begin
        if (rst_sys_n) begin
            if (fft_s_tvalid && fft_s_tready && u_decim_hann.rd_idx == 10'd3)
                t_burst_start <= $realtime;

            if (mag_valid && frame_cnt < 8)
                spec[frame_cnt][bin_idx] <= mag_out;

            if (frame_done) begin
                last_lat_us = ($realtime - t_burst_start) / 1000.0;
                if (last_lat_us > max_lat_us) max_lat_us = last_lat_us;
                $display("[TB 1.3] Frame %0d FFT complete (hardware burst-to-bin511 latency = %0.2f us)",
                         frame_cnt, last_lat_us);
                frame_cnt <= frame_cnt + 1;
            end
        end
    end

    // Helper task: push N 48 kHz samples with given mode
    // mode 0: 1 kHz pure on-axis
    // mode 1: 1 kHz on-axis + 2.5 kHz quadrature off-axis interferer (4-mic cancels 2.5 kHz!)
    // mode 2: 500 Hz motor fundamental + 2,800 Hz bearing fault on-axis
    int sample_idx = 0;
    task automatic push_samples(input int num_48k, input int sig_mode, input logic bypass);
        real t, s_tgt, s_int;
        int wait_f;
        begin
            sw_1mic_bypass = bypass;
            for (int k = 0; k < num_48k; k++) begin
                t = sample_idx / FS;
                if (sig_mode == 0) begin
                    s_tgt = 20000.0 * $sin(2.0 * PI * 1000.0 * t);
                    ch0 = $rtoi(s_tgt);
                    ch1 = $rtoi(s_tgt);
                    ch2 = $rtoi(s_tgt);
                    ch3 = $rtoi(s_tgt);
                end else if (sig_mode == 1) begin
                    s_tgt = 10000.0 * $sin(2.0 * PI * 1000.0 * t);
                    // Off-axis interferer spaced 90 deg per mic (0, 90, 180, 270 deg) -> sums to 0!
                    ch0 = $rtoi(s_tgt + 16000.0 * $sin(2.0 * PI * 2500.0 * t));
                    ch1 = $rtoi(s_tgt + 16000.0 * $sin(2.0 * PI * 2500.0 * t + 0.5 * PI));
                    ch2 = $rtoi(s_tgt + 16000.0 * $sin(2.0 * PI * 2500.0 * t + 1.0 * PI));
                    ch3 = $rtoi(s_tgt + 16000.0 * $sin(2.0 * PI * 2500.0 * t + 1.5 * PI));
                end else begin
                    s_tgt = 14000.0 * $sin(2.0 * PI * 500.0 * t) +
                            10000.0 * $sin(2.0 * PI * 2800.0 * t);
                    ch0 = $rtoi(s_tgt);
                    ch1 = $rtoi(s_tgt);
                    ch2 = $rtoi(s_tgt);
                    ch3 = $rtoi(s_tgt);
                end

                @(posedge clk_sys);
                sample_en <= 1'b1;
                @(posedge clk_sys);
                sample_en <= 1'b0;
                sample_idx++;

                // 30 idle cycles (> 10-cycle FIR MAC); if an FFT hop just triggered, wait for frame_done!
                repeat (30) @(posedge clk_sys);
                if (u_decim_hann.burst_active) begin
                    wait_f = frame_cnt + 1;
                    wait (frame_cnt >= wait_f);
                    repeat (20) @(posedge clk_sys);
                end
            end
        end
    endtask

    function automatic int find_peak_bin(input int f, input int b_lo, input int b_hi);
        int best_b;
        int best_v;
        begin
            best_b = b_lo;
            best_v = -1;
            for (int b = b_lo; b <= b_hi; b++) begin
                if (int'(spec[f][b]) > best_v) begin
                    best_v = int'(spec[f][b]);
                    best_b = b;
                end
            end
            return best_b;
        end
    endfunction

    integer fd0, fd1, fd2;
    int pk_f0, pk_f2_tgt, pk_f4_int, pk_f6_lo, pk_f6_hi;
    real rej_db;

    initial begin
        ch0 = 0; ch1 = 0; ch2 = 0; ch3 = 0;
        sample_en = 1'b0;
        sw_1mic_bypass = 1'b0;
        steer_sel = 2'b00;
        rst_sys_n = 1'b0;

        repeat (20) @(posedge clk_sys);
        rst_sys_n = 1'b1;
        repeat (5) @(posedge clk_sys);

        // Program FFT scaling schedule once (FWD=1, /512)
        @(posedge clk_sys);
        cfg_tvalid <= 1'b1;
        wait (cfg_tready === 1'b1);
        @(posedge clk_sys);
        cfg_tvalid <= 1'b0;
        repeat (5) @(posedge clk_sys);

        // Test 1: 2,060 samples @ 48 kHz -> Frame 0 (clean 1 kHz pure sine)
        $display("[TB 1.3] Phase 1: Feeding 1,000 Hz on-axis sine (Frame 0)...");
        push_samples(2060, 0, 1'b0);

        // Test 2A: 2,048 samples @ 48 kHz -> Frames 1 & 2 (4-Mic Beamformed: 1 kHz + 2.5 kHz off-axis)
        $display("[TB 1.3] Phase 2A: Feeding 1 kHz + 2.5 kHz off-axis interferer in 4-Mic mode (Frame 2)...");
        push_samples(2048, 1, 1'b0);

        // Test 2B: 2,048 samples @ 48 kHz -> Frames 3 & 4 (1-Mic Bypass: same signal!)
        $display("[TB 1.3] Phase 2B: Flipping sw_1mic_bypass=1 on same interferer (Frame 4)...");
        push_samples(2048, 1, 1'b1);

        // Test 3: 2,048 samples @ 48 kHz -> Frames 5 & 6 (500 Hz motor + 2,800 Hz bearing fault)
        $display("[TB 1.3] Phase 3: Feeding 500 Hz + 2,800 Hz motor+bearing fault (Frame 6)...");
        push_samples(2048, 2, 1'b0);

        // Export CSVs for plotting
        fd0 = $fopen("path1_frame0_1khz.csv", "w");
        $fwrite(fd0, "bin,freq_hz,mag\n");
        for (int b = 0; b < 512; b++)
            $fwrite(fd0, "%0d,%0.3f,%0d\n", b, b * 24000.0 / 1024.0, spec[0][b]);
        $fclose(fd0);

        fd1 = $fopen("path1_4mic_vs_1mic.csv", "w");
        $fwrite(fd1, "bin,freq_hz,mag_4mic,mag_1mic\n");
        for (int b = 0; b < 512; b++)
            $fwrite(fd1, "%0d,%0.3f,%0d,%0d\n", b, b * 24000.0 / 1024.0, spec[2][b], spec[4][b]);
        $fclose(fd1);

        fd2 = $fopen("path1_motor_plus_bearing.csv", "w");
        $fwrite(fd2, "bin,freq_hz,mag\n");
        for (int b = 0; b < 512; b++)
            $fwrite(fd2, "%0d,%0.3f,%0d\n", b, b * 24000.0 / 1024.0, spec[6][b]);
        $fclose(fd2);

        // Automated Assertions!
        pk_f0     = find_peak_bin(0, 1, 511);
        pk_f2_tgt = find_peak_bin(2, 1, 511);
        pk_f4_int = find_peak_bin(4, 80, 140);
        pk_f6_lo  = find_peak_bin(6, 5, 60);
        pk_f6_hi  = find_peak_bin(6, 80, 180);

        rej_db = 20.0 * $log10((spec[4][pk_f4_int] + 1.0) / (spec[2][pk_f4_int] + 1.0));

        $display("======================================================================");
        $display("[TB 1.3] Frame 0 (1 kHz) peak          : bin %0d (%0.1f Hz), mag = %0d",
                 pk_f0, pk_f0 * 24000.0 / 1024.0, spec[0][pk_f0]);
        $display("[TB 1.3] Frame 2 (4-Mic) target peak   : bin %0d (mag=%0d), 2.5 kHz bin %0d mag=%0d",
                 pk_f2_tgt, spec[2][pk_f2_tgt], pk_f4_int, spec[2][pk_f4_int]);
        $display("[TB 1.3] Frame 4 (1-Mic) interferer    : 2.5 kHz bin %0d mag=%0d -> Rejection = %0.1f dB!",
                 pk_f4_int, spec[4][pk_f4_int], rej_db);
        $display("[TB 1.3] Frame 6 (Motor+Bearing) peaks : bin %0d (%0.1f Hz, mag=%0d) & bin %0d (%0.1f Hz, mag=%0d)",
                 pk_f6_lo, pk_f6_lo * 24000.0 / 1024.0, spec[6][pk_f6_lo],
                 pk_f6_hi, pk_f6_hi * 24000.0 / 1024.0, spec[6][pk_f6_hi]);
        $display("[TB 1.3] Max hardware FFT latency      : %0.2f us @ 100 MHz", max_lat_us);
        $display("======================================================================");

        if (pk_f0 != 43)
            $fatal(1, "[FAIL] Expected 1 kHz peak at bin 43, got bin %0d!", pk_f0);
        if (spec[0][43] < 5000)
            $fatal(1, "[FAIL] 1 kHz peak magnitude too small (%0d)!", spec[0][43]);
        if (rej_db < 25.0)
            $fatal(1, "[FAIL] 4-Mic spatial interferer rejection too low (%0.1f dB < 25 dB)!", rej_db);
        if (pk_f6_lo != 21 || pk_f6_hi != 119)
            $fatal(1, "[FAIL] Expected motor+bearing peaks at bins 21 & 119, got %0d & %0d!", pk_f6_lo, pk_f6_hi);

        $display("[PASS] Task 1.3 (Beamformer + 2x Decim/Hann + 1024-pt PG109 FFT + Mag) 100%% VERIFIED!");
        $finish;
    end
endmodule
