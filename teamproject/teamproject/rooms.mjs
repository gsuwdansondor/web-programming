const $ = id => document.getElementById(id);
const api = document.documentElement.dataset.apiOrigin || location.origin;
const storageKey = 'memory-match-room-v1';
const form = $('room-form');
const board = $('online-board');
const codeField = $('room-code');
const recent = $('result-rows');
const message = $('room-message');
const initialCode = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
const validCode = /^[A-HJ-NP-Z2-9]{6}$/;
let session = null;
let state = null;
let pending = false;
let polling = false;
let finishedShown = false;

if (validCode.test(initialCode)) codeField.value = initialCode;

function notice(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

async function request(path, { body, token } = {}) {
  let response;
  try {
    response = await fetch(new URL(path, api), {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(6500),
    });
  } catch {
    throw new Error('The room server could not be reached.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Open the room page from the running backend. See Backend source for the startup instructions.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error ?? 'The request did not complete.');
    error.status = response.status;
    throw error;
  }
  return result;
}

const endpoint = (code, action = '') => '/api/rooms/' + code + action;
const nameFor = player => player?.name ?? 'Waiting for player';

function storeSession(value) {
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // A browser may restrict session storage.
  }
}

function loadSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (validCode.test(saved?.code) && /^[A-Za-z0-9_-]{43}$/.test(saved.token)) return saved;
  } catch {
    return null;
  }
  return null;
}

function showLobby() {
  session = state = null;
  finishedShown = false;
  storeSession(null);
  board.replaceChildren();
  $('lobby').hidden = false;
  $('online-room').hidden = true;
  $('nickname').focus();
}

function playable(room) {
  return room?.status === 'playing' && room.phase === 'playing' && room.viewer === room.turn;
}

function render(room) {
  if (!session || room.code !== session.code || (state && room.version < state.version)) return;
  state = room;
  $('active-code').textContent = room.code;
  $('invite').hidden = room.status !== 'waiting';
  const invite = new URL(location.href);
  invite.searchParams.set('room', room.code);
  $('invite-link').value = invite.href;
  $('lobby').hidden = true;
  $('online-room').hidden = false;
  board.hidden = room.status === 'waiting';
  board.dataset.columns = room.columns;

  const scoreboard = $('duel-score');
  if (!scoreboard.childElementCount) {
    for (let seat = 0; seat < 2; seat++) {
      const item = document.createElement('li');
      item.append(document.createElement('span'), document.createElement('strong'));
      scoreboard.append(item);
    }
  }
  for (const [seat, element] of [...scoreboard.children].entries()) {
    const player = room.players[seat];
    notice(element.firstElementChild, nameFor(player) + (seat === room.viewer ? ' (you)' : ''));
    notice(element.lastElementChild, player ? player.pairs + ' pairs' : '—');
    element.dataset.active = String(room.status === 'playing' && room.turn === seat);
  }

  if (room.status === 'waiting') notice($('turn'), 'Share the link or room code with your opponent.');
  else if (room.status === 'finished') {
    const [one, two] = room.players;
    notice($('turn'), one.pairs === two.pairs ? 'Draw. Match saved.' :
      (one.pairs > two.pairs ? one.name : two.name) + ' wins. Match saved.');
    if (!finishedShown) {
      finishedShown = true;
      refreshResults();
    }
  } else if (room.phase === 'mismatch') notice($('turn'), 'No match. The turn is changing.');
  else notice($('turn'), room.turn === room.viewer ? 'Your turn. Choose a card.' : nameFor(room.players[room.turn]) + ' is choosing.');

  if (board.childElementCount !== room.cards.length) {
    const cards = room.cards.map((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.index = index;
      return button;
    });
    board.replaceChildren(...cards);
  }
  room.cards.forEach((card, index) => {
    const button = board.children[index];
    button.dataset.state = card.matched ? 'matched' : card.open ? 'open' : 'closed';
    button.setAttribute('aria-disabled', String(!playable(room) || card.open || card.matched));
    notice(button, card.symbol ?? '?');
    button.setAttribute('aria-label', 'Card ' + (index + 1) + ', ' +
      (card.matched ? 'matched ' + card.symbol : card.open ? 'revealed ' + card.symbol : 'face down'));
  });
}

async function refreshRoom() {
  if (!session || polling || pending || state?.status === 'finished') return;
  polling = true;
  const active = session;
  try {
    const room = await request(endpoint(active.code), { token: active.token });
    if (active !== session) return;
    render(room);
    notice(message, '');
  } catch (error) {
    if (active !== session) return;
    if ([401, 404].includes(error.status)) showLobby();
    notice(message, error.message);
  } finally {
    polling = false;
  }
}

async function join(event) {
  event.preventDefault();
  if (pending) return;
  const name = $('nickname').value.trim();
  const code = codeField.value.trim().toUpperCase();
  const isJoin = event.submitter?.value === 'join' || (event.submitter == null && Boolean(code));
  if (isJoin && !validCode.test(code)) {
    notice(message, 'Enter a valid six-character room code.');
    codeField.focus();
    return;
  }
  pending = true;
  $('create-room').disabled = $('join-room').disabled = true;
  try {
    const result = isJoin
      ? await request(endpoint(code, '/join'), { body: { name } })
      : await request('/api/rooms', { body: { name, difficulty: $('difficulty').value } });
    session = { code: result.room.code, token: result.token };
    storeSession(session);
    render(result.room);
    notice(message, '');
    $('room-heading').focus();
  } catch (error) {
    notice(message, error.message);
  } finally {
    $('create-room').disabled = $('join-room').disabled = false;
    pending = false;
  }
}

async function selectCard(event) {
  const button = event.target.closest('button');
  if (!button || pending || !session || !playable(state) || button.getAttribute('aria-disabled') === 'true') return;
  const active = session;
  pending = true;
  let refresh = false;
  try {
    const room = await request(endpoint(active.code, '/flip'), {
      token: active.token, body: { index: Number(button.dataset.index), version: state.version },
    });
    if (active === session) {
      render(room);
      notice(message, '');
    }
  } catch (error) {
    if (active === session) {
      notice(message, error.message);
      refresh = true;
    }
  } finally {
    pending = false;
    if (refresh) await refreshRoom();
  }
}

async function refreshResults() {
  try {
    const { results } = await request('/api/results');
    recent.replaceChildren(...results.map(result => {
      const row = document.createElement('tr');
      for (const item of [result.playerOne + ' vs ' + result.playerTwo,
        result.pairsOne + '–' + result.pairsTwo, result.difficulty, result.moves]) {
        const cell = document.createElement('td');
        cell.textContent = item;
        row.append(cell);
      }
      return row;
    }));
    $('results-table').hidden = results.length === 0;
    notice($('results-status'), results.length ? '' : 'Completed matches will appear here.');
  } catch (error) {
    notice($('results-status'), error.message);
  }
}

form.addEventListener('submit', join);
board.addEventListener('click', selectCard);
$('leave-room').addEventListener('click', () => { showLobby(); notice(message, ''); });
$('refresh-results').addEventListener('click', refreshResults);
$('copy-invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('invite-link').value);
    notice(message, 'Invite copied.');
  } catch {
    $('invite-link').select();
    notice(message, 'Copy the selected invite link.');
  }
});

session = loadSession();
if (initialCode && session?.code !== initialCode) session = null;
if (session) refreshRoom();
setInterval(refreshRoom, 700);
request('/api/health')
  .then(() => notice($('connection'), 'Room server online'))
  .catch(error => notice($('connection'), error.message));
refreshResults();
