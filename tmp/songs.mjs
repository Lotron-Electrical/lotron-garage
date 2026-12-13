// the six test songs; audio is read in place from the previous builder's scratch folder (never modified)
const A = 'C:/Users/Lloyd Gibbs/AppData/Local/Temp/claude/s/706525054541/scratchpad/mus/';
export const SONGS = {
  wo: { name: 'Wash Over', f32: A + 'wo/wo.f32', mp3: A + 'wo/wo.mp3' },
  ih: { name: 'Infohazard', f32: A + 'ih/ih.f32', mp3: A + 'ih/ih.mp3' },
  rb: { name: 'Rumble', f32: A + 'rb/rb.f32', mp3: A + 'rb/rb.mp3' },
  uw: { name: "U Won't", f32: A + 'uw/uw.f32', mp3: A + 'uw/uw.mp3' },
  dd: { name: 'Dream Dog', f32: A + 'dd.f32', mp3: A + 'dd.mp3' },
  strobe: { name: 'Strobe', f32: A + 'lloyd/t9.f32', mp3: A + 'lloyd/t9.mp3' },
  // Lloyd's other test tracks (cue sheets only: tests/cues.test.mjs reads their mp3 for the alignment check)
  t7: { name: 'A King Alone', mp3: A + 'lloyd/t7.mp3' }, t0: { name: 'Track 1', mp3: A + 'lloyd/t0.mp3' }, t1: { name: 'Track 2', mp3: A + 'lloyd/t1.mp3' },
  t3: { name: 'Track 4', mp3: A + 'lloyd/t3.mp3' }, t4: { name: 'Track 5', mp3: A + 'lloyd/t4.mp3' }, t5: { name: 'Track 6', mp3: A + 'lloyd/t5.mp3' },
  t8: { name: 'Track 9', mp3: A + 'lloyd/t8.mp3' },
};
