# AcoustiCore-7: Complete Project Theory & Live Judge Q&A Playbook

**Event:** SYNTHESIZE 2026 FPGA Hardware Hackathon (NMAMIT, Nitte)
**Team:** Zero (Acharya Institute of Technology, Final Year ECE)
**Members:** Karthik B (Lead), B Srivathsa, B Priya, Nagabhushan M
**Problem Statement:** PSI_03: Multi-Microphone Engine Acoustic Diagnostic System (Automotive Track)
**Target FPGA:** AMD/Xilinx Artix-7 XC7A35T on the Anmaya Development Board

---

## PART 1: COMPLETE PROJECT FUNDAMENTALS AND THEORY (FROM FIRST PRINCIPLES)

Every member of Team Zero should understand all 10 sections below so any teammate can answer cross-questions cleanly if a judge asks outside your primary role.

### 1. Problem Physics: How Rotating Machines Produce Acoustic Fault Signatures
- **Shaft fundamental frequency ($1\times$):** A motor or engine spinning at speed $\text{RPM}$ completes $f_1 = \text{RPM} / 60$ revolutions per second. For example, $1800\text{ RPM} \Rightarrow f_1 = 30\text{ Hz}$; $3000\text{ RPM} \Rightarrow f_1 = 50\text{ Hz}$.
- **Fault signatures in the frequency domain:**
  - **Rotor Imbalance ($1\times$ spike):** A heavy spot on the rotor creates one radial force pulse per revolution, sharply raising the $1\times$ harmonic.
  - **Shaft Misalignment ($2\times$ spike):** Bent or offset couplings produce two load cycles per revolution, raising the $2\times$ harmonic (and sometimes $3\times$).
  - **Mechanical Rub or Looseness ($1\times, 2\times, 3\times$ + broadband noise):** Intermittent contact generates multiple harmonics plus high-frequency friction energy.
  - **Bearing Wear (High-Frequency Bearing Bands):** Rolling elements hitting tiny spalls or pits excite structural resonances typically between $2\text{ kHz}$ and $10\text{ kHz}$.
- **Why contactless multi-mic FPGA beats existing tools:**
  - **Single microphone:** Captures target sound + shop noise + claps in one scalar signal, causing constant false alarms.
  - **Contact accelerometer / vibration probe:** Touches only one point at a time, needs mounting on hot or moving housings, and misses airborne leaks/rubs.
  - **Commercial acoustic camera:** Costs over \$15,000 and requires a host PC/laptop.
  - **ML classifiers:** Require thousands of labeled fault clips per specific machine model and fail when moved to a new engine.
  - **Microcontroller (MCU):** Polls channels sequentially with DMA skew and millisecond jitter; cannot simultaneously run lockstep 4-ch I2S, beamforming, 1024-pt FFT, 3-pair TDOA correlation, and continuous 4-ch SRAM recording in deterministic real time.

### 2. Digital I2S Capture & Fixed-Point Q1.15 Representation
- **INMP441 MEMS Microphones:** Omnidirectional bottom-port digital I2S microphones (`60 Hz to 15 kHz` flat response, `61 dBA` SNR, `3.3 V` logic). No external analog op-amp or ADC is needed.
- **2 data lines for 4 microphones (PMOD 4-pin bus):**
  - I2S carries two channels (`Left` when `WS = 0`, `Right` when `WS = 1`) on a single serial data (`SD`) wire.
  - Pairing `Mic 0 (L/R=GND)` + `Mic 1 (L/R=3.3V)` on `SD0`, and `Mic 2 (L/R=GND)` + `Mic 3 (L/R=3.3V)` on `SD1`, while sharing ONE master `SCK` (`3.072 MHz`) and ONE master `WS` (`48 kHz`) across all 4 mics uses only 4 PMOD signal pins (`SCK`, `WS`, `SD0`, `SD1`) and guarantees **zero inter-channel phase skew**.
- **Exact I2S clock math:**
  - Each stereo frame has `2 channels x 32 bit-slots = 64 BCLK cycles`.
  - At $f_s = 48\text{ kHz}$: $\text{BCLK} = 48{,}000 \times 64 = 3.072\text{ MHz}$.
  - Master audio clock $\text{clk\_aud} = 12.288\text{ MHz} = 4 \times \text{BCLK} = 256 \times f_s$ (exact integer division with zero fractional jitter).
- **24-bit I2S to Signed Q1.15 Fixed-Point:**
  - INMP441 outputs 24-bit two's-complement audio (MSB-first, 1 BCLK delayed after WS edge).
  - Rounding to signed **Q1.15** (1 sign bit + 15 fractional bits, range $[-1.0, +0.99997]$) fits natively into Xilinx `DSP48E1` 25x18 hardware multipliers while preserving `~90 dB` theoretical dynamic range (`6.02 x 15 = 90.3 dB`) and halving BRAM/SRAM footprint.
  - All DSP accumulators use **32-bit signed registers** (`DSP48E1` has a 48-bit accumulator) to eliminate intermediate overflow, with symmetric saturation before truncation.

