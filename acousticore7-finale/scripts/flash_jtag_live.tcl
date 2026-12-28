# Live JTAG SRAM bitstream upload for AcoustiCore-7 (XC7A15T-FTG256-1)
# Does NOT touch permanent MX25L3233F SPI Flash (organizer rule compliance).
# Usage: vivado -mode batch -source scripts/flash_jtag_live.tcl

set script_dir [file dirname [file normalize [info script]]]
set repo_root  [file normalize [file join $script_dir ".."]]
set bit_file   [file join $repo_root "bitstreams" "acousticore7_gate4_ws_xc7a15t.bit"]

if {![file exists $bit_file]} {
    puts "ERROR: Bitstream not found: $bit_file"
    exit 1
}

puts "INFO: Opening Vivado Hardware Manager for live JTAG upload..."
open_hw_manager
connect_hw_server -allow_non_jtag
open_hw_target

set devs [get_hw_devices xc7a15t*]
if {[llength $devs] == 0} {
    puts "ERROR: No xc7a15t device found on JTAG target. Check SW17/36/37=1-0-1 and J1 USB-C."
    close_hw_target
    disconnect_hw_server
    close_hw_manager
    exit 1
}

set dev [lindex $devs 0]
current_hw_device $dev
refresh_hw_device -update_hw_probes false $dev

set_property PROGRAM.FILE $bit_file $dev
puts "INFO: Programming $dev live over JTAG with $bit_file ..."
program_hw_devices $dev
refresh_hw_device $dev

puts "INFO: Live JTAG upload complete (volatile SRAM only; SPI Flash untouched)."
close_hw_target
disconnect_hw_server
close_hw_manager
exit 0
