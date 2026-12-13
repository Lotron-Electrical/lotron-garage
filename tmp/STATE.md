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

## Plan
1. Six kits of six looks each (36 looks, none shared), the kit chosen by the song's character (major/minor, tempo, brightness).
2. Every role has a look: intro calm1 -> build look; breakdown calm2 -> build; groove its own field; drops alternate; outro calm1 developed.
3. Melody drawn per kit (bubbles, sparks, dashes, columns, comet, rings) instead of the zigzag roll.
4. Grid3D horizon clutter; no dark outros while music plays.
5. Render six clips v5, sheets, judge, fix, repeat.
