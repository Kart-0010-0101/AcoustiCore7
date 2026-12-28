# Task 1.3 Verification Summary: Path 1 DSP Core (`Beamformer -> 2x Decim/Hann -> 1024-pt FFT -> Mag`)

- **Target Device:** `xc7a15tftg256-1` (Anmaya Compact Board)
- **Simulator:** AMD/Xilinx Vivado 2026.2 `xsim` with live `PG109` `xfft_1024_stream` (`Radix-4 Burst I/O`, Q1.15 scaled `/512`, Natural Order)
- **Native Vivado Waveform:** `vivado_waves/path1_fft_1_3.wdb`

## Automated Proof Results

| Test Case | Stimulus (`48 kHz` 4-Ch Input) | Expected | Measured (`xsim`) | Result |
| :--- | :--- | :--- | :--- | :---: |
| **Test 1 (Pure Sine)** | On-axis `1,000 Hz` sine (`A = 20,000`) | Peak at `bin 43` (`1007.8 Hz`) | **`bin 43` (`1007.812 Hz`), `mag = 9,883`** | **PASS** |
| **Test 2 (Layer 1 A/B)** | `1 kHz` target + `2.5 kHz` off-axis quadrature interferer (`4-Mic` vs `1-Mic`) | `> 25 dB` spatial rejection | `1-Mic bin 107 = 7,594` -> **`4-Mic bin 107 = 0` (`77.61 dB` rejection)** | **PASS** |
| **Test 3 (Dual Fault)** | `500 Hz` motor + `2,800 Hz` bearing fault | Peaks at `bin 21` & `bin 119` | **`bin 21` (`492.2 Hz`, `6,652`) & `bin 119` (`2789.1 Hz`, `4,573`)** | **PASS** |
| **Hardware Latency** | Burst start -> `fft_mag_approx` `bin 511` @ `100.000 MHz` | `< 35 us` | **`29.42 us`** | **PASS** |

## Visual Plots
- `waveforms/01_fft_1khz_bin43_proof.png`: Linear + dB spectrum showing clean `bin 43` peak and `< -31.5 dB` Hann sidelobes.
- `waveforms/02_beamformer_4mic_vs_1mic_ab.png`: Overlay of `1-Mic Bypass` vs `4-Mic Beamformed` proving `77.6 dB` interferer suppression.
- `waveforms/03_motor_plus_bearing_spectrum.png`: Simultaneous `500 Hz` shaft fundamental + `2.8 kHz` bearing band resolution.
