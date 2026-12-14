"""Split a song's synth stem (demucs 'other') into its held part and its struck part (Lloyd 2026-12-14 17:57 on Dream Dog's synth
and pad moving score: "I don't think this is right"; a 6-stem demucs left every synth in 'other', piano and guitar silent, so
the stem is split by how the sound behaves in time instead).

  held part   (pad.wav)   a median filter along time over 0.72 s keeps sound that stays on one pitch: Dream Dog's chord pad
                          (six held lines in bars 73-88 where the old sheet had two pad notes)
  struck part (pluck.wav) the rest: plucks, stabs, arpeggios, and the pad's own pumping (its level ducked on every kick),
                          which analyse.py drops where the pad holds that pitch at that moment
usage: python tools/analyser/split_synth.py <other.wav> <out dir>     (writes <out dir>/pad.wav and <out dir>/pluck.wav)
Resource cost: one 4-minute stem as a 4096-point spectrum, about 2.5 GB peak, about 40 s CPU.
"""
import sys, os
import numpy as np, librosa, soundfile as sf

def main():
    src, od = sys.argv[1], sys.argv[2]; os.makedirs(od, exist_ok=True)
    y, sr = librosa.load(src, sr=22050, mono=True)
    S = librosa.stft(y, n_fft=4096, hop_length=512)
    H, _ = librosa.decompose.hpss(S, kernel_size=(31, 17), margin=(2.0, 1.0)); del S
    h = librosa.istft(H, hop_length=512, length=len(y)); del H
    sf.write(os.path.join(od, 'pad.wav'), h, sr); sf.write(os.path.join(od, 'pluck.wav'), y - h, sr)
    r = lambda x: float(np.sqrt((x ** 2).mean()))
    print(f'{os.path.basename(od)}: held part {r(h) / r(y):.2f}, struck part {r(y - h) / r(y):.2f} of the synth stem level')

if __name__ == '__main__':
    main()
