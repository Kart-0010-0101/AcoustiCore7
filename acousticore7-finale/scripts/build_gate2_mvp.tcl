# =============================================================================
# AcoustiCore-7 (PSI_03) | Vivado 2026.2 Project & Bitstream Script (Gate 2 MVP)
# Target: Anmaya Compact Board (xc7a15tftg256-1, pin-compatible w/ xc7a35tftg256-1)
# Builds: Full Standalone Path 1 MVP (Dual-MMCM + 4-Ch I2S + RAMB36E1 CDC +
#         Beamformer + 2x Decim/Hann + PG109 1024-pt FFT + RPM + LEARN/Mask/F8
#         + 16x2 LCD + MAX7219 7-Seg + 16 Keys + 2048 Hz Buzzer + Relay K1!)
# =============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set proj_dir   "$root_dir/vivado_proj"
set part       "xc7a15tftg256-1"

create_project -force acousticore7 $proj_dir -part $part
set_property target_language Verilog [current_project]
set_property simulator_language Mixed [current_project]

add_files -fileset sources_1 [list \
    "$root_dir/rtl/capture/mmcm_clkgen.sv" \
    "$root_dir/rtl/capture/i2s_4ch_sync_rx.sv" \
    "$root_dir/rtl/capture/cdc_audio_fifo.sv" \
    "$root_dir/rtl/path1_dsp/beamformer_4ch_das.sv" \
    "$root_dir/rtl/path1_dsp/decim2x_hann_window.sv" \
    "$root_dir/rtl/path1_dsp/fft_mag_approx.sv" \
    "$root_dir/rtl/path1_dsp/path1_fft_frontend.sv" \
    "$root_dir/rtl/path1_dsp/rpm_order_tracker.sv" \
    "$root_dir/rtl/path1_dsp/baseline_scorer.sv" \
    "$root_dir/rtl/path1_dsp/hann_1024_q15.mem" \
    "$root_dir/ip/xfft_1024_stream/xfft_1024_stream.xci" \
    "$root_dir/rtl/ui_fsm/lcd16x2_driver.sv" \
    "$root_dir/rtl/ui_fsm/max7219_seg7_led_driver.sv" \
    "$root_dir/rtl/ui_fsm/fault_fsm_ui.sv" \
    "$root_dir/rtl/top/acousticore7_top.sv" \
]
add_files -fileset constrs_1 "$root_dir/constraints/anmaya_xc7a35t.xdc"
add_files -fileset sim_1 [list \
    "$root_dir/sim/tb_gate2_mvp_path1.sv" \
]

set_property top acousticore7_top   [current_fileset]
set_property top tb_gate2_mvp_path1 [get_filesets sim_1]
update_compile_order -fileset sources_1
update_compile_order -fileset sim_1

launch_runs synth_1 -jobs 4
wait_on_run synth_1
if {[get_property PROGRESS [get_runs synth_1]] != "100%"} {
    error "Synthesis failed!"
}

launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1
if {[get_property PROGRESS [get_runs impl_1]] != "100%"} {
    error "Implementation / Bitstream failed!"
}

open_run impl_1
file mkdir "$root_dir/reports"
report_timing_summary -file "$root_dir/reports/gate2_mvp_xc7a15t_timing.rpt"
report_utilization    -file "$root_dir/reports/gate2_mvp_xc7a15t_util.rpt"
report_cdc            -file "$root_dir/reports/gate2_mvp_xc7a15t_cdc_check.rpt"

file mkdir "$root_dir/bitstreams"
file copy -force "$proj_dir/acousticore7.runs/impl_1/acousticore7_top.bit" \
                 "$root_dir/bitstreams/acousticore7_gate2_mvp_xc7a15t.bit"
puts "======================================================================"
puts "SUCCESS: Bitstream written to $root_dir/bitstreams/acousticore7_gate2_mvp_xc7a15t.bit"
puts "======================================================================"
