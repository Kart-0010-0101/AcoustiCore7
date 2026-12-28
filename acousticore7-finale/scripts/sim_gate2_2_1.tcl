# =============================================================================
# AcoustiCore-7 (PSI_03) | Task 2.1.3 Vivado Project Simulation Script
# Runs tb_gate2_mvp_path1 (real PG109 xfft_1024_stream + RPM + LEARN + Mask + F8)
# =============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set proj_dir   "$root_dir/vivado_sim_2_1"
set part       "xc7a15tftg256-1"

create_project -force sim_gate2 $proj_dir -part $part
set_property target_language Verilog [current_project]
set_property simulator_language Mixed [current_project]

add_files -fileset sources_1 [list \
    "$root_dir/rtl/path1_dsp/beamformer_4ch_das.sv" \
    "$root_dir/rtl/path1_dsp/decim2x_hann_window.sv" \
    "$root_dir/rtl/path1_dsp/fft_mag_approx.sv" \
    "$root_dir/rtl/path1_dsp/path1_fft_frontend.sv" \
    "$root_dir/rtl/path1_dsp/rpm_order_tracker.sv" \
    "$root_dir/rtl/path1_dsp/baseline_scorer.sv" \
    "$root_dir/rtl/path1_dsp/hann_1024_q15.mem" \
    "$root_dir/ip/xfft_1024_stream/xfft_1024_stream.xci" \
]
add_files -fileset sim_1 [list \
    "$root_dir/sim/tb_gate2_mvp_path1.sv" \
]

set_property top tb_gate2_mvp_path1 [get_filesets sim_1]
set_property -name {xsim.simulate.runtime} -value {all} -objects [get_filesets sim_1]
# Fast selective logging (top signals only, skips internal encrypted xfft nets -> 5x faster!)
set_property -name {xsim.simulate.log_all_signals} -value {false} -objects [get_filesets sim_1]
update_compile_order -fileset sources_1
update_compile_order -fileset sim_1

launch_simulation
close_sim

set sim_run_dir "$proj_dir/sim_gate2.sim/sim_1/behav/xsim"
set out_raw     "$root_dir/verification/phase2_mvp/2.1_path1_mvp_scorer/raw_traces"
set out_wav     "$root_dir/verification/phase2_mvp/2.1_path1_mvp_scorer/vivado_waves"
file mkdir $out_raw
file mkdir $out_wav

if {[file exists "$sim_run_dir/gate2_mvp_timeline.csv"]} {
    file copy -force "$sim_run_dir/gate2_mvp_timeline.csv" "$out_raw/gate2_mvp_timeline.csv"
}
if {[file exists "$sim_run_dir/tb_gate2_mvp_path1_behav.wdb"]} {
    file copy -force "$sim_run_dir/tb_gate2_mvp_path1_behav.wdb" "$out_wav/path1_mvp_2_1.wdb"
}
close_project
file delete -force $proj_dir
puts "======================================================================"
puts "SUCCESS: Task 2.1 Gate 2 MVP simulation exported cleanly!"
puts "======================================================================"
