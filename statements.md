# SYNTHESIZE '26: All 17 Problem Statements Evaluated

Source: `docs/Problem_Statements.pdf` (all 19 pages, text re-extracted and checked), `docs/Synthesize_2026_Official_Rulebook.pdf`, `docs/Board.pdf`, and https://synthesize-fpga.finiteloop.club/platform.

## What we're scoring against

| Criterion | Why it matters |
| :--- | :--- |
| **FPGA need** | Rulebook §1 and §9: "A solution that could be built entirely on a microcontroller... is unlikely to score well." Technical Implementation is 30% of the score. |
| **Live physical test** | You want 1–2 real cases a judge can trigger with their own hands, not a laptop replaying files. Working Prototype is 25%. |
| **Wow for non-experts** | AIC Nitte and faculty judges should understand the demo in 10 seconds. |
| **Offline** | Must work with no Wi-Fi (Rulebook §6.3: "be prepared for a demonstration without internet access"). |
| **Hardware risk** | External sensors are the team's own risk (§8.3). Analog front-ends built on a breadboard at the venue are the riskiest part. |
| **Room to beat the brief** | We need something the other 23 teams on the same statement won't do. |

**Board facts that affect the choice:**
- **No onboard motor.** There is a DC motor driver with screw terminal and a stepper driver; the motor itself is external.
- **No VGA output.**
- **One board per team** (§7.1).
- **Onboard 12-bit ADC: sample rate not documented.**
- **Dual 12-pin PMOD**, i.e. 8 I/O each.

Scores: 1 (poor) to 5 (excellent).

---

## Ocean and Fisheries

| ID | Title | FPGA need | Live test | Wow | HW risk (5 = low) | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `PSO_01` | Border-Crossing Alert | 2 | 1 | 2 | 4 | ❌ No |
| `PSO_02` | Sonar Fish Finder | 5 | 4 | 4 | 2 | ✅ Strong backup |
| `PSO_03` | Pond Water-Quality Guardian | 1 | 2 | 2 | 3 | ❌ No |
| `PSO_04` | Fish Freshness & Cold-Chain | 1 | 3 | 2 | 4 | ❌ No |
| `PSO_05` | Underwater Acoustic Modem | 4 | 3 | 3 | 3 | ⚠️ Spec needs 2 boards |
| `PSO_06` | Catch Weighing & Grading | 1 | 4 | 3 | 3 | ❌ No |
| `PSO_07` | Smart Buoy Wave Analyser | 3 | 4 | 3 | 5 | ⚠️ Safe but modest |
| `PSO_08` | Automated Fish Feeder | 1 | 3 | 2 | 4 | ❌ No |
| `PSO_09` | Fish Species / Disease AI | 4 | 2 | 3 | 4 | ⚠️ Feels simulated |
| `PSO_10` | Secure SOS Beacon | 3 | 3 | 2 | 4 | ⚠️ Spec needs a receiver board |

- **`PSO_01`: doesn't fit.**
  - GPS won't lock indoors, so the spec itself falls back to "replays a recorded GPS track from a PC". That is exactly the simulated demo you want to avoid.
  - A 1 Hz NMEA point-in-polygon check is trivial on any MCU.
  - *Beat-the-brief idea:* predicted time-to-crossing from speed and heading, with multiple polygons. Still a laptop replay.
- **`PSO_02`: fits well.**
  - A DSP48E1 matched filter is genuine FPGA work, and the test is real: a judge moves a target or puts a hand in the beam.
  - Risks:
    - The 40 kHz receive preamp must be hand-built.
    - The onboard ADC rate is unknown; it needs ≥160 kSPS, else an external ADC PMOD.
    - There's no VGA for the "optional echogram".
    - Non-experts may read it as "an HC-SR04 distance sensor".
  - *Beat-the-brief idea:* chirp pulse compression, adaptive (CFAR) fish detection, and a scrolling echogram on the LCD.
- **`PSO_03`: doesn't fit.**
  - Slow ADC averaging plus PWM with hysteresis is MCU territory.
  - Water near the board is a hazard.
  - Using potentiometers in place of real sensors looks simulated.
- **`PSO_04`: doesn't fit.** It's periodic slow sampling, a threshold table, and a CRC dump, with no parallelism to show.
- **`PSO_05`: partial fit.**
  - FSK modulation plus Goertzel demodulation is good DSP.
  - But the statement explicitly says "two boards can exchange short text messages" and "reception on the second board", and each team gets one board.
  - A single-board loopback doesn't fully meet the spec.
