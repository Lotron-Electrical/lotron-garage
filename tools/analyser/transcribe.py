# Notes of one stem with Spotify's Basic Pitch (open source, Apache-2.0; polyphonic, made for exactly this), run in its own venv
# (C:/caches/venv-basicpitch: pip install --no-deps basic-pitch, then onnxruntime librosa mir_eval pretty_midi resampy scipy).
# Writes <stems>/htdemucs/<name>/<stem>.notes.json: [[onset s, length s, midi, amplitude 0..1], ...] for analyse.py.
# usage: python transcribe.py <stems dir> <name> [stem ...]
import json, os, sys
from basic_pitch import FilenameSuffix, build_icassp_2022_model_path
from basic_pitch.inference import predict, Model
st, name, stems = sys.argv[1], sys.argv[2], sys.argv[3:] or ['other', 'bass', 'vocals']
model = Model(build_icassp_2022_model_path(FilenameSuffix.onnx))
LIM = {'bass': (25, 400), 'vocals': (70, 1200), 'other': (50, 4200)}
for s in stems:
    wav = os.path.join(st, 'htdemucs', name, s + '.wav')
    lo, hi = LIM.get(s, (30, 4200))
    _, _, notes = predict(wav, model, onset_threshold=.55, frame_threshold=.3, minimum_note_length=58, minimum_frequency=lo, maximum_frequency=hi, melodia_trick=True)
    out = sorted([[round(float(a), 3), round(float(b - a), 3), int(p), round(float(v), 3)] for a, b, p, v, _ in notes])
    json.dump(out, open(os.path.join(st, 'htdemucs', name, s + '.notes.json'), 'w'))
    print(name, s, len(out), 'notes')
