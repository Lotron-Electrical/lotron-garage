// The analyser's last step: the lighting designer's scenes (mus/compose.js) are written into each cue sheet, so the page plays
// a composed show (one lead, one support, the rest dark) for every analysed track.
// usage: node tools/analyser/compose.mjs [id ...]      (no ids: every sheet in mus/cues/index.json)
import fs from 'fs'; import { pathToFileURL } from 'url';
const ROOT = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const { compose, climaxOf } = await import(pathToFileURL(ROOT + 'mus/compose.js').href);
const ids = process.argv.slice(2).length ? process.argv.slice(2) : JSON.parse(fs.readFileSync(ROOT + 'mus/cues/index.json', 'utf8')).map(x => x.id);
let bad = 0;
for (const id of ids) {
  const p = ROOT + 'mus/cues/' + id + '.json'; if (!fs.existsSync(p)) { console.log('FAILED ' + id + ': no cue sheet'); bad++; continue }
  const sh = JSON.parse(fs.readFileSync(p, 'utf8')); delete sh.scenes;
  // the climax opens on one short full-room burst (sceptic list 3: "at least one short full-ceiling hit" for the true climax; Lloyd
  // 02:16 full-ceiling flashes are "Only okay for a very short amount of uses"): an impact on its first downbeat unless the analysis
  // already heard one there. Marked [.., 'climax'] so a re-run replaces it rather than adding another
  const cl = climaxOf(sh);
  let imp = sh.elements.find(e => e.id === 'impact'); if (!imp) { imp = { id: 'impact', effect: 'impact-flash', delay: 0, events: [], phrases: [] }; sh.elements.push(imp) }
  imp.events = imp.events.filter(v => v[7] !== 'climax');
  if (cl && !imp.events.some(v => Math.abs(v[0] - cl[0]) < .5)) { imp.events.push([cl[0], .8, -1, 1, -1, 0, 0, 'climax']); imp.events.sort((x, y) => x[0] - y[0]) }
  sh.scenes = compose(sh); sh.climax = cl;
  fs.writeFileSync(p, JSON.stringify(sh));
  const pk = sh.scenes.filter(s => s.peak);
  console.log(`${id}: ${sh.scenes.length} scenes (${sh.scenes.filter(s => s.fill).length} fills); peak leads: ${[...new Set(pk.map(s => s.lead))].join(', ')}`);
}
process.exit(bad ? 1 : 0);