### 3. Dual Clock Domains & Metastability-Safe CDC
- **Domain 1 (`clk_aud = 12.288 MHz`, MMCM output 0):** Drives `I2S_4Ch_Sync_RX` so `3.072 MHz` BCLK and `48 kHz` WS divide down cleanly as integer toggles.
- **Domain 2 (`clk_sys = 100.000 MHz`, MMCM output 1):** Drives all DSP (`Beamformer`, `Decim2x/Hann`, `FFT_1024`, `RPM_Order_Tracker`, `Baseline_Scorer`, `TDOA_3Pair_Correlator`), `SRAM_BlackBox_Ctrl`, and `Fault_FSM_UI`.
- **Why 100 MHz matters:** At `48 kHz` sample rate, `100 MHz / 48 kHz = 2,083` system clock cycles are available **between every single audio sample**, allowing massive time-multiplexing of DSP slices (e.g., 3-pair TDOA across 29 lags fits in just 6 DSP slices!).
- **Clock Domain Crossing (`CDC_Audio_FIFO`):**
  - Moving raw 64-bit packed audio frames (`4 x 16-bit Q1.15`) directly between asynchronous clocks causes metastability and torn multi-bit words.
  - A **dual-clock Block RAM FIFO** uses **Gray-coded read/write pointers** synchronized through 2-flop synchronizers so only 1 pointer bit changes per clock edge, guaranteeing zero corrupted samples and zero dropped frames (`48 kHz` write vs `100 MHz` read means FIFO never overflows).

### 4. Layer 1 Noise Rejection: 4-Channel Delay-and-Sum Spatial Beamforming
- **Principle:** Sound arriving straight from the target engine (`0 deg` broadside to the linear array) hits all 4 microphones at the exact same instant. Summing all 4 channels adds the target signal **coherently** (`4x` amplitude, divided by 4 -> `1.0x`), while uncorrelated ambient noise adds incoherently (`sqrt(4) = 2x` -> `+6 dB` SNR gain) and off-axis side noise arrives with different phase delays and partially cancels!
- **Array geometry:** Total aperture $D = 10\text{ cm}$ with 4 uniformly spaced mics gives inter-mic spacing $d = D / 3 \approx 3.33\text{ cm}$.
- **Spatial aliasing limit:** $f_{\text{alias}} = c / (2d) = 343 / (2 \times 0.0333) \approx 5.15\text{ kHz}$. Below `5.15 kHz`, the main lobe has zero grating lobes; our shaft harmonics ($1\times, 2\times, 3\times$) and primary mechanical bands sit cleanly below this limit.
- **Hardware 1-Mic Bypass Switch (`SW`):** Lets judges flip live between 4-mic beamformed mode and 1-mic raw bypass during the clap/music test to prove spatial noise rejection in real time.

### 5. Layer 2 Noise Rejection: 2x Decimation, 50% Hann Window & 1024-Point FFT
- **Why decimate `48 kHz -> 24 kHz` for Path 1?**
  - Engine/motor mechanical harmonics and bearing bands live well below `12 kHz` (Nyquist of `24 kHz`).
  - Decimating by 2 (with a simple low-pass anti-aliasing FIR filter) **doubles frequency resolution** for the same 1024-point FFT size without needing a 2048-point FFT!
  - Meanwhile, **Path 2 (TDOA)** stays at the full `48 kHz` to keep `7.15 mm` path resolution!
- **Exact FFT math:**
  - Window length: $N = 1024$ samples at $24\text{ kHz} \Rightarrow T_{\text{win}} = 1024 / 24{,}000 = 42.67\text{ ms}$.
  - 50% overlap (hop = `512` samples): New spectrum every $512 / 24{,}000 = \mathbf{21.33\text{ ms}}$ (`~46.9` frames/sec).
  - Frequency bin spacing: $\Delta f = 24{,}000 / 1024 = \mathbf{23.4375\text{ Hz/bin}}$.
  - Useful spectrum: First `512` bins cover `0 Hz to 12,000 Hz`.
- **Why a Hann window?** Rectangular truncation causes severe spectral leakage (`-13 dB` sidelobes) that hides weak bearing spikes next to strong shaft harmonics. Multiplying by a ROM-stored Hann curve $w[n] = 0.5(1 - \cos(2\pi n / (N-1)))$ drops sidelobes to **`-31.5 dB`**, while 50% overlap ensures every sound event passes through the full-gain center of a window.
- **Vivado FFT IP (`PG109`, declared under Rulebook §11):** Pipelined Streaming I/O architecture (`Radix-2/Radix-4`), fixed-point scaled Q1.15, uses `~9 DSP48E1` slices and processes 1 sample per `100 MHz` clock (`1024` samples in `~10.24 us` + pipeline latency `< 25 us`).

