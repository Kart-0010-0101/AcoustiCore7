# Synthesize 2026 Round 2 Pitch Script: Team Zero (PSI_03)

- **Target duration:** 5 min 45 sec to 6 min 10 sec (strict rule: 5 to 7 minutes).
- **Spoken length:** ~825 words (~5.9 min at natural 140 WPM; leaves 50+ sec safety margin under 7:00).
- **Files to submit (by Dec 5, 2026, 5:00 PM IST):**
  - Deck: `Zero_PSI_03.pptx` (5 slides, auto-playing looping animations)
  - Video: `Zero_PSI_03.mp4` (1080p MP4, under 250 MB)

## Recording Setup Checklist

- Use Google Meet or Zoom in **2x2 gallery view** for the opening (0:00 to 0:38) and closing (5:45 to 6:00).
- Share `Zero_PSI_03.pptx` in **Slide Show mode (F5)** from 0:38 to 5:45 so all embedded animations auto-play and loop smoothly while all 4 cameras stay visible.
- **Team Zero Hand Sign:** On the count of 3, all 4 members hold up thumb and index finger in a clean **"0" (Zero)** ring toward the camera.

---

## SLIDE 1: Cover and YC/Cluely Opening (0:00 to 0:42)

**[CAMERA: All 4 members visible in 2x2 grid. High energy, smiling, looking right into the camera.]**

- **Karthik (0:00):** Hey judges! I am Karthik, final year ECE at Acharya Institute of Technology, leading architecture and DSP.
- **Srivathsa (0:06):** I am Srivathsa, handling synchronized I2S capture, clock crossing and Artix-7 bring-up.
- **Priya (0:12):** I am Priya, building TDOA fault localization and the live motor test rig.
- **Nagabhushan (0:18):** And I am Nagabhushan, owning the SRAM black-box recorder and ESP32-C3 dashboard.
- **ALL 4 IN UNISON (0:24):** **[Hold up the "0" hand sign to the camera]** And together, we are Team Zero!
- **Karthik (0:28):** **[Share Slide 1 in Slide Show mode]** For PSI_03, we are building **AcoustiCore-7**: a contactless, standalone FPGA diagnostic unit on the Anmaya Artix-7 board that hears and locates engine faults in real time, with zero internet.

---

## SLIDE 2: Problem Statement (0:42 to 1:40)

**[SLIDE CUE: Advance to Slide 2. Animation auto-plays: 1-Mic + MCU failing on the left vs 4-Mic + Artix-7 locked on the right.]**

- **Srivathsa (0:42):** Garages, small factories and rural generator sites depend on engines and motors every day. Bearing wear, imbalance, misalignment and misfires cause sudden failures and expensive downtime.
- **Srivathsa (0:55):** Look at the left animation. A single microphone cannot separate an engine fault from loud shop noise or sudden claps, so it triggers constant false alarms. Contact vibration probes touch only one point at a time. Commercial acoustic cameras cost over 15,000 dollars and need a PC, while ML classifiers demand huge datasets for every machine.
- **Srivathsa (1:18):** Now look at the timing bars below. A microcontroller polls channels sequentially with DMA skew and millisecond jitter. It cannot phase-align 4 fast audio streams while running FFT, localization and recording in parallel. That is why this problem requires an FPGA.

---

## SLIDE 3: Proposed Solution (1:40 to 3:05)

**[SLIDE CUE: Advance to Slide 3. Animation auto-plays: 3-layer rejection, FFT baseline, TDOA radar with 8 LEDs, and 2s SRAM ring buffer.]**

- **Karthik (1:40):** AcoustiCore-7 solves every limit on the Artix-7 XC7A35T using 4 digital I2S microphones in a 10 centimeter array, 100 percent offline.
- **Karthik (1:52):** On the left is our **3-layer noise rejection**. Layer 1 is spatial: a 4-channel delay-and-sum beamformer points at the engine and blocks side noise. Layer 2 is spectral: we track only shaft harmonics and bearing bands. Layer 3 is temporal: faults must persist for N consecutive frames, so claps never cause false alarms.
- **Karthik (2:15):** Next is **one-button LEARN HEALTHY**. Push LEARN on a healthy machine, and the FPGA saves the 512-bin healthy spectrum in Block RAM, scoring every new frame by L1 distance in under 35 microseconds at 100 megahertz. Zero dataset needed.
- **Priya (2:32):** On the right, we add **TDOA fault localization**: cross-correlating 3 microphone pairs across plus or minus 14 lags gives 7.1 millimeter path resolution. The board's 8 LEDs point physically to the fault source, the 16x2 LCD prints the fault type and angle standalone, and our local WebSocket dashboard draws the live polar radar shown here.
- **Priya (2:46):** Dynamic RPM order tracking keeps detection locked as speed changes. Live in front of the judges, we will run two proofs: adding a real imbalance or rub fault on a 5 volt motor, and clapping or playing music next to the rig to compare 4-mic mode against 1-mic bypass.

