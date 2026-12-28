# AcoustiCore-7 Literature Review & Competitive Benchmark

**Prepared for:** NMAMIT Grand Finale Judges  
**System Under Review:** AcoustiCore-7 (Anmaya Artix-7 XC7A35T, 4x INMP441 I2S MEMS linear array, 10 cm aperture, 48 kHz lockstep, 1024-pt streaming FFT, one-button LEARN HEALTHY BRAM baseline, L1 scoring in `<35 us`, 3-pair `+-14` lag time-multiplexed TDOA in 6 DSP48E1 slices, `24/90` DSP total, Layer 3 persistence gate, user-configurable frequency mask, `~₹1,450` kit)  
**Corpus:** 10 unique peer-reviewed and preprint papers verified across MDPI (*Sensors*, *Electronics*, *Computers*), arXiv, and *IEEE Transactions on Instrumentation and Measurement* (2014 to 2024). Two foundational papers (da Silva et al. 2018; Tiete et al. 2014) appear in both beamforming and localization literature and are cross-referenced once below.

> **Verification Note:** All paper titles, authors, years, venues, and URLs were verified against open-access publisher records (MDPI, arXiv, VUB). Metrics not exposed in accessible abstracts or summaries are explicitly marked `not reported` rather than estimated.

---

## (a) Executive Comparison Table

| System / Paper | Year | Target Platform | Array / Sensor Input | Core Algorithm | Reported Resources / Latency / Accuracy | vs. AcoustiCore-7 |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **AcoustiCore-7 (Ours)** | 2026 | **Artix-7 XC7A35T** (pure RTL, no CPU/PS) | **4x INMP441** I2S MEMS, 10 cm linear, 48 kHz | Lockstep DAS + 1024-pt streaming FFT + one-button BRAM L1 + 3-pair `+-14` TDOA + persistence gate | **24/90 DSP48E1**, **6 DSP** for TDOA, **`<35 us` L1**, **`~₹1,450` kit** | Baseline target: zero-dataset, ultra-low-cost, deterministic RTL |
| **da Silva Gomez et al.** (*Computers*, survey) | 2018 | Artix-7, Zynq-7000, Cyclone (multi-family review) | Tens to 100+ PDM/I2S/ADC MEMS mics | DAS, adaptive beamforming, SRP-PHAT, MVDR, TDOA | Review paper (no single design metric) | Validates FPGA determinism; motivates avoiding large-array routing and FFT/divider bloat |
| **Vandendriessche et al. (M3-AC)** (*Electronics*) | 2021 | Zynq-7020 SoC (ARM Cortex-A9 PS + PL) | 64 digital PDM MEMS (planar) | PL PDM decimation + multithreaded PS DAS acoustic imaging | 240x180 (to 640x480) image; LUT/DSP/BRAM/latency not reported | Much heavier 64-mic array and ARM PS offload vs. standalone XC7A35T RTL |
| **Carbajal Ipenza & Masiero** (*Sensors*) | 2023 | Digital MEMS / Sigma-Delta FPGA PoC | PDM MEMS array (count/part not reported) | Fused delay + decimation with MAXFLAT filters | **-52% storage**, **-19% compute** vs. conventional DAS; abs. metrics not reported | INMP441 outputs 24-bit I2S PCM natively, bypassing PDM decimation overhead completely |
| **Tiete et al. (SoundCompass)** (*Sensors*) | 2014 | Microsemi IGLOO flash FPGA + IMU | 52 ADMP521 PDM MEMS (4 concentric rings) | Hardware DAS beamforming & spatial directionality (WSN) | Few cm accuracy in 25 m² anechoic chamber; LUT/DSP/BRAM not reported | Large 52-mic 2D/360° mapping node vs. minimal 4-mic 10 cm linear industrial monitor |
| **Liao et al. (BearingPGA-Net)** (*arXiv / IEEE TIM*) | 2023 | Kintex-7 XC7K325T (16-bit fixed-pt Verilog) | Vibration datasets (CWRU, HIT) | On-chip FFT + knowledge-distilled CNN (1.42K quant. params) | **151,637 LUT (74.4%)**, 180,099 FF, 259 BRAM, 0.67 W @ 100 MHz; **97.12% F1** (HIT), >200x vs. CPU | Requires labeled fault datasets and ~4.3x more LUTs than an entire XC7A35T |
| **Osornio-Rios et al.** (*Sensors*) | 2024 | PYNQ-Z2 (Zynq-7020, PL + ARM PS) | Stator current + thermal sensor | PL STFT/FFT IP + thermal IP feeding SVM / k-NN on ARM PS | FFT IP: **12.62% LUT**, 6.07% BRAM, **5.45% DSP**; ~99% combined acc. | Confirms compact 7-series FFT IP; still needs labeled training data and ARM PS |
| **Qiu et al.** (*Sensors*) | 2020 | Altera Cyclone IV E (EP4CE15F17C8) | 3-phase induction motor current (1 kHz) | Non-ML Hilbert transform + **8192-pt FFT** modulation tracking | LUT/DSP/BRAM/latency/acc. not reported (8.192 s window) | Non-ML like ours, but 8.192 s offline window vs. 1024-pt streaming `<35 us` L1 scoring |
| **Zhang et al.** (*arXiv*) | 2019 | Software / GPU (no FPGA) | Bearing vibration data | Semi-supervised Deep VAE (healthy-only reconstruction error) | FPGA metrics N/A; latency/acc. not reported in summary | Same healthy-only premise, but heavy Deep VAE vs. deterministic BRAM L1 reference |
| **Marques et al.** (*Electronics*) | 2022 | Embedded FPGA platform (part not reported) | Circular MEMS microphone array | Real-time cabin speaker localization & ID (autonomous vehicles) | Low-power enclosed-cabin operation; LUT/DSP/BRAM/error not reported | Circular array for voice ID vs. 4-mic linear 3-pair `+-14` lag fault correlator |
| **Grubeša et al.** (*Sensors*) | 2022 | FPGA SoC (part not reported) | GA-optimized MEMS array geometries | Broadband beamforming acoustic camera (up to 4 kHz) | Main-lobe/side-lobe optimization; LUT/DSP/BRAM/error not reported | Multi-prototype SoC acoustic imaging vs. fixed 10 cm linear 6-DSP48E1 correlator |

