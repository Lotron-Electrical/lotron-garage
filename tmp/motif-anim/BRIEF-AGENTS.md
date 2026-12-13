# Motif animation helpers: shared brief

Goal: short LED-wall animations (3.8 s, his clip audio) that show a 4-note brass-synth motif from the song Dream Dog.
The motif, pitch-tracked from his clip: D4 at 0.19 s (held/level), C4 at 0.41 s (down), B3 at 0.62 s (down), A4 at 0.81 s (big leap up, held ~0.4 s).
A delay effect repeats every note every 0.40 s, each repeat ~0.55x quieter (common.events() gives every hit and echo).
Kick downbeats at 0.14, 1.74, 3.34 s (optional subtle use only; the motif is the star).

Kit: read common.py and render.py, and a01_pitch_ripples.py as the worked example. Folder:
C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/tmp/webmage-garage-motif/anim
Each animation = one file aNN_<slug>.py defining TITLE, KEY_T (a showcase moment, e.g. 0.95) and frame(t) -> (70, 60, 3) float array.
Write files with bash heredocs (cat > file <<'EOF'), not the Write tool. Do not edit common.py or render.py; put shared helpers you need in your own file.
Check a look: `python render.py NN --strip-only` then Read chief-home/out/webmage-garage-motif/twenty/NN-strip.png (10 frames at 0.15..3.0 s).
Final: `python render.py NN` writes NN-<slug>.mp4 with audio. Each render takes seconds; nothing heavy, no other processes.

Rules every animation must meet (Lloyd, the client, rejected a weak version already):
1. All four notes are visibly hit ON their onset times (bright attack within 1 frame of the note time), and the contour reads: level, down, down, big up. Pitch must be expressed (height, radius, angle, size, colour order: pick per style).
2. The 0.40 s delay echoes must be visible as their own repeats (dimmer, colder or smaller), not lost in mush.
3. Each animation must differ IN KIND from every other: shape language, motion, how pitch and echo are drawn. Never a recolour of another. Your assigned concept is below; make it unmistakably that.
4. Impactful: bold, bright, high contrast on black, like a car-arrival firework, not a polite dim glow. Fill the wall at the peaks.
5. Smooth: no jaggy edges, no flicker, no hard pops except the intended note attacks. Use the soft helpers (splat, line, ring) and smooth math; avoid random per-frame noise (seed everything, make motion continuous in t). frame(t) must be a pure function of t.
6. Don't let it become a smeared wash by 2-3 s: keep the late echoes readable, keep black space.
7. Keep frame(t) under ~40 ms (numpy, vectorised; no per-pixel Python loops; at most a few hundred splats per frame).

Look at your strip critically for each: are 4 hits obvious at 0.25/0.45/0.66/0.88? Are echoes visible at 1.10-2.20? Iterate until yes. Then render the mp4.
Report back as text: per animation, number, title, file path, one line on how pitch and echo are drawn, and your own honest check of rules 1-6.