---

## SLIDE 4: RTL Architecture (3:05 to 4:40)

**[SLIDE CUE: Advance to Slide 4. Animated packets flow across the HW/SW partitioned RTL block diagram.]**

- **Srivathsa (3:05):** Here is our hardware-software partitioned RTL architecture. Every real-time DSP and safety decision runs inside the Artix-7 FPGA fabric.
- **Srivathsa (3:16):** Two MMCM clocks drive the chip. At 12.288 megahertz, `I2S_4Ch_Sync_RX` shares one 3.072 megahertz bit clock and 48 kilohertz word select across all four INMP441 microphones on PMOD for zero skew. `Input_MUX` switches between the live array and the onboard DAC-to-ADC fallback under Rulebook Section 8.3.
- **Srivathsa (3:38):** Audio samples round from 24-bit I2S to signed Q1.15 fixed-point and cross into the 100 megahertz domain through a dual-clock Block RAM FIFO, then fan out to three parallel hardware paths.
- **Nagabhushan (3:52):** Path 1, in green, runs `Beamformer_4Ch_DAS`, 2x decimation with a 50 percent Hann window, the streaming 1024-point Vivado FFT IP core, `RPM_Order_Tracker` and `Baseline_Scorer`, giving 23.44 hertz bins every 21.3 milliseconds.
- **Nagabhushan (4:10):** Simultaneously, Path 2 in purple computes 3-pair TDOA cross-correlation using time-multiplexed DSP48E1 slices, while Path 3 in amber buffers 2 seconds of raw 4-channel audio in external 256K by 16 SRAM. On fault, `Fault_FSM_UI` triggers the LCD, 7-segment display, 8 LEDs, buzzer, relay and freezes SRAM for microSD copy.
- **Nagabhushan (4:28):** The onboard ESP32-C3 is strictly an optional software UI, streaming UART telemetry over a local Wi-Fi SoftAP WebSocket. Total estimated usage in Vivado is 24 of 90 DSP slices and 12 of 50 Block RAMs, under 27 percent of the chip.

---

## SLIDE 5: Impact and Closing (4:40 to 5:55)

**[SLIDE CUE: Advance to Slide 5. Animated capability matrix, cost/headroom gauges and deployment scale play.]**

- **Priya (4:40):** On the left, AcoustiCore-7 is the only solution that checks all five boxes on one standalone board: noise-immune, contactless, no PC, zero dataset and live fault direction.
- **Priya (4:54):** It is engineered for the 24-hour finale. Every external part runs safely on 3.3 or 5 volts via PMOD and the M1 terminal, we carry spare sensors, and DAC-to-ADC loopback guarantees a working demo under any hardware failure.
- **Karthik (5:12):** With over 70 percent DSP and Block RAM headroom still free, this modular RTL scales easily to 8 or more microphones, adaptive LMS cancellation and fleet fault profiles on microSD.
- **Karthik (5:25):** By replacing 15,000-dollar cameras with four low-cost MEMS microphones on one FPGA board, AcoustiCore-7 brings predictive maintenance to small garages, rural generators and MSME factories, slashing downtime and waste.

**[CAMERA: Switch back to all 4 members in 2x2 grid.]**

- **Karthik (5:42):** We are ready to build and prove AcoustiCore-7 live at NMAMIT.
- **ALL 4 IN UNISON (5:48):** **[Hold up the "0" hand sign]** Thank you from Team Zero!

---

## Timing Summary

| Segment | Slide | Speakers | Window | Duration |
| :--- | :---: | :--- | :---: | :---: |
| YC/Cluely Intro + Hook | Slide 1 | All 4 + Karthik | 0:00 to 0:42 | 42 s |
| Problem & Hardware Gap | Slide 2 | Srivathsa | 0:42 to 1:40 | 58 s |
| Solution & Live Tests | Slide 3 | Karthik, Priya | 1:40 to 3:05 | 85 s |
| HW/SW RTL Architecture | Slide 4 | Srivathsa, Nagabhushan | 3:05 to 4:40 | 95 s |
| Uniqueness, Impact & Close | Slide 5 | Priya, Karthik, All 4 | 4:40 to 5:55 | 75 s |
| **Total** | **5 Slides** | **All 4 Balanced** | **0:00 to 5:55** | **5 min 55 s** |
