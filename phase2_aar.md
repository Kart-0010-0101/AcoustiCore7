# Phase 2 & Live Q&A After-Action Review (AAR): Team Zero (PSI_03)

## 1. Objective
- Deliver the Round 2 presentation deck (`Zero_PSI_03.pptx`, strictly 5 slides on the official template) and the 5-to-7 minute pitch video (`Zero_PSI_03.mp4`, under 250 MB, all 4 members visible and introducing themselves) before December 5, 2026, 5:00 PM IST.
- Defend the architecture, DSP math, resource budget, and Rulebook compliance in the December 6 live judge Q&A session.

## 2. Outcome
- **Round 2 Submission (Dec 5):** Submitted on time with zero compliance issues:
  - `Zero_PSI_03.pptx` (`5.05 MB`, strictly 5 slides, untouched official chrome, 8 embedded auto-playing animations including the 3-zone TDOA radar, RTL packet flow, and tactile One-Button LEARN HEALTHY BRAM sweep).
  - `Zero_PSI_03.mp4` (`89.88 MB`, `6m 01.87s`, `1920x1080 @ 30 fps BT.709`, `-13.6 LUFS`, `2.3 LU` LRA, all 4 founders visible with genuine speech only, zero voice cloning or AI lip-sync).
- **Live Judge Q&A (Dec 6):** Strong positive reception. The judging panel explicitly noted that Team Zero was **prepared better than they expected**.
- **Questions Probed by Judges:**
  1. Exact hardware latency (`< 35 us` DSP compute vs `21.3 ms` hop / `~170 ms` Layer 3 persistence) and how it was calculated.
  2. Handling **multi-motor / multi-engine systems** (time-multiplexed beam steering, per-motor 1 KB BRAM baselines, TDOA fault isolation).
  3. **Where the spectrum is analyzed** (strictly 100% inside the Artix-7 FPGA fabric, never on ESP32 or a PC).
- **Key Judge Upgrade Suggestion:** Add an **interactive spectrum analyzer on the local WebSocket server** so the user can configure directly which frequency bands to keep or mask out (implemented via a 2-bit per-bin BRAM weight vector `w_k` inside `Baseline_Scorer`, zero extra DSP/BRAM, preserving 100% standalone FPGA operation).

## 3. What Worked Well
- **Native animated slides and video choreography:** Direct 1080p compositing with Cubic Bezier camera splines, sentence-locked zooms, decoupled unison hand-sign/audio sync, guided-filter studio relight + S-curve, Priya-matched STFT voice isolation, and 62 `earshot` SFX cues gave the pitch broadcast-grade clarity.
- **First-principles Q&A prep:** Building the 12-page visual theory handbook (`round2_qna_and_theory.pdf`) and 1-page handwritten formula reference sheet (`handwritten_formula_sheet.pdf`) allowed immediate, calculator-accurate answers on latency, SRAM math, DSP counts, and multi-motor scaling.
- **Fast surgical iteration:** Slide-aligned 4-way parallel rendering let us add the Slide 3 LEARN push-button animation and upgrade audio isolation/SFX in minutes instead of full re-renders.

## 4. Actions Carried Directly Into the 24-Hour Finale Plan
- **Incorporate judge feedback cleanly:** Add bidirectional UART (`ESP32-C3 -> Artix-7`) carrying a 128-byte `512 x 2-bit` user-configurable frequency mask (`0x, 1x, 2x, 4x` shifts) into `Baseline_Scorer`, plus an optional multi-motor beam-angle selector on the WebSocket spectrum analyzer.
- **Lock Anmaya board documentation early:** Request offline Anmaya Artix-7 manual, schematic, and master `.xdc` pinout as soon as finalist access opens (per our Q&A logistics check).
- **Strict Rulebook §7.3 discipline:** Zero pre-written HDL before the 24-hour clock starts; complete all physical hardware kit assembly (`₹1,220` external BOM), offline Vivado/ESP-IDF laptop setup, and architecture/interface sign-off beforehand.
