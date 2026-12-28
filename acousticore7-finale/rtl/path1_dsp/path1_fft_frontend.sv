`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Path 1 Spectral Front-End Wrapper (Task 1.3)
// Cleanly bundles:
//   beamformer_4ch_das -> decim2x_hann_window -> xfft_1024_stream -> fft_mag_approx
// Includes automatic 1-shot FFT config push (FWD=1, SCALE_SCH=/512 = 16'h0355)
// right after reset release so top-level / Phase 2 modules just wire streams!
// =============================================================================
module path1_fft_frontend #(
    parameter string HANN_MEM_FILE = "hann_1024_q15.mem"
)(
    input  logic               clk_sys,
    input  logic               rst_sys_n,

    // 48 kHz 4-channel Q1.15 audio input from CDC FIFO
    input  logic signed [15:0] ch0,
    input  logic signed [15:0] ch1,
    input  logic signed [15:0] ch2,
    input  logic signed [15:0] ch3,
    input  logic               sample_en,
    input  logic               sw_1mic_bypass,
    input  logic        [1:0]  mic_sel,
    input  logic        [1:0]  steer_sel,

    // 24 kHz decimated beamformed tap (for Path 3 SRAM / debug)
    output logic signed [15:0] decim_out,
    output logic               decim_valid,

    // Streaming positive-frequency FFT magnitude output (bins 0..511 @ 23.44 Hz/bin)
    output logic        [15:0] mag_out,
    output logic        [8:0]  bin_idx,
    output logic               mag_valid,
    output logic               frame_done
);
    // 1-shot FFT configuration push after reset (FWD=1, SCALE_SCH=10'b01_10_10_10_10 -> /512)
    logic cfg_sent;
    logic cfg_tvalid, cfg_tready;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            cfg_sent   <= 1'b0;
            cfg_tvalid <= 1'b0;
        end else if (!cfg_sent) begin
            cfg_tvalid <= 1'b1;
            if (cfg_tvalid && cfg_tready) begin
                cfg_sent   <= 1'b1;
                cfg_tvalid <= 1'b0;
            end
        end
    end

    logic signed [15:0] bf_out;
    logic               bf_valid;
    logic        [31:0] fft_s_tdata, fft_m_tdata;
    logic        [15:0] fft_m_tuser;
    logic               fft_s_tvalid, fft_s_tready, fft_s_tlast;
    logic               fft_m_tvalid, fft_m_tlast;

    beamformer_4ch_das u_bf (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (ch0),
        .ch1            (ch1),
        .ch2            (ch2),
        .ch3            (ch3),
        .sample_en      (sample_en),
        .sw_1mic_bypass (sw_1mic_bypass),
        .mic_sel        (mic_sel),
        .steer_sel      (steer_sel),
        .bf_out         (bf_out),
        .bf_valid       (bf_valid)
    );

    decim2x_hann_window #(
        .HANN_MEM_FILE (HANN_MEM_FILE)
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

    xfft_1024_stream u_fft (
        .aclk                        (clk_sys),
        .aresetn                     (rst_sys_n),
        .s_axis_config_tdata         (16'h0355),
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
endmodule
