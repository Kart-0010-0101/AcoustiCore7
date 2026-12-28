# SYNTHESIZE '26 — FPGA Hardware Hackathon Dossier & Strategy Guide

**Event**: SYNTHESIZE '26 — 24-Hour FPGA Hardware Hackathon  
**Host**: Department of Electronics & Communication Engineering (EPC × ELECSA), NMAM Institute of Technology (NMAMIT), Nitte  
**Portal**: https://synthesize-fpga.finiteloop.club/platform  
**Official Documents Saved Locally**:
- [Problem_Statements.pdf](file:///C:/Users/lapto/Desktop/demo/Claude%20code/synthesize-fpga-hackathon/docs/Problem_Statements.pdf)
- [Synthesize_2026_Official_Rulebook.pdf](file:///C:/Users/lapto/Desktop/demo/Claude%20code/synthesize-fpga-hackathon/docs/Synthesize_2026_Official_Rulebook.pdf)
- [Board.pdf](file:///C:/Users/lapto/Desktop/demo/Claude%20code/synthesize-fpga-hackathon/docs/Board.pdf)
- [Abstract_Template.docx](file:///C:/Users/lapto/Desktop/demo/Claude%20code/synthesize-fpga-hackathon/docs/Abstract_Template.docx)

---

## 1. Quick Event Essentials, Target Hardware & Rules

### Core Mandate (Read First)
> **FPGA Core Requirement (Rulebook §1 & §9)**: *"The Artix-7 FPGA board must be the central processing and logic hub of your solution. Projects that can be built entirely on basic microcontrollers without leveraging the FPGA architecture will not score high."*  
> External MCUs/SBCs (Arduino, external ESP32, Raspberry Pi) are restricted; the **onboard ESP32-C3-MINI-1** may be used for Wi-Fi/BLE telemetry while the Artix-7 runs the real-time processing/control logic.

### Eligibility, Funnel & Prizes
- **Team**: Exactly **4 undergraduate students** from the **same engineering college** (1 Team Lead + 3 members, valid college IDs required).
- **Selection Funnel**: Phase 1 Online Abstract (max 5-page PDF) → **24 teams** shortlisted → Phase 2 Video (3–5 min, 1080p MP4) + Live Google Meet Q&A (all 4 members on camera) → **8 finalists** → Phase 3 On-Campus 24-hour Build Sprint (₹1,000 fee for finalists only).
- **Timeline Note**: Dates differ slightly across portal pages (`20 Oct` / `01 Nov` / `19 Nov` / `28 Nov` for abstracts; `23 Nov–03 Dec` or `03–10 Dec` for virtual Q&A; **28–29 Dec 2026** for on-campus finale at Nitte FutureSpace Block, 2 PM–2 PM 24h sprint). Verify active deadline directly on `/register` or with coordinators (**Clive Angelo Dsouza**: `+91 8073553948` / `synthesize@nmamit.in`, **Dr. Anil Kumar Bhat**: `+91 9886191678`).
- **Toolchain**: AMD/Xilinx **Vivado 2018.1+** (supporting `XC7A35T`). All HDL/wiring/soldering must happen during the 24h sprint (only declared open-source IP/libraries permitted; declared AI use for ideation/boilerplate permitted if the team can explain every line).
- **Prizes (₹50k+ pool)**: 🥇 ₹7.5k + FPGA Board · 🥈 ₹5k + FPGA Board · 🥉 ₹3k + FPGA Board.

### Target Board: Anmaya Compact Dev Board (`AT-STLN-ARTIX 7-001 V1.0`)
Provided on-site (must be returned undamaged). Knowing every onboard subsystem is a huge advantage because **onboard peripherals never fail wiring checks and need zero external procurement**:

| Subsystem | Exact Hardware | Best Uses |
| :--- | :--- | :--- |
| **FPGA Core** | Xilinx Artix-7 `XC7A35T-FTG256` (33,280 logic cells, 5,200 slices, 1,800 Kb BRAM, 90 DSP48E1 slices, 5 CMTs: MMCM+PLL) | Parallel DSP, hardware FFT/FIR/matched filter, fixed-point CNN, lock-step FSMs, hardware timestamping |
| **Wireless** | `ESP32-C3-MINI-1` (RISC-V @ 160 MHz, Wi-Fi 2.4 GHz + BLE 5.0, UART/SPI/GPIO link to FPGA) | Telemetry bridge, mobile/web dashboard, BLE beacon scanning/advertising |
| **Memory / Storage** | `256K × 16-bit` Async SRAM (4 Mbit, single-cycle), QSPI Config Flash, microSD card slot (SPI/SD) | Frame buffers, circular waveform/event logs, weight/LUT tables, offline dataset replay |
| **Mixed-Signal** | **14-bit DAC** + op-amp output, **12-bit SAR ADC**, onboard **LM35** temp sensor (10 mV/°C), trimmers | Closed-loop signal generation + capture, sonar/FSK loopback, analog sensor acquisition |
| **Displays & Audio** | `16×2` Character LCD (HD44780), 4-digit multiplexed 7-segment display, onboard piezo buzzer | Live numeric readouts, alert states, standalone demo without laptop |
| **User Inputs** | `4×4` Matrix Keypad (`SW0–SW15`), 8 slide switches, 8 user LEDs, 16 push buttons | Threshold tuning, mode selection, fault injection during demo |
| **Actuation & I/O** | DC motor driver (screw terminal), 4-ch stepper driver, Relay (`K1`) w/ status LEDs, Dual 12-pin PMOD, Dual USB-C (onboard JTAG + UART bridge) | Closed-loop motor control, industrial fail-safe relays, external I2C/SPI/I2S PMOD sensors |

---

## 2. Official Problem Statements (All 17 Published + `UHP-xx` Open Track)

The official dossier ([Problem_Statements.pdf](file:///C:/Users/lapto/Desktop/demo/Claude%20code/synthesize-fpga-hackathon/docs/Problem_Statements.pdf)) publishes **17 challenges** across 3 sections, while Rulebook §9 lists **6 overarching domains** (*Ocean and Fisheries, AI at the Edge, Automotive, Embedded Systems, Healthcare, Student Innovation*) and explicitly allows custom team-defined statements under code **`UHP-xx`**.

### A. Ocean and Fisheries (`PSO_01` – `PSO_10`)

| ID | Title | Sub-Domain | Core FPGA Objectives | Onboard / Extra Hardware |
| :--- | :--- | :--- | :--- | :--- |
| **`PSO_01`** | **Border-Crossing Alert System for Fishing Boats** | Safety & Navigation | Hardware UART + NMEA (`$GPGGA/$GPRMC`) parser; maritime polygon vertices in BRAM; hardware ray-casting point-in-polygon; graded alerts (`<5 km`, `<1 km`, `Crossed`) + PC UART replay test mode | 7-seg, LEDs, buzzer, USB-UART (optional GPS PMOD) |
| **`PSO_02`** | **Low-Cost Fish Finder: Sonar Echo Processor** | Fish Detection | Programmable 40 kHz transmit burst; XADC/ADC echo capture; **DSP48E1 matched filter / cross-correlation** peak finder; ToF depth calculation + intermediate fish-echo flag (optional VGA echogram) | 14-bit DAC/PMOD TX, 12-bit ADC/XADC RX, LCD/7-seg |
| **`PSO_03`** | **Aquaculture Pond Water-Quality Guardian** | Aquaculture | Multi-channel XADC sampling (pH, temp, turbidity, DO or analog substitutes); hardware moving-average/median filter; switch/UART thresholds; PWM aerator/pump control with hysteresis | 12-bit ADC + LM35 + trimmers, DC motor/relay, LEDs, UART |
| **`PSO_04`** | **Fish Freshness & Cold-Chain Monitor** | Post-Harvest & Food Safety | Periodic temp + ammonia/gas (MQ-135) sampling; circular BRAM timestamped log; hardware freshness index (`Fresh / Consume Soon / Spoiled`); UART dump with CRC + tamper-interruption flag | LM35, ADC + MQ-135 (or pot), BRAM/microSD, UART |
| **`PSO_05`** | **Underwater Acoustic Modem** | Ocean Communication | Binary FSK modulator via DDS/NCO (2 tones); **Goertzel filter / DSP correlator demodulator**; preamble + sync word + payload + CRC framing; UART text entry + BER measurement vs noise/distance | 14-bit DAC (TX), 12-bit ADC (RX), speaker/mic or loopback cable |
| **`PSO_06`** | **Catch Weighing & Size-Grading System** | Fish Landing & Auction | RTL `HX711` load-cell controller w/ tare & scale calibration; IR break-beam length timing; configurable grade classifier (`Small/Medium/Large/Export`); per-grade counts + auction UART report | PMOD (`HX711` + IR beams), 7-seg, LCD, UART |
| **`PSO_07`** | **Smart Buoy Wave & Sea-State Analyser** | Ocean Monitoring & Safety | SPI/I2C IMU (`ADXL345`/`MPU6050`) master in RTL; **256-point windowed FFT** on vertical acceleration via DSP slices; dominant wave period + significant wave height estimate + rough-sea alerts | PMOD IMU, LEDs, buzzer, UART/ESP32-C3 |
| **`PSO_08`** | **Automated Fish Feeder with Biomass Logic** | Aquaculture | Hardware RTC/counter with multiple feeding slots; hardware LUT mapping biomass + water temp band → feed mass; PWM motor/servo dispenser; thermal safety interlock + daily UART totals | LM35, DC/stepper motor driver, keypad/switches, LCD |
| **`PSO_09`** | **Edge Fish-Species / Disease Detection Accelerator** | AI at the Edge | Receive `32×32` or `64×64` grayscale image over UART into BRAM; **tiny quantized CNN or hardware edge/feature + classifier** using fixed-point DSP slices; confidence readout + latency benchmark vs PC | BRAM/SRAM, DSP48E1, LCD/7-seg, USB-UART |
| **`PSO_10`** | **Secure SOS Distress Beacon** | Safety & Communication | Switch-selected emergency type (`Fire/Sinking/Medical/Engine`); frame w/ boat ID + GPS + seq#; **RTL lightweight crypto (XTEA / simplified AES) + CRC-16**; repeat-until-ACK over UART/LoRa + anti-replay receiver | Switches, buttons, UART/LoRa PMOD (or ESP32-C3), LCD |

### B. Healthcare (`PSH_01` – `PSH_03`)

| ID | Title | Sub-Domain | Core FPGA Objectives | Onboard / Extra Hardware |
| :--- | :--- | :--- | :--- | :--- |
| **`PSH_01`** | **Pressure Ulcer Prevention for Bedridden Patients** | Healthcare & Patient Care | Measure multi-zone bed pressure distribution; live pressure heatmap/display; per-region dwell-time counters in hardware + caregiver alert at limit; automatic reposition detection & timer reset | FSR sensor matrix via ADC/PMOD mux, LCD/UART/ESP32-C3, buzzer |
| **`PSH_02`** | **Apnea Monitoring for Premature Newborns** | Healthcare & Neonatal Care | **Contactless** crib breathing detection (e.g., mmWave/ultrasonic/piezo-mat/optical); continuous BPM display; `>=20s` apnea alarm; `>60 BPM` tachypnea warning; multi-crib central monitoring | Contactless PMOD sensor(s), ESP32-C3 central hub, 7-seg, buzzer |
| **`PSH_03`** | **FPGA-Based PPG Acquisition & Timestamped Logging** | Healthcare & Biomedical Signals | Hardware **I2C master in HDL** configuring PPG sensor (`MAX30102` LED current, rate, pulse width, FIFO); jitter-free cycle-accurate hardware timestamp per sample; continuous UART CSV logger | I2C PPG PMOD (`MAX30102`), USB-UART, LCD/7-seg |

### C. Industrial (`PSI_01` – `PSI_04`)

| ID | Title | Sub-Domain | Core FPGA Objectives | Onboard / Extra Hardware |
| :--- | :--- | :--- | :--- | :--- |
| **`PSI_01`** | **Multi-Bus Parallel Pressure Acquisition w/ Hardware Timestamping** | Industrial Instrumentation | **3 independent concurrent I2C master controllers in HDL** (eliminating sequential bus skew); simultaneous trigger + factory calibration compensation in hardware; shared latched free-running timestamp + UART/SPI log | 3× I2C pressure sensors (`BMP280`/`BME280`) on PMOD, UART/microSD |
| **`PSI_02`** | **7-Channel Data Acquisition System via I2C ADC** | Instrumentation & DAQ | Hardware I2C master configuring multi-channel ADC; deterministic fixed-rate 7-channel scan FSM; hardware code-to-voltage fixed-point conversion; hardware timestamp + channel-ID UART/memory logger | Multi-ch I2C ADC (`ADS7828`/`MCP3428` etc.), UART/SRAM |
| **`PSI_03`** | **Multi-Microphone Engine Acoustic Diagnostic System** | Machine Condition Monitoring | Synchronized `>=4`-channel I2S/PDM mic array acquisition; hardware ambient noise suppression (beamforming/adaptive filtering); **real-time parallel FFT** extracting dominant fault harmonics (bearing wear, misfire) | 4× I2S/PDM MEMS mics on PMOD, DSP48E1, ESP32-C3/UART |
| **`PSI_04`** | **Real-Time BLE Geo-Fencing & Localization System** | Localization & Security | Hardware filtering of BLE RSSI / I/Q / adv packets; hardware path-loss or AoA/phase distance estimation; real-time 2D geo-fence coordinate intersection; microsecond perimeter breach alert | Onboard ESP32-C3 (or external BLE receivers), buzzer, relay, LCD |

---

## 3. Judges, Partners & Domains of Expertise

> **Transparency Note**: Individual finale judge names are **not yet publicly published** on `synthesize-fpga.finiteloop.club` or in the Rulebook (Rulebook §10 notes conflict-of-interest recusal and panel finality). Below is the verified mapping of the **confirmed evaluating/mentoring organizations and faculty coordinators** from `/about`, `/contact`, and institutional records, together with what each constituency scrutinizes.

### Evaluating & Partner Panel Profile

| Organization / Key Personnel | Role in SYNTHESIZE '26 | Verified Domains of Expertise | What They Will Grill You On |
| :--- | :--- | :--- | :--- |
| **Anmaya Technologies** *(Udupi)* — **Hariprasad N. J.** (Founder & CEO) & engineering mentors | Hardware & Technical Partner; **On-site Mentors**; designer of the `AT-STLN-ARTIX 7-001 V1.0` board | FPGA-native systems, RTL-to-validated hardware flows, Artix-7 architecture, digital system design, embedded peripherals | True RTL modularity, clock domain crossing (CDC) cleanliness, zero inferred latches, timing closure (`WNS >= 0`), proper use of Artix-7 BRAM/DSP48E1 & onboard board subsystems (not treating FPGA like an Arduino) |
| **KarMic Design Pvt. Ltd.** *(Manipal/Udupi)* — **Rathnakar Bhat** (CEO & Director) & senior silicon engineers | **Silver Sponsor** (leading semiconductor design house) | **Analog, RF/mmWave, Mixed-Signal, Memory, IO, High-Performance Digital** ASIC/VLSI design, verification, validation & test | Signal integrity & mixed-signal handling (ADC/DAC quantization noise, fixed-point bit-width justification), thorough **verification testbenches** & corner cases, resource/power efficiency, memory bandwidth (BRAM vs external SRAM) |
| **NMAMIT Dept. of ECE** — **Dr. Anil Kumar Bhat** (Faculty Coordinator) & VLSI/Embedded faculty *(Dr. K. S. Shivaprakasha, Dr. Anupama B., Lavanya B. L., Sunitha Lasrado, Sharanya B. Acharya)* | Academic Host & Faculty Jury | **FPGA motor drives & adaptive control**, **biomedical/patient monitoring**, **low-power VLSI**, **DSP & image/video hardware acceleration**, **semiconductor memory design** | Clear block diagrams & FSM state diagrams, mathematical correctness of DSP/control algorithms, real-world latency/accuracy comparisons against a CPU/MCU baseline, every teammate understanding the RTL during Q&A |
| **AIC Nitte** *(Atal Incubation Centre)* — **Dr. Ananthapadmanabha Achar** (CEO), **Puneeth Rai** (Incubation Manager) | Incubation & Innovation Partner (runs Day 1 Entrepreneurship workshop) | Deep-tech commercialization, Healthcare/Agri/Marine/Industrial startup viability, BOM cost & scalability | Real-world pain point, bill-of-materials affordability for Indian coastal/rural/clinical deployment, clear path from Artix-7 prototype to fieldable product (**15% Impact & Feasibility**) |

### Official Judging Rubric & How to Maximize Every Point

| Criterion | Weight | High-Score Formula |
| :--- | :---: | :--- |
| **Technical Implementation** *(Tie-breaker)* | **30%** | Clean synthesizable Verilog/SystemVerilog, zero critical warnings/latches, clean Vivado timing report (`WNS > 0`), explicit fixed-point & pipelining choices, DSP48E1 + BRAM/SRAM utilization, documented testbench waveforms. |
| **Working Prototype** | **25%** | **Offline-safe live demo** on the Artix-7 board during the 10-min slot. Always include a **deterministic hardware replay/loopback mode** (via switches, SRAM/microSD, or UART test stream) in case an external sensor glitches at the venue! |
| **Innovation & Novelty** | **20%** | Solve something genuinely **parallel, cycle-accurate, or deterministic** where an MCU fails (skew-free multi-bus capture, microsecond hardware safety interlocks, DSP matched filtering/FFT, quantized CNN). |
| **Impact & Feasibility** | **15%** | Grounded coastal-Karnataka / Indian healthcare / industrial use case (AIC Nitte loves this), realistic unit cost, clear power/scalability story. |
| **Presentation & Q&A** | **10%** | All 4 members fluent in their module (RTL, verification, host/ESP32 interface, demo). Show a crisp **latency/jitter benchmark table** (FPGA vs MCU/PC) and exact Vivado utilization summary. |

---

## 4. Previous 3-Year Winning Projects & Why They Won (2023–2025)

> **Transparency Note**: **`SYNTHESIZE '26` (`REV 26.A`) appears to be the inaugural/first public edition** of this NMAMIT EPC × ELECSA × Anmaya Technologies FPGA hackathon (no 2023, 2024, or 2025 SYNTHESIZE winner archives exist publicly).  
> To give you real, verified competitive intelligence instead of guesses, below are **verified 2023–2025 winning projects from India's & global premier FPGA/Artix-7 hackathons** — **C2S Digital Design Hackathon (AMD/Synopsys/CoreEL)**, **DIR-V Grand Challenge on Artix-7 100T (MeitY/C2S)**, **AMD Open Hardware Competition**, **Nokia 24-Hour FPGA Hackathon**, and **NMAMIT Nitte Hardware Hackathons** — and the exact technical reasons they won.

| Year | Competition & Hardware | Verified Winning Team / Project | Why It Won (Directly Applicable to SYNTHESIZE '26) |
| :---: | :--- | :--- | :--- |
| **2025** | **C2S Digital Design Hackathon** *(AMD, Synopsys, CoreEL — 100h National FPGA Finals, India)* | **1st: Team RISCB (IIT Bombay)**; **2nd: Silicon Scripters (Saveetha Engg.)**; **3rd: Team Daedalus (IIT BHU)** — Live FPGA image/vision acceleration & custom RISC-V/RTL architectures | **Measured hardware speedup over software** + clean RTL pipeline meeting timing on real FPGA hardware instead of simulation-only slides. |
| **2025** | **AMD Open Hardware Competition** *(Student Category Winner)* | **TUM EDA Team — `Drone-OA-IREE-ViT-Accelerator`**: Hardware-accelerated edge Vision Transformer for autonomous drone obstacle avoidance | **Tight hardware-software co-design** + quantization tailored to exact DSP/BRAM budgets + clear real-time latency win on a safety-critical edge problem. |
| **2025** | **Nokia 24-Hour FPGA Hackathon** *(Global 24h RTL Sprint)* | **1st: Team Malagana**; **2nd: Kuźnia Rdzenia**; **3rd: Plusultra** — Real-time streaming HDL processing pipelines | **24-hour scoping discipline**: shipped a rock-solid, end-to-end verified bitstream with working I/O well before deadline instead of over-scoping and failing timing/bringup. |
| **2024–25** | **Digital India RISC-V (DIR-V) Grand Challenge** *(MeitY / C2S — **Artix-7 100T FPGA** boards)* | **1st: Meevisai Technologies / Team Digital Dawgs (SASTRA)** — Autonomous water-surface cleaning robot on Artix-7 FPGA; **2nd: Digiscope LLP**; **3rd: Zetawave / Neurobytes (IISc)** | **Complete physical + sensor + actuator system** solving a tangible Indian environmental/marine problem (strong AIC-style impact) with Artix-7 as the core controller. |
| **2023** | **AMD Open Hardware Competition** *(PhD Winner)* | **ETH Zurich (IIS, Prof. Luca Benini group)** — Secure, energy-efficient adaptive processing architecture on programmable logic | **Security + low-power architecture**: hardware-level cryptographic/isolation guarantees combined with quantifiable LUT/BRAM/energy efficiency (KarMic & VLSI-faculty catnip). |
| **Regional Benchmark** | **NMAMIT Nitte Hardware / Medical Hackathons** | **NMAMIT ECE 1st Prize** — *Smart Patient Monitoring System* (and Dr. Anil Kumar Bhat's FPGA motor drive & adaptive control research) | **High-empathy clinical/industrial utility** paired with reliable live hardware demos (displays, alarms, closed-loop actuation) that judges can touch and test in 10 minutes. |

### The 6 Winning Patterns for a 24-Hour Artix-7 Hackathon
1. **Unmistakable "Why FPGA?" Justification**: True multi-channel parallelism (zero skew), deterministic sub-microsecond response, streaming DSP (FFT/matched filter/FIR), or quantized fixed-point ML — backed by a **measured FPGA vs CPU/MCU latency/jitter comparison**.
2. **Self-Contained Loopback / Replay Mode**: Top teams *always* wire an onboard fallback (switch-triggered synthetic waveform from the 14-bit DAC → 12-bit ADC, or pre-loaded microSD/SRAM test vector) so the 10-minute live demo **never dies** on venue Wi-Fi or a flaky sensor.
3. **Clean Resource & Timing Story**: Abstract Template §7 explicitly asks you to name your **number format (fixed-point Q-format)**, **BRAM vs register partitioning**, and **expected bottleneck resource (slices, BRAM, or DSP48E1)**. Winners state this upfront and verify it in Vivado reports.
4. **Exploit the Board's Unique Strengths**: Using the **Anmaya board's 14-bit DAC + 12-bit ADC + 256K×16 SRAM + ESP32-C3 + Motor/Relay drivers** in one cohesive architecture impresses Anmaya & KarMic judges immediately.
5. **Visual, Tactile Demo**: Drive the **16×2 LCD, 4-digit 7-seg, LEDs, buzzer, relay/motor**, *plus* stream clean live plots over USB-UART or ESP32-C3 Wi-Fi to a local browser dashboard (offline hotspot!).
6. **Freeze Bitstream at Hour 18–20**: Use the final 4–6 hours exclusively for edge-case testing, Vivado timing/utilization screenshots, and Q&A rehearsal across all 4 members.

---

## 5. Custom Problem Statements for You (`UHP-xx`) — 3 Per Domain (18 Total)

All 18 custom problem statements below follow the Rulebook §9 **`UHP-xx`** open-statement format, are mapped to all **6 official domains**, require **zero or minimal cheap external sensors** (maximizing Anmaya Compact Board onboard subsystems), and are explicitly engineered to pass the **"Why FPGA, not MCU?"** gate.

---

### Domain 1: Ocean and Fisheries

#### `UHP-OC-01`: Real-Time Acoustic Vessel & Illegal-Trawler Cavitation Classifier
- **Problem**: Small artisanal fishing zones suffer from illegal mechanized trawlers operating at night or in fog; coastal radar is costly and blind to small wooden/FRP hulls.
- **Why FPGA (Not MCU)**: Continuous streaming `48 kHz` audio windowing → **256-point fixed-point Radix-2 FFT** → DEMON (Detection of Envelope Modulation on Noise) blade-rate harmonic extraction in DSP48E1 slices with microsecond latency and deterministic spectral resolution.
- **Anmaya Board Peripherals**: `12-bit ADC` (hydrophone/mic input), `14-bit DAC` (built-in synthetic trawler vs ambient-wave test generator for fail-safe live demo!), `256K×16 SRAM` (spectrogram ring buffer), `ESP32-C3` (BLE/Wi-Fi coastal alert), `16×2 LCD` + `buzzer` + `LEDs`.
- **RTL Architecture & Bottleneck**: `ADC_SPI_RX` → `Hilbert/Envelope_Detector` → `Hann_Window` → `256pt_FFT_DSP` → `Harmonic_Peak_Classifier` → `Alert_FSM`. Expected bottleneck: **DSP48E1 slices** (pipelined butterfly + harmonic correlation).
- **24h Demo Hook**: Flip slide switches to inject recorded/DAC-synthesized trawler propeller noise vs calm surf and watch real-time blade-rate RPM + "TRAWLER ALERT" trigger on LCD/buzzer/local web plot.

#### `UHP-OC-02`: Hardware-Accelerated Rip-Current & Coastal Wave Energy Profiler (Zero-Latency Beach Safety Node)
- **Problem**: Rip currents and sudden rogue swell sets cause drownings along coastal Karnataka beaches (Malpe, Kaup, Panambur) with no automated low-cost real-time warning stations.
- **Why FPGA (Not MCU)**: Simultaneously processes **dual-axis IMU/pressure array** streams + parallel **band-pass FIR filter banks** (short-period wind chop vs long-period infra-gravity rip oscillations `0.004–0.04 Hz`) with hardware sliding-window variance & wave-group envelope tracking.
- **Anmaya Board Peripherals**: `PMOD` (IMU/pressure sensor) + `12-bit ADC` (analog wave-pot simulator), `microSD` (long-term sea-state CSV log), `7-seg` (dominant wave period & risk index `0–9`), `Relay K1` (warning beacon strobe), `ESP32-C3` (lifeguard tower telemetry).
- **RTL Architecture & Bottleneck**: `Parallel_Sensor_Acquire` → `Dual_Band_FIR_FilterBank` → `Wave_Envelope_DSP` → `Risk_FSM` → `SD_Logger + ESP_TX`. Expected bottleneck: **BRAM** (long sliding-window buffers for low-frequency wave groups).
- **24h Demo Hook**: Replay real coastal buoy CSV waveforms from `microSD`/UART into the FPGA and trigger live lifeguard beacon relay + 7-seg risk escalation.

#### `UHP-OC-03`: Multi-Channel Autonomous Solar-Buoy MPPT & Corrosion-Guard Power Controller
- **Problem**: Offshore smart buoys and aquaculture telemetry pods die prematurely from rapid saltwater galvanic corrosion, shading-induced solar collapse, and unmonitored battery thermal runaway.
- **Why FPGA (Not MCU)**: High-frequency (`100–250 kHz`) **interleaved dual-phase synchronous PWM** with sub-10 ns dead-time control, cycle-by-cycle overcurrent trip, and concurrent impedance/leakage sensing — impossible to guarantee safely in software ISRs on an MCU.
- **Anmaya Board Peripherals**: `12-bit ADC` (solar V/I, battery V, salinity/leakage probe) + `LM35` (enclosure temp), `DC Motor/PWM Driver` (load/buck stage proxy), `Relay K1` (hardware fault disconnect), `16×2 LCD` (live power/efficiency/leakage), `4×4 keypad` (fault-limit config).
- **RTL Architecture & Bottleneck**: `HighFreq_PWM_Deadtime_Gen` + `Hardware_PerturbObserve_MPPT` + `CycleByCycle_Fault_Interlock_FSM` + `Telemetry_UART`. Expected bottleneck: **Logic Slices** (high-resolution PWM counters + multi-channel safety comparators).
- **24h Demo Hook**: Inject a simulated saltwater leak or thermal spike via trimmer/LM35 and demonstrate `<1 µs` hardware relay cutoff (measured on scope/LED latch) while MPPT tracks variable solar input.

---

### Domain 2: AI at the Edge

#### `UHP-AI-01`: Sub-Millisecond Quantized 1D-CNN ECG Arrhythmia Classifier (`INT8` Systolic Accelerator)
- **Problem**: Portable ECG monitors either stream raw waveforms to the cloud (high battery drain, privacy risk, useless offline) or run slow MCU loops that miss brief ectopic beats.
- **Why FPGA (Not MCU)**: Custom **INT8 fixed-point 1D-CNN systolic MAC engine** using Artix-7 DSP48E1 slices + BRAM weight ROM, executing full beat classification in `<200 µs` (vs 15–50 ms on an MCU) with deterministic throughput.
- **Anmaya Board Peripherals**: `14-bit DAC` → `12-bit ADC` loopback (outputs real MIT-BIH ECG waveforms from SRAM/microSD as live analog ECG and samples them right back in — **zero flaky sensor risk!**), `BRAM` (quantized weights), `16×2 LCD` (beat class: Normal/PVC/AFib + confidence + latency in µs), `buzzer` + `ESP32-C3` alert.
- **RTL Architecture & Bottleneck**: `ECG_ADC_Capture` → `QRS_RPeak_Detector` → `Conv1D_Systolic_DSP` → `ReLU_MaxPool` → `FC_Classifier` → `Latency_Timer_Display`. Expected bottleneck: **DSP48E1 slices & BRAM** (weights + activation buffers).
- **24h Demo Hook**: Select Normal / Arrhythmia / Tachycardia MIT-BIH test beats via `4×4 keypad`, generate real analog ECG on the 14-bit DAC, classify on-chip, and show live FPGA (`~0.15 ms`) vs Python PC/MCU benchmark side-by-side.

#### `UHP-AI-02`: Hardware Hyperdimensional Computing (HDC) Gesture & Keyword Recognizer with On-Chip Few-Shot Learning
- **Problem**: Classical neural networks require offline GPU retraining whenever a new user, accent, or industrial fault signature appears.
- **Why FPGA (Not MCU)**: **Hyperdimensional Computing (HDC)** represents signals as `2,048`-bit binary hypervectors — XOR binding, bit-rotation permutation, and popcount Hamming-distance search map **natively to FPGA LUTs in single-cycle parallel bitwise operations** (50–100× faster than an MCU!).
- **Anmaya Board Peripherals**: `4×4 keypad` / `PMOD IMU` or `12-bit ADC` mic/analog gesture input, `256K×16 SRAM` (class prototype hypervectors), `8 switches` (Train vs Infer mode!), `16×2 LCD` + `7-seg` (predicted class + Hamming confidence).
- **RTL Architecture & Bottleneck**: `Item_Memory_LFSR` → `XOR_Permute_Encoder` → `Bundler_Accumulator` (on-chip training!) → `Parallel_Popcount_AssociativeSearch`. Expected bottleneck: **Logic Slices / LUTs** (wide bitwise XOR + parallel popcount trees).
- **24h Demo Hook**: **Live judge training!** Ask a judge to draw/enter a brand-new pattern in `TRAIN` mode (takes 3 seconds, zero laptop retraining), flip switch to `INFER`, and watch the FPGA recognize the judge's custom pattern in microseconds!

#### `UHP-AI-03`: Real-Time Acoustic Keyword Spotting & Industrial Anomaly Engine (MFCC + Tiny Binarized Neural Network)
- **Problem**: Noisy factories and assistive devices need instant offline wake-word or emergency-sound ("STOP", glass-break, siren) detection without cloud microphones or privacy leaks.
- **Why FPGA (Not MCU)**: Streaming **hardware framing → FFT → Mel-filterbank log-energy** directly feeding a **1-bit Binarized Neural Network (BNN)** (`XNOR` + popcount in LUTs), eliminating floating-point entirely and running continuously at ultra-low latency.
- **Anmaya Board Peripherals**: `12-bit ADC` (analog mic module or DAC test replay), `microSD` (stored test clips + BNN weights), `Relay K1` (instant emergency E-stop actuation on "STOP"/alarm sound), `LEDs` (live 8-band spectrum VU meter!), `16×2 LCD`.
- **RTL Architecture & Bottleneck**: `Audio_Frame_FIFO` → `FFT_DSP` → `Mel_LUT_Bank` → `XNOR_Popcount_BNN_Core` → `EStop_Latch`. Expected bottleneck: **BRAM** (feature-map + filterbank tables) and **LUTs** (XNOR-popcount layers).
- **24h Demo Hook**: 8 onboard LEDs dance as a live real-time hardware spectrum analyzer; trigger emergency sound/keyword and watch Relay `K1` trip instantaneously with microsecond inference count on 7-seg.

---

### Domain 3: Automotive

#### `UHP-AU-01`: Deterministic Hardware CAN-Bus Intrusion Detection & Spoofing Firewall (ISO-21434 Edge Guard)
- **Problem**: Modern vehicle CAN buses lack native authentication; a compromised OBD-II dongle or infotainment unit can inject forged brake/steering frames in milliseconds, and software IDS adds dangerous forwarding delay.
- **Why FPGA (Not MCU)**: **Cut-through hardware CAN frame parser + inter-arrival timing anomaly detector + SipHash/XTEA MAC verifier** operating at wire speed (`500 kbps–1 Mbps`), blocking malicious frames *before* the EOF bit with deterministic sub-microsecond latency.
- **Anmaya Board Peripherals**: `USB-UART` / `PMOD CAN` (or internal dual-node FPGA CAN-bus emulator for zero-risk demo!), `8 slide switches` (inject live spoofing/flooding attacks!), `16×2 LCD` (blocked attack type + frame ID), `7-seg` (dropped-packet counter), `buzzer` + `LEDs` + `ESP32-C3` SOC log.
- **RTL Architecture & Bottleneck**: `CAN_BitTiming_RX` → `ID_Whitelist_CAM` + `Timing_Jitter_Monitor` + `Lightweight_MAC_Core` → `Gate_TX_Firewall`. Expected bottleneck: **Logic Slices** (parallel rule CAM + cryptographic rounds).
- **24h Demo Hook**: Run a simulated ECU bus on-board; flip Switch 7 to launch a fake "accelerate/disable brakes" injection attack — watch the FPGA firewall drop the forged frame in hardware (`<5 µs`) while legitimate steering/throttle frames pass untouched.

#### `UHP-AU-02`: FPGA Closed-Loop Field-Oriented / Trapezoidal BLDC & Stepper Traction Controller with Hardware Safety Supervisor
- **Problem**: EV/two-wheeler motor controllers require ultra-fast current/speed loops (`20–50 kHz`) plus fail-safe thermal/overcurrent shutdown that cannot freeze if firmware crashes. *(Directly aligns with Dr. Anil Kumar Bhat's FPGA Motor Drive research!)*
- **Why FPGA (Not MCU)**: Parallel **fixed-point PID + CORDIC/Clarke-Park transform + complementary PWM w/ programmable dead-time** running alongside an independent hardware watchdog/safety FSM on the same fabric.
- **Anmaya Board Peripherals**: **Onboard DC Motor Driver + 4-Channel Stepper Driver** (zero extra driver boards!), `12-bit ADC` + `LM35` (current/throttle pot + motor temp), `Relay K1` (hardware E-stop), `4×4 keypad` (set target RPM/torque), `7-seg` (live RPM), `16×2 LCD` (PID gains & fault state).
- **RTL Architecture & Bottleneck**: `Encoder_Quadrature_Counter` → `FixedPoint_PID_DSP` → `Deadtime_PWM_Gen` / `Microstep_LUT` + `Independent_Thermal_Fault_FSM`. Expected bottleneck: **DSP48E1 slices** (fixed-point PID/FOC math) + **MMCM/PLL** timing.
- **24h Demo Hook**: Real physical motor spinning on the Anmaya board! Dial load/throttle via keypad/pot, heat the LM35 or flip fault switch, and watch deterministic closed-loop speed hold + hardware fail-safe cutoff.

#### `UHP-AU-03`: Multi-Zone Ultrasonic + Blind-Spot Radar Time-of-Flight Sensor Fusion & Brake-Assist Arbitrator
- **Problem**: Low-cost Indian cars and two-wheelers lack ADAS blind-spot/collision warning; sequential MCU polling of 4–6 ultrasonic/ToF channels creates blind intervals and cross-talk interference.
- **Why FPGA (Not MCU)**: Fires and captures **4–6 ultrasonic/ToF channels in parallel** with hardware coded-pulse correlation (eliminating cross-talk), fuses velocity + closing-rate (`TTC = d / v_rel`) in hardware, and actuates warning/braking deterministically.
- **Anmaya Board Peripherals**: `PMOD` (4× HC-SR04 / ToF sensors + switch-selectable synthetic scenario replay), `7-seg` (Time-To-Collision in ms), `8 LEDs` (directional proximity bargraph), `buzzer` (variable-frequency proximity tone), `Relay K1` (AEB brake solenoid proxy), `ESP32-C3` (HUD display).
- **RTL Architecture & Bottleneck**: `MultiCh_Echo_Capture_Timers` → `Median_Noise_Filter` → `Hardware_TTC_Divider` → `ASIL_Safety_Voting_FSM`. Expected bottleneck: **Logic Slices** (parallel echo timers + median filters).
- **24h Demo Hook**: Move hand/cardboard target toward multi-zone sensors (or trigger synthetic cut-in scenario) and watch directional LED tracking, TTC countdown on 7-seg, and automatic Relay `K1` AEB engagement.

---

### Domain 4: Embedded Systems

#### `UHP-EM-01`: Pocket Mixed-Signal Logic Analyzer, Protocol Decoder & Arbitrary Waveform Generator ("FPGA-Lab-in-a-Box")
- **Problem**: Engineering students and field technicians cannot afford ₹50k+ benchtop oscilloscopes/logic analyzers + waveform generators for debugging I2C/SPI/UART/analog circuits.
- **Why FPGA (Not MCU)**: Uses the Artix-7 + **256K×16 single-cycle SRAM + 14-bit DAC + 12-bit ADC** simultaneously: captures `8-channel digital logic @ 50–100 MHz` + `12-bit analog` into external SRAM with hardware edge/pattern triggering *while* generating precision DDS arbitrary waveforms on the 14-bit DAC! *(KarMic Mixed-Signal + Anmaya dream project!)*
- **Anmaya Board Peripherals**: **100% ONBOARD — ZERO external parts needed!** `256K×16 SRAM`, `14-bit DAC`, `12-bit ADC`, `4×4 keypad` (waveform type/freq/trigger config), `16×2 LCD` (freq/trigger/decoded byte), `USB-UART` + `ESP32-C3` (live browser oscilloscope/waveform UI).
- **RTL Architecture & Bottleneck**: `DDS_AWG_Core (14b DAC)` + `HighSpeed_Trigger_Capture_FSM` + `SRAM_Burst_Controller` + `Hardware_UART_SPI_I2C_Decoder`. Expected bottleneck: **External SRAM bus bandwidth & MMCM clock domains**.
- **24h Demo Hook**: Loop a single jumper wire from the board's own 14-bit DAC to its 12-bit ADC (or PMOD I2C pin), dial sine/chirp/square on the keypad, and show live triggered analog+digital capture + decoded protocol bytes on a local offline browser dashboard.

#### `UHP-EM-02`: Hardware-Root-of-Trust Silicon PUF + Post-Quantum / AES-GCM Edge Telemetry Vault
- **Problem**: IoT/industrial edge devices store cryptographic keys in external flash, making them trivial to dump and clone.
- **Why FPGA (Not MCU)**: Extracts a unique, unclonable device fingerprint directly from **Ring-Oscillator Physical Unclonable Function (RO-PUF)** manufacturing silicon variations on the Artix-7 fabric itself (impossible on a standard MCU!), derives a key via hardware Fuzzy Extractor + **AES-128-GCM / ChaCha20** engine, and signs/encrypts every telemetry frame before handing it to ESP32-C3.
- **Anmaya Board Peripherals**: **100% ONBOARD!** `Artix-7 RO-PUF LUT arrays`, `LM35` + `12-bit ADC` (live signed telemetry source), `ESP32-C3` (transmits authenticated packets), `16×2 LCD` (PUF fingerprint hash + tamper status), `8 switches` (bit-flip tamper injection test).
- **RTL Architecture & Bottleneck**: `RO_PUF_Array (DONT_TOUCH constraints)` → `BCH/Majority_Fuzzy_Extractor` → `AES128_GCM_Core` → `Packet_Framer`. Expected bottleneck: **Logic Slices & Placement Constraints** (manual/Pblock symmetric RO placement — huge VLSI flex for KarMic & NMAMIT faculty!).
- **24h Demo Hook**: Power-cycle the board to prove the key is never stored in flash yet regenerates identically; flip a tamper switch to mutate 1 ciphertext bit and prove instant GCM tag rejection.

#### `UHP-EM-03`: Deterministic Hardware Modbus/Industrial PLC Co-Processor with Sub-Microsecond Safety Interlock
- **Problem**: Traditional PLC scan cycles (`5–20 ms`) are too slow for high-speed packaging, fault-arc shutoff, or deterministic industrial sequencing, while soft-PLCs suffer OS jitter.
- **Why FPGA (Not MCU)**: Executes ladder-logic / Boolean safety interlocks **truly concurrently in 1 clock cycle (10 ns @ 100 MHz)**, logs hardware-timestamped fault events into `microSD`/`SRAM` (black-box Sequence-of-Events recorder), and exposes live registers via `ESP32-C3` SCADA UI.
- **Anmaya Board Peripherals**: **100% ONBOARD!** `8 slide switches` + `16 push buttons` (field digital inputs), `Relay K1` + `DC/Stepper drivers` + `8 LEDs` (industrial actuators), `LM35` + `12-bit ADC` (analog process variables), `microSD` (SOE fault log), `ESP32-C3` (SCADA HMI), `16×2 LCD`.
- **RTL Architecture & Bottleneck**: `Input_Debouncer_Bank` → `SingleCycle_Ladder_Logic_Matrix` → `Hardware_SOE_Timestamp_Logger` → `Modbus_UART_Slave`. Expected bottleneck: **Logic Slices** (configurable rule LUTs + debounce/timestamp FIFOs).
- **24h Demo Hook**: Trigger two simultaneous fault inputs and show microsecond-ordered Sequence-of-Events capture on LCD/SCADA + instant deterministic Relay `K1` interlock without dropping a cycle.

---

### Domain 5: Healthcare

#### `UHP-HC-01`: Multi-Patient Real-Time Bio-Signal Acquisition Hub (Zero-Skew Synchronized ECG + PPG Pulse Transit Time for Cuffless BP)
- **Problem**: Estimating blood pressure cufflessly via **Pulse Transit Time (PTT)** requires measuring the exact millisecond delay between the heart's electrical R-peak (ECG) and the peripheral optical pulse arrival (PPG) — software polling jitter corrupts PTT accuracy completely.
- **Why FPGA (Not MCU)**: Samples ECG (`12-bit ADC`) and PPG (`I2C master in HDL` or 2nd ADC channel) against **one single cycle-accurate hardware clock**, runs parallel **50 Hz notch + band-pass FIR filters** in DSP48E1 slices, detects R-peak & PPG foot in hardware, and computes exact PTT + estimated systolic BP.
- **Anmaya Board Peripherals**: `12-bit ADC` (ECG front-end / DAC loopback), `PMOD I2C` (`MAX30102` PPG or 2nd channel), `14-bit DAC` (built-in synchronized ECG+PPG simulator for guaranteed demo!), `16×2 LCD` + `7-seg` (HR, SpO2, PTT in ms, Est. BP), `ESP32-C3` (central nurse-station monitor).
- **RTL Architecture & Bottleneck**: `Sync_ECG_PPG_Acquire` → `Dual_50Hz_Notch_Bandpass_FIR` → `PanTompkins_RPeak` + `PPG_Deriv_Foot` → `PTT_Cycle_Counter` → `BP_LUT`. Expected bottleneck: **DSP48E1 slices** (parallel biomedical FIR filters).
- **24h Demo Hook**: Show jitter-free PTT measurement in milliseconds on 7-seg (both live sensor and synthetic DAC loopback mode with adjustable simulated hypertension alarm).

#### `UHP-HC-02`: FPGA-Accelerated Low-Latency Closed-Loop Infusion & Smart Bedside Safety Monitor
- **Problem**: Gravity IV drips in crowded Indian government wards suffer fatal run-aways, occlusions, and air-in-line events; commercial infusion pumps cost ₹40k–₹1.2L per bed. *(Directly echoes Dr. Anil Kumar Bhat's published IV-fluid monitoring research!)*
- **Why FPGA (Not MCU)**: Deterministic optical drop-rate timing + hardware occlusion/air-bubble pulse-width detector + **closed-loop stepper-motor pinch-valve control** with an independent hardware fail-safe clamp relay that cannot hang in software.
- **Anmaya Board Peripherals**: `PMOD` (IR opto-interrupter drop sensor + switch/button drop simulator), **onboard 4-ch Stepper Driver** (peristaltic/pinch valve control), `Relay K1` (emergency line clamp), `LM35` (fluid warmer check), `4×4 keypad` (set target mL/hr), `16×2 LCD` + `7-seg` (live drops/min & remaining mL), `buzzer` + `ESP32-C3` nurse alert.
- **RTL Architecture & Bottleneck**: `Optical_Drop_Edge_Timer` → `FixedPoint_Flow_PID` → `Stepper_Control_FSM` + `AirBubble_Occlusion_Watchdog_FSM`. Expected bottleneck: **Logic Slices** (precision timers + redundant safety interlocks).
- **24h Demo Hook**: Set target drip rate on keypad, watch stepper motor self-adjust to hold exact rate, then block/flood the sensor to trigger immediate buzzer + Relay `K1` clamp + nurse-station alert.

#### `UHP-HC-03`: Real-Time Contactless Multi-Bed Fall, Tremor & Breathing Radar/Acoustic Monitor (Elder-Care Edge Node)
- **Problem**: Elderly patients living alone or in low-staff wards need 24/7 fall, seizure/Parkinsonian tremor (`4–6 Hz`), and apnea detection without privacy-invading cameras or uncomfortable wearables.
- **Why FPGA (Not MCU)**: Continuous multi-channel piezo-bed/Doppler-radar signal capture → parallel **hardware STFT/FFT spectral classifier** separating breathing (`0.2–0.5 Hz`), tremor (`4–6 Hz`), and sudden broadband impact spikes (fall) simultaneously across multiple beds.
- **Anmaya Board Peripherals**: `12-bit ADC` (piezo/radar analog channels + trimmer/DAC simulator), `256K×16 SRAM` (multi-bed spectral history), `16×2 LCD` (bed status: Normal/Apnea/Tremor/Fall), `7-seg` (respiration BPM), `buzzer` + `ESP32-C3` (instant caregiver alert).
- **RTL Architecture & Bottleneck**: `MultiBed_ADC_TDM` → `BandSplit_Decimator_FIR` → `Windowed_FFT_DSP` → `Event_Signature_FSM`. Expected bottleneck: **BRAM & DSP48E1** (multi-channel decimation + FFT).
- **24h Demo Hook**: Tap/vibrate piezo disc (or feed DAC synthetic breathing/tremor/fall signals) and watch instantaneous classification between normal breathing, 5 Hz tremor warning, and fall alarm.

---

### Domain 6: Student Innovation

#### `UHP-SI-01`: Real-Time Hardware Polyphonic FM Synthesizer, Guitar/Voice DSP Effects Pedal & Looper on Artix-7
- **Problem**: Affordable studio-grade multi-effects units and low-latency polyphonic synths rely on expensive proprietary DSP chips; laptop DAWs suffer `10–30 ms` audio buffer latency.
- **Why FPGA (Not MCU)**: **Sub-100 µs deterministic audio latency**! Synthesizes **8-voice polyphonic FM/DDS voices** in parallel DSP48E1 slices + real-time **SRAM-backed stereo delay/reverb/echo looper** + overdrive/biquad filter, all controlled live from the board's keypad & switches.
- **Anmaya Board Peripherals**: **100% ONBOARD!** `4×4 Keypad` (16-note musical keyboard!), `14-bit DAC + op-amp` (direct clean audio out to speaker/headphones!), `12-bit ADC` (live mic/guitar input), `256K×16 SRAM` (real-time audio delay/looper buffer!), `8 slide switches` (toggle Echo/Distortion/Chorus/Bitcrush/Loop), `8 LEDs` (live audio level VU meter), `16×2 LCD` (patch & FX state).
- **RTL Architecture & Bottleneck**: `8x_FM_DDS_Oscillators` + `ADSR_Envelope_Gen` → `Biquad_Filter_DSP` → `SRAM_Circular_Delay_Looper` → `14bit_DAC_Driver`. Expected bottleneck: **DSP48E1 slices** (polyphonic FM operators + biquad filters) & **SRAM throughput**.
- **24h Demo Hook**: Hand the board to a judge! Let them play chords on the 4×4 keypad or speak into the ADC, flip switches to engage real-time SRAM echo/reverb/distortion with zero audible lag, and show `14-bit` clean audio output on a speaker.

#### `UHP-SI-02`: Custom RV32I Soft-Core Processor with Pluggable Hardware Crypto/DSP Custom-Instruction Coprocessor
- **Problem**: Standard embedded MCUs bottleneck on specialized workloads (crypto, CRC, FFT, matrix ops) because every operation must execute sequentially over general ALU instructions.
- **Why FPGA (Not MCU)**: Build a clean **pipelined RV32I RISC-V soft-core** in Verilog running out of BRAM/SRAM, extended with **custom RISC-V ISA instructions (`CUSTOM-0` opcode)** wired directly into a hardware DSP/AES/CRC accelerator — demonstrating real computer-architecture speedup live on silicon!
- **Anmaya Board Peripherals**: **100% ONBOARD!** `BRAM` + `256K×16 SRAM` (instruction/data memory), `USB-UART` (interactive RISC-V shell / program loader), `7-seg` (live hardware cycle counter!), `16×2 LCD` (Software cycles vs Custom-Instruction cycles & speedup `Nx`), `8 LEDs` (pipeline/ISA status).
- **RTL Architecture & Bottleneck**: `5-Stage_RV32I_Pipeline` (IF/ID/EX/MEM/WB + hazard forwarding) + `Custom0_Accelerator_Unit` + `Cycle_Perf_Counters` + `UART_Bootloader`. Expected bottleneck: **Logic Slices & Critical Path Timing** (forwarding paths & ALU/coprocessor mux).
- **24h Demo Hook**: Run the exact same benchmark (e.g., AES-128 block or 64-pt FIR/dot-product) in pure RV32I software vs your custom hardware instruction and display live **cycle count drop (e.g., 4,200 cycles → 48 cycles = 87× speedup)** right on the 7-seg & LCD! *(Pure catnip for Anmaya + KarMic + NMAMIT VLSI professors!)*

#### `UHP-SI-03`: Hardware-Accelerated Steganography & Live Watermarking Engine for Tamper-Proof Camera/Document Verification
- **Problem**: Deepfakes and tampered evidence photos/audio are trivial to forge; software-side cryptographic signing can be bypassed before storage.
- **Why FPGA (Not MCU)**: Streams raw image/audio bytes directly through a **hardware LSB/DWT watermark embedder + SHA-256 / HMAC hardware core** at line rate into `microSD` / `SRAM`, proving authenticity at the moment of capture with zero CPU overhead.
- **Anmaya Board Peripherals**: **100% ONBOARD!** `microSD` (read/write raw & watermarked files), `256K×16 SRAM` (tile buffer), `USB-UART` + `ESP32-C3` (host upload/verification demo), `4×4 keypad` (secret key / operator PIN entry), `16×2 LCD` (`AUTHENTIC` vs `TAMPERED` + hash preview), `LEDs` + `buzzer`.
- **RTL Architecture & Bottleneck**: `UART/SD_Stream_RX` → `2D_Haar_DWT_Lift` + `SHA256_Core` → `Watermark_Embed_Verify_FSM` → `SD/UART_TX`. Expected bottleneck: **BRAM** (line buffers for DWT) + **Logic Slices** (SHA-256 rounds).
- **24h Demo Hook**: Send a test image over UART → FPGA embeds hardware watermark + cryptographic signature in milliseconds → modify **1 single pixel** on your laptop → send back → FPGA immediately flashes red LEDs, buzzes, and displays `TAMPER DETECTED` with exact block location!

---

## 6. Top 3 Strategic Recommendations (Highest Win Probability)

If your goal is to **win 1st Place** under this exact judging panel (**Anmaya + KarMic + NMAMIT VLSI/ECE + AIC Nitte**) inside a **24-hour sprint**:

1. **Best Overall All-Rounder (100% Onboard, Zero Sensor Risk, Insane Mixed-Signal Flex)**: **`UHP-EM-01` (Pocket Mixed-Signal Logic Analyzer + Protocol Decoder + AWG)** — uses SRAM + 14-bit DAC + 12-bit ADC + keypad + LCD + ESP32-C3 with **zero external hardware failures possible**, hits KarMic's mixed-signal heart and Anmaya's board showcase perfectly.
2. **Best High-Impact / AIC Nitte + Edge-AI Winner**: **`UHP-AI-01` (Sub-Millisecond Quantized 1D-CNN ECG Arrhythmia Accelerator with DAC→ADC Loopback)** — massive social/healthcare impact (AIC Nitte), true DSP48E1 + BRAM systolic architecture (Anmaya/KarMic), measurable 50–100× speedup vs MCU, and 100% deterministic live analog demo using the board's own DAC→ADC loopback.
3. **Best Pure VLSI / Computer-Architecture Flex (or Official Statement Pick)**: **`UHP-SI-02` (RV32I Soft-Core + Custom-Instruction Hardware Accelerator)** for pure digital/VLSI judges — OR if you prefer picking directly from the **official 17 statements** (safer for Phase 1 abstract shortlisting if judges favor official IDs), **`PSO_05` (Underwater Acoustic Modem — DDS FSK + DSP Goertzel Demodulator)** or **`PSO_09` (Edge Fish-Species/Disease Accelerator)** or **`PSI_01` (3-Bus Parallel Pressure Acquisition)** give the cleanest, most undeniable FPGA advantage.