### 6. One-Button LEARN HEALTHY, L1 Distance Scoring & RPM Order Tracking
- **Zero-dataset baseline learning:**
  - Press the `LEARN` key on the 4x4 keypad while the healthy machine runs.
  - The FPGA averages `K` healthy frames (e.g., `K = 16` via bit-shift `>> 4`, zero dividers!) and writes all **512 healthy magnitude bins** into a dedicated Block RAM table (`512 x 16-bit = 1 KB`, fits inside a single 18Kb BRAM!).
- **L1 Manhattan Distance Scoring:**
  - For every new FFT frame, `Baseline_Scorer` streams bins `k = 0..511` and computes:
    $$\text{Score} = \sum_{k=0}^{511} w_k \cdot \left| M_{\text{live}}[k] - M_{\text{base}}[k] \right|$$
  - **Why L1 instead of Euclidean L2 or ML?** L1 uses only subtraction, absolute value, and addition (**zero squares, zero square roots, zero floating point**). Streaming 512 bins at `100 MHz` takes `512 clocks = 5.12 us`. Combined with FFT streaming drain (`~25 us`) and order tracking, total frame-to-decision latency is **under `35 us`**!
- **Dynamic RPM Order Tracking (`RPM_Order_Tracker`):**
  - Tracks the dominant fundamental peak $k_1$ inside the valid shaft-speed band (`15 Hz to 200 Hz`) and monitors its ratios at $2k_1$, $3k_1$, and high-frequency bearing bands. As motor speed shifts, fault tracking follows the moving harmonic bins cleanly rather than relying on fixed frequency bins.

### 7. Layer 3 Noise Rejection: Temporal Persistence Gate
- **Why spatial + spectral is still not enough:** A sharp loud clap or dropped wrench creates wideband energy that briefly hits bearing frequencies too.
- **How Layer 3 kills false alarms:** A single anomalous frame increments a persistence counter (`F1 -> F2 -> ...`). Because a hand clap lasts only `10 to 30 ms` (`1 to 2` frames), the counter hits `F2` and immediately resets to `0` on the next clean frame (`STABLE (SAFE)`). A genuine bearing or imbalance fault persists continuously, crossing `F8` (`8 x 21.3 ms = 170 ms`) and latching **`ALARM + RELAY`** + SRAM freeze!

### 8. Path 2: TDOA Fault Localization & 8-LED Bearing Display
- **Exact acoustic time-of-flight math:**
  - Speed of sound in air: $c \approx 343\text{ m/s}$.
  - At $f_s = 48\text{ kHz}$, one sample delay equals path difference:
    $$\Delta d = \frac{c}{f_s} = \frac{343}{48{,}000} = \mathbf{7.146\text{ mm per lag}}$$
  - Across the full `100 mm` (`10 cm`) outer microphone pair (`Mic 0` to `Mic 3`), maximum physical delay at end-fire ($\pm 90^\circ$) is:
    $$\tau_{\max} = \frac{0.100\text{ m}}{0.007146\text{ m/lag}} = \mathbf{13.99 \approx \pm 14\text{ lags}}$$
- **Cross-correlation on 3 mic pairs:**
  - For each pair `(i, j)` (outer pair `0-3` for sharpest angular resolution, plus `0-2` and `1-3` for robustness), compute $R_{ij}[\tau] = \sum_{n} x_i[n] \cdot x_j[n - \tau]$ over $\tau \in [-14, +14]$ (`29` lags).
  - Time-multiplexing at `100 MHz` computes all `3 pairs x 29 lags = 87` MAC operations easily using just **`6 DSP48E1`** slices!
- **Angle mapping to 8 onboard LEDs:**
  - Peak lag $\tau^*$ maps via a small ROM lookup table ($\theta = \arcsin(\tau^* \cdot 7.15\text{ mm} / D_{\text{pair}})$) across `-60 deg to +60 deg` (`15 deg` per LED), lighting the exact onboard LED pointing physically toward the fault source.

### 9. Path 3: 2-Second SRAM Black-Box Recorder & HW/SW Partitioning
- **Exact `256K x 16` External SRAM capacity math (KNOW THIS BY HEART!):**
  - Onboard asynchronous SRAM holds `256K = 262,144` words of 16 bits (`512 KB`).
  - Storing **4-channel 16-bit Q1.15 audio** at the decimated `24 kHz` rate requires `4 x 24,000 = 96,000` words/sec -> **`262,144 / 96,000 = 2.73 seconds`** max capacity!
  - We configure a clean **2.0-second ring buffer** (`192,000` words = `2.0 s` of 4-ch `24 kHz` Q1.15 audio, leaving `70,144` words of headroom, or `1.36 s` if configured for raw `48 kHz`).
  - Continuously overwrites circularly during normal operation. The instant `Fault_FSM_UI` latches a fault at `F8`, it asserts `freeze` (capturing `~1.5 s` pre-fault + `0.5 s` post-fault audio) and streams the frozen buffer over SPI to the onboard **microSD slot** for forensic analysis.
