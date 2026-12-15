// holes.mjs <site root> [min s] [ids]: dark runs (ceiling mean luminance < .01) inside loud stretches (drop/peak/climax scenes,
// fills and rest pieces included) while the music plays, with the sounds whose onsets fall in each run. A run with no onset of any sound
// in it, held notes covering under half of it, is a break in the music, listed apart and not counted: dark by choice.
// The same measure as tests/rest_light.test.mjs. usage: node tools/holes.mjs . 1
import fs from 'fs'; import { pathToFileURL } from 'url';
const root = process.argv[2], MIN = +(process.argv[3] || .5);
const ids = process.argv[4] ? process.argv[4].split(',') : JSON.parse(fs.readFileSync(root + '/mus/cues/index.json', 'utf8')).map(x => x.id);
const cm = await import(pathToFileURL(root + '/mus/cues.js').href);
const GW = 20, GH = 23, FPS = 30, DARK = .01;
const px = { setRGB(r, g, b) { this.v = .2126 * Math.min(1, r) + .7152 * Math.min(1, g) + .0722 * Math.min(1, b) } };
const heard = (sheet, a, b) => { let held = 0; const S = []; for (const e of sheet.elements) for (const v of e.events) { if (v[0] >= a && v[0] < b) return 1; const x0 = Math.max(a, v[0]), x1 = Math.min(b, v[0] + v[1]); if (x1 > x0) S.push([x0, x1]) }
  S.sort((x, y) => x[0] - y[0]); let end = a; for (const [x0, x1] of S) { const s0 = Math.max(x0, end); if (x1 > s0) { held += x1 - s0; end = x1 } } return held / (b - a) };
let total = 0, brk = 0;
for (const id of ids) {
  const sheet = JSON.parse(fs.readFileSync(root + '/mus/cues/' + id + '.json', 'utf8')), show = cm.makeCueShow(sheet), S = show.scenes;
  const holes = [], breaks = []; let run = null;
  const close = () => { if (run && run.b - run.a + 1 / FPS >= MIN) (heard(sheet, run.a, run.b + 1 / FPS) >= .5 ? holes : breaks).push(run); run = null };
  for (let t = 0; t < sheet.dur; t += 1 / FPS) { show.frame(t); const sc = S[show.S.scene]; const loud = sc.peak || sc.hot || sc.story === 'drop' || sc.story === 'climax' || sc.story === 'peak';
    let sum = 0; for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = (i + .5) / (GW / 2) - 1, v = (j + .5) / (GH / 2) - 1; show.pix(u, v, u, v, px); sum += px.v }
    if (loud && sum / (GW * GH) < DARK) { if (!run) run = { a: t, sc: show.S.scene }; run.b = t } else close() }
  close();
  total += holes.length; brk += breaks.length;
  console.log(`${id} (${sheet.title}): ${holes.length} dark runs >= ${MIN} s in loud scenes while the music plays${breaks.length ? `, ${breaks.length} breaks where nothing plays` : ''}`);
  for (const [h, kind] of [...holes.map(h => [h, '']), ...breaks.map(h => [h, 'BREAK '])]) { const sc = S[h.sc];
    const sounding = sheet.elements.map(e => [e.id, e.events.filter(v => v[0] >= h.a - .05 && v[0] <= h.b).length]).filter(x => x[1]).map(x => x.join(':')).join(' ');
    console.log(`   ${kind}${h.a.toFixed(2)}-${(h.b + 1 / FPS).toFixed(2)} (${(h.b - h.a + 1 / FPS).toFixed(2)} s) scene ${h.sc} ${sc.story}${sc.fill ? ' fill' : ''}${sc.rest ? ' rest' : ''} lead ${sc.lead} sup ${sc.support} draw [${sc.draw}] | onsets: ${sounding || 'none'}`) }
}
console.log('TOTAL', total, ' BREAKS', brk);
