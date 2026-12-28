# Phase 4 (Tasks 4.1.1 – 4.2.2) Verification Summary: Shared SPIm + ESP32-C3 SoftAP WebSocket UI

**Target FPGA:** `xc7a15tftg256-1` (Anmaya Compact Board)  
**Target MCU:** Onboard `ESP32-C3-MINI-1` (`USB-C J9`, `SPI2_HOST` DMA Slave on `GPIO4/5/6/7`)  
**Bitstream:** `bitstreams/acousticore7_gate4_ws_xc7a15t.bit` (`0` Errors)

## 1. Vivado `xsim` Verification (`sim/tb_spim_mask_4_1.sv`)
- **Waveform:** `verification/phase4_ws_ui/4.1_spim_mask/vivado_waves/spim_mask_4_1.wdb`
- **Assertions Passed:**
  - Strict `adc_cs`/`esp_cs` mutual-exclusion assertion: `0` violations
  - 144-byte MOSI telemetry frame: `hdr=AA55`, `rpm=3600`, `l1=10000`, `ang=-40`, `hz=2800`, `bar29=231` (`2.8 kHz` log-dB peak), `crc=0xCE` (exact match)
  - Corrupt-CRC `CMD_SET_FREQ_MASK` rejected cleanly (`0` BRAM writes)
  - Valid-CRC `CMD_SET_FREQ_MASK` committed all `512 x 2-bit` weights (`CRC=0xC7`), pulsed `cmd_mask_updated`, and echoed `0xC7` on the next telemetry frame
  - `CMD_SET_BEAM_STEER (0x02)` & `CMD_REMOTE_ACTION (0x04)` pulses verified

## 2. Full-System Gate 4 Routed `XC7A15T-FTG256-1` Metrics

| Metric | Value | Limit / Headroom | Status |
| :--- | :---: | :---: | :---: |
| **100 MHz Setup (`WNS`)** | **`+0.523 ns`** | `0` failing / `23,845` endpoints | PASS |
| **Hold (`WHS`) / Pulse (`WPWS`)** | **`+0.023 ns` / `+3.750 ns`** | `0` failing endpoints | PASS |
| **CDC Safety (`report_cdc`)** | **`25 / 25` Safe** | `0` Unsafe / Unknown | PASS |
| **Slice LUTs** | `7,091 / 10,400` (**`68.18%`**) | `3,309` LUTs free | PASS |
| **Slice Registers (FFs)** | `8,008 / 20,800` (**`38.50%`**) | `0` Latches | PASS |
| **Block RAM Tiles (`36Kb`)** | `6.5 / 25` (**`26.00%`**) | `0` extra BRAM added by SPIm | PASS |
| **DSP48E1 Slices** | `13 / 45` (**`28.89%`**) | `0` extra DSPs added by SPIm | PASS |

## 3. ESP32-C3 Firmware & `unslop` WebSocket UI Deliverables
- `esp32_ui/esp32_softap_ws.ino`: Zero-external-library SoftAP (`AcoustiCore-7` / `acousti7`, `192.168.4.1`) + `SPI2_HOST` DMA Slave + built-in `mbedtls` RFC6455 WebSocket server.
- `esp32_ui/index_html.h` (`35 KB` PROGMEM) & `esp32_ui/preview_dashboard.html`: Offline `<canvas>` 0–12 kHz Spectrum Analyzer + drag-to-mask EQ + 1-tap presets + live CRC-8 ACK + Polar TDOA Radar + 8-LED hardware mirror + remote FPGA bench console.
