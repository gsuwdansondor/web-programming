import { create, flip, settle, hint, tick, beginPreview, endPreview } from './engine.mjs?v=arcade';
import { dailyDate, dailyRandom, saveClear, shareResult } from './arcade-data.mjs?v=1';
const $ = (id) => document.getElementById(id);
let mode = 'timed';
let daily = false;
let game,
  clock,
  reveal,
  last,
  previewEnds = 0,
  announcedResult = false,
  feedback = '',
  roundLevel,
  roundDate,
  resultText = '';
function advance() {
  const now = performance.now();
  if (game.phase === 'preview') {
    if (now >= previewEnds) {
      endPreview(game);
      tick(game, (now - previewEnds) / 1000);
      last = now;
    }
  } else {
    tick(game, (now - last) / 1000);
    last = now;
  }
}
function render() {
  const done = ['won', 'lost'].includes(game.phase),
    preview = game.phase === 'preview';
  $('pairs').textContent = game.pairs + ' / ' + game.config.pairs;
  $('moves').textContent = game.moves;
  $('points').textContent = game.points;
  $('time').textContent = game.mode === 'timed' ? Math.ceil(game.time) + 's' : '∞';
  $('time').classList.toggle('danger', game.mode === 'timed' && game.time <= 15);
  $('progress').max = game.config.pairs;
  $('progress').value = game.pairs;
  $('hint').textContent = '◎ Peek (' + game.hints + ' left)';
  $('hint').disabled = game.phase !== 'playing' || game.open.length > 0 || !game.hints;
  const combo = game.streak > 1 ? game.streak + ' MATCH STREAK' : 'FIND YOUR RHYTHM';
  $('combo').textContent = done
    ? game.phase === 'won'
      ? 'BOARD CLEARED'
      : 'TIME TO TRY AGAIN'
    : preview
      ? 'MEMORIZE THE BOARD'
      : combo;
  const turn = game.mode === 'duel'
    ? 'Player ' + (game.player + 1) + '’s turn · P1: ' + game.scores[0] +
      ' pairs / P2: ' + game.scores[1] + ' pairs.'
    : '';
  const status = done
    ? 'Round finished.'
    : preview
      ? 'Memorize the symbols. Play starts in three seconds.'
      : [turn, game.phase === 'hint'
          ? 'A quick peek. Make it count.'
          : feedback || 'Pick two cards.'].filter(Boolean).join(' ');
  if ($('status').textContent !== status) $('status').textContent = status;
  [...$('board').children].forEach((button, i) => {
    const card = game.cards[i],
      visible = card.matched || game.open.includes(i) || game.phase === 'hint' || preview;
    const className =
      'card' +
      (visible ? ' open' : '') +
      (card.matched ? ' matched' : '') +
      (game.phase === 'mismatch' && game.open.includes(i) ? ' miss' : '');
    if (button.className !== className) button.className = className;
    button.disabled = done || card.matched;
    button.setAttribute(
      'aria-label',
      visible
        ? 'Card ' + (i + 1) + ': ' + card.symbol + (card.matched ? ', matched' : '')
        : 'Reveal card ' + (i + 1),
    );
  });
  if (game.phase === 'playing' && document.activeElement === $('board')) {
    $('board').firstElementChild.focus();
  }
  $('result').hidden = !done;
  if (done) {
    clearInterval(clock);
    clearTimeout(reveal);
    const accuracy = Math.round((game.pairs / Math.max(1, game.moves)) * 100);
    let title = game.phase === 'lost' ? 'Time’s up.' : 'You made every connection.';
    let message =
      game.phase === 'lost'
        ? game.pairs +
          ' of ' +
          game.config.pairs +
          ' pairs found. Try practice to learn the patterns.'
        : game.moves + ' moves · ' + accuracy + '% matching accuracy · ' + game.points + ' points.';
    if (game.mode === 'duel') {
      title =
        game.scores[0] === game.scores[1]
          ? 'Duel tied.'
          : 'Player ' + (game.scores[0] > game.scores[1] ? 1 : 2) + ' wins the duel.';
      message = 'Final score: ' + game.scores[0] + ' – ' + game.scores[1] + ' pairs.';
    }
    $('result-icon').textContent = game.phase === 'lost' ? '↻' : '✦';
    $('result-title').textContent = title;
    $('result-copy').textContent = message;
    // Move focus once, after the result is visible, so keyboard users reach replay.
    if (!announcedResult) {
      announcedResult = true;
      const seconds = Math.max(0, Math.floor((performance.now() - previewEnds) / 1000));
      const round = {
        date: roundDate, level: roundLevel, mode: game.mode, points: game.points,
        moves: game.moves, pairs: game.pairs, total: game.config.pairs,
        seconds: game.mode === 'timed' ? Math.min(game.config.time, seconds) : seconds,
        duelScore: game.mode === 'duel' ? game.scores : null,
      };
      const saved = game.phase === 'won' && game.mode !== 'duel' ? saveClear(round) : null;
      $('result-record').textContent = saved === true ? 'Clear recorded on this device.' :
        saved === false ? 'Records are unavailable in this browser.' : '';
      resultText = shareResult(round, new URL('index.html#play', location.href).href);
      $('result-title').focus();
    }
  }
}
function choose(i) {
  advance();
  const before = game.phase;
  const pairs = game.pairs;
  const button = $('board').children[i];
  const hadFocus = document.activeElement === button;
  flip(game, i);
  if (game.pairs > pairs) {
    feedback = 'Match! ' + game.pairs + ' of ' + game.config.pairs + ' pairs found.';
  } else if (before === 'playing' && game.phase === 'mismatch') {
    feedback = 'Those cards did not match.';
  } else if (before === 'playing' && game.open.length === 1 && game.open[0] === i) {
    feedback = 'Choose a second card.';
  }
  if (before === 'playing' && game.phase === 'mismatch')
    reveal = setTimeout(() => {
      advance();
      settle(game);
      feedback = 'Choose two cards.';
      render();
    }, 800);
  render();
  if (hadFocus && button.disabled && game.phase === 'playing') {
    const cards = [...$('board').children];
    const nextCard = [...cards.slice(i + 1), ...cards.slice(0, i)].find((card) => !card.disabled);
    nextCard?.focus();
  }
}
function start() {
  clearInterval(clock);
  clearTimeout(reveal);
  announcedResult = false;
  feedback = '';
  $('result-share').hidden = true;
  $('share-status').textContent = '';
  resultText = '';
  $('local-setup').hidden = true;
  $('local-round').hidden = false;
  roundLevel = $('level').value;
  roundDate = daily ? dailyDate() : null;
  game = create(roundLevel, mode, roundDate ? dailyRandom(roundDate) : Math.random);
  if (daily) {
    game.hints = 0;
    $('challenge-label').textContent = 'Daily Challenge · ' + roundDate + ' UTC';
  }
  beginPreview(game);
  previewEnds = performance.now() + 3000;
  $('board').style.setProperty('--columns', game.config.columns);
  $('board').replaceChildren(
    ...game.cards.map((card, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML =
        '<span class="card-inner" aria-hidden="true"><span class="back">✳</span><span class="front"></span></span>';
      button.querySelector('.front').textContent = card.symbol;
      button.addEventListener('click', () => choose(i));
      return button;
    }),
  );
  last = performance.now();
  clock = setInterval(() => {
    advance();
    render();
  }, 100);
  render();
  $('board').focus();
}
$('start').addEventListener('click', start);
$('again').addEventListener('click', start);
$('share-result').addEventListener('click', async () => {
  const text = resultText;
  try {
    await navigator.clipboard.writeText(text);
    if (resultText === text) $('share-status').textContent = 'Result copied.';
  } catch {
    if (resultText !== text) return;
    $('result-share').hidden = false;
    $('result-share').value = text;
    $('result-share').focus();
    $('result-share').select();
    $('share-status').textContent = 'Copy the selected result text.';
  }
});
export function stopRound() {
  clearInterval(clock);
  clearTimeout(reveal);
  game = null;
  $('local-round').hidden = true;
  $('board').replaceChildren();
}