- **`PSO_06`: doesn't fit.** An HX711 load cell outputs at 10–80 Hz. Tactile, but an Arduino does it easily.
- **`PSO_07`: partial fit.**
  - A 256-point FFT on IMU data is real DSP, and shaking the sensor is a real test with low risk.
  - But 50–100 Hz motion data doesn't need an FPGA, and judges will notice.
  - *Beat-the-brief idea:* spectral wave height (Hs = 4√m₀, the oceanographic standard) plus a wave-period histogram.
- **`PSO_08`: doesn't fit.** A real-time clock, a lookup table, and PWM is textbook MCU work.
- **`PSO_09`: partial fit.**
  - A quantized CNN on DSP slices is strong, but the spec feeds pre-saved images over UART from a laptop.
  - *Beat-the-brief idea:* a live OV7670 camera into the SRAM frame buffer. That uses both PMODs, adds camera bring-up risk, and needs a trained model plus dataset.
- **`PSO_10`: partial fit.**
  - XTEA and CRC in RTL is good, but the spec requires a "receiver board" that decrypts and rejects replays.
  - The visual wow is low.

## Healthcare

| ID | Title | FPGA need | Live test | Wow | HW risk (5 = low) | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `PSH_01` | Pressure Ulcer Prevention | 2 | 4 | 3 | 3 | ❌ Weak FPGA case |
| `PSH_02` | Contactless Newborn Apnea | 4 | 4 | 5 | 2 | ⚠️ High impact, high risk |
| `PSH_03` | PPG Acquisition & Logging | 2 | 5 | 3 | 5 | ⚠️ Safe but narrow |

- **`PSH_01`: weak FPGA case.**
  - A matrix of force sensors (FSRs) scanned at a few Hz, plus dwell timers, is easy on an MCU.
  - The demo is nice: press zones, an alarm fires, shift your weight, the timer resets.
- **`PSH_02`: strong emotionally, risky technically.**
  - The strongest contactless option on this board is CW 40 kHz ultrasound with I/Q phase tracking: chest movement shifts the echo phase.
  - That gives a real FPGA DSP pipeline, and multi-crib becomes parallel demodulators on one chip.
  - The live test is a judge breathing in front of the sensor, then holding their breath for 20 s to trigger the alarm.
  - Risks: the same hand-built analog front-end and unknown ADC rate as `PSO_02`, and the subject must stay still in a busy hall.
- **`PSH_03`: safe but narrow.**
  - The spec is just an I²C master, timestamps, and a UART CSV log.
  - It's easy to test live (finger on a MAX30102), but the FPGA case is thin unless heavily extended.

## Industrial

| ID | Title | FPGA need | Live test | Wow | HW risk (5 = low) | Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `PSI_01` | 3-Bus Parallel Pressure | 4 | 3 | 2 | 4 | ⚠️ Solid, low wow |
| `PSI_02` | 7-Channel I²C ADC DAQ | 2 | 2 | 1 | 5 | ❌ No |
| `PSI_03` | Multi-Mic Engine Acoustics | 5 | 5 | 5 | 4 | 🏆 **Best** |
| `PSI_04` | BLE Geo-Fencing | 3 | 2 | 3 | 2 | ❌ No |

- **`PSI_01`: solid, but low wow.**
  - Zero-skew parallel I²C is a real FPGA argument.
  - But BMP280 sensors update at ≤157 Hz, and a syringe-and-tube rig isn't intuitive for non-experts.
- **`PSI_02`: doesn't fit.** It's essentially a 7-channel voltmeter; I²C ADC throughput, not the FPGA, sets the limit.
- **`PSI_03`: best fit.** See below.
- **`PSI_04`: doesn't fit.**
  - The onboard ESP32-C3 gives RSSI, not raw I/Q, so true angle-of-arrival isn't possible.
  - Indoor RSSI in a crowded hall is unreliable, so the live demo would be flaky.

---

## 🏆 Pick: `PSI_03`, Multi-Microphone Engine Acoustic Diagnostic System

### Why it wins
1. **The organizers wrote the FPGA case into the statement.** It asks for ≥4 synchronized channels, phase alignment, and real-time FFT that "strain general-purpose CPUs". No other statement hands you the "why FPGA" argument this directly.
2. **The live test is real.**
   - A ₹50 5V DC motor runs on the board's motor-driver screw terminal.
   - The judge can hear the fault and see the board catch it.
3. **Lowest hardware risk of the high-scoring options.**
   - INMP441 I2S microphones are digital, so there's no analog preamp and no dependence on the undocumented onboard ADC.
   - Four mics need only 4 PMOD pins: shared SCK and WS, plus 2 data lines carrying left/right pairs.
4. **It works offline.** Edge-only processing is allowed ("edge or cloud-capable").
5. **It suits every judge:**
   - Anmaya: board subsystems.
   - KarMic: DSP, memory, mixed-signal.
   - ECE faculty: motor and DSP research.
   - AIC Nitte: predictive maintenance for garages and small manufacturers.

