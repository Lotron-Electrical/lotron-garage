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
  const sh = JSON.parse(fs.readFileSync(p, 'utf8')); delete sh.scenes; sh.scenes = compose(sh);
  sh.climax = climaxOf(sh);
  fs.writeFileSync(p, JSON.stringify(sh));
  const pk = sh.scenes.filter(s => s.peak);
  console.log(`${id}: ${sh.scenes.length} scenes (${sh.scenes.filter(s => s.fill).length} fills); peak leads: ${[...new Set(pk.map(s => s.lead))].join(', ')}`);
}
process.exit(bad ? 1 : 0);
