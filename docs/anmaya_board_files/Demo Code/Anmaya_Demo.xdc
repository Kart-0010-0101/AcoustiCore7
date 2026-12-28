# =============================================================================
# MASTER CONSTRAINT FILE (FIXED) - master_board + stepper integration
# Corrected to match the actual Compact Board pinout:
#   8 LEDs, 8 slide switches, 16 pushbuttons (not 16 LEDs / 16 switches).
# Bogus/nonexistent pins from the previous version (J3,J1,L3,K3,K2,K1,
# C3,C2,B2,A2,C1,B1,E2,D1 etc.) have been removed.
# =============================================================================

# =============================================================================
# 1. CLOCK
# =============================================================================
set_property PACKAGE_PIN D13 [get_ports clk_24mhz]
set_property IOSTANDARD LVCMOS33 [get_ports clk_24mhz]
create_clock -period 41.667 -name clk_24mhz [get_ports clk_24mhz]

# =============================================================================
# 2. SLIDE SWITCHES  (SS0-SS7, 8-bit)
# =============================================================================
set_property PACKAGE_PIN C9  [get_ports {slide_sw[0]}]
set_property PACKAGE_PIN B9  [get_ports {slide_sw[1]}]
set_property PACKAGE_PIN G5  [get_ports {slide_sw[2]}]
set_property PACKAGE_PIN A7  [get_ports {slide_sw[3]}]
set_property PACKAGE_PIN C7  [get_ports {slide_sw[4]}]
set_property PACKAGE_PIN A10 [get_ports {slide_sw[5]}]
set_property PACKAGE_PIN B7  [get_ports {slide_sw[6]}]
set_property PACKAGE_PIN A8  [get_ports {slide_sw[7]}]
set_property IOSTANDARD LVCMOS33 [get_ports {slide_sw[*]}]

# =============================================================================
# 3. PUSHBUTTONS  (SW0-SW9, SWA-SWF, 16-bit)
# =============================================================================
set_property PACKAGE_PIN A13 [get_ports {keypad_sw[0]}]
set_property PACKAGE_PIN F5  [get_ports {keypad_sw[1]}]
set_property PACKAGE_PIN E3  [get_ports {keypad_sw[2]}]
set_property PACKAGE_PIN F2  [get_ports {keypad_sw[3]}]
set_property PACKAGE_PIN A12 [get_ports {keypad_sw[4]}]
set_property PACKAGE_PIN D6  [get_ports {keypad_sw[5]}]
set_property PACKAGE_PIN D3  [get_ports {keypad_sw[6]}]
set_property PACKAGE_PIN F3  [get_ports {keypad_sw[7]}]
set_property PACKAGE_PIN A5  [get_ports {keypad_sw[8]}]
set_property PACKAGE_PIN C6  [get_ports {keypad_sw[9]}]
set_property PACKAGE_PIN D4  [get_ports {keypad_sw[10]}]
set_property PACKAGE_PIN F4  [get_ports {keypad_sw[11]}]
set_property PACKAGE_PIN B6  [get_ports {keypad_sw[12]}]
set_property PACKAGE_PIN B5  [get_ports {keypad_sw[13]}]
set_property PACKAGE_PIN C4  [get_ports {keypad_sw[14]}]
set_property PACKAGE_PIN E5  [get_ports {keypad_sw[15]}]
set_property IOSTANDARD LVCMOS33 [get_ports {keypad_sw[*]}]

# =============================================================================
# 4. LEDs  (LED1-LED8, 8-bit)
# =============================================================================
set_property PACKAGE_PIN D5  [get_ports {led[0]}]
set_property PACKAGE_PIN A3  [get_ports {led[1]}]
set_property PACKAGE_PIN B4  [get_ports {led[2]}]
set_property PACKAGE_PIN A4  [get_ports {led[3]}]
set_property PACKAGE_PIN E6  [get_ports {led[4]}]
set_property PACKAGE_PIN C13 [get_ports {led[5]}]
set_property PACKAGE_PIN C14 [get_ports {led[6]}]
set_property PACKAGE_PIN D14 [get_ports {led[7]}]
set_property IOSTANDARD LVCMOS33 [get_ports {led[*]}]

# =============================================================================
# 5. DC MOTOR
# =============================================================================
set_property PACKAGE_PIN F12 [get_ports dc_in1]
set_property PACKAGE_PIN H11 [get_ports dc_in2]
set_property IOSTANDARD LVCMOS33 [get_ports dc_in*]

# =============================================================================
# 6. STEPPER MOTOR
#    step1/SIG1 -> E12  (Orange)
#    step2/SIG2 -> E13  (Pink)
#    step3/SIG3 -> E11  (Yellow)
#    step4/SIG4 -> D11  (Blue)
# =============================================================================
set_property PACKAGE_PIN E12 [get_ports step1]
set_property PACKAGE_PIN E13 [get_ports step2]
set_property PACKAGE_PIN E11 [get_ports step3]
set_property PACKAGE_PIN D11 [get_ports step4]
set_property IOSTANDARD LVCMOS33 [get_ports step*]

