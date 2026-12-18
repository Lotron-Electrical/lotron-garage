// Only the pickup layer consults alternate recurring statements. All other
// readers still see the original lead motif. Existing caches need no changes.
export function choosePickups(song, frames, evaluate) {
  const first = evaluate(song, frames);
  if (!song.motifCandidates?.length) return first;
  function support(returns) {
    // Suggested extensions do not count as independent evidence. Score the
    // contour on each actual statement, and test removal of the strongest.
    let total = 0, strongest = 0;
    for (const n of returns) {
      if (n.extra) continue;
      total += n.fit;
      strongest = Math.max(strongest, n.fit);
    }
    return { total, withoutBest: total - strongest };
  }
  const baseline = support(first).total;
  let best = baseline, selected = first;
  for (const candidate of song.motifCandidates) {
    const motif = candidate.motif;
    if (!motif || motif === song.motif || motif.occ.length < 3) continue;
    // JSON round trips lose object identity. Compare the observed rows.
    if (song.motif && motif.occ.length === song.motif.occ.length &&
        motif.occ.every(([t,p],i)=>t===song.motif.occ[i][0]&&p===song.motif.occ[i][1])) continue;
    const alternatives = evaluate({ ...song, motif }, frames);
    const { withoutBest } = support(alternatives);
    if (withoutBest > best) {
      selected = alternatives;
      best = withoutBest;
    }
  }
  return selected;
}
