# Abstract Content for Review: Team Zero, PSI_03

> Review this text. After you approve it, I put it into `zero_PSI_03.docx` and export the PDF again.
> Rulebook §4.2 items and where to find them:
> - **Problem statement:** §1 and §3
> - **Proposed solution:** §4 and §6
> - **Novelty:** §4, part B
> - **Components required:** §8, part B

---

## 1. Team details

| Field | Value |
| :--- | :--- |
| Team name | Zero |
| College | Acharya Institute of Technology |
| Project title | AcoustiCore-7: Multi-Microphone FPGA Engine Acoustic Diagnostic and Fault Localization System |
| Problem statement | PSI_03: Multi-Microphone Engine Acoustic Diagnostic System |

## 2. Team members (no change)

| Member | Name | Branch | Year | Phone | Email |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 (Team Leader) | Karthik B | ECE | 4 | 8217278114 | karthik.b.college@gmail.com |
| 2 | B Srivathsa | ECE | 4 | 8217064376 | srivathsa1312@gmail.com |
| 3 | B Priya | ECE | 4 | 9380274427 | priyasharan.b@gmail.com |
| 4 | Nagabhushan M | ECE | 4 | 7204549341 | nagabhushanm2005@gmail.com |

---

## 3. Problem statement

- Garages, small factories and generator sites use engines and motors every day.
- Bearing wear, imbalance, misalignment and misfires cause sudden failures and expensive downtime.
- A single microphone cannot separate a machine fault from loud background noise.
- A microcontroller cannot align and transform 4 or more fast audio channels at the same time without delay or skew.
- Technicians need a low-cost tool that finds and locates faults immediately, without internet.

## 4. Solution abstract

### A. What we build
- **AcoustiCore-7** is a standalone acoustic diagnostic unit on the Anmaya Artix-7 (XC7A35T) board.
- **Inputs:** 4 digital I2S microphones near the machine.
- **Function:** It finds the fault, shows the fault type and points to the fault location.
- **Connectivity:** It operates without internet or Wi-Fi. All decisions occur on the FPGA.

### B. How the Artix-7 FPGA is used
- **Synchronized capture:** One shared bit clock reads all 4 microphones at the same instant. Channel skew is zero.
- **Beamforming:** A 4-channel delay-and-sum beamformer points the array at the machine.
- **Real-time spectrum:** A 1024-point streaming FFT on DSP48E1 slices calculates the spectrum continuously.
- **Parallel paths:** Spectrum analysis, fault localization and audio recording operate at the same time, in separate hardware.
- **Deterministic timing:** Processing time per frame is fixed. It does not change with load.

### C. Novelty (what is new compared with existing solutions)

| Existing solution | Limit | AcoustiCore-7 |
| :--- | :--- | :--- |
| Single-microphone analyzer apps | Background noise causes false alarms | 4-mic array with 3 noise-rejection layers |
| Contact vibration analyzers | One point per measurement; must touch the machine | Contactless; monitors the full machine |
| Commercial acoustic cameras | High cost; need a PC | Low-cost add-on to one FPGA board; no PC |
| ML-based classifiers | Need large training datasets per machine | One-button on-board "LEARN HEALTHY", no dataset |

- **Feature 1, 3-layer noise rejection:**
  - **Spatial:** the beamformer.
  - **Spectral:** the system examines only harmonics of shaft speed.
  - **Temporal:** a fault must continue for N frames, so claps and drops do not cause alarms.
- **Feature 2, one-button learning:** The operator pushes LEARN on a healthy machine. The FPGA stores the healthy spectrum in Block RAM and then scores each new frame against it.
- **Feature 3, fault localization:** Cross-correlation on 3 microphone pairs measures time difference of arrival (TDOA). LEDs point to the fault source. The PSI_03 background mentions localization; the objectives do not ask for it.
- **Feature 4, speed tracking:** The system calculates RPM and finds harmonics as multiples of shaft speed. Detection continues to operate when speed changes.
- **Feature 5, black-box recorder:** External SRAM keeps the last 2 seconds of raw 4-channel audio. A fault freezes the buffer and the system copies it to the microSD card.
- **Feature 6, local web dashboard:** The onboard ESP32-C3 operates as a Wi-Fi access point. It sends live spectrum and fault data over WebSocket to a phone or laptop browser. No internet is necessary. The FPGA operates fully without the dashboard.

### D. Expected outcome
- **Two live tests in front of the judges:**
  - **Test 1:** Healthy motor, then imbalance or rub fault. The board detects the fault and sounds the alarm.
  - **Test 2:** A judge claps or plays music near the rig. 4-mic mode stays stable; 1-mic mode gives false alarms.
- **Speed:** Estimated frame compute time is less than 35 µs at 100 MHz.
- **Fallback:** If an external part fails, the onboard DAC-to-ADC loopback supplies test signals (Rulebook §8.3).

## 5. Dataset and AI/ML model

- Not applicable.
- The design uses deterministic hardware DSP: beamforming, FFT and cross-correlation.
- The healthy baseline is learned on the board. No offline dataset or trained model is necessary.

## 6. Proposed RTL architecture

### Clock domains
- **Clock Domain 1, clk_aud = 12.288 MHz (MMCM):** I2S receiver. Bit clock is 3.072 MHz; word select (sample rate) is 48 kHz.
- **Clock Domain 2, clk_sys = 100 MHz (MMCM):** All DSP, memory and user-interface logic.
- **Crossing:** A dual-clock Block RAM FIFO connects the two domains.