# =============================================================================
# 7. RELAY & BUZZER
# =============================================================================
set_property PACKAGE_PIN L5 [get_ports relay_out]
set_property PACKAGE_PIN K5 [get_ports buzzer]
set_property IOSTANDARD LVCMOS33 [get_ports relay_out]
set_property IOSTANDARD LVCMOS33 [get_ports buzzer]

# =============================================================================
# 8. MAX7219  -  7-Segment Display
# =============================================================================
set_property PACKAGE_PIN J16 [get_ports seg_cs]
set_property PACKAGE_PIN H12 [get_ports seg_clk]
set_property PACKAGE_PIN J15 [get_ports seg_din]
set_property IOSTANDARD LVCMOS33 [get_ports seg_*]

# =============================================================================
# 9. 16x2 LCD (8-bit mode)
# =============================================================================
set_property PACKAGE_PIN E1 [get_ports lcd_en]
set_property PACKAGE_PIN G4 [get_ports lcd_rs]
set_property PACKAGE_PIN H3 [get_ports lcd_rw]
set_property PACKAGE_PIN G2 [get_ports {lcd_d[0]}]
set_property PACKAGE_PIN G1 [get_ports {lcd_d[1]}]
set_property PACKAGE_PIN H5 [get_ports {lcd_d[2]}]
set_property PACKAGE_PIN H4 [get_ports {lcd_d[3]}]
set_property PACKAGE_PIN J5 [get_ports {lcd_d[4]}]
set_property PACKAGE_PIN J4 [get_ports {lcd_d[5]}]
set_property PACKAGE_PIN H2 [get_ports {lcd_d[6]}]
set_property PACKAGE_PIN H1 [get_ports {lcd_d[7]}]
set_property IOSTANDARD LVCMOS33 [get_ports lcd_*]

# =============================================================================
# 10. PMOD  (16 pins)
# =============================================================================
set_property PACKAGE_PIN T2 [get_ports {pmod[0]}]
set_property PACKAGE_PIN R3 [get_ports {pmod[1]}]
set_property PACKAGE_PIN T3 [get_ports {pmod[2]}]
set_property PACKAGE_PIN T4 [get_ports {pmod[3]}]
set_property PACKAGE_PIN M1 [get_ports {pmod[4]}]
set_property PACKAGE_PIN M2 [get_ports {pmod[5]}]
set_property PACKAGE_PIN P1 [get_ports {pmod[6]}]
set_property PACKAGE_PIN R1 [get_ports {pmod[7]}]
set_property PACKAGE_PIN N1 [get_ports {pmod[8]}]
set_property PACKAGE_PIN N2 [get_ports {pmod[9]}]
set_property PACKAGE_PIN R2 [get_ports {pmod[10]}]
set_property PACKAGE_PIN N3 [get_ports {pmod[11]}]
set_property PACKAGE_PIN P3 [get_ports {pmod[12]}]
set_property PACKAGE_PIN N4 [get_ports {pmod[13]}]
set_property PACKAGE_PIN P4 [get_ports {pmod[14]}]
set_property PACKAGE_PIN P5 [get_ports {pmod[15]}]
set_property IOSTANDARD LVCMOS33 [get_ports pmod*]

# =============================================================================
# 11. DAC  (14-bit parallel + clock + mode)
# =============================================================================
set_property PACKAGE_PIN A14 [get_ports dac_clk]
set_property PACKAGE_PIN H13 [get_ports dac_mode]
set_property PACKAGE_PIN H16 [get_ports {dac_data[0]}]
set_property PACKAGE_PIN G15 [get_ports {dac_data[1]}]
set_property PACKAGE_PIN G16 [get_ports {dac_data[2]}]
set_property PACKAGE_PIN F13 [get_ports {dac_data[3]}]
set_property PACKAGE_PIN F15 [get_ports {dac_data[4]}]
set_property PACKAGE_PIN E16 [get_ports {dac_data[5]}]
set_property PACKAGE_PIN E15 [get_ports {dac_data[6]}]
set_property PACKAGE_PIN D16 [get_ports {dac_data[7]}]
set_property PACKAGE_PIN B14 [get_ports {dac_data[8]}]
set_property PACKAGE_PIN A15 [get_ports {dac_data[9]}]
set_property PACKAGE_PIN B15 [get_ports {dac_data[10]}]
set_property PACKAGE_PIN D15 [get_ports {dac_data[11]}]
set_property PACKAGE_PIN C16 [get_ports {dac_data[12]}]
set_property PACKAGE_PIN B16 [get_ports {dac_data[13]}]
set_property IOSTANDARD LVCMOS33 [get_ports dac_*]

# =============================================================================
# 12. ADC  (SPI)
# =============================================================================
set_property PACKAGE_PIN H14 [get_ports adc_cs]
set_property PACKAGE_PIN G11 [get_ports adc_sck]
set_property PACKAGE_PIN G14 [get_ports adc_miso]
set_property PACKAGE_PIN G12 [get_ports adc_mosi]
set_property IOSTANDARD LVCMOS33 [get_ports adc_*]

# =============================================================================
# 13. BITSTREAM CONFIG
# =============================================================================
set_property BITSTREAM.GENERAL.CRC ENABLE [current_design]