- **Strict Hardware vs Software Partition (Rulebook Compliance):**
  - **100% Standalone FPGA Core:** All capture, beamforming, FFT, LEARN HEALTHY, L1 scoring, TDOA localization, 8 LEDs, 16x2 LCD, 7-segment display, buzzer, relay, and SRAM/microSD black-box run purely in Artix-7 RTL. Unplugging or powering down the ESP32-C3 changes ZERO diagnostic functionality.
  - **Optional ESP32-C3-MINI-1 SW UI:** Receives lightweight ASCII/binary telemetry packets over UART (`115200` or `921600` baud) from `Fault_FSM_UI` and hosts a local Wi-Fi SoftAP + WebSocket page (`192.168.4.1`) showing live spectrum + polar TDOA radar in a phone browser with zero internet.

### 10. Artix-7 XC7A35T Resource Budget & Rulebook §8.3 Fallback
| Resource | Module Breakdown | Estimated Used | XC7A35T Total | Utilization |
| :--- | :--- | :---: | :---: | :---: |
| **DSP48E1 Slices** | FFT IP (`9`) + Beamformer/Hann (`5`) + TDOA (`6`) + Scorer (`4`) | **24** | 90 | **26.7%** |
| **36Kb Block RAMs** | CDC FIFO (`2`) + Hann/Twiddle ROM (`2`) + FFT (`6`) + Baseline/Misc (`2`) | **12** | 50 | **24.0%** |
| **External SRAM** | 2.0 s 4-ch 24 kHz ring buffer (`192K / 256K` words) | **192K x 16** | 256K x 16 | **75.0%** |

- **Rulebook §8.3 Fallback (`Input_MUX`):** If external microphones are damaged or electrical noise hits the PMOD connector during the finale, flipping a slide switch routes the onboard **14-bit DAC** (synthesizing a clean healthy motor tone + switchable synthetic bearing fault / noise burst in RTL) directly into the onboard **12-bit ADC**, exercising the entire real-time FPGA DSP, LEARN HEALTHY, LCD, LED, and WebSocket pipeline live without external sensors.

---

## PART 2: 4-PERSON LIVE JUDGE Q&A GRILL SHEET (38 TOUGH QUESTIONS)

Keep every answer under **20 to 30 seconds**: state the direct answer first, give one hard number, and stop.

### SECTION A: KARTHIK B (Lead: Architecture, DSP, Beamforming & Latency)

**Q1. Why use an FPGA at all? Could an STM32H7, Teensy 4.1, or Raspberry Pi do this cheaper?**
- **A:** An MCU polls peripherals sequentially with DMA buffering and interrupt jitter, breaking phase lock across 4 fast I2S streams while simultaneously running FFT, 3-pair TDOA cross-correlation, and continuous external SRAM writes. On the Artix-7, all 4 channels lock onto one hardware `3.072 MHz` BCLK with zero skew, and Path 1 (FFT + L1 in `< 35 us`), Path 2 (TDOA), and Path 3 (SRAM) execute truly in parallel with deterministic latency and zero OS crashes.

**Q2. Your 10 cm array has 3.33 cm mic spacing. Doesn't spatial aliasing hit at ~5.15 kHz? What happens to bearing bands above 5 kHz?**
- **A:** Great catch. Yes, $f_{\text{alias}} = c / (2d) = 5.15\text{ kHz}$ for a uniform 3.33 cm spacing. Our primary shaft harmonics ($1\times, 2\times, 3\times$) and mechanical rub bands sit well below `5 kHz` where beamforming has zero grating lobes. Above `5 kHz`, broadside target energy (`0 deg`) still adds coherently with full `+6 dB` gain, and Layer 2 (spectral band masking) plus Layer 3 (8-frame temporal persistence) reject stray side-lobe transients.

**Q3. How do you guarantee under 35 microseconds scoring latency at 100 MHz?**
- **A:** Once the 1024-point streaming FFT finishes its final sample, the `Baseline_Scorer` reads 512 magnitude bins sequentially from the FFT output stream against the 512-bin BRAM baseline: `512 clocks / 100 MHz = 5.12 us`. Adding FFT pipeline drain (`~25 us`) and persistence FSM decision (`< 1 us`) keeps frame-to-alarm latency comfortably under `35 us` (which is less than `0.2%` of the `21.3 ms` frame interval).

**Q4. Why L1 Manhattan distance instead of Euclidean L2 distance or a tiny neural network?**
- **A:** Two reasons: hardware efficiency and zero-dataset deployment. L1 ($\sum |M_{\text{live}} - M_{\text{base}}|$) needs zero multipliers and zero square-root logic, finishes in 512 clocks, and is naturally more robust to single-bin noise outliers than squared L2. Unlike an ML classifier, one-button LEARN HEALTHY works immediately on any unfamiliar motor or generator with zero training data.

