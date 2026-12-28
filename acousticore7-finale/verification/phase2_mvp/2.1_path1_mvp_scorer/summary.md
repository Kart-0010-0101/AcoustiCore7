# Task 2.1.3 Verification Summary: End-to-End Gate 2 Path 1 MVP (`RPM + LEARN + 512x2b Mask + L1 + Layer 3 F8`)

- **Target Device:** `xc7a15tftg256-1` (Anmaya Compact Board)
- **Simulator:** AMD/Xilinx Vivado 2026.2 `xsim` on full real `PG109 xfft_1024_stream` pipeline (`42` consecutive 50%-overlapped FFT frames)
- **Native Vivado Waveform:** `vivado_waves/path1_mvp_2_1.wdb`

## Automated Proof Results (All 4 Pillars PASS)

| Pillar | Stimulus | Measured (`xsim`) | Result |
| :--- | :--- | :--- | :---: |
| **A. LEARN HEALTHY + RPM** | `93.75 Hz (1x) + 187.5 Hz (2x)` healthy motor, `[A]` pressed | `16/16` frames averaged -> `baseline_valid=1`, `RPM=5624`, auto-thresh `5,663`, healthy `L1 = 0` | **PASS** |
| **B. Layer 3 Clap Rejection** | 2-frame broadband clap (`L1 = 35,324`) | `persist_cnt` climbed to `3/8` then reset cleanly to **`0/8`**, **`fault_latched = 0`** | **PASS** |
| **C. Sustained Bearing Fault** | 10-frame `2,800 Hz` bearing defect (`L1 ~ 11,000`) | Latched at **exact `F8`** (`~170 ms`) with **`fault_type = 4 (BEARING)`**; `[D] ACK` cleared cleanly | **PASS** |
| **D. Judge `512x2b` Freq Mask** | Steady `500 Hz` interferer; mask `bins 17..26` -> `2'b00` | **`L1 = 13,493 -> 68`** (**`99.5%` suppression**), `F = 0/8`, `mask_crc8 = 0x19` | **PASS** |

## Visual Plot
- `waveforms/01_gate2_mvp_full_timeline.png`: Full 42-frame timeline of `L1 Score`, `Auto-Scaled Threshold`, `Layer 3 Persistence Counter (0..10)`, and `FAULT LATCHED`.
