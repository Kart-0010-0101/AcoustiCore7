"""
AcoustiCore-7 (PSI_03) | Master Hardware FSM Diagram Generator
Renders a publication-grade high-DPI PNG of the complete FPGA Master State Machine
(including MMCM Lock, Ready/Idle, 0.5 s Button-Release Settle, 64-Frame LEARN w/
Clap Outlier Guard, Healthy Monitoring, Layer 3 Persistence Gate F1..F7 -> F8,
Fault Latched + Alarm/Relay, and SRAM Post-Trigger / ACK Clear).
"""
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

ROOT = Path(__file__).resolve().parent.parent
OUT1 = ROOT / "docs" / "AcoustiCore7_Master_FSM_Diagram.png"
OUT2 = Path(r"C:/Users/lapto/.gemini/antigravity/brain/d8af45da-86f0-4265-aa4a-c2a2a732d4a9/AcoustiCore7_Master_FSM_Diagram.png")
OUT1.parent.mkdir(parents=True, exist_ok=True)

fig, ax = plt.subplots(figsize=(16, 10.2), dpi=200)
fig.patch.set_facecolor("#0b1120")
ax.set_facecolor("#0b1120")
ax.set_xlim(0, 100)
ax.set_ylim(0, 66)
ax.axis("off")

# Title banner
ax.text(50, 63.3, "AcoustiCore-7 (PSI_03)  |  Master FPGA Hardware State Machine (XC7A15T @ 100 MHz)",
        ha="center", va="center", fontsize=16.5, fontweight="bold", color="#f8fafc")
ax.text(50, 60.7, "Dual-MMCM Lock -> 0.5 s Button-Settle -> 64-Frame LEARN BRAM -> Layer 3 F8 Persistence Gate -> Alarm / Relay / Black-Box",
        ha="center", va="center", fontsize=10.5, color="#94a3b8")

def draw_state(x, y, w, h, title, body, fill, edge, title_col="#f8fafc", body_col="#cbd5e1"):
    box = FancyBboxPatch((x - w/2, y - h/2), w, h,
                         boxstyle="round,pad=0.6,rounding_size=1.4",
                         facecolor=fill, edgecolor=edge, linewidth=2.2, zorder=3)
    ax.add_patch(box)
    ax.text(x, y + h*0.24, title, ha="center", va="center",
            fontsize=11, fontweight="bold", color=title_col, zorder=4)
    ax.text(x, y - h*0.14, body, ha="center", va="center",
            fontsize=8.6, color=body_col, linespacing=1.35, zorder=4)

def draw_arrow(p1, p2, label="", rad=0.0, color="#94a3b8", lpos=(0, 0), lw=2.0, ls="-"):
    arr = FancyArrowPatch(p1, p2,
                          connectionstyle=f"arc3,rad={rad}",
                          arrowstyle="-|>,head_length=8,head_width=5",
                          color=color, linewidth=lw, linestyle=ls, zorder=2)
    ax.add_patch(arr)
    if label:
        mx = (p1[0] + p2[0]) / 2 + lpos[0]
        my = (p1[1] + p2[1]) / 2 + lpos[1]
        ax.text(mx, my, label, ha="center", va="center", fontsize=8.3,
                fontweight="bold", color=color,
                bbox=dict(boxstyle="round,pad=0.25", facecolor="#0f172a", edgecolor=color, lw=0.9, alpha=0.95),
                zorder=5)

# Row 1: Boot & Init
draw_state(14, 52, 22, 8.2,
           "1. RESET_LOCK",
           "Power-On / SPI Flash Boot\nHold RTL in reset until\nMMCM_0 (100M) & MMCM_1 (12.288M) lock",
           "#1e293b", "#64748b")

draw_state(46, 52, 23, 8.2,
           "2. IDLE_READY",
           "Default 512x2b Mask w_k Loaded\nLCD: 'ACOUSTICORE-7 4M'\n'PRESS [A] LEARN'  |  7-Seg: Hz/RPM",
           "#172554", "#38bdf8", "#e0f2fe")

draw_state(81, 52, 25, 8.2,
           "3. LEARN_SETTLE (0.51 s)",
           "24-Frame Pre-Roll Guard\nLCD: 'RELEASE [A] NOW'\nEliminates button-release click!",
           "#1e1b4b", "#818cf8", "#e0e7ff")

# Row 2: LEARN Capture & Healthy Monitor & Layer 3 Persistence
draw_state(81, 33, 25, 9.6,
           "4. LEARN_CAPTURE (1.37 s)",
           "64 Clean FFT Frames Averaged (>>6)\ninto 512x16 Healthy Baseline BRAM\nClap Guard: >3x energy restarts 0/64\nAuto-scales L1 Threshold (TH = E/2)",
           "#083344", "#06b6d4", "#cffafe")