const titles = { timed: 'Timed', practice: 'Practice', duel: 'Local duel', daily: 'Daily challenge' };
const instructions = {
  timed: 'Memorize the three-second preview, then clear the board before time runs out.',
  practice: 'Memorize the preview, then take as long as you need to find each pair.',
  duel: 'Share one device. A match keeps your turn. A miss passes the board to the other player.',
  daily: 'Find eight pairs in 100 seconds. Everyone plays the same board today, with no peeks.',
};

export function setupRound(choice) {
  stopRound();
  daily = choice === 'daily';
  mode = daily ? 'timed' : choice;
  $('local-title').textContent = titles[choice];
  $('local-setup').hidden = false;
  $('level').disabled = daily;
  if (daily) $('level').value = 'medium';
  $('challenge-label').hidden = !daily;
  $('challenge-label').textContent = daily ? dailyDate() + ' UTC' : '';
  $('round-note').textContent = instructions[choice];
}

$('edit-setup').addEventListener('click', () => {
  setupRound(daily ? 'daily' : mode);
  $('start').focus();
});
$('hint').addEventListener('click', () => {
  advance();
  if (hint(game))
    reveal = setTimeout(() => {
      advance();
      if (game.phase === 'hint') game.phase = 'playing';
      render();
    }, 1000);
  render();
});
document.addEventListener('visibilitychange', () => {
  if (game) {
    advance();
    render();
  }
});
