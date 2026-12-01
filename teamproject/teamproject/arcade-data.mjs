export const arcadeKey = 'memory-match-arcade-v1';
export const difficulties = { easy: 'Warm-up', medium: 'Focused', hard: 'Expert' };

export function dailyDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function dailyRandom(date) {
  let state = Number(date.replaceAll('-', ''));
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(arcadeKey));
    if (saved && typeof saved === 'object' && saved.best && saved.daily) return saved;
  } catch {
    // Storage can be unavailable in private or embedded browsing contexts.
  }
  return { best: {}, daily: {} };
}

export function recordClear(records, round) {
  const table = round.date ? records.daily : records.best;
  const key = round.date || `${round.mode}:${round.level}`;
  const previous = table[key];
  table[key] = {
    points: Math.max(previous?.points ?? 0, round.points),
    moves: Math.min(previous?.moves ?? Infinity, round.moves),
    seconds: Math.min(previous?.seconds ?? Infinity, round.seconds),
  };
  if (round.date) {
    for (const date of Object.keys(table).sort().slice(0, -30)) delete table[date];
  }
  return records;
}

export function saveClear(round) {
  try {
    localStorage.setItem(arcadeKey, JSON.stringify(recordClear(loadRecords(), round)));
    return true;
  } catch {
    return false;
  }
}

export function shareResult(round, url) {
  const title = round.date ? `Daily Challenge ${round.date}` :
    `${difficulties[round.level]} · ${{ timed: 'Timed', practice: 'Practice', duel: 'Duel' }[round.mode]}`;
  const outcome = round.duelScore ? ` · Duel score ${round.duelScore.join('–')}` : '';
  return `Memory Match · ${title}\n${round.pairs}/${round.total} pairs · ${round.moves} moves · ${round.seconds}s · ${round.points} points${outcome}\n${url}`;
}
