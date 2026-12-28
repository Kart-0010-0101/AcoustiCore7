"""
AcoustiCore-7 (PSI_03) | Task 3.3.2 Offline microSD Black-Box Unpacker
Reads 750 raw sectors (384,000 bytes = 2.0 s @ 4-ch 24 kHz 16-bit PCM) starting at
LBA 2048 from a raw binary dump or microSD device and writes a playable 4-ch WAV!

Usage:
    python scripts/unpack_sd_blackbox.py <raw_dump.bin> [output.wav]
"""
import sys
import wave
from pathlib import Path

START_LBA = 2048
NUM_BYTES = 750 * 512  # 384,000 bytes = 192,000 x 16-bit samples (4 ch x 48,000 = 2.0 s)

def main():
    if len(sys.argv) < 2:
        print("Usage: python unpack_sd_blackbox.py <raw_sd_image_or_dump.bin> [out.wav]")
        sys.exit(1)

    src = Path(sys.argv[1])
    dst = Path(sys.argv[2]) if len(sys.argv) >= 3 else src.with_suffix(".wav")
    data = src.read_bytes()

    # If full card image (>= (2048+750)*512), seek to LBA 2048; else read from byte 0
    if len(data) >= (START_LBA + 750) * 512:
        pcm = data[START_LBA * 512 : START_LBA * 512 + NUM_BYTES]
    else:
        pcm = data[:NUM_BYTES]

    with wave.open(str(dst), "wb") as wf:
        wf.setnchannels(4)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(pcm)

    print(f"Wrote {len(pcm)} bytes ({len(pcm)//8/24000:.2f} s, 4-ch 24 kHz WAV) -> {dst}")

if __name__ == "__main__":
    main()