**Q5. What if the room already has background noise when the user presses LEARN HEALTHY?**
- **A:** During LEARN HEALTHY, the signal still passes through Layer 1 (the 4-mic forward beamformer pointed at the engine), suppressing side noise before averaging `16` frames into BRAM. Averaging 16 frames also smooths out random fluctuations, and if a sudden clap happens during learning, a simple peak-energy guard discards that outlier frame.

**Q6. What happens if two faults occur simultaneously (for example, imbalance plus bearing wear)?**
- **A:** Because `Baseline_Scorer` evaluates separate spectral bands ($1\times$ for imbalance, $2\times$ for misalignment, and high-frequency band energy for bearing wear/rub), both band scores exceed their thresholds simultaneously. `Fault_FSM_UI` reports the highest-severity fault on the LCD while showing the full multi-band anomaly spectrum on the WebSocket dashboard.

**Q7. How does dynamic RPM order tracking work if you do not have an optical tachometer?**
- **A:** `RPM_Order_Tracker` tracks the dominant fundamental harmonic peak $k_1$ inside the expected shaft-speed window (`15 to 200 Hz`) from frame to frame with a bounded slew rate so noise cannot pull it away. It then dynamically scales the $2\times$ and $3\times$ inspection windows to $2k_1$ and $3k_1$ as motor speed changes.

**Q8. Why decimate to 24 kHz for FFT instead of running a 2048-point FFT at 48 kHz?**
- **A:** Running a 1024-point FFT at `24 kHz` gives the exact same `23.44 Hz` bin resolution as a 2048-point FFT at `48 kHz`, while cutting FFT BRAM usage and latency in half. Meanwhile, Path 2 (TDOA) stays at full `48 kHz` so we keep `7.15 mm` path resolution.

**Q9. What is the single biggest resource bottleneck if you scale AcoustiCore-7 later?**
- **A:** `DSP48E1` slices. Right now we use ~`24 / 90` (`26.7%`), leaving over 70% headroom. If we upgrade from fixed delay-and-sum to 8-mic adaptive LMS beamforming or run 4 parallel per-channel FFTs, DSP slices will hit capacity before LUTs or BRAM.

---

### SECTION B: B SRIVATHSA (I2S Synchronization, Clocking, CDC & §8.3 Fallback)

**Q10. How do you wire 4 INMP441 microphones onto one PMOD connector without running out of pins?**
- **A:** Standard PMOD has 8 signal pins. Because I2S supports stereo Left/Right multiplexing on one data wire, we strap Mic 0 (`L/R=GND`) and Mic 1 (`L/R=3.3V`) onto `SD0`, and Mic 2 (`L/R=GND`) and Mic 3 (`L/R=3.3V`) onto `SD1`. All 4 mics share one master `SCK` (`3.072 MHz`) and one `WS` (`48 kHz`). That uses only 4 PMOD data pins plus `3.3 V` and `GND`.

**Q11. Why does your audio clock have to be exactly 12.288 MHz?**
- **A:** Each stereo I2S frame has `64` bit clocks (`2 x 32-bit slots`), so `48 kHz x 64 = 3.072 MHz` BCLK. Setting MMCM `clk_aud = 12.288 MHz` makes `BCLK = clk_aud / 4` and `WS = clk_aud / 256` exact power-of-two integer divisions with zero fractional jitter or sample drift.

**Q12. What is the exact timing of the INMP441 I2S frame? Where do bugs usually happen?**
- **A:** Standard I2S delays the MSB by **1 BCLK cycle** after each `WS` edge, then clocks out 24 bits MSB-first on the rising edge of `SCK`, followed by 7 trailing zero bits (`1 + 24 + 7 = 32` clocks per channel). A common bug is forgetting the 1-cycle delay, which shifts every sample left by 1 bit and causes sign-bit wraparound; we handle that explicitly in the bit counter FSM.

**Q13. Why round 24-bit I2S down to 16-bit Q1.15? Don't you lose quiet fault details?**
- **A:** The INMP441 itself has `61 dBA` SNR (`~10 effective bits` above its self-noise floor). Signed Q1.15 gives `90.3 dB` theoretical dynamic range, which is nearly `30 dB` cleaner than the microphone's own noise floor. Rounding to Q1.15 loses zero real acoustic information while fitting natively into 18-bit `DSP48E1` inputs and doubling SRAM recording time.

**Q14. Walk us through how `CDC_Audio_FIFO` prevents metastability between 12.288 MHz and 100 MHz.**
- **A:** All 4 channels (`4 x 16 = 64 bits`) are packed into one synchronous audio word in the `12.288 MHz` domain and written into a Dual-Clock Block RAM FIFO (`FIFO Generator` / Gray-coded async FIFO). Read and write pointers are Gray-coded so at most 1 bit transitions per clock, then passed through 2-stage flip-flop synchronizers. Because `100 MHz` drains frames over 2,000x faster than `48 kHz` writes them, the FIFO never overflows.

