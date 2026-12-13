// which looks each song uses, in order: node tmp/plan.mjs [ids...]
import { load } from './load.mjs'; import { SONGS } from './songs.mjs';
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SONGS); const all = {};
for (const id of ids) { const { song, show } = await load(id); const S = show.S; let last = '', seq = [], used = new Set();
  for (let t = 0; t < song.dur; t += .25) { show.frame(t); const fl = S.fld ? S.fld.name : null, c = S.cfo > .01 && S.cfN ? S.cfN : null, k = (fl ? 'F:' + fl : '') + (c ? ' C:' + c : '') || '-';
    if (fl) used.add(fl); if (c) used.add(c); if (k !== last) { seq.push(Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') + ' ' + S.role + ' ' + k); last = k } }
  all[id] = used; console.log("== " + id, song.kit, SONGS[id].name, Math.round(song.bpm) + 'bpm', 'secs:', song.sections.map(s => s.role[0] + Math.round(s.t0)).join(' '));
  console.log('  ' + seq.join(' | ')); console.log('  uses: ' + [...used].join(', ')) }
const cnt = {}; for (const id in all) for (const n of all[id]) (cnt[n] = cnt[n] || []).push(id);
console.log('shared:', Object.entries(cnt).filter(([, v]) => v.length > 1).map(([k, v]) => k + '[' + v.join(',') + ']').join(' '));
