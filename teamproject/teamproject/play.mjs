import { setupRound, stopRound } from './game.mjs?v=flow1';
import { showOnline, exitOnline, roomSeat } from './online.mjs?v=flow1';
import { showRecords } from './arcade.mjs?v=flow1';

const byId = id => document.getElementById(id);
const localModes = ['timed', 'practice', 'duel', 'daily'];
const onlineSteps = ['online', 'host', 'join', 'room'];
const homeSections = ['home', 'team', 'recording'];
let current = '';
let lastAddress = '';

function navigate(step, code = '', replace = false) {
  const url = new URL(location.href);
  url.searchParams.delete('mode');
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  url.hash = step;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  route();
}

function route() {
  if (location.href === lastAddress) return;
  const url = new URL(location.href);
  const code = (url.searchParams.get('room') || '').trim().toUpperCase();
  const oldMode = url.searchParams.get('mode');
  let step = url.hash.slice(1) || 'home';

  if (oldMode && (step === 'home' || step === 'play')) {
    return navigate(localModes.includes(oldMode) ? oldMode : oldMode === 'online' ? 'online' : 'play', '', true);
  }
  if (code && step === 'home') return navigate('join', code, true);
  const seat = roomSeat();
  if (step === 'room') {
    if (!seat || (code && seat.code !== code)) return navigate(code ? 'join' : 'online', code, true);
    if (!code) return navigate('room', seat.code, true);
  }
  if (step === 'join' && code && seat?.code === code) return navigate('room', code, true);
  if (code && step !== 'room' && step !== 'join') return navigate(step, '', true);

  const local = localModes.includes(step);
  const online = onlineSteps.includes(step);
  const home = homeSections.includes(step) || step === 'main';
  if (!home && !local && !online && step !== 'play' && step !== 'scores') return navigate('home', '', true);
  lastAddress = location.href;
  if (localModes.includes(current) && current !== step) stopRound();
  if (onlineSteps.includes(current) && !online) exitOnline();
  current = step;

  for (const id of homeSections) byId(id).hidden = !home;
  byId('play').hidden = step !== 'play';
  byId('local-stage').hidden = !local;
  byId('live-stage').hidden = !online;
  byId('scores').hidden = step !== 'scores';

  let heading;
  if (local) {
    setupRound(step);
    heading = byId('local-title');
  } else if (online) {
    showOnline(step, code, navigate);
    heading = byId('live-title');
  } else if (step === 'scores') {
    showRecords();
    heading = byId('scores-title');
  } else if (step === 'play') {
    heading = byId('mode-heading');
  }
  heading?.focus({preventScroll: true});
  if (heading || step === 'team' || step === 'recording') {
    (heading?.closest('.game-screen') || byId(step)).scrollIntoView({block: 'start', behavior: 'instant'});
  } else if (step === 'home') {
    window.scrollTo({top: 0, behavior: 'instant'});
  }
}

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  byId('main').focus();
});
window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);
route();