**Q15. Explain your Rulebook §8.3 fallback. How does `Input_MUX` prove the FPGA works if microphones fail?**
- **A:** Under Rulebook §8.3, teams should prepare a clean fallback if external sensors fail. Flipping a slide switch selects the onboard `14-bit DAC -> 12-bit ADC` loopback path in `Input_MUX`. A tiny DDS tone generator inside the FPGA outputs a healthy motor waveform (`1x + 2x`) plus a switchable synthetic bearing fault or clap burst out the DAC and reads it back live through the ADC into the exact same DSP, LEARN, LCD, and alarm pipeline.

**Q16. Can the Artix-7 MMCM synthesize 12.288 MHz accurately from the board's main oscillator?**
- **A:** Yes. From a standard `100 MHz` (or `50 MHz`) board oscillator, the 7-series MMCM fractional PLL (`MMCME2_ADV`) achieves `12.288 MHz` within `< 0.02%` frequency error (`~48.00 kHz`), which is completely negligible for acoustic FFT and TDOA math since all 4 mics share that exact same master clock.

**Q17. What if one microphone is disconnected or outputs stuck-high / stuck-low zeros?**
- **A:** A simple per-channel activity check in `I2S_4Ch_Sync_RX` flags any channel stuck at `0x0000` or `0x7FFF` for consecutive frames and can exclude it or alert on the LCD, preventing a dead mic from corrupting the beamformer or TDOA pair.

---

### SECTION C: B PRIYA (TDOA Fault Localization, LEDs & Live Motor Rig)

**Q18. Show the math behind your 7.1 mm path resolution and ±14 lags.**
- **A:** Speed of sound is $c = 343\text{ m/s}$. At $f_s = 48\text{ kHz}$, one sample shift equals $343 / 48{,}000 = 7.146\text{ mm}$. Across our `100 mm` outer microphone spacing (`Mic 0` to `Mic 3`), the maximum path difference at $\pm 90^\circ$ is `100 mm / 7.146 mm = 14.0` samples, so evaluating $\tau \in [-14, +14]$ (`29` lags) covers the entire physical horizon.

**Q19. Why use 3 microphone pairs instead of just 1 outer pair?**
- **A:** The outer pair (`0-3`, `10 cm`) gives the finest angular resolution (`~15 deg` bins), while the two medium pairs (`0-2` and `1-3`, `6.67 cm`) cross-check the peak lag so a single room reflection or local mic shadow cannot flip the bearing to the wrong side.

**Q20. The hackathon hall at NMAMIT will have echoes and people talking. Won't multipath ruin TDOA?**
- **A:** Two defenses protect TDOA in a reverberant hall. First, we gate TDOA updates to frames where Layer 2 detects elevated fault-band energy, so people talking far away do not steer the LEDs. Second, we apply a short moving average across consecutive correlation frames (`~8 frames`) so random reflections average out while the stationary direct-path motor fault stays locked.

**Q21. What is the angular accuracy of your 8 onboard LEDs?**
- **A:** Across a `-60 deg to +60 deg` field of view (`120 deg` span), 8 LEDs give `15 deg` per LED zone. That easily tells a mechanic or judge whether the fault is on the left bearing, center shaft, or right exhaust/fan side without opening a laptop.

**Q22. Walk us through the 2 live proofs you will run on the 5 V motor test rig in front of the judges.**
- **A:** Proof 1 (Real Fault Detection): We run the healthy 5 V DC motor, press `LEARN` (1 button), confirm `HEALTHY MATCH`, then attach a small clip weight on the fan blade (creating a real `1x` imbalance) or gently touch a rub tab (creating broadband bearing-band friction). Within `200 ms`, the LCD flags the fault, the buzzer/relay triggers, and the 8 LEDs point to the motor. Proof 2 (Noise Rejection A/B): We clap loudly or play phone music beside the rig, flipping the slide switch between `1-mic bypass` (which false-trips immediately) and `4-mic mode` (which stays `STABLE`).

**Q23. How will you prove TDOA direction changes live in front of the judges?**
- **A:** Either by moving our 5 V motor (or our secondary `₹20` piezo buzzer) from left (`-45 deg`) to center (`0 deg`) to right (`+45 deg`) in front of the 10 cm mic bar. The judges will immediately watch the active onboard LED track the physical position of the sound source in real time.

**Q24. Why not use GCC-PHAT (frequency-domain TDOA) instead of time-domain cross-correlation?**
- **A:** GCC-PHAT requires 4 parallel FFTs, complex phase division (`1 / |X|`), and 3 inverse FFTs, which would triple our DSP and BRAM usage. Direct time-domain cross-correlation over `±14` lags runs in just `6 DSP48E1` slices with zero IFFT latency and works cleanly on impulsive/harmonic engine faults.

**Q25. Is the 5 V motor safe to drive directly from the Anmaya board?**
- **A:** Yes. The Anmaya board includes an onboard DC motor driver (`M1` screw terminal) specifically rated for low-voltage DC motors, isolating motor inductive kickback from the `3.3 V` Artix-7 logic rails. We also carry a spare 5 V motor and stay strictly within `3.3 V / 5 V` safety rules.

