# =============================================================================
# AcoustiCore-7 (PSI_03) | Vivado 2026.2 Incremental Gate 3 Hardware Build
# Target: Anmaya Compact Board (xc7a15tftg256-1, pin-compatible w/ XC7A35T)
# Reuses cached xfft_1024_stream_synth_1 OOC checkpoint for fast ~4 min build!
# =============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set proj_xpr   "$root_dir/vivado_proj/acousticore7.xpr"

open_project $proj_xpr

# Add new Gate 3 RTL files (skip if already in project)
foreach f [list \
    "$root_dir/rtl/capture/dc_blocker_4ch.sv" \
    "$root_dir/rtl/capture/dac_adc_fallback.sv" \
    "$root_dir/rtl/capture/input_mux.sv" \
    "$root_dir/rtl/path2_tdoa/tdoa_3pair_correlator.sv" \
    "$root_dir/rtl/path2_tdoa/tdoa_angle_led_lut.sv" \
    "$root_dir/rtl/path3_sram/sram_blackbox_ctrl.sv" \
    "$root_dir/rtl/path3_sram/sd_spi_dumper.sv" \
] {
    if {[llength [get_files -quiet $f]] == 0} {
        add_files -fileset sources_1 $f
    }
}
update_compile_order -fileset sources_1

reset_run synth_1
launch_runs synth_1 -jobs 4
wait_on_run synth_1
if {[get_property PROGRESS [get_runs synth_1]] != "100%"} {
    error "Gate 3 Synthesis failed!"
}

launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1
if {[get_property PROGRESS [get_runs impl_1]] != "100%"} {
    error "Gate 3 Implementation / Bitstream failed!"
}

open_run impl_1
file mkdir "$root_dir/reports"
report_timing_summary -file "$root_dir/reports/gate3_hw_xc7a15t_timing.rpt"
report_utilization    -file "$root_dir/reports/gate3_hw_xc7a15t_util.rpt"
report_cdc            -file "$root_dir/reports/gate3_hw_xc7a15t_cdc_check.rpt"

file mkdir "$root_dir/bitstreams"
file copy -force "$root_dir/vivado_proj/acousticore7.runs/impl_1/acousticore7_top.bit" \
                 "$root_dir/bitstreams/acousticore7_gate3_hw_xc7a15t.bit"
close_project
puts "======================================================================"
puts "SUCCESS: Gate 3 Bitstream -> $root_dir/bitstreams/acousticore7_gate3_hw_xc7a15t.bit"
puts "======================================================================"