### What the brief asks vs what we deliver

The brief asks for exactly two things: (a) immunity to ambient noise, and (b) real-time spectral decomposition with harmonics. We deliver both, plus four additions that other teams on this statement are unlikely to have:

| # | Feature | Asked? | What it does | Why it stands out |
| :---: | :--- | :---: | :--- | :--- |
| 1 | 4-mic synchronized capture + delay-and-sum beamformer | ✅ | All 4 I2S streams share one bit clock, so they're sample-locked. The array steers toward the machine. | Required, but done properly: zero channel skew by construction. |
| 2 | Real-time FFT + harmonic extraction | ✅ | Streaming 1024-point FFT (Vivado FFT IP, declared). Fundamental plus harmonics shown on the LCD, 7-segment display, and an LED spectrum bar. | Required. |
| 3 | **Acoustic fault localization** | ➕ | Cross-correlation across the 3 mic pairs gives the time difference of arrival, i.e. the direction of the loudest fault. LEDs point at it. | The statement's background mentions "fault detection **and localization**" but the objectives leave it out. We do it. |
| 4 | **One-button "learn healthy" anomaly detection** | ➕ | Press a key and the FPGA averages the healthy spectrum into BRAM. After that it scores each frame's distance from that baseline. | No dataset or training needed, and it adapts to any machine on the spot. This is the main differentiator. |
| 5 | **RPM tracking + order normalization** | ➕ | Estimates shaft speed from the fundamental and expresses harmonics as multiples of it ("orders"). | Fault detection keeps working when motor speed changes, as in real condition monitoring. |
| 6 | **Black-box fault recorder** | ➕ | Keeps a rolling buffer of the last ~2 s of raw 4-channel audio in the 256K×16 SRAM. Freezes on a fault and dumps to microSD/UART. | Gives the technician evidence for after-the-fact analysis. Uses the onboard SRAM and microSD. |
| 7 | **Layered noise immunity** | ➕ | Spatial (beamformer) + spectral (only tracked orders count) + temporal (a fault must persist N frames; claps are transient). | An honest, measurable noise-immunity claim rather than relying on 4-mic beamforming alone, which gives about 6 dB. |

### Live demo (10 minutes, no Wi-Fi, no laptop needed)
1. **Learn:** the motor runs normally. Press `LEARN`; the LCD shows `HEALTHY • 3120 RPM`.
2. **Case 1, fault:**
   - The judge sticks a small piece of tape or a clip on the fan blade (imbalance) or lightly brushes the shaft (rub).
   - The anomaly score jumps, the LCD shows `FAULT: IMBALANCE 1x`, the buzzer sounds, and the relay clicks.
   - Remove the tape and the board returns to `HEALTHY`.
3. **Case 2, noise and localization:**
   - The judge claps or plays music on a phone beside the rig. The board stays `HEALTHY`.
   - Flip a switch to single-mic mode and the same noise causes false alarms.
   - Move the motor (or a second buzzer used as the "fault source") around the array; the LED pointer follows it.
4. **Evidence:** show the frozen SRAM recording of the fault, dumped to microSD.
5. **Speed:** change motor speed with the keypad. The RPM readout tracks it and the order-normalized detection still works.

### External components (low-voltage, Rulebook §7.2 compliant, about ₹1,000)
- 4× INMP441 I2S MEMS microphones, plus 2 spares
- 5V DC motor with a small fan blade, plus a spare motor
- Small piezo buzzer (as a second sound source for localization)
- Breadboard, jumper wires, cardboard or acrylic strip to hold the mics at fixed spacing (~10 cm)

### Resource estimate (XC7A35T: 5,200 slices, 1,800 Kb BRAM, 90 DSP48E1)
- **FFT:** 1024-point streaming FFT IP, about 6–10 DSPs and 4–6 BRAMs.
- **Beamformer:** 4 channels, about 4 DSPs.
- **Cross-correlation:** 3 pairs × 29 lags, time-multiplexed, about 6–12 DSPs.
- **Baseline and anomaly score:** about 2 DSPs and 1–2 BRAMs.
- **Total:** about 25 DSPs (<30%) and about 15 BRAMs (<30%).
- **Expected bottleneck:** DSP48E1 slices, if we scale to more channels or parallel FFTs.

### Fallback (Rulebook §8.3)
If the mics fail at the venue, the same FFT, anomaly, and display pipeline can run on:
- test tones generated on the board, played through the 14-bit DAC and looped into the ADC; or
- one analog mic on the onboard ADC.

### Runner-up
`PSO_02` (Sonar Fish Finder). It has the best mixed-signal story, but needs a hand-built 40 kHz analog front-end and depends on the undocumented onboard ADC rate.
