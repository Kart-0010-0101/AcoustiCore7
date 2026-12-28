## =============================================================================
## AcoustiCore-7 (PSI_03) - Anmaya Compact Board (XC7A35T-FTG256-1) Master XDC
## Verified verbatim against COMPACT BOARD USER MANUAL.pdf (Sec 5) & Anmaya_Demo.xdc.
## All user I/Os are LVCMOS33. Active-high user I/O: LED1-8, SS0-7, SW0-SWF, Relay.
## =============================================================================

## -----------------------------------------------------------------------------
## 0. Configuration Voltage & Bitstream Settings (Artix-7 Bank 14/15/34/35 = 3.3V)
## -----------------------------------------------------------------------------
set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
set_property BITSTREAM.GENERAL.CRC ENABLE [current_design]
set_property BITSTREAM.CONFIG.SPI_BUSWIDTH 1 [current_design]

## -----------------------------------------------------------------------------
## 1. System Clock: U4 ASDM1-24MHz MEMS Oscillator (Pin D13)
## -----------------------------------------------------------------------------
set_property -dict {PACKAGE_PIN D13 IOSTANDARD LVCMOS33} [get_ports clk_24mhz]
create_clock -period 41.667 -name sys_clk_24m [get_ports clk_24mhz]

## -----------------------------------------------------------------------------
## 2. User LEDs (LED1-LED8, Active-High)
## -----------------------------------------------------------------------------
set_property -dict {PACKAGE_PIN D5  IOSTANDARD LVCMOS33} [get_ports {led[0]}] ; # LED1
set_property -dict {PACKAGE_PIN A3  IOSTANDARD LVCMOS33} [get_ports {led[1]}] ; # LED2
set_property -dict {PACKAGE_PIN B4  IOSTANDARD LVCMOS33} [get_ports {led[2]}] ; # LED3
set_property -dict {PACKAGE_PIN A4  IOSTANDARD LVCMOS33} [get_ports {led[3]}] ; # LED4
set_property -dict {PACKAGE_PIN E6  IOSTANDARD LVCMOS33} [get_ports {led[4]}] ; # LED5
set_property -dict {PACKAGE_PIN C13 IOSTANDARD LVCMOS33} [get_ports {led[5]}] ; # LED6
set_property -dict {PACKAGE_PIN C14 IOSTANDARD LVCMOS33} [get_ports {led[6]}] ; # LED7
set_property -dict {PACKAGE_PIN D14 IOSTANDARD LVCMOS33} [get_ports {led[7]}] ; # LED8

## -----------------------------------------------------------------------------
## 3. Slide Switches (SS0-SS7, Active-High)
## -----------------------------------------------------------------------------
set_property -dict {PACKAGE_PIN C9  IOSTANDARD LVCMOS33} [get_ports {slide_sw[0]}] ; # SS0: 1-Mic A/B (Bringup: All-SW test)
set_property -dict {PACKAGE_PIN B9  IOSTANDARD LVCMOS33} [get_ports {slide_sw[1]}] ; # SS1: LEDs TDOA / Spectrum
set_property -dict {PACKAGE_PIN G5  IOSTANDARD LVCMOS33} [get_ports {slide_sw[2]}] ; # SS2: 7-Seg Hz / RPM
set_property -dict {PACKAGE_PIN A7  IOSTANDARD LVCMOS33} [get_ports {slide_sw[3]}] ; # SS3: Bench Mute
set_property -dict {PACKAGE_PIN C7  IOSTANDARD LVCMOS33} [get_ports {slide_sw[4]}] ; # SS4: Sec 8.3 DDS[0]
set_property -dict {PACKAGE_PIN A10 IOSTANDARD LVCMOS33} [get_ports {slide_sw[5]}] ; # SS5: Sec 8.3 DDS[1]
set_property -dict {PACKAGE_PIN B7  IOSTANDARD LVCMOS33} [get_ports {slide_sw[6]}] ; # SS6: Force Default Mask
set_property -dict {PACKAGE_PIN A8  IOSTANDARD LVCMOS33} [get_ports {slide_sw[7]}] ; # SS7: Sec 8.3 Fallback Select

