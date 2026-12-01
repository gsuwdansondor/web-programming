import { dailyDate, difficulties, loadRecords } from './arcade-data.mjs?v=1';

const get = (id) => document.getElementById(id);
const dateLabel = get('daily-date');
const recordsPage = get('records');

function showTable(id, rows, firstColumn) {
  if (!rows.length) return;
  const table = document.createElement('table');
  const headings = table.createTHead().insertRow();
  for (const label of [firstColumn, 'Best score', 'Fewest moves', 'Fastest clear']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    headings.append(cell);
  }
  const body = table.createTBody();
  for (const [label, best] of rows) {
    const row = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    for (const value of [best.points, best.moves, best.seconds + 's']) {
      row.insertCell().textContent = value;
    }
  }
  get(id).replaceChildren(table);
}

export function showRecords() {
  const saved = loadRecords();
  if (dateLabel) {
    const date = dailyDate();
    dateLabel.textContent = date + ' UTC';
    const best = saved.daily[date];
    get('daily-best').textContent = best
      ? `Today’s best · ${best.points} points · ${best.moves} moves · ${best.seconds}s`
      : 'Your daily best will appear here after a clear.';
  }
  if (recordsPage) {
    for (const mode of ['timed', 'practice']) {
      const rows = Object.entries(difficulties).map(([key, label]) => [
        label, saved.best[`${mode}:${key}`],
      ]).filter(([, best]) => best);
      showTable(mode + '-records', rows, 'Difficulty');
    }
    showTable('daily-records', Object.entries(saved.daily).sort(([a], [b]) => b.localeCompare(a)), 'UTC date');
  }
}
if (dateLabel || recordsPage) {
  showRecords();
  window.addEventListener('pageshow', showRecords);
}

const tutorial = get('tutorial-board');
if (tutorial) {
  const symbols = ['★', '☾', '★', '☾'];
  const status = get('tutorial-status');
  let open = [];
  const matched = new Set();
  let timer;

  function draw() {
    for (const [index, button] of [...tutorial.children].entries()) {
      const visible = open.includes(index) || matched.has(index);
      button.textContent = visible ? symbols[index] : '?';
      const name = symbols[index] === '★' ? 'star' : 'moon';
      button.setAttribute('aria-label', visible ? `Card ${index + 1}: ${name}` : `Reveal card ${index + 1}`);
      button.setAttribute('aria-pressed', String(visible));
      button.disabled = matched.has(index);
    }
  }

  symbols.forEach((symbol, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      if (open.length === 2 || open.includes(index)) return;
      open.push(index);
      if (open.length === 1) {
        status.textContent = 'Choose a second card.';
      } else if (symbols[open[0]] === symbol) {
        open.forEach((card) => matched.add(card));
        open = [];
        status.textContent = matched.size === symbols.length ? 'Both pairs found!' : 'Match! Find the last pair.';
        draw();
        (tutorial.querySelector('button:not(:disabled)') || get('tutorial-reset')).focus();
        return;
      } else {
        status.textContent = 'Those cards don’t match. Try again.';
        timer = setTimeout(() => {
          open = [];
          draw();
        }, 800);
      }
      draw();
    });
    tutorial.append(button);
  });
  get('tutorial-reset').addEventListener('click', () => {
    clearTimeout(timer);
    open = [];
    matched.clear();
    status.textContent = 'Find both pairs on this four-card board.';
    draw();
    tutorial.firstElementChild.focus();
  });
  draw();
}
