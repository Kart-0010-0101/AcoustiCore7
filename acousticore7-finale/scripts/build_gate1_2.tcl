# =============================================================================
# AcoustiCore-7 (PSI_03) | Vivado 2026.2 Project & Bitstream Script (Stage 1.2.3)
# Target: Anmaya Compact Board (xc7a15tftg256-1, pin-compatible with xc7a35tftg256-1)
# Builds: Dual-MMCM + 4-Ch Lockstep I2S RX + Gray-Coded BRAM CDC FIFO + Live VU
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
    "$root_dir/rtl/top/acousticore7_top.sv" \
]
add_files -fileset constrs_1 "$root_dir/constraints/anmaya_xc7a35t.xdc"
add_files -fileset sim_1 [list \
    "$root_dir/sim/tb_mmcm_clkgen.sv" \
    "$root_dir/sim/tb_i2s_4ch_sync_rx.sv" \
]

set_property top acousticore7_top  [current_fileset]
set_property top tb_i2s_4ch_sync_rx [get_filesets sim_1]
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
report_timing_summary -file "$root_dir/reports/gate1_2_xc7a15t_timing.rpt"
report_utilization    -file "$root_dir/reports/gate1_2_xc7a15t_util.rpt"
report_cdc            -file "$root_dir/reports/gate1_2_xc7a15t_cdc_check.rpt"

file mkdir "$root_dir/bitstreams"
file copy -force "$proj_dir/acousticore7.runs/impl_1/acousticore7_top.bit" \
                 "$root_dir/bitstreams/acousticore7_gate1_2_xc7a15t.bit"
puts "======================================================================"
puts "SUCCESS: Bitstream written to $root_dir/bitstreams/acousticore7_gate1_2_xc7a15t.bit"
puts "======================================================================"