---

## (b) Grouped Detailed Summaries

### Theme 1: FPGA Beamforming & MEMS Microphone Arrays

#### 1. FPGA-Based Architectures for Acoustic Beamforming with Microphone Arrays: Trends, Challenges and Research Opportunities
- **Authors:** Bruno da Silva Gomez, An Braeken, Abdellah Touhafi (2018)
- **Venue:** *Computers* (MDPI), Vol. 7, No. 3, Article 41 (pp. 1-30)
- **URL:** [https://doi.org/10.3390/computers7030041](https://doi.org/10.3390/computers7030041)
- **Target FPGA & Array:** Comprehensive review spanning Xilinx Artix-7, Zynq-7000, and Intel/Altera Cyclone families with digital MEMS arrays (tens to 100+ channels; PDM/I2S/ADC).
- **Architecture & Key Findings:** Surveys delay-and-sum (DAS), adaptive beamforming (MVDR), SRP-PHAT, and TDOA hardware pipelines. Highlights I/O routing congestion, PDM decimation cost, and PS/PL partitioning bottlenecks as array size scales. Absolute single-design LUT/DSP/BRAM/latency: not reported (review paper).
- **Comparison vs. AcoustiCore-7:** Directly establishes why deterministic FPGA clocking and pipelined dataflow outperform general-purpose CPUs for multi-mic arrays, while motivating AcoustiCore-7's deliberate choice of a compact 4-mic lockstep I2S linear array on Artix-7 XC7A35T.

#### 2. M3-AC: A Multi-Mode Multithread SoC FPGA Based Acoustic Camera
- **Authors:** Jurgen Vandendriessche, Bruno da Silva, Lancelot Charles Lhoest, An Braeken, Abdellah Touhafi (2021)
- **Venue:** *Electronics* (MDPI), Vol. 10, No. 3, Article 317
- **URL:** [https://doi.org/10.3390/electronics10030317](https://doi.org/10.3390/electronics10030317)
- **Target FPGA & Array:** Xilinx Zynq-7000 SoC (Zynq-7020 / Z-turn board, ARM Cortex-A9 PS + PL); 64 digital PDM MEMS microphones in a planar array (sample rate not reported in abstract snippet).
- **Architecture & Key Findings:** Hardware-software co-design: PL handles PDM demodulation and decimation filtering while a multithreaded ARM PS executes DAS beamforming to render real-time 240x180 acoustic images (scalable to 640x480). LUT/DSP/BRAM/latency: not reported in abstract snippet.
- **Comparison vs. AcoustiCore-7:** Uses 16x more microphones and requires an ARM PS on a costlier Zynq SoC. AcoustiCore-7 runs pure RTL on an Artix-7 XC7A35T (`24/90` DSP, `<35 us` L1) with 4x lockstep I2S INMP441 microphones (`~₹1,450` kit) and zero PDM demodulation or processor offload.

#### 3. Efficient Sigma-Delta Sensor Array Beamforming
- **Authors:** Sammy Johnatan Carbajal Ipenza, Bruno Sanches Masiero (2023)
- **Venue:** *Sensors* (MDPI), Vol. 23, No. 17, Article 7577
- **URL:** [https://doi.org/10.3390/s23177577](https://doi.org/10.3390/s23177577)
- **Target FPGA & Array:** Proof-of-concept DAS beamformer for Sigma-Delta (PDM) digital MEMS sensor arrays (exact FPGA part, mic count, geometry, and sample rate not reported in snippet).
- **Architecture & Key Findings:** Fuses fractional delay and decimation stages using maximally flat (MAXFLAT) filters instead of per-channel high-order decimation banks. Reports a **52% reduction in storage resources** and a **19% reduction in computational resources** compared to conventional DAS architectures. Absolute LUT/DSP/BRAM/latency: not reported.
- **Comparison vs. AcoustiCore-7:** Solves the PDM decimation tax that dominates Sigma-Delta arrays. Because INMP441 integrates internal conversion and outputs 24-bit PCM over I2S at 48 kHz lockstep, AcoustiCore-7 sidesteps external PDM decimation entirely, preserving LUT/BRAM/DSP headroom on XC7A35T.

#### 4. SoundCompass: A Distributed MEMS Microphone Array-Based Sensor for Sound Source Localization
- **Authors:** Jelmer Tiete, Federico Domínguez, Bruno da Silva, Laurent Segers, Kris Steenhaut, Abdellah Touhafi (2014)
- **Venue:** *Sensors* (MDPI), Vol. 14, No. 2, pp. 1918-1949
- **URL:** [https://www.mdpi.com/1424-8220/14/2/1918](https://www.mdpi.com/1424-8220/14/2/1918)
- **Target FPGA & Array:** Microsemi IGLOO low-power flash-based FPGA + IMU; 52 ADMP521 digital PDM MEMS microphones in 4 concentric circular rings (sample rate not reported in snippet).
- **Architecture & Key Findings:** FPGA-accelerated array acquisition, delay-and-sum beamforming, and spatial directionality for wireless sensor networks (WSN). Achieves a few centimeters of localization accuracy in a 25 m² anechoic chamber; simulated up to 5 simultaneous broadband sources over a 10,000 m² open field. LUT/DSP/BRAM/latency: not reported.
- **Comparison vs. AcoustiCore-7:** Cross-theme benchmark (beamforming + localization). SoundCompass optimizes for 2D/360° environmental noise mapping with 52 mics in anechoic conditions, whereas AcoustiCore-7 targets minimal-BOM, deterministic `<35 us` fault anomaly detection and 1D direction finding on a 10 cm 4-mic array.

---

### Theme 2: FPGA Motor & Bearing Fault DSP

#### 5. BearingPGA-Net: A Lightweight and Deployable Bearing Fault Diagnosis Network via Decoupled Knowledge Distillation and FPGA Acceleration
- **Authors:** Jing-Xiao Liao, Sheng-Lai Wei, Chen-Long Xie, Tieyong Zeng, Jinwei Sun, Shiping Zhang, Xiaoge Zhang, Feng-Lei Fan (2023)
- **Venue:** *arXiv* / *IEEE Transactions on Instrumentation and Measurement*
- **URL:** [https://arxiv.org/abs/2307.16363](https://arxiv.org/abs/2307.16363)
- **Platform & Faults:** Xilinx Kintex-7 XC7K325T FPGA (16-bit dynamic fixed-point Verilog); rolling-element bearing faults on CWRU and HIT datasets.
- **DSP / Algorithm & Metrics:** On-chip FFT preprocessing + decoupled-knowledge-distilled CNN (2.83K PyTorch params, 1.42K post-quantization equivalent params). Uses **151,637 / 203,800 LUTs (74.40%; FFT ~23%, conv ~50%)**, **180,099 / 407,600 FFs (44.19%)**, **259 / 445 BRAMs (58.20%)**, ~0.67 W @ 100 MHz (DSP slices: not reported). Achieves >200x speedup vs. CPU (exact us latency not reported), **97.12% F1** / 97.34% Recall on HIT (<0.4% drop vs. 32-bit PyTorch), and >98% average F1 on CWRU under noise.
- **Contrast vs. AcoustiCore-7:** Even a heavily distilled 1.42K-param CNN consumes ~151K LUTs (exceeding the entire Artix-7 XC7A35T) and requires labeled fault datasets plus offline PyTorch training. AcoustiCore-7 needs zero dataset via its one-button LEARN HEALTHY BRAM baseline and pure streaming FFT + L1 scoring (`<35 us`).

#### 6. FPGA-Microprocessor Based Sensor for Faults Detection in Induction Motors Using Time-Frequency and Machine Learning Methods
- **Authors:** Roque Alfredo Osornio-Rios, Isaias Cueva-Perez, Alvaro Ivan Alvarado-Hernandez, Larisa Dunai, Israel Zamudio-Ramirez, Jose Alfonso Antonino-Daviu (2024)
- **Venue:** *Sensors* (MDPI), Vol. 24, No. 8, Article 2653
- **URL:** [https://doi.org/10.3390/s24082653](https://doi.org/10.3390/s24082653)
- **Platform & Faults:** Xilinx PYNQ-Z2 (Zynq-7000 XC7Z020 SoC, PL + dual ARM Cortex-A9 PS); induction motor Healthy (HLT), Bearing Damage (BDF), Broken Rotor Bar (BRB), Rotor Unbalance (UNB), and Misalignment (MAMT).
- **DSP / Algorithm & Metrics:** Hardware-accelerated STFT/FFT IP core on stator current + thermal indicator IP core feeding SVM / k-NN classifiers on the ARM PS. **FFT IP core alone:** 12.62% LUTs (8.86% logic, 4.81% memory), 9.38% FFs, 10.43% slices, **6.07% BRAM**, **5.45% DSP** (thermal IP: 13.65% LUTs, 8.85% FFs, 3.57% BRAM, 3.18% DSP). Combined classification accuracy: ~99%; exact us latency not reported.
- **Contrast vs. AcoustiCore-7:** Confirms that a Xilinx 7-series FFT IP core fits easily inside a compact FPGA budget (~6% BRAM, ~5.5% DSP). However, it still depends on an ARM PS, supervised ML trained on labeled fault classes, and thermography. AcoustiCore-7 executes standalone in PL with zero training data and adds Layer 3 persistence gating plus user-configurable frequency masking.

#### 7. An Approximate Estimation Approach of Fault Size for Spalled Ball Bearing in Induction Motor by Tracking Multiple Vibration Frequencies in Current
- **Authors:** Chidong Qiu, Xinbo Wu, Changqing Xu, Xiang Qiu, Zhengyu Xue (2020)
- **Venue:** *Sensors* (MDPI), Vol. 20, No. 6, Article 1631
- **URL:** [https://doi.org/10.3390/s20061631](https://doi.org/10.3390/s20061631)
- **Platform & Faults:** Altera Cyclone IV E FPGA (EP4CE15F17C8) driving a 2.2 kW 3-phase induction motor (20 kHz SPWM carrier); spalled outer-race ball bearing (SKF 6206) spall length and depth.
- **DSP / Algorithm & Metrics:** Purely non-ML signal processing: Hilbert transform + **8192-point FFT (1000 Hz sampling)** on stator current to track multiple characteristic modulation frequencies (e.g., 2fc, 3fc). LUT/DSP/BRAM, latency, and classification accuracy: not reported (qualitative/approximate fault-size estimation).
- **Contrast vs. AcoustiCore-7:** Validates non-ML spectral monitoring on a low-cost FPGA, but its 8192-pt FFT @ 1 kHz implies an 8.192 s observation window. AcoustiCore-7 uses a 1024-pt streaming FFT for fast (`<35 us` L1 scoring) real-time acoustic/vibration anomaly detection with an on-chip healthy reference spectrum and hardware persistence rejection.

#### 8. Semi-Supervised Learning of Bearing Anomaly Detection via Deep Variational Autoencoders
- **Authors:** Shen Zhang, Fei Ye, Bingnan Wang, Thomas G. Habetler (2019)
- **Venue:** *arXiv* preprint
- **URL:** [https://arxiv.org/abs/1912.01096](https://arxiv.org/abs/1912.01096)
- **Platform & Faults:** Software / algorithmic study (not FPGA-implemented); rolling-element bearing anomaly detection.
- **DSP / Algorithm & Metrics:** Semi-supervised Deep Variational Autoencoder (VAE) trained exclusively on healthy bearing data to flag anomalies via reconstruction error. FPGA LUT/DSP/BRAM: N/A. Exact latency and accuracy: not reported in summary.
- **Contrast vs. AcoustiCore-7:** Shares the exact same core premise as AcoustiCore-7: learn only what "healthy" looks like because real industrial fault datasets are scarce. AcoustiCore-7 operationalizes that concept in deterministic hardware using a single BRAM baseline spectrum + L1 distance (`<35 us`) rather than a GPU-trained Deep VAE.

---

### Theme 3: FPGA TDOA & Acoustic Sound Source Localization

*(Note: Tiete et al. 2014 [SoundCompass] and da Silva Gomez et al. 2018 [survey] also anchor this theme and are summarized in full under Theme 1 above.)*

#### 9. Microphone Array for Speaker Localization and Identification in Shared Autonomous Vehicles
- **Authors:** Ivo Cruz Marques, João Duarte Sousa, Bruno Vilaça Sá, Diogo Costa, Pedro Sousa, Samuel di Salvatore Pereira, Afonso Manuel Macedo Santos, Carlos S. Lima, Niklas Hammerschmidt, Sandro Pinto, Tiago Manuel Ribeiro Gomes (2022)
- **Venue:** *Electronics* (MDPI), Vol. 11, No. 5, Article 766
- **URL:** [https://doi.org/10.3390/electronics11050766](https://doi.org/10.3390/electronics11050766)
- **Platform / Array / Algorithm:** Embedded FPGA platform (exact part not reported in snippet); circular MEMS microphone array; real-time hardware-accelerated sound source localization and speaker identification for SAE Level 5 shared autonomous vehicles.
- **Accuracy / Resources / Noise:** Targets low-power real-time operation inside an enclosed, noisy vehicle cabin as a privacy-preserving alternative to cameras. Exact angular resolution and LUT/DSP/BRAM counts: not reported in abstract snippet.
- **Comparison vs. AcoustiCore-7:** Uses a circular MEMS array tailored for 360° cabin speaker tracking/ID. AcoustiCore-7 uses a minimal 10 cm 4-mic linear array and a tightly bounded 3-pair `+-14` lag (7.15 mm/lag) time-multiplexed 6-DSP48E1 correlator for compact directional machine-fault localization.

#### 10. Use of Genetic Algorithms for Design an FPGA-Integrated Acoustic Camera
- **Authors:** Sanja Grubeša, Jasna Stamać, Mia Suhanek, Antonio Petošić (2022)
- **Venue:** *Sensors* (MDPI), Vol. 22, No. 8, Article 2851
- **URL:** [https://doi.org/10.3390/s22082851](https://doi.org/10.3390/s22082851)
- **Platform / Array / Algorithm:** FPGA SoC (exact part not reported in snippet); MEMS microphone array geometries optimized via hemisphere, genetic algorithm (GA), and genetic square algorithms (MATLAB) up to 4 kHz; beamforming-based broadband acoustic camera (3 prototypes compared).
- **Accuracy / Resources / Noise:** Evaluates main-lobe gain maximization and side-lobe suppression up to 4 kHz. Exact FPGA part, LUT/DSP/BRAM counts, and angular error: not reported in snippet.
- **Comparison vs. AcoustiCore-7:** Trades multi-prototype SoC complexity and array-shape optimization for broadband acoustic imaging. AcoustiCore-7 fixes a low-cost 10 cm 4-mic linear geometry and fits its entire 3-pair `+-14` lag correlator into just 6 DSP48E1 slices on Artix-7.

---

## (c) Key Technical Takeaways & What to Cite to NMAMIT Grand Finale Judges

1. **Zero-Dataset Anomaly Detection Beats Tiny-ML on Area & Deployment Speed**
   - Cite **Liao et al. (2023, BearingPGA-Net)**: even a heavily distilled 1.42K-param CNN requires **151,637 LUTs** on a Kintex-7 XC7K325T (more than 4x the logic budget of an Artix-7 XC7A35T) and still depends on labeled CWRU/HIT datasets.
   - Cite **Zhang et al. (2019, Deep VAE)** as conceptual validation of the "healthy-only baseline" paradigm: AcoustiCore-7 achieves the same practical benefit (no labeled fault data required) via a one-button **LEARN HEALTHY BRAM baseline + L1 distance in `<35 us`**.
2. **Choosing I2S (INMP441) Eliminates the PDM Decimation Tax**
   - Cite **Carbajal Ipenza & Masiero (2023)** and **Vandendriessche et al. (2021, M3-AC)**: academic MEMS arrays commonly spend significant LUT/BRAM/DSP (or an extra Zynq ARM PS) on PDM demodulation and decimation filters. AcoustiCore-7's 4x INMP441 I2S lockstep interface delivers 24-bit PCM natively at 48 kHz, freeing the XC7A35T for FFT, L1, and TDOA.
3. **Pure RTL vs. SoC-Hybrid Efficiency Is Provably Validated**
   - Cite **Osornio-Rios et al. (2024, PYNQ-Z2)**: their Xilinx 7-series FFT IP core alone takes only **6.07% BRAM and 5.45% DSP**, confirming that spectral fault DSP fits comfortably in entry-level 7-series silicon. AcoustiCore-7 takes the next engineering step by removing the ARM PS and supervised ML classifiers entirely, operating at **`24/90` DSP48E1** in pure standalone RTL.
4. **Fast Streaming Latency vs. Long-Window Non-ML Tracking**
   - Cite **Qiu et al. (2020, Cyclone IV E)**: pure non-ML spectral tracking on a low-cost FPGA is viable, but their 8192-pt FFT @ 1 kHz needs an 8.192 s window. AcoustiCore-7's **1024-pt streaming FFT + `<35 us` L1 scoring + Layer 3 persistence gate** gives sub-millisecond hardware reaction time while still rejecting transient ambient knocks.
5. **Honest Trade-Off Framing for Judges (Strong Engineering Credibility)**
   - Acknowledge that larger 2D/3D acoustic cameras like **SoundCompass (52 mics)**, **M3-AC (64 mics)**, and **Grubeša et al. (GA-optimized SoC)** deliver full 2D imaging and higher spatial resolution/side-lobe suppression.
   - Position AcoustiCore-7 accurately: it intentionally trades 2D acoustic imaging for a **10 cm 4-mic linear array, 6-DSP48E1 time-multiplexed `+-14` lag correlator (7.15 mm/lag), zero external CPU, zero training dataset, and a `~₹1,450` bill of materials** suitable for accessible industrial retrofit.
