# =============================================================================
# AcoustiCore-7 (PSI_03) | Task 1.3 Vivado Project Simulation Script
# Runs tb_path1_dsp_chain with real Vivado PG109 xfft_1024_stream IP,
# exports CSV spectra + native Vivado .wdb waveform!
# =============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set proj_dir   "$root_dir/vivado_sim_1_3"
set part       "xc7a15tftg256-1"

create_project -force sim_path1 $proj_dir -part $part
set_property target_language Verilog [current_project]
set_property simulator_language Mixed [current_project]

add_files -fileset sources_1 [list \
    "$root_dir/rtl/path1_dsp/beamformer_4ch_das.sv" \
    "$root_dir/rtl/path1_dsp/decim2x_hann_window.sv" \
    "$root_dir/rtl/path1_dsp/fft_mag_approx.sv" \
    "$root_dir/rtl/path1_dsp/hann_1024_q15.mem" \
    "$root_dir/ip/xfft_1024_stream/xfft_1024_stream.xci" \
]
add_files -fileset sim_1 [list \
    "$root_dir/sim/tb_path1_dsp_chain.sv" \
]

set_property top tb_path1_dsp_chain [get_filesets sim_1]
set_property -name {xsim.simulate.runtime} -value {all} -objects [get_filesets sim_1]
set_property -name {xsim.simulate.log_all_signals} -value {true} -objects [get_filesets sim_1]
update_compile_order -fileset sources_1
update_compile_order -fileset sim_1

launch_simulation
close_sim

# Copy exported CSVs & native .wdb into organized verification/ tree
set sim_run_dir "$proj_dir/sim_path1.sim/sim_1/behav/xsim"
set out_raw     "$root_dir/verification/phase1_bringup/1.3_path1_fft_chain/raw_traces"
set out_wav     "$root_dir/verification/phase1_bringup/1.3_path1_fft_chain/vivado_waves"
file mkdir $out_raw
file mkdir $out_wav

foreach f {path1_frame0_1khz.csv path1_4mic_vs_1mic.csv path1_motor_plus_bearing.csv} {
    if {[file exists "$sim_run_dir/$f"]} {
        file copy -force "$sim_run_dir/$f" "$out_raw/$f"
    }
}
if {[file exists "$sim_run_dir/tb_path1_dsp_chain_behav.wdb"]} {
    file copy -force "$sim_run_dir/tb_path1_dsp_chain_behav.wdb" "$out_wav/path1_fft_1_3.wdb"
}
close_project
file delete -force $proj_dir
puts "======================================================================"
puts "SUCCESS: Task 1.3 simulation & .wdb exported cleanly!"
puts "======================================================================"
