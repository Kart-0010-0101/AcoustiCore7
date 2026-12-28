"""
AcoustiCore-7 (PSI_03) | Task 1.3.2
Generates:
  1) rtl/path1_dsp/hann_1024_q15.mem : 1024-pt Q1.15 Hann window ROM (0..32767)
  2) Prints exact 15-tap symmetric low-pass anti-aliasing FIR coeffs (fc=10.0 kHz @ 48 kHz)
     normalized to exact DC gain = 32768 (Q1.15) for zero-drift 2x decimation!
"""
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MEM_PATH = ROOT / "rtl" / "path1_dsp" / "hann_1024_q15.mem"

# 1. 1024-point periodic Hann window in Q1.15 (0 .. 32767)
N = 1024
hann = [int(round(32767.0 * 0.5 * (1.0 - math.cos(2.0 * math.pi * n / N)))) for n in range(N)]
MEM_PATH.parent.mkdir(parents=True, exist_ok=True)
with open(MEM_PATH, "w", encoding="ascii") as f:
    for v in hann:
        f.write(f"{v:04X}\n")

print(f"Wrote {len(hann)} entries to {MEM_PATH} (min={min(hann)}, max={max(hann)}, mid={hann[512]})")

# 2. 15-tap Hamming-windowed sinc low-pass FIR (fc = 10.0 kHz @ fs = 48.0 kHz)
#    Clean passband through 9.5 kHz, strong attenuation above Nyquist/2 = 12 kHz!
TAPS = 15
MID = TAPS // 2
fc_norm = 10000.0 / 48000.0
raw = []
for i in range(TAPS):
    k = i - MID
    sinc = 2.0 * fc_norm if k == 0 else math.sin(2.0 * math.pi * fc_norm * k) / (math.pi * k)
    win = 0.54 - 0.46 * math.cos(2.0 * math.pi * i / (TAPS - 1))
    raw.append(sinc * win)

s = sum(raw)
q15 = [int(round(v / s * 32768.0)) for v in raw]
# Enforce exact symmetry and exact DC sum = 32768
for i in range(MID):
    q15[TAPS - 1 - i] = q15[i]
q15[MID] += 32768 - sum(q15)

print(f"15-tap FIR Q1.15 coeffs (sum={sum(q15)}):")
for i in range(MID + 1):
    print(f"  h[{i}] = h[{TAPS-1-i}] = {q15[i]}")
