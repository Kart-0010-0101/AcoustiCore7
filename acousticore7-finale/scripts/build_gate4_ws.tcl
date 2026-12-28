# ==============================================================================
# AcoustiCore-7 (PSI_03) | Gate 4 Full Hardware + Shared SPIm Build (XC7A15T)
# Reuses cached xfft_1024_stream OOC IP from vivado_proj/acousticore7.xpr!
# ==============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set proj_xpr   "$root_dir/vivado_proj/acousticore7.xpr"

open_project $proj_xpr

foreach f [list \
    "$root_dir/rtl/ui_fsm/spim_esp32_adc_arbiter.sv" \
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
    error "Gate 4 Synthesis failed!"
}

reset_run impl_1
launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1
if {[get_property PROGRESS [get_runs impl_1]] != "100%"} {
    error "Gate 4 Implementation / Bitstream failed!"
}

open_run impl_1
file mkdir "$root_dir/reports"
report_timing_summary -file "$root_dir/reports/gate4_ws_xc7a15t_timing.rpt"
report_utilization    -file "$root_dir/reports/gate4_ws_xc7a15t_util.rpt"
report_cdc            -file "$root_dir/reports/gate4_ws_xc7a15t_cdc_check.rpt"

file mkdir "$root_dir/bitstreams"
file copy -force "$root_dir/vivado_proj/acousticore7.runs/impl_1/acousticore7_top.bit" \
                 "$root_dir/bitstreams/acousticore7_gate4_ws_xc7a15t.bit"
close_project

puts "======================================================================"
puts "SUCCESS: Gate 4 Bitstream -> $root_dir/bitstreams/acousticore7_gate4_ws_xc7a15t.bit"
puts "======================================================================"
