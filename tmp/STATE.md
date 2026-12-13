# Variety build: state (resume from here)

Worktree `lotron-garage-wt-variety-1214`, branch `variety-1214`. Spec: `mus/BRIEF.md`.

## Tools (tmp/)
- `songs.mjs`: the six songs (audio read in place from the previous builder's scratch folder).
- `load.mjs`: analysis cached in `tmp/cache/<id>.json` (delete the cache if `analyse()` changes).
- `plan.mjs [ids]`: which looks each song uses, in order, and which are shared between songs.
- `render.mjs <id> <out> [t0] [dur] [fps]`: full clip; ~0.65x real time, one at a time.
- Sheets: `ffmpeg -i clip -vf "fps=1/3,scale=120:-1,drawtext=fontfile='C\:/Windows/Fonts/arial.ttf':text='%{pts\:hms}':x=2:y=2:fontsize=11:fontcolor=yellow,tile=10x7" sheet-%02d.jpg`

## Done
- 13b2fe6 wip: variety build as inherited.
- Baseline (inherited code): 15 looks shared between songs (petals in 3, kaleido 3, rays 3); melody roll draws big zigzag
  scribbles over everything (the cheapest-looking element); grooves run one climb field for a minute; outros near black.

- Kits in shade.js KITS (36 looks, none shared; kitOf(mood) picks: wo water, uw joy, rb grit, ih digital, dd dream, strobe trance).
- Melody per kit (melPix), heartbeat ring shape per kit, field stepping per kit (kick / half / bar / flow).
- Grooves alternate groove look / calm2 every 16 bars; quiet sections alternate calm1 / calm2 (CALM); outro = calm1 grown.
- Brightness target follows the music's energy (quiet parts lifted, outro follows the music down).
- Render pass "b" (tmp/clips/<id>-b.mp4) running/ran on the mid-pass code; sheets tmp/sheets/<id>-b-NN.jpg + -loud.txt (dB/mean light).

- Pass b judged (sheets read): wo groove/outro fixed after; uw dim drop + long lissajous -> loudness-led gain, calm turns;
  rb bolts too sparse, ink grainy -> fixed; dd stars too sparse for a loud groove, comet/orbit alike -> groove2, orbit to joy;
  ih scope ran 56 s across a section cut -> CALM ends-on fix; strobe good, tunnel build 60 s one look (accepted: a build).
- Next: pass v5 = final candidate (tmp/clips/<id>-v5.mp4), read every sheet, fix, re-render the failing songs.

- Pass v6 (14 Dec), after Joe failed strobe v5 ("five minutes of the same two things") and flagged dim outros:
  - Trance kit grows (`KITS.trance.grow`, show.js `growAt` / `fkey`): across each long climb the quiet look turns every 16 bars
    (lattice / plasma in turn, aligned to the climb's first bar) and each turn is a stage further on (shade.js `P.g`):
    lattice 2 -> 3 -> 3 mirrored -> 4 centres -> heart rings -> hexagonal ripples; plasma mirrored -> 4-way -> 6- then 8-fold
    wheel with a breathing ring; tunnel steps every 8 bars: hexagonal rings, spokes, twist, a second hall. Climb 2 (the
    5:16 breakdown) starts at stage 4; the outro closes on lattice stage 5-6. Colour walks teal -> blue -> violet -> magenta ->
    pink every 16 bars (capped there, so the green drop lands as its opposite); climb colours are wheel neighbours drawn pure.
  - Drop looks develop on each return (dev now counted in song order for the grow kit, so a seek matches playback): mandala more
    petals, deeper scallops, breathing rings, spokes, a star; spiral 5 then 7 arms plus a counter-galaxy and core ring; kaleido
    two more mirrors and a jewel ring, sharper veins (the wide slabs read cheap); each return shifts hue (green -> gold -> amber).
  - Outros (all kits): the outro look covers >= 30% of the ceiling, 1.6x level, light target lifted while the music still sounds;
    closing veil folds finer, closing aurora hangs from both ends. True silence still goes dark.
  - Tools: tmp/grow.mjs (field stages), tmp/still.mjs (real-show stills), tmp/probe.mjs (state per second), tmp/seglum.sh.
- FINAL clips (all six re-rendered, shared outro code changed): tmp/clips/<id>-v6.mp4, sheets tmp/sheets/<id>-v6-NN.jpg + -loud.txt
  for strobe, wo, dd, ih, uw, rb. v5 is superseded for every song (the v5 clips also predate 7496f1a / 36a09f7).
- Pass v7 (14 Dec, Joe: strobe build read olive/brown; dd outro black middle band): strobe's build is one absolute hot colour per
  8-bar stage (hot pink, red, hot orange, amber, then white heat over the last bars) with a 1.5x light target; past violet the
  climb's two colours close to near neighbours; the 5:15 mesh grows at its halfway bar (5:31, hexagonal); outro lattice stage 6.
  dd: closing aurora runs full height and the two curtain sets meet in the middle (aurora dev>=1 only occurs in dd's outro).
- FINAL clips now: strobe-v7, dd-v7; wo, uw, rb, ih stay v6 (their code paths untouched by v7).
- Still short (after v7): drop-2 visits still hold one look for 30 s each (developed on return, not within a visit); kaleido can still fill
  wide pale areas for a beat or two; the strobe breakdown mesh holds 33 s (5:15-5:48) as one stage.

## Plan
1. Six kits of six looks each (36 looks, none shared), the kit chosen by the song's character (major/minor, tempo, brightness).
2. Every role has a look: intro calm1 -> build look; breakdown calm2 -> build; groove its own field; drops alternate; outro calm1 developed.
3. Melody drawn per kit (bubbles, sparks, dashes, columns, comet, rings) instead of the zigzag roll.
4. Grid3D horizon clutter; no dark outros while music plays.
5. Render six clips v5, sheets, judge, fix, repeat.