---

### SECTION D: NAGABHUSHAN M (SRAM Black-Box, FSM, ESP32-C3 & Vivado Budget)

**Q26. Check your math: 4 channels at 48 kHz is 192,000 samples/sec. How does a 256K x 16 SRAM hold 2 full seconds?**
- **A:** *(HIGH-VALUE JUDGE TRAP!)* Exact math: `256K x 16 = 262,144` 16-bit words. At `48 kHz`, 4 channels (`192,000` words/sec) holds `1.365 s`. By buffering the `2x`-decimated `24 kHz` 4-channel Q1.15 stream (`96,000` words/sec, covering the full `0 to 12 kHz` diagnostic band), `262,144 / 96,000 = 2.73 s`, so our `2.0 s` ring buffer uses `192,000` words cleanly with `70K` words of margin.

**Q27. How does the SRAM ring buffer capture audio from BEFORE the fault happened?**
- **A:** During normal operation, `SRAM_BlackBox_Ctrl` writes circularly (`addr = (addr + 1) mod 192,000`), always keeping the latest `2.0 s` in RAM. When `Fault_FSM_UI` triggers at `F8`, it lets recording run for `0.5 s` more (`post-trigger`), then freezes the write pointer, preserving `1.5 s` of pre-fault audio plus `0.5 s` of the exact fault onset before copying to microSD.

**Q28. Does freezing SRAM and copying to microSD stall real-time fault detection?**
- **A:** No. Path 1 (`Beamformer -> FFT -> Scorer`) and Path 2 (`TDOA`) use only internal Block RAM and never touch external SRAM. So while `SRAM_BlackBox_Ctrl` dumps the frozen buffer to microSD over SPI, real-time detection and alarms keep running uninterrupted.

**Q29. Does the ESP32-C3 perform ANY audio filtering, FFT, or fault classification?**
- **A:** Zero. The ESP32-C3 is strictly an optional visualization layer. It receives compact UART telemetry frames (`fault code, RPM, L1 score, TDOA angle, downsampled spectrum summary`) from `Fault_FSM_UI` and serves a local Wi-Fi SoftAP WebSocket page to any phone browser. If you hold the ESP32 in reset, every core requirement still works standalone on the LCD, 7-seg, 8 LEDs, buzzer, relay, and microSD.

**Q30. Break down your exact 24 DSP48E1 and 12 BRAM estimate module by module.**
- **A:** DSP48E1 (`24 / 90 = 26.7%`): Vivado 1024-pt FFT IP (`9`), Beamformer + Hann window (`5`), time-multiplexed 3-pair TDOA correlator (`6`), and L1/order scoring (`4`). Block RAM (`12 / 50 = 24.0%`): Dual-clock CDC FIFO (`2`), Hann/twiddle ROMs (`2`), FFT streaming buffers (`6`), and 512-bin LEARN baseline + UI tables (`2`). Over 70% of the Artix-7 remains free.

**Q31. What UART baud rate do you need between Artix-7 and ESP32-C3 so telemetry never lags?**
- **A:** Sending a compact binary frame (`~160 bytes`: 128 downsampled spectrum bins + bearing + RPM + status) at `15 Hz` UI refresh rate needs only `160 x 10 x 15 = 24,000 bps`. Standard `115200` baud (or `460800` baud) handles it with over `4x` bandwidth headroom and minimal UART logic.

**Q32. Why external asynchronous SRAM instead of storing the 2-second buffer in FPGA Block RAM?**
- **A:** The entire XC7A35T only has `50 x 36 Kb = 1.8 Mbit` (`225 KB`) of total Block RAM, and we need BRAM for FFT, FIFO, and baseline tables. Storing `192K x 16 = 384 KB` inside BRAM is physically impossible on this chip, whereas the Anmaya board gives us dedicated `512 KB` external SRAM (`256K x 16`) for free.

**Q33. What prevents SRAM write glitches on an asynchronous SRAM interface at 100 MHz?**
- **A:** Asynchronous SRAM typically needs `10 to 15 ns` address/write-pulse setup. At `100 MHz` (`10 ns` period), a simple 4-state `SRAM_BlackBox_Ctrl` FSM holds `ADDR` stable for 1 cycle before pulsing `WE_n` low for 2 cycles (`20 ns`) and releasing `WE_n` before changing `ADDR`. Since `96 kHz` write rate gives `1,041` clocks per write, a conservative 4-cycle (`40 ns`) write cycle is rock-solid with zero timing violations.

---

### SECTION E: CROSS-TEAM, RULEBOOK & FINALE EXECUTION CURVEBALLS (ALL 4)

**Q34. Have you already written the Verilog/RTL code for AcoustiCore-7?**
- **A:** *(RULEBOOK §7.3 CRITICAL!)* No. Strictly per Rulebook §7.3, zero HDL has been written before the finale. Everything prepared so far is architecture planning, mathematical verification, datasheet pinout study, and acquiring our `₹1,220` external microphone/motor test kit. All RTL and firmware will be built fresh inside the 24-hour window at NMAMIT.