## -----------------------------------------------------------------------------
## 4. Mandatory Day-1 Hardware Safety Pins (Active From Bring-Up Bitstream #1!)
##    - lcd_rw (H3) = 0 ALWAYS (protects 3.3V FPGA from 5V LCD back-drive!)
##    - sram_ub_n (P8) = 0, sram_lb_n (T7) = 0; ce/oe/we idle HIGH
##    - adc_cs (H14, net "SD_CS") & esp_cs (F14) idle HIGH (never assert both!)
##    - buzzer (K5, 2048 Hz sq wave) & relay_out (L5) idle LOW
## -----------------------------------------------------------------------------
set_property -dict {PACKAGE_PIN H3  IOSTANDARD LVCMOS33} [get_ports lcd_rw]
set_property -dict {PACKAGE_PIN R15 IOSTANDARD LVCMOS33} [get_ports sram_ce_n]
set_property -dict {PACKAGE_PIN P6  IOSTANDARD LVCMOS33} [get_ports sram_oe_n]
set_property -dict {PACKAGE_PIN N13 IOSTANDARD LVCMOS33} [get_ports sram_we_n]
set_property -dict {PACKAGE_PIN P8  IOSTANDARD LVCMOS33} [get_ports sram_ub_n]
set_property -dict {PACKAGE_PIN T7  IOSTANDARD LVCMOS33} [get_ports sram_lb_n]
set_property -dict {PACKAGE_PIN H14 IOSTANDARD LVCMOS33} [get_ports adc_cs]    ; # MCP3202 CS (NOT uSD!)
set_property -dict {PACKAGE_PIN F14 IOSTANDARD LVCMOS33} [get_ports esp_cs]    ; # ESP32-C3 GPIO6 CS
set_property -dict {PACKAGE_PIN K5  IOSTANDARD LVCMOS33} [get_ports buzzer]    ; # Drive 2048 Hz sq wave
set_property -dict {PACKAGE_PIN L5  IOSTANDARD LVCMOS33} [get_ports relay_out] ; # Form-C Relay K1 (J17)

## -----------------------------------------------------------------------------
## 5. J16 20-Pin PMOD -> 4x INMP441 Lockstep I2S Array (Task 1.2 - ACTIVE!)
##    Physical PCB silkscreen L->R: Col1=3V3, Col2=GND, Col3=P5/P4, Col4=N4/P3
## -----------------------------------------------------------------------------
set_property -dict {PACKAGE_PIN P3 IOSTANDARD LVCMOS33} [get_ports i2s_sck] ; # J16 IO_12 (Col 4 Bot)
set_property -dict {PACKAGE_PIN N4 IOSTANDARD LVCMOS33} [get_ports i2s_ws]  ; # J16 IO_13 (Col 4 Top)
set_property -dict {PACKAGE_PIN P4 IOSTANDARD LVCMOS33} [get_ports i2s_sd0] ; # J16 IO_14 (Col 3 Bot: M0+M1)
set_property -dict {PACKAGE_PIN P5 IOSTANDARD LVCMOS33} [get_ports i2s_sd1] ; # J16 IO_15 (Col 3 Top: M2+M3)

## 5B. CDC Constraints (12.288 MHz clk_aud <-> 100.000 MHz clk_sys via Gray FIFO)
set_max_delay -datapath_only -from [get_clocks -of_objects [get_pins u_clkgen/u_mmcm_aud/CLKOUT0]] -to [get_clocks -of_objects [get_pins u_clkgen/u_mmcm_sys/CLKOUT0]] 10.000
set_max_delay -datapath_only -from [get_clocks -of_objects [get_pins u_clkgen/u_mmcm_sys/CLKOUT0]] -to [get_clocks -of_objects [get_pins u_clkgen/u_mmcm_aud/CLKOUT0]] 10.000

## =============================================================================
## UPCOMING SUBSYSTEM PINS (Uncomment each block as its module snaps into top!)
## =============================================================================

## Optional 1-bit Sigma-Delta RC DAC (1 kOhm + 10 nF -> J8.3):
# set_property -dict {PACKAGE_PIN N3 IOSTANDARD LVCMOS33} [get_ports rc_dac_out] ; # J16 IO_11 (Col 5 Top)

## 6. 16 Direct Keypad Buttons (SW0-SW9, SWA-SWF, Active-High, No Matrix Scan) (Task 1.5)
# set_property -dict {PACKAGE_PIN A13 IOSTANDARD LVCMOS33} [get_ports {keypad_sw[0]}]  ; # SW0 (0 deg steer)
# set_property -dict {PACKAGE_PIN F5  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[1]}]  ; # SW1
# set_property -dict {PACKAGE_PIN E3  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[2]}]  ; # SW2
# set_property -dict {PACKAGE_PIN F2  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[3]}]  ; # SW3
# set_property -dict {PACKAGE_PIN A12 IOSTANDARD LVCMOS33} [get_ports {keypad_sw[4]}]  ; # SW4
# set_property -dict {PACKAGE_PIN D6  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[5]}]  ; # SW5
# set_property -dict {PACKAGE_PIN D3  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[6]}]  ; # SW6
# set_property -dict {PACKAGE_PIN F3  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[7]}]  ; # SW7
# set_property -dict {PACKAGE_PIN A5  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[8]}]  ; # SW8
# set_property -dict {PACKAGE_PIN C6  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[9]}]  ; # SW9
# set_property -dict {PACKAGE_PIN D4  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[10]}] ; # SWA (LEARN!)
# set_property -dict {PACKAGE_PIN F4  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[11]}] ; # SWB (Reset Mask)
# set_property -dict {PACKAGE_PIN B6  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[12]}] ; # SWC (Manual SD Dump)
# set_property -dict {PACKAGE_PIN B5  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[13]}] ; # SWD (ACK/Clear Fault)
# set_property -dict {PACKAGE_PIN C4  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[14]}] ; # SWE (-40 deg steer)
# set_property -dict {PACKAGE_PIN E5  IOSTANDARD LVCMOS33} [get_ports {keypad_sw[15]}] ; # SWF (+40 deg steer)

