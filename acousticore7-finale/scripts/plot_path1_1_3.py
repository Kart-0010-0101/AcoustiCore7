"""
AcoustiCore-7 (PSI_03) | Task 1.3 Visual Verification Plotter
Reads real Vivado xsim CSV outputs from Path 1 (Beamformer -> 2x Decim/Hann ->
PG109 1024-pt Radix-4 FFT -> Alpha-Max+Beta-Min Magnitude) and renders 3 crisp
high-DPI figures into verification/phase1_bringup/1.3_path1_fft_chain/waveforms/.
"""
import csv
import math
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "verification" / "phase1_bringup" / "1.3_path1_fft_chain"
RAW  = BASE / "raw_traces"
OUT  = BASE / "waveforms"
OUT.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({
    "figure.facecolor": "#0f172a",
    "axes.facecolor": "#111827",
    "axes.edgecolor": "#334155",
    "axes.labelcolor": "#e2e8f0",
    "xtick.color": "#94a3b8",
    "ytick.color": "#94a3b8",
    "text.color": "#f8fafc",
    "grid.color": "#1e293b",
    "font.size": 10,
})

def load_csv(name):
    rows = []
    with open(RAW / name, newline="", encoding="ascii") as f:
        for r in csv.DictReader(f):
            rows.append({k: float(v) for k, v in r.items()})
    return rows

# 1. 1,000 Hz Pure Sine Verification (Linear + dB scale)
d0 = load_csv("path1_frame0_1khz.csv")
freq0 = [r["freq_hz"] / 1000.0 for r in d0]
mag0  = [r["mag"] for r in d0]
pk0   = max(mag0)
pk_i0 = mag0.index(pk0)
db0   = [20.0 * math.log10(max(m, 0.5) / max(pk0, 1.0)) for m in mag0]

fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(11, 6.2), sharex=True)
ax1.plot(freq0, mag0, color="#10b981", lw=1.6)
ax1.fill_between(freq0, 0, mag0, color="#10b981", alpha=0.18)
ax1.annotate(f"Peak: bin {pk_i0} ({freq0[pk_i0]*1000:.1f} Hz)\nMag = {int(pk0)}",
             xy=(freq0[pk_i0], pk0), xytext=(freq0[pk_i0] + 1.2, pk0 * 0.82),
             arrowprops=dict(arrowstyle="->", color="#facc15", lw=1.4),
             color="#facc15", fontweight="bold")
ax1.set_ylabel("Linear Magnitude (Q1.15)")
ax1.set_title("Task 1.3.1: Real Vivado PG109 1024-pt FFT on 1,000 Hz On-Axis Sine (23.44 Hz/bin)", fontweight="bold")
ax1.grid(True, alpha=0.6)

ax2.plot(freq0, db0, color="#38bdf8", lw=1.4)
ax2.axhline(-31.5, color="#f59e0b", ls="--", lw=1.1, label="Hann Window Sidelobe Spec (-31.5 dB)")
ax2.set_ylim(-85, 5)
ax2.set_ylabel("Relative Mag (dB)")
ax2.set_xlabel("Frequency (kHz)")
ax2.legend(loc="upper right", facecolor="#1e293b", edgecolor="#334155")
ax2.grid(True, alpha=0.6)
fig.tight_layout()
fig.savefig(OUT / "01_fft_1khz_bin43_proof.png", dpi=180)
plt.close(fig)

# 2. Layer 1 Spatial Beamforming A/B Proof (4-Mic vs 1-Mic Bypass)
d1 = load_csv("path1_4mic_vs_1mic.csv")
freq1 = [r["freq_hz"] / 1000.0 for r in d1]
m4    = [r["mag_4mic"] for r in d1]
m1    = [r["mag_1mic"] for r in d1]
int_bin = max(range(80, 140), key=lambda i: m1[i])
rej_db  = 20.0 * math.log10((m1[int_bin] + 1.0) / (m4[int_bin] + 1.0))