**Q35. How will your team realistically finish all 3 paths plus UI inside 24 hours?**
- **A:** Strict parallel ownership and an Hour-8 MVP milestone:
  - **Hours 0 to 4:** Srivathsa brings up MMCM + `I2S_4Ch_Sync_RX` + `CDC_Audio_FIFO`; Karthik instantiates Vivado FFT IP + Hann ROM; Priya verifies motor rig + TDOA lag simulation; Nagabhushan brings up LCD/LEDs/keypad + SRAM write/read test.
  - **Hours 4 to 8 (Core MVP):** Connect `I2S -> Beamformer -> FFT -> LEARN HEALTHY -> L1 Scorer -> LCD/Buzzer`. By Hour 8, both mandatory PSI_03 objectives work live on hardware!
  - **Hours 8 to 16:** Integrate `TDOA_3Pair_Correlator` + 8 LEDs, `RPM_Order_Tracker`, `SRAM_BlackBox_Ctrl`, and Rulebook §8.3 DAC-to-ADC fallback.
  - **Hours 16 to 20:** Add optional ESP32-C3 SoftAP WebSocket dashboard and microSD export.
  - **Hours 20 to 24:** Stress-test claps, music, motor faults, burn SPI flash for standalone boot, and lock demo script.

**Q36. What is the single riskiest integration point at Hour 18, and what is your backup plan?**
- **A:** Electrical noise or loose jumper wires on the 4-mic PMOD harness causing I2S bit slips. Mitigation: solder the 4 INMP441 mics solidly onto a rigid 10 cm perfboard strip with short twisted/shielded leads and `0.1 uF` decoupling caps, carry 2 pre-tested spare mics, and keep the Rulebook §8.3 onboard DAC-to-ADC loopback wired in `Input_MUX`.

**Q37. How much does AcoustiCore-7 cost compared to a commercial \$15,000 acoustic camera?**
- **A:** Our external sensor front-end (4x INMP441 MEMS mics + mount + test rig) costs ~`₹1,220` (`~$15`). Paired with a mid-range Artix-7 board in production, total BOM stays well under `$150`, roughly a **100x cost reduction** over a `$15,000+` acoustic camera, bringing contactless predictive maintenance to small garages, rural generators, and MSME workshops.

**Q38. How does this scale beyond a 5 V demo motor to a real loud automotive or diesel engine?**
- **A:** Three clean upgrades with zero architecture rewrite: (1) high-SPL MEMS mics (`130 dB AOP`, e.g., SPH0645 / ICS-43434, same I2S bus) so loud exhausts never clip; (2) using our `70%+` free DSP headroom to scale to 8 mics + adaptive LMS cancellation; and (3) loading per-machine baseline profiles from microSD for fleet garages servicing dozens of engine models.

---

## PART 3: FINALE HARDWARE KIT & PRE-FINALE READINESS CHECKLIST

*(100% allowed before the finale; zero pre-written HDL!)*

### External Hardware Kit (~₹1,220 Total, Strictly 3.3 V / 5 V Safe)
| Item | Qty | Prep Check Before Travel to NMAMIT | Est. Cost |
| :--- | :---: | :--- | :---: |
| **INMP441 I2S MEMS Microphones** | `4 + 2 spare` | Solder pin headers cleanly; label `L/R=GND` (`M0, M2`) and `L/R=3.3V` (`M1, M3`) | ₹900 |
| **10 cm Rigid Linear Mic Bar** | `1` | Mount mics at exact `0.0, 3.33, 6.67, 10.0 cm` spacing + `0.1 uF` bypass caps | ₹50 |
| **5 V DC Motor + Fan Blade** | `1 + 1 spare` | Prepare removable clip weight (imbalance fault) + light card rub tab (bearing band) | ₹150 |
| **Small Piezo Buzzer (5 V)** | `1` | Secondary point sound source for left/center/right TDOA angle demo | ₹20 |
| **Breadboard + Male/Female Jumpers** | `1 set` | Color-code `3.3V` (red), `GND` (black), `SCK`, `WS`, `SD0`, `SD1`; bring spare cables | ₹100 |
| **FAT32 microSD Card + USB Reader** | `1` | Format FAT32 (`<= 32 GB`) for SRAM fault audio export & quick playback verification | On hand |

### Finale Laptop & Offline Reference Pack
- **Vivado (Artix-7 `XC7A35T` device support installed):** Verify bitstream generation & JTAG cable drivers work offline (no internet needed!).
- **ESP-IDF / Arduino-ESP32 (`ESP32-C3`):** Pre-install WebSocket server library offline so optional UI takes `< 2 hours`.
- **Offline Reference PDFs:** Anmaya Artix-7 board manual & XDC pinout table, INMP441 datasheet, Vivado FFT IP `PG109`, Artix-7 `UG479` (DSP48E1), and this Q&A + Theory PDF.
