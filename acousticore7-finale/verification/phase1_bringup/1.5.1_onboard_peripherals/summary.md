# Task 1.5.1 Verification Summary: Onboard Peripherals (`16x2 LCD + MAX7219 7-Seg + 16-Key + 2048 Hz Buzzer + Relay`)

- **Target Device:** `xc7a15tftg256-1` (Anmaya Compact Board)
- **Simulator:** AMD/Xilinx Vivado 2026.2 `xsim` (`tb_peripherals_1_5.sv`, `0` warnings)
- **Native Vivado Waveform:** `vivado_waves/peripherals_1_5.wdb`

## Automated Verification Checks
1. **16x2 LCD (`lcd16x2_driver.sv`):**
   - `lcd_rw` held permanently `0` (5V back-drive safety verified).
   - Init sequence verified byte-for-byte: `0x38 -> 0x0C -> 0x06 -> 0x01 -> 0x80`.
   - Row 0 = `"ACOUSTICORE-7   "`, Row 1 updates live to `"G1.5 K:A  SW:01 "` after `SWA` press.
2. **MAX7219 4-Digit 7-Seg (`max7219_seg7_led_driver.sv`):**
   - SPI init frames verified: `0x0C01`, `0x09FF`, `0x0A08`, `0x0B03`.
   - Digit packets verified after `SWA` (key 10): `0x0100, 0x0201, 0x0385, 0x0401` (`"15.10"`).
3. **2048 Hz Buzzer, Relay & Bench Mute (`SS3`):**
   - `SWF` activates `2048 Hz` square wave on `K5`; `SWE` asserts `relay_out` on `L5`.
   - Flipping `sw[3]` (`S4` UP = Bench Mute) silences both buzzer and relay immediately.
