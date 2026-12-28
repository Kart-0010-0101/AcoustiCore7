set_property -dict {PACKAGE_PIN F12 IOSTANDARD LVCMOS33} [get_ports dc_motor_in1]
set_property -dict {PACKAGE_PIN H11 IOSTANDARD LVCMOS33} [get_ports dc_motor_in2]
## example: use SS0 as direction switch
set_property -dict {PACKAGE_PIN C9  IOSTANDARD LVCMOS33} [get_ports dir_sw]
