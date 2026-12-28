# =============================================================================
# AcoustiCore-7 (PSI_03) | Task 1.3.1: Generate Vivado 1024-pt Radix-4 FFT IP
# Target: Anmaya Compact Board (xc7a15tftg256-1)
# Architecture: Radix-4 Burst I/O (~21 us transform, ~6 DSP48E1, ~3 BRAM36)
# Format: 16-bit Fixed-Point Scaled, Natural Order Output, xk_index in TUSER
# =============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize "$script_dir/.."]
set ip_dir     "$root_dir/ip"
set part       "xc7a15tftg256-1"

create_project -in_memory -part $part
set_property target_language Verilog [current_project]

file mkdir $ip_dir
if {[file exists "$ip_dir/xfft_1024_stream"]} {
    file delete -force "$ip_dir/xfft_1024_stream"
}

create_ip -name xfft -vendor xilinx.com -library ip -module_name xfft_1024_stream -dir $ip_dir

set_property -dict [list \
    CONFIG.transform_length {1024} \
    CONFIG.target_clock_frequency {100} \
    CONFIG.implementation_options {radix_4_burst_io} \
    CONFIG.data_format {fixed_point} \
    CONFIG.input_width {16} \
    CONFIG.phase_factor_width {16} \
    CONFIG.scaling_options {scaled} \
    CONFIG.rounding_modes {convergent_rounding} \
    CONFIG.output_ordering {natural_order} \
    CONFIG.xk_index {true} \
    CONFIG.aresetn {true} \
    CONFIG.throttle_scheme {nonrealtime} \
    CONFIG.number_of_stages_using_block_ram_for_data_and_phase_factors {0} \
] [get_ips xfft_1024_stream]

generate_target {instantiation_template synthesis simulation} [get_ips xfft_1024_stream]
export_ip_user_files -of_objects [get_ips xfft_1024_stream] -no_script -sync -force -quiet

puts "======================================================================"
puts "SUCCESS: Generated xfft_1024_stream IP in $ip_dir/xfft_1024_stream"
puts "======================================================================"