## 7. 7-Segment Display (U14 MAX7219 3-Pin SPI via U17-U19 Level Shifters) (Task 1.5)
# set_property -dict {PACKAGE_PIN J15 IOSTANDARD LVCMOS33} [get_ports seg_din]
# set_property -dict {PACKAGE_PIN J16 IOSTANDARD LVCMOS33} [get_ports seg_load]
# set_property -dict {PACKAGE_PIN H12 IOSTANDARD LVCMOS33} [get_ports seg_clk]

## 8. 16x2 Character LCD (DS1WC1602A, 8-Bit Write-Only; lcd_rw=H3 active above!) (Task 1.5)
# set_property -dict {PACKAGE_PIN G4 IOSTANDARD LVCMOS33} [get_ports lcd_rs]
# set_property -dict {PACKAGE_PIN E1 IOSTANDARD LVCMOS33} [get_ports lcd_en]
# set_property -dict {PACKAGE_PIN G2 IOSTANDARD LVCMOS33} [get_ports {lcd_d[0]}]
# set_property -dict {PACKAGE_PIN G1 IOSTANDARD LVCMOS33} [get_ports {lcd_d[1]}]
# set_property -dict {PACKAGE_PIN H5 IOSTANDARD LVCMOS33} [get_ports {lcd_d[2]}]
# set_property -dict {PACKAGE_PIN H4 IOSTANDARD LVCMOS33} [get_ports {lcd_d[3]}]
# set_property -dict {PACKAGE_PIN J5 IOSTANDARD LVCMOS33} [get_ports {lcd_d[4]}]
# set_property -dict {PACKAGE_PIN J4 IOSTANDARD LVCMOS33} [get_ports {lcd_d[5]}]
# set_property -dict {PACKAGE_PIN H2 IOSTANDARD LVCMOS33} [get_ports {lcd_d[6]}]
# set_property -dict {PACKAGE_PIN H1 IOSTANDARD LVCMOS33} [get_ports {lcd_d[7]}]

## 9. Shared SPIm Bus (ESP32-C3 + MCP3202 ADC; CS pins H14/F14 active above!) (Task 4.1)
# set_property -dict {PACKAGE_PIN G11 IOSTANDARD LVCMOS33} [get_ports spi_sck]
# set_property -dict {PACKAGE_PIN G12 IOSTANDARD LVCMOS33} [get_ports spi_mosi]
# set_property -dict {PACKAGE_PIN G14 IOSTANDARD LVCMOS33} [get_ports spi_miso]

