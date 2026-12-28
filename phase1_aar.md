# Phase 1 After-Action Review (AAR): Team Zero (PSI_03)

## 1. What We Planned
- Select the strongest problem statement from 17 options for the Anmaya Artix-7 (XC7A35T) board.
- Submit a 5-page Phase 1 abstract PDF (`zero_PSI_03.pdf`) in ASD-STE100 format before the deadline.
- Match the official dark template palette, include academic citations, and add a clear RTL architecture diagram.

## 2. What Actually Happened
- **Result:** Team Zero qualified for **Round 2 (Top 24 teams)** with `PSI_03: Multi-Microphone Engine Acoustic Diagnostic System` under the `Automotive` track.
- **Delivered:** 5-page PDF (738.5 KB), 458 words in Section 4, zero template placeholders, zero em dashes, 8 references and declared IP (`[1]` to `[8]`), and a vector-rendered IEEE/VLSI RTL block diagram.

## 3. What Went Well
- **Problem selection:** `PSI_03` showcased genuine FPGA parallelism (lockstep 4-ch I2S, streaming FFT, TDOA correlation, SRAM ring buffer) that microcontrollers cannot match.
- **Differentiation:** Adding 3-layer noise rejection, one-button `LEARN HEALTHY`, TDOA direction LEDs, 2-second SRAM black-box, DAC-to-ADC fallback, and optional ESP32-C3 WebSocket set the architecture apart.
- **Vector diagram switch:** Replacing the AI-generated raster diagram with a headless-Chrome vector SVG eliminated text artifacts and matched the exact `#181528` page background.
- **Automated pre-submission checks:** Programmatic verification caught page counts, placeholder leaks, missing citations, and em dashes before upload.

## 4. What Went Wrong and How We Fixed It
- **Table cell color mismatch:** Early builds read light `#EEF2FA` cell shading from the DOCX XML instead of matching the dark `#050912` / `#181528` palette, and a column loop overwrote the merged `Email ID` cell. Fixed by sampling exact pixel hex codes and addressing label cells explicitly.
- **Heading bullet clutter and full-bold features:** Early versions added bullets to sub-headings and bolded entire feature lines. Fixed with explicit sub-heading flags and colon-split bold runs.
- **Subpar early diagrams:** Matplotlib and AI raster diagrams looked rough. Fixed by switching to precision SVG rendered at high DPI.

## 5. Lessons Applied Immediately to Round 2
- Inspect the real template visuals and pixel hex codes (`#E6DFEB` light lavender, `Calibri`, 20x11.25 in) before generating any slide content.
- Keep slides hyper-visual with embedded auto-playing animations instead of dense text walls, while keeping all labels at or above 16 pt.
- Run automated word-count and visual checks on every slide and script so the video stays safely inside the strict 5 to 7 minute window.
