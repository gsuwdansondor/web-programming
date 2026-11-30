import { deploymentUrl } from './online-config.mjs';

const $ = id => document.getElementById(id);
const form = $('room-form');
const board = $('online-board');
const codeField = $('room-code');
const message = $('room-message');
const validCode = /^[A-HJ-NP-Z2-9]{6}$/;
const storageKey = 'memory-match-live-duel-v1';
let inviteCode = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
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

function showLobby() {
  unsubscribeRoom?.();
  unsubscribeRoom = undefined;
  session = state = null;
  feedKey = '';
  inviteCode = '';
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url);
  remember(null);
  board.replaceChildren();
  $('lobby').hidden = false;
  $('lobby-title').textContent = 'Find a game';
  $('create-room-options').hidden = false;
  codeField.value = '';
  $('online-room').hidden = true;
  $('nickname').focus();
}

const mayPlay = room => room?.status === 'playing' && room.phase === 'playing' && room.viewer === room.turn;

function render(room) {
  if (!session || room.code !== session.code || (state && room.version < state.version)) return;
  state = room;
  const waiting = room.status === 'waiting';
  const finished = room.status === 'finished';
  $('active-code').textContent = room.code;
  $('invite').hidden = !waiting;
  const invite = new URL(location.href);
  invite.searchParams.set('room', room.code);
  $('invite-link').value = invite.href;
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
    if ([401, 404].includes(error?.data?.status)) showLobby();
    notice(message, errorText(error));
  });
}

async function join(event) {
  event.preventDefault();
  if (!client || pending) return;
  const name = $('nickname').value.trim();
  const code = codeField.value.trim().toUpperCase();
  const isJoin = Boolean(inviteCode) || event.submitter?.value === 'join' || (!event.submitter && Boolean(code));
  if (isJoin && !validCode.test(code)) {
    notice(message, 'Enter a valid six-character room code.');
    codeField.focus();
    return;
  }

  pending = true;
  $('create-room').disabled = $('join-room').disabled = true;
  try {
    const seatToken = token();
    const room = isJoin
      ? await client.mutation('rooms:joinRoom', { code, name, token: seatToken })
      : await client.mutation('rooms:createRoom', { name, difficulty: $('difficulty').value, token: seatToken });
    watchSeat({ code: room.code, token: seatToken });
    render(room);
    notice(message, '');
    $('room-heading').focus();
  } catch (error) {
    notice(message, errorText(error));
  } finally {
    $('create-room').disabled = $('join-room').disabled = false;
    pending = false;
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

if (validCode.test(inviteCode)) {
  codeField.value = inviteCode;
  $('lobby-title').textContent = 'Join room ' + inviteCode;
  $('create-room-options').hidden = true;
} else inviteCode = '';

form.addEventListener('submit', join);
board.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!mayPlay(state) || !button || button.getAttribute('aria-disabled') === 'true') return;
  move('rooms:playCard', { index: Number(button.dataset.index), version: state.version });
});
$('leave-room').addEventListener('click', () => { showLobby(); notice(message, ''); });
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

if (deploymentUrl && globalThis.convex?.ConvexClient) {
  client = new globalThis.convex.ConvexClient(deploymentUrl);
  $('refresh-results').hidden = true;
  client.onUpdate('rooms:latestMatches', {}, rows => {
    $('connection').dataset.online = 'true';
    notice($('connection'), 'Connected to live rooms');
    results(rows);
  }, error => notice($('connection'), errorText(error)));
  client.subscribeToConnectionState(connection => {
    $('connection').dataset.online = String(connection.isWebSocketConnected);
    notice($('connection'), connection.isWebSocketConnected ? 'Connected to live rooms' : 'Connecting to live rooms…');
  });
  const saved = loadSeat();
  if (saved && (!inviteCode || inviteCode === saved.code)) watchSeat(saved);
} else {
  $('create-room').disabled = $('join-room').disabled = true;
  $('refresh-results').hidden = true;
  notice($('connection'), deploymentUrl ? 'The live room client could not load. Refresh to try again.' : 'Live rooms are waiting for server setup.');
  notice($('results-status'), 'Results appear once the live room server is connected.');
}