draw_state(46, 33, 24, 9.6,
           "5. MONITOR_HEALTHY",
           "Streaming Masked L1 Scorer (<35 us)\n4-Mic DAS / 1-Mic Bypass (S1)\nLCD: 'OK 4M RPM:XXXX | L1 / F:0/8'\nLive [1]/[2] TH Banner (1.5 s)",
           "#052e16", "#10b981", "#d1fae5")

draw_state(14, 33, 22, 9.6,
           "6. PERSIST_COUNT (F1..F7)",
           "Layer 3 Temporal Persistence Gate\nL1 > TH -> persist_cnt++\nLCD holds peak F:X/8 for 0.6 s\nClaps (1-3 frames) reset to 0!",
           "#422006", "#f59e0b", "#fef3c7")

# Row 3: Fault Latched & Black-Box / ACK
draw_state(24, 13, 28, 9.6,
           "7. FAULT_LATCHED (F8 ~170 ms)",
           "Assert 2048 Hz Buzzer (K5) + Relay (L5)\n(S4 UP = Bench Mute silences both)\nClassify: IMBAL 1x / MISAL 2x / RUB 3x / BEARING\nLCD: '!FAULT: <TYPE> | [D]ACK'",
           "#450a0a", "#ef4444", "#fee2e2")

draw_state(68, 13, 30, 9.6,
           "8. BLACKBOX_FREEZE (Phase 3/4 Hook)",
           "2.0 s External SRAM Ring Buffer (192K x 16)\nRecords 0.5 s Post-Trigger -> Freezes Clip\nOptional microSD Export (J6) + ESP32 SPIm (F14)\nPath 1 & Path 2 TDOA NEVER Stalled!",
           "#2e1065", "#a855f7", "#f3e8ff")

# Transitions
draw_arrow((25.6, 52), (33.9, 52), "MMCM locked == 1", color="#38bdf8", lpos=(0, 3.0))
draw_arrow((58.1, 52), (67.9, 52), "Keypad [A] LEARN", color="#818cf8", lpos=(0, 3.0))
draw_arrow((81, 47.3), (81, 38.4), "24 frames\n(0.51 s)", color="#06b6d4", lpos=(7.5, 0))
draw_arrow((67.9, 33), (58.6, 33), "64/64 Clean\nBRAM Saved", color="#10b981", lpos=(0, 3.6))

# Re-learn from Monitor Healthy
draw_arrow((54, 38.4), (73, 47.3), "Keypad [A] Re-Learn", rad=-0.15, color="#818cf8", lpos=(-3.5, 2.2), ls="--")

# Monitor <-> Persist (Clap rejection loop!)
draw_arrow((33.4, 35.5), (25.6, 35.5), "L1 > TH", color="#f59e0b", lpos=(0, 2.5))
draw_arrow((25.6, 30.2), (33.4, 30.2), "Clean Frame\n(Clap Reset!)", color="#10b981", lpos=(0, -3.2))

# Persist -> Fault Latched (F8)
draw_arrow((14, 27.6), (17.5, 18.4), "persist == 8\n(F8 ~170 ms)", rad=0.12, color="#ef4444", lpos=(-6.5, 0))

# Fault Latched -> Blackbox -> Monitor Healthy (ACK [D])
draw_arrow((38.6, 13), (52.4, 13), "F8 Trigger\n(Auto Freeze)", color="#a855f7", lpos=(0, 2.8))
draw_arrow((34, 18.4), (44, 27.6), "Keypad [D] ACK / Clear", rad=-0.12, color="#22c55e", lpos=(-3.0, 2.0))
draw_arrow((64, 18.4), (52, 27.6), "Keypad [D] ACK\nResume SRAM", rad=0.12, color="#c084fc", lpos=(6.5, 0.5), ls="--")

# Bottom control legend bar
legend_box = FancyBboxPatch((3, 1.5), 94, 4.6,
                            boxstyle="round,pad=0.3,rounding_size=0.9",
                            facecolor="#0f172a", edgecolor="#334155", linewidth=1.4, zorder=3)
ax.add_patch(legend_box)
ax.text(50, 3.8,
        "LIVE CONTROLS (Always Active, Zero Stalls):   [A] Learn (0.5s Settle + 64f)   |   [D] ACK Fault   |   [1]/[2] Sensitivity -/+ (1.5s TH Banner)   |   [B] Reset 512x2b Mask   |   [0]/[E]/[F] Steer 0/-40/+40 deg\n"
        "SLIDE SWITCHES (UP = ON):   S1 = 1-Mic Bypass   |   S2 = VU / Per-Mic LEDs   |   S3 = 7-Seg Hz / RPM   |   S4 = Bench Mute (Buzzer + Relay)   |   S7 = Force Default Mask",
        ha="center", va="center", fontsize=8.4, color="#cbd5e1", linespacing=1.55, zorder=4)

fig.tight_layout(pad=0.3)
fig.savefig(OUT1, dpi=200, facecolor=fig.get_facecolor())
fig.savefig(OUT2, dpi=200, facecolor=fig.get_facecolor())
plt.close(fig)
print(f"Saved Master FSM diagram to {OUT1} and {OUT2}")
