# Phase 3 (Gate 3) Verification Summary: TDOA, §8.3 DDS Fallback & SRAM/microSD Black-Box

**Target Device:** `xc7a15tftg256-1` (Anmaya Compact Board, 100% pin-compatible with `xc7a35tftg256-1`)  
**Tool:** AMD/Xilinx Vivado `2026.2` (`xvlog --sv`, `xelab`, `xsim`, `synth_1`, `impl_1`, `write_bitstream`)  
**Bitstream:** `bitstreams/acousticore7_gate3_hw_xc7a15t.bit` (`0` Warnings, `0` Critical Warnings, `0` Errors)

## 1. Unit & Subsystem `xsim` Verification

| Testbench | Scope | Key Assertions Passed | Vivado Waveform (`.wdb`) |
| :--- | :--- | :--- | :--- |
| `sim/tb_tdoa_dds_3.sv` | `dc_blocker_4ch` + `tdoa_3pair_correlator` + `tdoa_angle_led_lut` + `dac_adc_fallback` + `input_mux` | Left (`-40°`, `+4000` DC): `lag=-9, angle=-40°, LED=00000010`<br>Center (`0°`, `+4000` DC): `lag=0, angle=0°, LED=00011000`<br>Right (`+40°`, `+4000` DC): `lag=+9, angle=+40°, LED=01000000`<br>§8.3 DDS Fault (`-40°` `2.8 kHz`): `lag=-8, angle=-35°, LED=00000010` | `verification/phase3_hw/3.1_3.2_tdoa_dds/vivado_waves/tdoa_dds_3.wdb` |
| `sim/tb_sram_sd_3_3.sv` | `sram_blackbox_ctrl` (with behavioral `IS61WV25616` async SRAM) + `sd_spi_dumper` (with behavioral SDHC SPI card) | `1,024` bytes across 2 SD sectors after ring wrap-around, `sram_ub_n=0, sram_lb_n=0`, **`0` mismatches** | `verification/phase3_hw/3.3_sram_sd_blackbox/vivado_waves/sram_sd_3_3.wdb` |

## 2. Full Gate 3 Routed `XC7A15T-FTG256-1` Metrics

| Metric | Value | Limit / Target | Status |
| :--- | :---: | :---: | :---: |
| **Worst Negative Slack (`WNS` @ 100 MHz)** | **`+0.714 ns`** | `> 0.000 ns` (`22,048` endpoints) | PASS |
| **Worst Hold Slack (`WHS`)** | **`+0.015 ns`** | `> 0.000 ns` (`22,023` endpoints) | PASS |
| **Worst Pulse Width Slack (`WPWS`)** | **`+3.750 ns`** | `> 0.000 ns` (`8,019` endpoints) | PASS |
| **CDC Endpoints (`report_cdc`)** | **`25 / 25` Safe** | `0` Unsafe / Unknown / No `ASYNC_REG` | PASS |
| **Slice LUTs** | `6,449 / 10,400` (**`62.01%`**) | `< 85%` (`3,951` LUTs free for Phase 4) | PASS |
| **Slice Registers (FFs)** | `7,579 / 20,800` (**`36.44%`**) | `0` Latches | PASS |
| **Block RAM Tiles (`36Kb`)** | `6.5 / 25` (**`26.00%`**) | `1 x RAMB36E1 + 11 x RAMB18E1` | PASS |
| **DSP48E1 Slices** | `13 / 45` (**`28.89%`**) | `32` DSPs free | PASS |
| **MMCMs (`MMCME2_ADV`)** | `2 / 5` (**`40.00%`**) | `100.000 MHz` + `12.288000 MHz` (`0.000%` error) | PASS |

## 3. Pre-Conditioning & Mentor Upgrades Included in Gate 3
1. **`dc_blocker_4ch.sv`**: 4-channel 1st-order digital DC blocker (`fc ≈ 29.8 Hz`, `24-bit` state, `0 DSPs`).
2. **`baseline_scorer.sv`**: Rayleigh noise-floor soft-threshold deadband (`(base_rd >> 2) + 16`) + wider `±25%` `[1]`/`[2]` threshold steps (`400..12,000,000`).
3. **`beamformer_4ch_das.sv` + `fault_fsm_ui.sv`**: Mentor's 4:1 single-channel noise analysis MUX (`S1` UP + `[4]`..`[7]` -> `1M0..1M3`).