## 10. 256K x 16 External Async SRAM (U3 IS61WV25616EDBLL; Ctrl pins active above!) (Task 3.3)
# set_property -dict {PACKAGE_PIN T12 IOSTANDARD LVCMOS33} [get_ports {sram_a[0]}]
# set_property -dict {PACKAGE_PIN R12 IOSTANDARD LVCMOS33} [get_ports {sram_a[1]}]
# set_property -dict {PACKAGE_PIN T13 IOSTANDARD LVCMOS33} [get_ports {sram_a[2]}]
# set_property -dict {PACKAGE_PIN T14 IOSTANDARD LVCMOS33} [get_ports {sram_a[3]}]
# set_property -dict {PACKAGE_PIN T15 IOSTANDARD LVCMOS33} [get_ports {sram_a[4]}]
# set_property -dict {PACKAGE_PIN P13 IOSTANDARD LVCMOS33} [get_ports {sram_a[5]}]
# set_property -dict {PACKAGE_PIN R13 IOSTANDARD LVCMOS33} [get_ports {sram_a[6]}]
# set_property -dict {PACKAGE_PIN N12 IOSTANDARD LVCMOS33} [get_ports {sram_a[7]}]
# set_property -dict {PACKAGE_PIN N11 IOSTANDARD LVCMOS33} [get_ports {sram_a[8]}]
# set_property -dict {PACKAGE_PIN P11 IOSTANDARD LVCMOS33} [get_ports {sram_a[9]}]
# set_property -dict {PACKAGE_PIN R7  IOSTANDARD LVCMOS33} [get_ports {sram_a[10]}]
# set_property -dict {PACKAGE_PIN T8  IOSTANDARD LVCMOS33} [get_ports {sram_a[11]}]
# set_property -dict {PACKAGE_PIN R8  IOSTANDARD LVCMOS33} [get_ports {sram_a[12]}]
# set_property -dict {PACKAGE_PIN T9  IOSTANDARD LVCMOS33} [get_ports {sram_a[13]}]
# set_property -dict {PACKAGE_PIN M6  IOSTANDARD LVCMOS33} [get_ports {sram_a[14]}]
# set_property -dict {PACKAGE_PIN T5  IOSTANDARD LVCMOS33} [get_ports {sram_a[15]}]
# set_property -dict {PACKAGE_PIN R6  IOSTANDARD LVCMOS33} [get_ports {sram_a[16]}]
# set_property -dict {PACKAGE_PIN R5  IOSTANDARD LVCMOS33} [get_ports {sram_a[17]}]
# set_property -dict {PACKAGE_PIN R16 IOSTANDARD LVCMOS33} [get_ports {sram_d[0]}]
# set_property -dict {PACKAGE_PIN P15 IOSTANDARD LVCMOS33} [get_ports {sram_d[1]}]
# set_property -dict {PACKAGE_PIN P16 IOSTANDARD LVCMOS33} [get_ports {sram_d[2]}]
# set_property -dict {PACKAGE_PIN N16 IOSTANDARD LVCMOS33} [get_ports {sram_d[3]}]
# set_property -dict {PACKAGE_PIN M16 IOSTANDARD LVCMOS33} [get_ports {sram_d[4]}]
# set_property -dict {PACKAGE_PIN M14 IOSTANDARD LVCMOS33} [get_ports {sram_d[5]}]
# set_property -dict {PACKAGE_PIN N14 IOSTANDARD LVCMOS33} [get_ports {sram_d[6]}]
# set_property -dict {PACKAGE_PIN P14 IOSTANDARD LVCMOS33} [get_ports {sram_d[7]}]
# set_property -dict {PACKAGE_PIN T10 IOSTANDARD LVCMOS33} [get_ports {sram_d[8]}]
# set_property -dict {PACKAGE_PIN N9  IOSTANDARD LVCMOS33} [get_ports {sram_d[9]}]
# set_property -dict {PACKAGE_PIN P9  IOSTANDARD LVCMOS33} [get_ports {sram_d[10]}]
# set_property -dict {PACKAGE_PIN N6  IOSTANDARD LVCMOS33} [get_ports {sram_d[11]}]
# set_property -dict {PACKAGE_PIN R10 IOSTANDARD LVCMOS33} [get_ports {sram_d[12]}]
# set_property -dict {PACKAGE_PIN P10 IOSTANDARD LVCMOS33} [get_ports {sram_d[13]}]
# set_property -dict {PACKAGE_PIN M12 IOSTANDARD LVCMOS33} [get_ports {sram_d[14]}]
# set_property -dict {PACKAGE_PIN R11 IOSTANDARD LVCMOS33} [get_ports {sram_d[15]}]

## 11. Dedicated microSD Card Slot - J6 (Separate from SPIm!) (Task 3.3)
# set_property -dict {PACKAGE_PIN D8  IOSTANDARD LVCMOS33} [get_ports sd_d0]  ; # MISO
# set_property -dict {PACKAGE_PIN D9  IOSTANDARD LVCMOS33} [get_ports sd_d1]
# set_property -dict {PACKAGE_PIN B10 IOSTANDARD LVCMOS33} [get_ports sd_d2]
# set_property -dict {PACKAGE_PIN B11 IOSTANDARD LVCMOS33} [get_ports sd_d3]  ; # SPI CS (NOT H14!)
# set_property -dict {PACKAGE_PIN B12 IOSTANDARD LVCMOS33} [get_ports sd_cmd] ; # MOSI
# set_property -dict {PACKAGE_PIN C11 IOSTANDARD LVCMOS33} [get_ports sd_sck] ; # CLK
# set_property -dict {PACKAGE_PIN C12 IOSTANDARD LVCMOS33} [get_ports sd_det] ; # Card Detect

## 12. Optional Onboard DC Motor Driver - U28 DRV8833 (M1)
# set_property -dict {PACKAGE_PIN F12 IOSTANDARD LVCMOS33} [get_ports dc_motor_in1]
# set_property -dict {PACKAGE_PIN H11 IOSTANDARD LVCMOS33} [get_ports dc_motor_in2]