### Main modules and data flow
1. **`I2S_4Ch_Sync_RX`** receives 4 microphones on 2 data lines and supplies sample-locked Q1.15 frames.
2. **`Input_MUX`** selects the microphone array or the onboard DAC-to-ADC fallback.
3. **`CDC_Audio_FIFO`** moves frames from 12.288 MHz to 100 MHz.
4. **Path 1, spectrum and fault detection:**
   - **`Beamformer_4Ch_DAS`** aligns and adds the 4 channels. A switch selects 1-mic bypass for A/B tests.
   - **`Decim2x_Hann_Window`** decimates the signal to 24 kHz and applies a Hann window (50% overlap).
   - **`FFT_1024_Core`** (Vivado FFT IP) calculates the spectrum.
   - **`RPM_Order_Tracker`** finds shaft speed and harmonic orders (1x, 2x, 3x, bearing bands).
   - **`Baseline_Scorer`** learns the healthy spectrum, calculates L1 distance and checks persistence.
5. **Path 2, localization:** **`TDOA_3Pair_Correlator`** cross-correlates 3 microphone pairs (±14 lags at 48 kHz) and supplies the fault direction.
6. **Path 3, recording:** **`SRAM_BlackBox_Ctrl`** writes audio continuously to external SRAM and freezes it on a fault for microSD copy.
7. **`Fault_FSM_UI`** controls the LCD, 7-segment display, LEDs, buzzer, relay, motor PWM and the ESP32-C3 link.

*[Block diagram: same as the current PDF]*

## 7. Key design choices

- **Number format:**
  - 24-bit I2S samples are rounded to signed Q1.15 (16-bit) fixed-point.
  - DSP48E1 accumulators are 32-bit, to prevent overflow.
- **Parallelism:**
  - Capture on 4 channels occurs in lockstep.
  - FFT, TDOA correlation and recording operate at the same time.
- **Pipelining:**
  - The streaming FFT accepts one sample per clock.
  - The TDOA correlator shares DSP slices over time (time-multiplexed).
- **Resolution:**
  - FFT bin width is 23.44 Hz. A new frame starts every 21.3 ms.
  - TDOA path resolution is approximately 7.1 mm per lag.
- **Block RAM (estimated ~12 of 50 blocks):** CDC FIFO, window and twiddle tables, FFT buffers, healthy baseline (512 bins).
- **Registers:** I2S shift registers, delay taps, peak trackers, state machines.
- **External SRAM (256K × 16):** 2-second 4-channel audio ring buffer.
- **DSP48E1 (estimated ~24):** FFT 9, beamformer and window 5, TDOA 6, scoring 4.
- **Limiting resource:** DSP48E1 slices, if we add adaptive beamforming or parallel per-channel FFTs.

## 8. Board peripherals and I/O

### A. Onboard peripherals used

| Peripheral | Use |
| :--- | :--- |
| Artix-7 XC7A35T | All DSP and control logic |
| 256K × 16 SRAM | Black-box audio ring buffer |
| SPI configuration flash | Standalone boot at power-on |
| microSD slot | Fault audio storage |
| 16×2 LCD | Health state, fault type, RPM, anomaly score |
| 4-digit 7-segment display | Fault frequency or RPM |
| 8 LEDs | Fault direction and spectrum bar |
| Buzzer and relay | Fault alarm and machine cut-off output |
| 4×4 keypad | LEARN button, motor speed set |
| 8 slide switches | 1-mic or 4-mic mode, operating mode |
| DC motor driver (screw terminal) | Operates the external test motor |
| 14-bit DAC and 12-bit ADC | Loopback test fallback |
| ESP32-C3-MINI-1 | Local Wi-Fi access point and WebSocket dashboard |
| USB-C (JTAG and UART) | Programming and debug log |
| PMOD connector | 4-microphone I2S input |

### B. External components required (arranged by the team, 3.3 V / 5 V only)

| Component | Qty | Use | Approx. cost |
| :--- | :---: | :--- | :--- |
| INMP441 I2S MEMS microphone | 4 + 2 spare | Synchronized 4-channel audio input on PMOD (4 pins: SCK, WS, SD0, SD1) | ₹900 |
| 5 V DC motor with small fan blade | 1 + 1 spare | Test machine for healthy, imbalance and rub tests | ₹150 |
| Small piezo buzzer | 1 | Second sound source for the localization test | ₹20 |
| Mounting strip (cardboard or acrylic) | 1 | Holds microphones at 10 cm spacing | ₹50 |
| Breadboard and jumper wires | 1 set | Connections to the PMOD and motor terminal | ₹100 |
| **Total** | | | **≈ ₹1,220** |

## 9. Conclusion

- **Summary:** AcoustiCore-7 is a standalone FPGA acoustic diagnostic system. It operates without internet.
- **Base task:** It meets both PSI_03 objectives: rejection of ambient noise and real-time spectral analysis.
- **Additions:** It adds one-button learning, fault localization, speed tracking, a black-box recorder and a local web dashboard.
- **Resources (estimated):** less than 30% of DSP and Block RAM on the XC7A35T.
- **Future work:** adaptive (LMS) noise cancellation, fault profiles on microSD, a rugged enclosure for field use.

## 10. References and open-source IP

1. AMD/Xilinx, Fast Fourier Transform LogiCORE IP Product Guide (PG109). Vivado FFT IP, declared under Rulebook §11.
2. AMD/Xilinx, 7 Series FPGAs Data Sheet (DS180) and DSP48E1 Slice User Guide (UG479).
3. TDK InvenSense, INMP441 I2S Digital Microphone Datasheet.
4. C. Knapp and G. Carter, "The Generalized Correlation Method for Estimation of Time Delay," IEEE Trans. ASSP, 1976.
5. R. B. Randall, Vibration-Based Condition Monitoring, Wiley, 2011.
6. Espressif Systems, ESP32-C3-MINI-1 Datasheet and ESP-IDF WebSocket server (Apache 2.0, declared under Rulebook §11).
