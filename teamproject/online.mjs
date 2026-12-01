import { deploymentUrl } from './online-config.mjs';

const $ = id => document.getElementById(id);
const form = $('room-form');
const board = $('online-board');
const codeField = $('room-code');
const message = $('room-message');
const validCode = /^[A-HJ-NP-Z2-9]{6}$/;
const storageKey = 'memory-match-live-duel-v1';
let screen = '';
let visit = 0;
let go;
let sdkLoading;
let savedSeat = loadSeat();
let stopResults;
let stopConnection;
let client;
let session = null;
let state = null;
let unsubscribeRoom;
let pending = false;
let feedKey = '';

const notice = (node, message) => {
  if (node.textContent !== message) node.textContent = message;
};
const errorText = error => error?.data?.message ?? 'The room could not complete that action. Try again.';
const token = () => [...crypto.getRandomValues(new Uint8Array(32))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');

function remember(value) {
  savedSeat = value;
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // Play still works when the browser blocks storage.
  }
}
function loadSeat() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    return validCode.test(saved?.code) && /^[a-f0-9]{64}$/.test(saved.token) ? saved : null;
  } catch {
    return null;
  }
}

export function roomSeat() {
  return savedSeat;
}

function roomLink(code) {
  const url = new URL('index.html', location.href);
  url.searchParams.set('room', code);
  url.hash = 'join';
  return url.href;
}

function loadSDK() {
  if (globalThis.convex?.ConvexClient) return Promise.resolve();
  if (!sdkLoading) {
    sdkLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('./vendor/convex-browser-1.51.0.js', import.meta.url).href;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        sdkLoading = undefined;
        reject(new Error('The live room client could not load.'));
      };
      document.head.append(script);
    });
  }
  return sdkLoading;
}

function clearRoomView() {
  unsubscribeRoom?.();
  unsubscribeRoom = undefined;
  session = state = null;
  feedKey = '';
  board.replaceChildren();
}

export function exitOnline() {
  visit++;
  screen = '';
  clearRoomView();
  stopResults?.();
  stopConnection?.();
  stopResults = stopConnection = undefined;
  if (client) {
    client.close();
    client = undefined;
  }
}

const mayPlay = room => room?.status === 'playing' && room.phase === 'playing' && room.viewer === room.turn;

function render(room) {
  if (!session || room.code !== session.code || (state && room.version < state.version)) return;
  state = room;
  const waiting = room.status === 'waiting';
  const finished = room.status === 'finished';
  $('active-code').textContent = room.code;
  $('invite').hidden = !waiting;
  $('invite-link').value = roomLink(room.code);
  notice($('live-title'), waiting ? 'Waiting for an opponent' : finished ? 'Round result' : 'Live duel');
  $('lobby').hidden = true;
  $('online-room').hidden = false;
  board.hidden = waiting;
  board.dataset.columns = room.columns;
  notice($('round-indicator'), 'Round ' + room.round + ' · ' + room.moves + ' moves');
  $('rematch-bar').hidden = !finished;
  $('rematch').disabled = room.ready[room.viewer];
  notice($('rematch-status'), room.ready[room.viewer]
    ? 'Waiting for the other player.' : room.ready[1-room.viewer] ? 'Your opponent is ready.' : 'Keep this room for the next round.');

  const scoreboard = $('duel-score');
  if (!scoreboard.childElementCount) {
    for (let seat = 0; seat < 2; seat++) {
      const item = document.createElement('li');
      item.append(document.createElement('span'), document.createElement('strong'));
      scoreboard.append(item);
    }
  }
  for (const [seat, item] of [...scoreboard.children].entries()) {
    const player = room.players[seat];
    notice(item.firstElementChild, (player?.name ?? 'Waiting for player') + (seat === room.viewer ? ' (you)' : ''));
    notice(item.lastElementChild, player ? player.pairs + ' pairs' : '—');
    item.dataset.active = String(room.status === 'playing' && room.turn === seat);
  }

  const [one, two] = room.players;
  const instruction = waiting ? 'Share your invite link.' :
    finished ? one.pairs === two.pairs ? 'Draw. Result saved.' :
      (one.pairs > two.pairs ? one.name : two.name) + ' wins. Result saved.' :
    room.phase === 'mismatch' ? 'No match. The turn is changing.' :
    room.turn === room.viewer ? 'Your turn. Choose a card.' : room.players[room.turn].name + ' is choosing.';
  notice($('turn'), instruction);

  const last = room.feed.at(-1);
  const key = room.round + ':' + last?.version + ':' + last?.kind;
  if (key !== feedKey) {
    feedKey = key;
    $('match-feed').replaceChildren(...room.feed.map(event => {
      const item = document.createElement('li');
      item.dataset.kind = event.kind;
      item.textContent = event.text;
      return item;
    }));
  }

  if (board.childElementCount !== room.cards.length) {
    board.replaceChildren(...room.cards.map((_, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.dataset.index = index;
      return card;
    }));
  }
  room.cards.forEach((card, index) => {
    const button = board.children[index];
    button.dataset.state = card.matched ? 'matched' : card.open ? 'open' : 'closed';
    button.setAttribute('aria-disabled', String(!mayPlay(room) || card.open || card.matched));
    notice(button, card.symbol ?? '?');
    button.setAttribute('aria-label', 'Card ' + (index + 1) + ', ' +
      (card.matched ? 'matched ' + card.symbol : card.open ? 'revealed ' + card.symbol : 'face down'));
  });
}