fig, ax = plt.subplots(figsize=(11, 5.2))
ax.plot(freq1, m1, color="#f43f5e", lw=1.5, alpha=0.85, label="1-Mic Bypass: 2.5 kHz Interferer Spikes")
ax.plot(freq1, m4, color="#10b981", lw=2.0, label="4-Mic Beamformed: 1 kHz Kept, 2.5 kHz Crushed")
ax.annotate(f"Off-axis 2.5 kHz crushed by {rej_db:.1f} dB!\n1-Mic={int(m1[int_bin])} -> 4-Mic={int(m4[int_bin])}",
            xy=(freq1[int_bin], m1[int_bin]), xytext=(freq1[int_bin] + 0.9, m1[int_bin] * 0.72),
            arrowprops=dict(arrowstyle="->", color="#f43f5e", lw=1.5),
            color="#fda4af", fontweight="bold")
ax.set_xlim(0, 6.0)
ax.set_ylim(0, 9400)
ax.set_xlabel("Frequency (kHz)")
ax.set_ylabel("FFT Magnitude")
ax.set_title("Task 1.3.2: Layer 1 Spatial Beamforming A/B Proof (1 kHz Target + 2.5 kHz Off-Axis Interferer)", fontweight="bold")
ax.legend(loc="upper right", facecolor="#1e293b", edgecolor="#334155")
ax.grid(True, alpha=0.6)
fig.tight_layout()
fig.savefig(OUT / "02_beamformer_4mic_vs_1mic_ab.png", dpi=180)
plt.close(fig)

# 3. Synthetic Motor (500 Hz) + Bearing Fault (2,800 Hz) Spectrum
d2 = load_csv("path1_motor_plus_bearing.csv")
freq2 = [r["freq_hz"] / 1000.0 for r in d2]
mag2  = [r["mag"] for r in d2]
pk_lo = max(range(5, 60), key=lambda i: mag2[i])
pk_hi = max(range(80, 180), key=lambda i: mag2[i])

fig, ax = plt.subplots(figsize=(11, 4.8))
ax.axvspan(2.0, 10.0, color="#f59e0b", alpha=0.08, label="Bearing Fault Watch Band (2-10 kHz)")
ax.plot(freq2, mag2, color="#38bdf8", lw=1.7)
ax.fill_between(freq2, 0, mag2, color="#38bdf8", alpha=0.18)
ax.annotate(f"Motor 1x: bin {pk_lo}\n({freq2[pk_lo]*1000:.1f} Hz)",
            xy=(freq2[pk_lo], mag2[pk_lo]), xytext=(freq2[pk_lo] + 0.6, mag2[pk_lo] * 0.85),
            arrowprops=dict(arrowstyle="->", color="#10b981", lw=1.4), color="#6ee7b7", fontweight="bold")
ax.annotate(f"Bearing Fault: bin {pk_hi}\n({freq2[pk_hi]*1000:.1f} Hz)",
            xy=(freq2[pk_hi], mag2[pk_hi]), xytext=(freq2[pk_hi] + 0.9, mag2[pk_hi] * 0.85),
            arrowprops=dict(arrowstyle="->", color="#f43f5e", lw=1.4), color="#fda4af", fontweight="bold")
ax.set_xlim(0, 6.0)
ax.set_xlabel("Frequency (kHz)")
ax.set_ylabel("FFT Magnitude")
ax.set_title("Task 1.3.3: Dual-Peak Resolution (500 Hz Motor Fundamental + 2,800 Hz Bearing Defect)", fontweight="bold")
ax.legend(loc="upper right", facecolor="#1e293b", edgecolor="#334155")
ax.grid(True, alpha=0.6)
fig.tight_layout()
fig.savefig(OUT / "03_motor_plus_bearing_spectrum.png", dpi=180)
plt.close(fig)

print("Generated 3 Task 1.3 verification PNGs cleanly!")
