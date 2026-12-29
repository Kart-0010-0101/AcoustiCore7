# AcoustiCore-7 (PSI_03): Testing, Judge Demo & Vivado Walkthrough Guide

> **Hardware Target:** Anmaya Compact Board (`XC7A15T-FTG256-1`, pin-compatible with `XC7A35T-FTG256-1`)  
> **Active Bitstream:** `bitstreams/acousticore7_gate4_ws_xc7a15t.bit` (volatile JTAG SRAM upload only; **never** flash permanent `MX25L3233F` SPI Flash)  
> **Controls Reference:** [controls_cheatsheet.md](file:///C:/Users/lapto/.gemini/antigravity/brain/d8af45da-86f0-4265-aa4a-c2a2a732d4a9/controls_cheatsheet.md)  
> **Switch Polarity (verified on hardware):** **UP (toward LEDs) = ON (`1`)** | **DOWN (away from LEDs) = OFF (`0`)**

---

## 1. Quick Power-On, Live JTAG Upload & Web Studio Startup

### 1.1 Safe Board Power Sequence
1. Ensure **all slide switches `S1..S8` are DOWN** (or flip `S4` UP during prep if you want buzzer/relay muted).
2. Confirm configuration mode switches for JTAG: **`SW17 = 1`, `SW36 = 0`, `SW37 = 1`** (never flip `SW17/36/37` while powered on).
3. Plug `12 V` barrel adapter into **`J2`** and switch power ON. Verify all 4 rail LEDs (`5V0`, `3V3`, `1V8`, `1V0`) light.
4. Only then plug the USB-C data cable into **`J1` (LOWER USB-C = FPGA JTAG, NOT `J9`!)**.

### 1.2 Live Volatile JTAG Bitstream Upload (No Permanent Flash)
Run from PowerShell inside `acousticore7-finale\`:
```powershell
C:\AMDDesignTools\2026.2\Vivado\bin\vivado.bat -mode batch -source scripts\flash_jtag_live.tcl
```
- Loads `bitstreams\acousticore7_gate4_ws_xc7a15t.bit` straight into volatile Artix-7 SRAM over `J1`.
- Confirm **`DONE` LED (`D2`)** lights and LCD shows `PRESS [A] LEARN`.

### 1.3 Start Local Offline Web Studio (`/` + `/intro` + `/reports`)
1. Connect your laptop Wi-Fi to **`AcoustiCore-7`** (password: **`acousti7`**, ESP32-C3 SoftAP at `192.168.4.1`; zero internet needed).
2. In PowerShell inside `acousticore7-finale\web_studio\`:
   ```powershell
   node server.js
   ```
3. Open these 3 tabs in Chrome before the judges arrive:
   - **3D Pitch Cinema:** `http://localhost:3000/intro` (press **Space** to step through all 19 beats; **`[M]`** mutes SFX)
   - **4-Stage Build & Routed Proof:** `http://localhost:3000/reports` (`1..4` opens lightbox; `BENCH | STUDIO` toggles MVP view)
   - **Live FPGA Workbench:** `http://localhost:3000/` (`2D Mask EQ` default, `3D Waves` toggle, `DSP Split` popup)

*(If the ESP32-C3 is unplugged, click **`Demo`** or **`Laptop Mic`** in the top bar for backup visualization.)*

---

## 2. Pre-Judge Bench Test Checklist (Tests 1 to 8)

### Test 1: Hardware Health & Single-Mic Noise Audit (~2 min)
1. Flip **`S2` UP + `S5` UP** (Debug Mode).
   - **Pass:** `L1` solid ON (MMCM lock), `L2` and `L3` blinking at `1 Hz` (`100 MHz` and `12.288 MHz` heartbeats), `L4` OFF (no CDC overflow), **`L5..L8` ALL OFF** (`mic_fault[0..3] = 0000`).
2. Flip **`S2` UP + `S5` DOWN** (Live Audio VU Bar). Clap once and confirm `L1..L8` jump cleanly and decay fast.
3. Flip **`S1` UP** and tap **`[4]`** (`1M0`), **`[5]`** (`1M1`), **`[6]`** (`1M2`), **`[7]`** (`1M3`) one by one.
   - **Pass:** All 4 capsules show similar noise floor and respond when tapped individually.
4. Return **`S1` DOWN, `S2` DOWN, `S5` DOWN**.

### Test 2: Standalone FPGA Proof (`SW19` Reset — Task `4.3.2`, ~2 min)
Proves **0% DSP runs on ESP32-C3** and 100% executes inside the Artix-7.
1. All switches **DOWN** (`S4` DOWN so buzzer and relay are armed).
2. Run a healthy motor -> press **`[A]`** (`LEARN`) -> let go -> wait `~1.9 s` until LCD shows `OK 4M`.
3. **Press and hold `SW19` (`ESP32-C3 NRST`)** on the Anmaya board.
4. While holding `SW19`:
   - Clap loudly -> `F` ticks `1-3/8` then returns to `0/8` (zero alarm).
   - Flip ON the faulty motor -> LCD latches `!FAULT`, 7-seg stays live, `2048 Hz` buzzer sounds, relay triggers, and `L1..L8` point to the source.
   - Flip OFF the faulty motor -> press **`[D]`** (`ACK`) -> alarm clears.
5. Release `SW19`. **Pass:** Zero degradation with ESP32 completely halted.

### Test 3: Path 1 `LEARN`, Clap Rejection & Real Fault Latch (~4 min)
1. All switches **DOWN** (`S4` UP if you want silent bench tuning).
2. Start healthy motor(s) -> press **`[A]`** -> release -> wait `~1.9 s` for `OK 4M`.
3. Let healthy motor run `30 s` in hall ambient noise. **Pass:** `F` stays `0/8` (if false triggers appear, tap **`[2]`** `+25% TH` and note `TH:XXXX`).
4. Clap sharply 3 times (`~30 cm` away). **Pass:** `F` flashes `1-4/8`, snaps back to `0/8`, zero alarm.
5. Turn ON faulty motor. **Pass:** `!FAULT` latches in `< 0.5 s` (`F8` = `170 ms` nominal). If missed, tap **`[1]`** (`-25% TH`).
6. **4-Mic vs 1-Mic A/B:** Flip **`S1` UP** (`1M`) and clap / speak nearby vs **`S1` DOWN** (`4M`).
7. Press **`[3]`** (`UNLEARN`) -> confirm LCD returns to `PRESS [A] LEARN`.

### Test 4: Path 2 TDOA Bearing Swing (`-40° / 0° / +40°`, ~3 min)
1. Keep **`S2` DOWN** (TDOA mode) and **`S1` DOWN** (`4M`).
2. Place a broadband source (faulty rubbing motor, white noise on phone, or rapid finger snaps; avoid pure tones >1.7 kHz) `30-40 cm` in front of the mic pod at:
   - **Left (`-40°`):** Expect `L1` or `L2` ON (radar points left).
   - **Center (`0°`):** Expect `L4` and/or `L5` ON (radar points `0°`).
   - **Right (`+40°`):** Expect `L7` or `L8` ON (radar points right).
3. If Left lights `L7/L8` and Right lights `L1/L2`, flip `TDOA_FLIP_LR` in RTL.

### Test 5: Spatial Beam Steering (`[E] / [0] / [F]`, ~2 min)
1. Turn ON Left healthy motor (`-40°`) and Right faulty motor (`+40°`) together.
2. Press **`[E]`** (`-40°`), **`[0]`** (`0°`), and **`[F]`** (`+40°`), or click `-40° | 0° | +40°` on `/`.
3. **Pass:** `DISTANCE` (`L1`) rises when focused toward the faulty motor and drops when steered away.

### Test 6: Interactive Frequency Masking (`2D` Drag + `3D Shift+Drag`, ~2 min)
1. Play a loud `500 Hz` tone on a phone next to the healthy motor -> watch spike appear on `/`.
2. **2D Mask EQ (default tab):** Brush defaults to **`0x` Ignore**. Drag directly across `400-600 Hz` (or click `Notch 500 Hz`) -> dashed amber `0X · APPLY` box appears, button glows **`Apply Mask *`**, mascot says `STAGED! HIT APPLY`.
3. Click **`Apply Mask`** -> green scan sweep flashes across spectrum, hatched red **`0X MASK`** layer locks on, `CRC.XX` updates, FPGA LCD shows **`MASK UPDATED OK`**, and `500 Hz` stops triggering while a real motor fault still latches!
4. **3D Waves test:** Click **`3D Waves`**, hold **`Shift` + drag** directly across the 3D waterfall -> amber `STAGED MASK` badge appears -> click **`Apply Mask`** -> crimson diagonal-striped notch lane locks across the 3D mountain.
5. Click **`Reset [B]`** to restore factory `1x` weights.

### Test 7: Rulebook §8.3 Zero-Wire Internal DDS Fallback (~2 min)
1. Flip **`S8` UP** (`S6` DOWN, all other switches DOWN).
2. Press **`[A]`** (`LEARN`) -> wait `~1.9 s` -> LCD shows `OK 4M` on synthetic healthy motor (`~94 Hz` / `~5625 RPM` with `S3` UP).
3. Press **`[9]`** (40 ms synthetic clap burst) -> `F` ticks `2-3/8` then resets to `0/8` (zero alarm).
4. Flip **`S6` UP** (`2.8 kHz` synthetic bearing fault @ `-40°` Left) -> `!FAULT: BEARING` latches in `~170 ms`, `L2` lights, radar snaps to `-35°/-40°`.
5. Flip **`S6` DOWN**, press **`[D]`** (`ACK`), flip **`S8` DOWN** to return to live mics.

### Test 8 (Optional): microSD Black-Box Dump (`J6`, ~2 min)
> **WARNING:** `sd_spi_dumper.sv` writes **raw sectors starting at LBA `2048`** (no FAT32 filesystem). Use a **blank spare microSD card only** or existing files will be overwritten.
1. Insert spare `16 GB` microSD card in **`J6`**, then trigger a fault or press **`[C]`**.
2. Watch `SRAM black-box` row on `/` step: `Recording 2.0 s ring` -> `Dumping to microSD` -> `Frozen · SD saved`.
3. Press **`[D]`** (`ACK`) -> resumes ring recording without stalling audio DSP.
4. On PC, run `python scripts\unpack_sd_blackbox.py` to export the frozen 4-channel WAV.

---

## 3. Timed 5-Minute Live Judge Demo Script

| Time | Screen / Action | What You Prove |
| :---: | :--- | :--- |
| `0:00 - 1:30` | `/intro` (Spacebar through 19 beats, `[M]` to toggle SFX) | Story hook (2016 Malaysian GP + Southwest 1380) -> Animated 8-State FSM -> Top-Level Verilog Hierarchy -> Live preview |
| `1:30 - 2:00` | `/reports` (toggle `BENCH | STUDIO`, press `1..4` to zoom) | Theory schematic -> Breadboard -> Perfboard PCB -> Final MVP + routed `XC7A15T` metrics |
| `2:00 - 2:45` | Live rig + **all switches DOWN** -> **`[A]`** (`LEARN`) -> clap 3x | One-button baseline learning + **Layer 3 (`F8`) clap rejection** |
| `2:45 - 3:30` | Flip ON faulty motor + show `/` (`2D Mask EQ` & `3D Waves`) | **`~170 ms` fault latch**, buzzer/relay cut-off, **TDOA polar radar + 8-LED bearing** |
| `3:30 - 4:00` | Play `500 Hz` tone -> drag mask `0x` -> **`Apply Mask`** | Judge-requested interactive masking (`MASK UPDATED OK` on LCD, `CRC` match, zero DSP added) |
| `4:00 - 4:15` | Hold **`SW19`** (`ESP32 NRST`) during fault & `[D]` ACK | **0% DSP on ESP32-C3; 100% standalone Artix-7 FPGA** |
| `4:15 - 5:00` | Switch to **Vivado 2026.2** (`.wdb` waveform + `Schematic` + Timing/Util) | Bit-accurate simulation proofs + real timing closure (`WNS +0.523 ns`, `25/25 Safe CDC`) |

**Emergency 30-second §8.3 Fallback (if hall noise breaks live mics):** Flip **`S8` UP** -> press **`[A]`** -> press **`[9]`** (clap rejected!) -> flip **`S6` UP** (`!FAULT: BEARING` @ `-40°`, `L2` ON!).

### Fast Judge Q&A Numbers (`XC7A15T-FTG256-1`)
- **Timing:** `WNS = +0.523 ns`, `WHS = +0.023 ns`, `0 / 23,845` failing endpoints (`100 MHz` `clk_sys`, `12.288 MHz` `clk_aud`)
- **CDC & Hygiene:** `25 / 25` Safe CDC, `0` latches, `0` critical errors
- **Utilization:** `7,091 / 10,400` LUTs (`68.18%`) | `8,008 / 20,800` FFs (`38.50%`) | `6.5 / 25` BRAM (`26.00%`) | `13 / 45` DSP48E1 (`28.89%`)
- **FFT Resolution:** `1024-pt` Radix-4 Burst I/O (`29.42 us`), `23.44 Hz/bin`, `48 kHz` I2S lockstep (`0 LSB` error)
- **Persistence & Latency:** `F8` = `8` consecutive frames (`~170 ms` confirm); `2.0 s` SRAM ring (`1.5 s` pre + `0.5 s` post)

---

## 4. How to Open the Project, Live Waveforms & Schematic in Vivado 2026.2

### 4.1 One-Click Launch (Project + All 3 Judge Waveforms Simultaneously!)
Double-click:
- **`OPEN_JUDGE_VIVADO_WAVES.bat`** (inside `acousticore7-finale\`)

It runs `scripts/open_judge_waves.tcl`, opens **`vivado_proj/acousticore7.xpr`** (the exact project built by **`scripts/build_gate4_ws.tcl`** to generate `bitstreams/acousticore7_gate4_ws_xc7a15t.bit`), and opens **all 3 saved `.wdb` waveform tabs simultaneously** with key signals pre-added and formatted. *(Tip: drag any wave tab header out of Vivado to float it in a separate side-by-side window!)*

### 4.2 Exact Signals to Show for Each Path (Also Auto-Loaded by `.bat`)
1. **Path 1 MVP (`path1_mvp_2_1.wdb`, scope `/tb_gate2_mvp_path1/`):**
   - `learn_req`, `learn_active`, `baseline_valid`, `rpm_est` (unsigned dec), `dom_freq_hz` (unsigned dec), `l1_score` (unsigned dec), `l1_thresh` (unsigned dec), `persist_cnt` (unsigned dec), `fault_latched`, `fault_type` (unsigned dec), `mask_wr_en`, `custom_mask_active`, `mask_crc8` (hex)
2. **Path 2 TDOA + §8.3 DDS (`tdoa_dds_3.wdb`, scope `/tb_tdoa_dds_3/`):**
   - `sel_fallback`, `fault_inject`, `clap_trigger`, `dc_ch0` (signed dec), `dc_ch3` (signed dec), `best_lag` (signed dec), `angle_deg` (signed dec), `led_onehot` (binary)
3. **Shared `SPIm` 2 MHz + CRC-8 Mask (`spim_mask_4_1.wdb`, scope `/tb_spim_mask_4_1/`):**
   - `adc_cs`, `esp_cs`, `spi_sck`, `spi_mosi`, `spi_miso`, `mask_wr_en`, `mask_wr_addr` (unsigned dec), `mask_wr_w` (unsigned dec), `cmd_mask_updated`, `active_mask_crc8` (hex), `cmd_steer_wr`, `cmd_steer_val`

### 4.3 Single Folder for Theoretical Waveforms (Side-by-Side Live Compare!)
- **`verification/THEORETICAL_WAVEFORMS_COMPARE/`** (`01_mmcm_lock_and_resets.png` through `13_top_level_module_hierarchy.png`) contains every theoretical/analysis plot, the Master FSM diagram, and the hierarchical `acousticore7_top.sv` block diagram in one numbered folder for instant side-by-side comparison against the live Vivado `.wdb` windows.

### 4.4 Manual Project Open (Alternative)
```powershell
C:\AMDDesignTools\2026.2\Vivado\bin\vivado.bat "C:\Users\lapto\Desktop\demo\synthesize-fpga-hackathon\acousticore7-finale\vivado_proj\acousticore7.xpr"
```
- **Bitstream generator script:** `scripts/build_gate4_ws.tcl` (synthesizes, implements, and writes `bitstreams/acousticore7_gate4_ws_xc7a15t.bit` + `reports/gate4_ws_xc7a15t_*.rpt`).

### 4.5 Other Saved `.wdb` Waveforms Available (`open_wave_database ...`)
- `verification/phase1_bringup/1.1.3_mmcm_clkgen/vivado_waves/mmcm_1_1_3.wdb` (dual MMCM lock `100 MHz` + `12.288 MHz`)
- `verification/phase1_bringup/1.2_i2s_and_cdc_fifo/vivado_waves/i2s_cdc_1_2.wdb` (`0 LSB` 4-ch I2S + CDC FIFO)
- `verification/phase1_bringup/1.3_path1_fft_chain/vivado_waves/path1_fft_1_3.wdb` (`bin 43` `1007.8 Hz` peak, `77.6 dB` 4-mic rejection)
- `verification/phase1_bringup/1.5.1_onboard_peripherals/vivado_waves/peripherals_1_5.wdb` (LCD, MAX7219, keys, buzzer)
- `verification/phase3_hw/3.3_sram_sd_blackbox/vivado_waves/sram_sd_3_3.wdb` (`2.0 s` SRAM wrap + SD sectors, `0` mismatches)

**GUI Tip after opening a `.wdb`:**
1. Click the **`Scope`** panel on the left -> select the testbench instance (e.g., `tb_gate2_mvp_path1` or `dut`).
2. Right-click key signals in **`Objects`** -> **`Add to Wave Window`**.
3. Press **`F`** (Fit / Zoom Full) or drag with middle-mouse to zoom into the exact transition.

**To run a fresh live `xsim` simulation from Flow Navigator:**
- **`Simulation -> Run Simulation -> Run Behavioral Simulation`** (re-runs the active `sim_1` testbench live in front of judges).

### 4.3 Open Routed Schematic, Timing Summary, Utilization & CDC
1. In Flow Navigator (left sidebar): **`Implementation -> Open Implemented Design`** (opens `acousticore7_top_routed.dcp`).
2. **`Open Implemented Design -> Schematic`** to show the real synthesized hardware hierarchy across all 4 domains.
3. **`Report Timing Summary`** (matches `reports/gate4_ws_xc7a15t_timing.rpt`: **`WNS = +0.523 ns`**).
4. **`Report Utilization`** (matches `reports/gate4_ws_xc7a15t_util.rpt`: **`68.18% LUTs`, `26.00% BRAM`, `28.89% DSP`**).
5. **`Report CDC`** (matches `reports/gate4_ws_xc7a15t_cdc_check.rpt`: **`25/25 Safe CDC`**).

---

## 5. Important Project Files Reference

| Category | File Path (under `acousticore7-finale/`) | What It Does / Shows Judges |
| :--- | :--- | :--- |
| **Top Level** | `rtl/top/acousticore7_top.sv` | Wires capture, CDC, Path 1/2/3, UI FSM, and SPIm together |
| **Clock & Capture** | `rtl/capture/mmcm_clkgen.sv` | Dual MMCM (`100.000 MHz` + `12.288 MHz`, `0.000%` error) |
| **4-Ch I2S RX** | `rtl/capture/i2s_4ch_sync_rx.sv` | Lockstep 4x INMP441 capture, 1-BCLK MSB shift, `mic_fault` |
| **DC Blocker & CDC** | `rtl/capture/dc_blocker_4ch.sv`, `cdc_audio_fifo.sv` | `29.8 Hz` HPF (0 DSP) + async `64b x 512` BRAM CDC FIFO |
| **§8.3 DDS Fallback** | `rtl/capture/dac_adc_fallback.sv`, `input_mux.sv` | Zero-wire synthetic healthy/fault/clap generator (`S8` UP) |
| **Path 1 Beamformer** | `rtl/path1_dsp/beamformer_4ch_das.sv` | 4-mic DAS (`-40°/0°/+40°`) + 1-mic bypass + `4:1` mic MUX |
| **Path 1 FFT Front-End** | `rtl/path1_dsp/decim2x_hann_window.sv`, `path1_fft_frontend.sv`, `fft_mag_approx.sv` | 15-tap FIR + Hann Q1.15 ROM + `PG109` 1024-pt FFT + Alpha-Max/Beta-Min |
| **Path 1 Scorer** | `rtl/path1_dsp/rpm_order_tracker.sv`, `baseline_scorer.sv` | `LEARN` BRAM + `512x2b` mask BRAM + L1 score + `F8` clap gate |
| **Path 2 TDOA** | `rtl/path2_tdoa/tdoa_3pair_correlator.sv`, `tdoa_angle_led_lut.sv` | 3-pair `±14` lag correlator (1 DSP48E1) -> `-60°..+60°` 8-LED LUT |
| **Path 3 Black-Box** | `rtl/path3_sram/sram_blackbox_ctrl.sv`, `sd_spi_dumper.sv` | `2.0 s` async SRAM ring + `J6` raw microSD dumper (LBA `2048`) |
| **UI, FSM & SPIm** | `rtl/ui_fsm/fault_fsm_ui.sv`, `lcd16x2_driver.sv`, `max7219_seg7_led_driver.sv`, `spim_esp32_adc_arbiter.sv` | Master FSM, 8-bit LCD (`RW=0`), MAX7219, `2.0 MHz` SPIm + CRC-8 |
| **Constraints** | `constraints/anmaya_xc7a35t.xdc` | Full pinout, `LVCMOS33`, clock/CDC constraints (pin-compatible `15T`/`35T`) |
| **Bitstream & JTAG** | `bitstreams/acousticore7_gate4_ws_xc7a15t.bit`, `scripts/flash_jtag_live.tcl` | Final Gate 4 bitstream + volatile JTAG loader |
| **Routed Reports** | `reports/gate4_ws_xc7a15t_{timing,util,cdc_check}.rpt` | Official Vivado timing, silicon budget, and CDC sign-off |
| **Testbenches** | `sim/tb_gate2_mvp_path1.sv`, `sim/tb_tdoa_dds_3.sv`, `sim/tb_spim_mask_4_1.sv`, `sim/tb_sram_sd_3_3.sv` | Executable SystemVerilog proofs for every gate |
| **ESP32-C3 Firmware** | `esp32_ui/esp32_softap_ws.ino`, `esp32_ui/index_html.h` | Zero-DSP SoftAP (`AcoustiCore-7`) SPI-Slave <-> WebSocket bridge |
| **Web Studio** | `web_studio/server.js`, `public/index.html`, `public/intro.html`, `public/reports.html` | Offline `/` 2D/3D workbench, `/intro` 3D cinema, `/reports` gallery |
| **SD WAV Extractor** | `scripts/unpack_sd_blackbox.py` | Converts raw LBA `2048` microSD capture to 4-ch WAV |