function watchSeat(seat) {
  unsubscribeRoom?.();
  session = seat;
  remember(seat);
  unsubscribeRoom = client.onUpdate('rooms:getRoom', seat, room => {
    if (session === seat) render(room);
  }, error => {
    if (session !== seat) return;
    if ([401, 404].includes(error?.data?.status)) {
      remember(null);
      go('online', '', true);
    }
    notice(message, errorText(error));
  });
}

async function join(event) {
  event.preventDefault();
  if (!client || pending || !['host', 'join'].includes(screen)) return;
  const started = visit;
  const name = $('nickname').value.trim();
  const code = codeField.value.trim().toUpperCase();
  const isJoin = screen === 'join';
  if (isJoin && !validCode.test(code)) {
    notice(message, 'Enter a valid six-character room code.');
    codeField.focus();
    return;
  }

  pending = true;
  $('room-submit').disabled = true;
  try {
    const seatToken = token();
    const room = isJoin
      ? await client.mutation('rooms:joinRoom', { code, name, token: seatToken })
      : await client.mutation('rooms:createRoom', { name, difficulty: $('difficulty').value, token: seatToken });
    remember({ code: room.code, token: seatToken });
    if (visit === started) go('room', room.code);
    else if (screen === 'online') showResume();
  } catch (error) {
    if (visit === started) notice(message, errorText(error));
  } finally {
    pending = false;
    updateConnection();
  }
}

async function move(action, args = {}) {
  if (!session || pending) return;
  const seat = session;
  pending = true;
  try {
    const room = await client.mutation(action, { ...seat, ...args });
    if (session === seat) {
      render(room);
      notice(message, '');
    }
  } catch (error) {
    if (session === seat) notice(message, errorText(error));
  } finally {
    pending = false;
  }
}

function results(rows) {
  $('result-rows').replaceChildren(...rows.map(result => {
    const row = document.createElement('tr');
    for (const value of [result.playerOne + ' vs ' + result.playerTwo, result.pairsOne + '–' + result.pairsTwo,
      result.difficulty, result.moves, result.round]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  }));
  $('results-table').hidden = !rows.length;
  notice($('results-status'), rows.length ? '' : 'Completed matches will appear here.');
}

form.addEventListener('submit', join);
board.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!mayPlay(state) || !button || button.getAttribute('aria-disabled') === 'true') return;
  move('rooms:playCard', { index: Number(button.dataset.index), version: state.version });
});
$('rematch').addEventListener('click', () => move('rooms:readyForRematch'));
$('copy-invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('invite-link').value);
    notice(message, 'Invite copied.');
  } catch {
    $('invite-link').select();
    notice(message, 'Copy the selected invite link.');
  }
});

function updateConnection() {
  const connected = Boolean(client?.connectionState().isWebSocketConnected);
  $('connection').dataset.online = String(connected);
  notice($('connection'), connected ? 'Connected to live rooms' : 'Connecting to live rooms…');
  $('room-submit').disabled = !connected || pending;
}

function showResume() {
  $('resume-room').hidden = !savedSeat;
  $('resume-code').textContent = savedSeat ? 'Return to room ' + savedSeat.code : '';
}

export async function showOnline(step, code, navigate) {
  go = navigate;
  screen = step;
  const currentVisit = ++visit;
  clearRoomView();
  const formVisible = step === 'host' || step === 'join';
  $('live-menu').hidden = step !== 'online';
  $('lobby').hidden = !formVisible;
  $('online-room').hidden = true;
  $('results').hidden = formVisible;
  $('create-room-options').hidden = step !== 'host';
  $('join-room-options').hidden = step !== 'join';
  codeField.required = step === 'join';
  codeField.disabled = step !== 'join';
  codeField.value = step === 'join' ? code : '';
  $('live-back').href = step === 'online' ? '#play' : '#online';
  $('live-back').textContent = step === 'online' ? '← Game modes' : '← Online lobby';
  const titles = {online: 'Online duel', host: 'Create a room', join: code ? 'Join room ' + code : 'Join a room', room: 'Opening room…'};
  notice($('live-title'), titles[step]);
  notice($('room-submit'), step === 'join' ? 'Join room' : 'Create room');
  updateConnection();
  notice(message, '');
  showResume();
  if (formVisible && !$('nickname').value) $('nickname').value = $('player-name').value.trim();

  try {
    await loadSDK();
    if (visit !== currentVisit) return;
    if (!client) {
      client = new globalThis.convex.ConvexClient(deploymentUrl);
      stopResults = client.onUpdate('rooms:latestMatches', {}, results, error => notice($('results-status'), errorText(error)));
      stopConnection = client.subscribeToConnectionState(updateConnection);
    }
    updateConnection();
    if (step === 'room' && savedSeat) watchSeat(savedSeat);
  } catch {
    if (visit !== currentVisit) return;
    notice($('connection'), 'Could not connect to live rooms. Check your connection and reopen Online duel.');
    $('room-submit').disabled = true;
  }
}
