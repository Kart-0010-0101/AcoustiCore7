"""
AcoustiCore-7 (PSI_03) | Task 2.1.3 Visual Verification Plotter
Renders the full 4-scenario Gate 2 MVP timeline from real Vivado xsim output:
  LEARN (16 frames) -> Clap Rejection (F2->0) -> Bearing Fault Latch (F8) -> 500 Hz User Mask!
"""
import csv
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "verification" / "phase2_mvp" / "2.1_path1_mvp_scorer"
RAW  = BASE / "raw_traces" / "gate2_mvp_timeline.csv"
OUT  = BASE / "waveforms"
OUT.mkdir(parents=True, exist_ok=True)

rows = list(csv.DictReader(open(RAW, newline="", encoding="ascii")))
f     = [int(r["frame"]) for r in rows]
l1    = [int(r["l1_score"]) for r in rows]
th    = [int(r["l1_thresh"]) for r in rows]
pers  = [int(r["persist_cnt"]) for r in rows]
latch = [int(r["fault_latched"]) for r in rows]
phase = [int(r["phase"]) for r in rows]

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

fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(12.5, 6.8), sharex=True, gridspec_kw={"height_ratios": [1.4, 1.0]})

# Phase shading helper
def shade(ax, p_id, color, label=None):
    xs = [fi for fi, pi in zip(f, phase) if pi == p_id]
    if xs:
        ax.axvspan(min(xs) - 0.5, max(xs) + 0.5, color=color, alpha=0.14, label=label)

shade(ax1, 1, "#38bdf8", "LEARN (16 Frames)")
shade(ax1, 3, "#facc15", "2-Frame Clap")
shade(ax1, 5, "#f43f5e", "2.8 kHz Bearing Fault")
shade(ax1, 7, "#a855f7", "500 Hz Interferer (Unmasked)")
shade(ax1, 8, "#10b981", "500 Hz Masked (w_k = 00)")

ax1.plot(f, l1, color="#38bdf8", lw=2.2, marker="o", ms=3.5, label="Masked L1 Anomaly Score")
ax1.plot(f, th, color="#f59e0b", lw=1.6, ls="--", label="Auto-Scaled L1 Threshold")
ax1.set_ylabel("L1 Anomaly Score")
ax1.set_title("Task 2.1.3: End-to-End Gate 2 MVP Proof (LEARN -> Clap Reject -> F8 Bearing Latch -> 500 Hz User Mask)", fontweight="bold")
ax1.legend(loc="upper left", ncol=2, fontsize=8.5, facecolor="#1e293b", edgecolor="#334155")
ax1.grid(True, alpha=0.5)

shade(ax2, 1, "#38bdf8")
shade(ax2, 3, "#facc15")
shade(ax2, 5, "#f43f5e")
shade(ax2, 7, "#a855f7")
shade(ax2, 8, "#10b981")

ax2.step(f, pers, where="mid", color="#fb923c", lw=2.2, label="Layer 3 Persistence Counter (0..10)")
ax2.axhline(8, color="#f43f5e", ls="--", lw=1.3, label="F8 Latch Gate (8 frames ~ 170 ms)")
ax2.fill_between(f, 0, [l * 10 for l in latch], step="mid", color="#ef4444", alpha=0.25, label="FAULT LATCHED (Alarm + Relay)")
ax2.set_ylim(-0.5, 11.2)
ax2.set_ylabel("Persistence (Frames)")
ax2.set_xlabel("FFT Frame Index (21.33 ms / frame @ 24 kHz, 50% Hann Overlap)")
ax2.legend(loc="upper left", ncol=2, fontsize=8.5, facecolor="#1e293b", edgecolor="#334155")
ax2.grid(True, alpha=0.5)

fig.tight_layout()
fig.savefig(OUT / "01_gate2_mvp_full_timeline.png", dpi=180)
plt.close(fig)
print("Generated Gate 2 MVP timeline PNG cleanly!")
