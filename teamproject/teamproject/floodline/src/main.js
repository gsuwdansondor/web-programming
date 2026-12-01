
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const game = Floodline;
  const sound = createSound();
  const ui = Object.fromEntries([
    'screen','title','hud','dialog','play','trial','resume','retry','restart','menu',
    'touch','objective','cover','sound','pause','timer','water','meter','prompt',
    'radio','best','action-key','action-text','speaker','line','distance','destination',
    'dialog-kicker','dialog-title','dialog-text','score','result-detail','sector','checkpoint',
    'chapter-title','chapter-summary','chapter-select','next','clock-label','task-meter','task-label','task-progress'
  ].map(id => [id, $(id)]));
  const bindings = {
    KeyW:'up', ArrowUp:'up', KeyS:'down', ArrowDown:'down',
    KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
    ShiftLeft:'sprint', ShiftRight:'sprint', Space:'jump', KeyE:'use'
  };
  const active = new Map();
  const pulses = new Set();
  const lines = {
    start: ['MIN-JUN', 'Ji-won? I’m on the tram. Get onto the shop roof. I can see its lights.'],
    shops: ['MIN-JUN', 'Across the market. The scaffold to your right is still up. Or sprint and jump the gap on your left.'],
    junction: ['MIN-JUN', 'The street’s gone. Get on the orange hoist and press the switch. It crosses to the maintenance roof.'],
    depot: ['JI-WON', 'I’m across. I see the lights now. Going up to the station.'],
    station: ['MIN-JUN', 'I’m at the open door. The driver says we’re out of time.']
  };
  const sectors = ['Street roofs','Market district','Crane dock','Maintenance roof','Evacuation station'];
  const hints = {
    climb:['SPACE','Climb ledge'],
    jump:['SHIFT + SPACE','Sprint and jump the gap'],
    split:['','Roof gap left · Scaffold right'],
    stepOn:['','Step onto the orange hoist'],
    launch:['E','Send the hoist across'],
    ride:['','Ride to the other dock'],
    exit:['','Step off onto the maintenance roof'],
    wait:['','The hoist is returning'],
    board:['E','Board the tram'],
    pump:['E','Start pump'],
    drain:['','Let the pumps lower the water'],
    access:['E','Open the tower access door'],
    signal:['HOLD E','Keep the signal active'],
    approach:['','Helicopter approaching'],
    helicopter:['E','Board the helicopter']
  };
  const recordKey = 'floodline:records:v1';
  const progressKey = 'floodline:campaign:v1';
  let cleared = readProgress();
  let selected = Math.min(cleared,game.chapters.length-1);
  let records = readRecords();
  let run = game.createRun();
  let renderer;
  let lastHint = '';
  let lastRadio = '';
  let radioUntil = 0;
  let checkpointUntil = 0;
  let paused = false;
  let lastFrame = performance.now();
  let accumulator = 0;
  let soundUpdate = 0;
  let shownDialog = '';

  function readProgress() {
    try {
      const value = Number(localStorage.getItem(progressKey));
      return Number.isInteger(value) && value >= 0 && value <= game.chapters.length ? value : 0;
    } catch {
      return 0;
    }
  }

  function clearChapter() {
    if (run.mode !== 'story' || run.chapter >= game.chapters.length) return;
    cleared = Math.max(cleared,run.chapter+1);
    try {
      localStorage.setItem(progressKey,String(cleared));
    } catch {
      // Play can continue even if this browser blocks saving.
    }
  }

  const recordSlot = (chapter,mode) => chapter ? mode+':'+chapter : mode;
  function readRecords() {
    const best = {};
    try {
      const saved = JSON.parse(localStorage.getItem(recordKey));
      game.chapters.forEach((mission,chapter) => {
        for (const mode of Object.keys(game.MODES)) {
          const key = recordSlot(chapter,mode);
          const time = saved?.[key];
          const limit = mission.duration?.[mode] ?? game.MODES[mode].duration;
          if (Number.isFinite(time) && time > 0 && time < limit) best[key] = time;
        }
      });
    } catch {
      // Keep the game usable when a browser blocks local storage.
    }
    return best;
  }

  const formatRun = seconds => seconds.toFixed(2)+' s';
  function updateRecords() {
    const best = Object.keys(game.MODES).flatMap(mode => {
      const time = records[recordSlot(selected,mode)];
      return time ? [game.MODES[mode].label+' best  '+formatRun(time)] : [];
    });
    ui.best.hidden = best.length === 0;
    ui.best.textContent = best.join('  ·  ');
  }

  function updateMenu() {
    const chapter = game.chapters[selected];
    ui['chapter-title'].textContent = chapter.title;
    ui['chapter-summary'].textContent = chapter.summary;
    ui['chapter-select'].querySelectorAll('button').forEach((button,index) => {
      const locked = index > cleared;
      button.disabled = locked;
      button.setAttribute('aria-pressed',String(index === selected));
      button.querySelector('.chapter-status').textContent = index < cleared ? 'Cleared' : locked ? 'Locked' : 'Unlocked';
      button.title = locked ? 'Clear the previous chapter in Story mode to unlock' : game.chapters[index].title;
    });
    ui.play.textContent = selected < cleared ? 'Replay story' : selected ? 'Continue story' : 'Play story';
    updateRecords();
  }

  function saveBest() {
    const { chapter, mode, elapsed, retries } = run;
    const key = recordSlot(chapter,mode);
    if (retries || (records[key] && elapsed >= records[key])) return false;
    records[key] = elapsed;
    try {
      localStorage.setItem(recordKey, JSON.stringify(records));
    } catch {
      // The current session still keeps the record.
    }
    return true;
  }

  try {
    renderer = createRenderer($('scene'),$('weather'));
  } catch (error) {
    ui.play.disabled = ui.trial.disabled = true;
    $('webgl-status').textContent = 'WebGL could not start. Open Floodline in a browser with hardware acceleration enabled.';
    console.error(error);
    return;
  }

  function clearInput() {
    active.clear();
    pulses.clear();
    ui.touch.querySelectorAll('.held').forEach(button => button.classList.remove('held'));
  }

  function start(mode, previous = null, chapter = selected) {
    if (chapter > cleared || !game.chapters[chapter]) return;
    sound.start();
    selected = chapter;
    run = game.createRun(mode, previous, chapter);
    ui['clock-label'].textContent = run.mission.clock;
    ui['task-meter'].hidden = true;
    game.begin(run);
    renderer.reset(run.player);
    paused = false;
    shownDialog = lastHint = lastRadio = '';
    accumulator = radioUntil = checkpointUntil = 0;
    clearInput();
    ui.prompt.hidden = ui.radio.hidden = ui.checkpoint.hidden = true;
    ui.title.hidden = ui.dialog.hidden = true;
    ui.hud.hidden = ui.touch.hidden = false;
    ui.cover.classList.remove('intro');
    ui.screen.focus();
  }

  function previewChapter() {
    run = game.createRun('story',null,selected);
    renderer.reset(run.player);
    updateMenu();
  }

  function menu() {
    if (run.mode === 'story' && run.stage === 'won' && cleared < game.chapters.length) selected = cleared;
    previewChapter();
    renderer.reset(run.player);
    paused = false;
    clearInput();
    ui.title.hidden = false;
    ui.dialog.hidden = ui.hud.hidden = ui.touch.hidden = true;
    ui.cover.classList.add('intro');
    ui.play.focus();
  }

  function showDialog(state) {
    if (state === shownDialog) return;
    shownDialog = state;
    ui.dialog.hidden = false;
    ui.touch.hidden = true;
    const isPause = state === 'pause';
    const won = state === 'won';
    const canRetry = state === 'lost' && Boolean(run.checkpoint);
    const story = run.mode === 'story';
    const nextChapter = won && story && run.chapter+1 < game.chapters.length;
    ui['dialog-kicker'].textContent = 'Chapter '+(run.chapter+1)+' · '+run.mission.title;
    ui['dialog-title'].textContent = isPause ? 'Paused' : won
      ? (story && !nextChapter ? 'Evacuation complete' : 'Chapter cleared') : 'Mission failed';
    ui['dialog-text'].textContent = isPause ? 'The mission clock is paused.' : won ? run.mission.win : run.result;
    ui.next.hidden = !nextChapter;
    if (nextChapter) ui.next.textContent = 'Continue to Chapter '+(run.chapter+2);
    ui.score.hidden = ui['result-detail'].hidden = !won;
    if (won) {
      clearChapter();
      const personalBest = saveBest();
      ui.score.textContent = formatRun(run.elapsed);
      const label = personalBest ? 'Personal best' : run.retries ? 'Checkpoint clear' : 'Mission clear';
      ui['result-detail'].textContent = [label, run.route].filter(Boolean).join(' · ');
    }
    ui.resume.hidden = !isPause;
    ui.retry.hidden = !canRetry;
    ui.restart.textContent = won ? 'Play again' : 'Restart mission';
    (nextChapter ? ui.next : isPause ? ui.resume : canRetry ? ui.retry : ui.restart).focus();
  }

  function setPaused(value) {
    if (run.stage !== 'playing') return;
    paused = value;
    clearInput();
    accumulator = 0;
    if (paused) showDialog('pause');
    else {
      sound.start();
      shownDialog = '';
      ui.dialog.hidden = true;
      ui.touch.hidden = false;
      ui.screen.focus();
    }
  }

  ui['chapter-select'].addEventListener('click', event => {
    const button = event.target.closest('button[data-chapter]');
    if (!button || button.disabled || run.stage !== 'ready') return;
    selected = Number(button.dataset.chapter);
    previewChapter();
  });
  ui.next.addEventListener('click', () => {
    if (run.stage === 'won' && run.mode === 'story') start('story',null,run.chapter+1);
  });
  ui.play.addEventListener('click', () => start('story'));
  ui.trial.addEventListener('click', () => start('trial'));
  ui.restart.addEventListener('click', () => start(run.mode));
  ui.retry.addEventListener('click', () => start(run.mode, run));
  ui.resume.addEventListener('click', () => setPaused(false));
  ui.pause.addEventListener('click', () => setPaused(!paused));
  ui.menu.addEventListener('click', menu);
  ui.sound.addEventListener('click', () => {
    const enabled = sound.toggle();
    ui.sound.textContent = enabled ? 'Sound on' : 'Sound off';
    ui.sound.setAttribute('aria-pressed', String(enabled));
  });

  const actions = () => new Set(active.values());
  function down(source, action) {
    if (!actions().has(action)) pulses.add(action);
    active.set(source, action);
  }

  addEventListener('keydown', event => {
    if ((event.code === 'Escape' || event.code === 'KeyP') && !event.repeat && run.stage === 'playing') {
      event.preventDefault();
      setPaused(!paused);
      return;
    }
    const action = bindings[event.code];
    if (!action || run.stage !== 'playing' || paused || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    down(event.code, action);
  });
  addEventListener('keyup', event => active.delete(event.code));
  addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused) setPaused(true);
  });

  document.querySelectorAll('[data-control]').forEach(button => {
    const action = button.dataset.control;
    button.addEventListener('pointerdown', event => {
      if (run.stage !== 'playing' || paused) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      down(event.pointerId, action);
      button.classList.add('held');
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      button.addEventListener(type, event => {
        active.delete(event.pointerId);
        if (!actions().has(action)) button.classList.remove('held');
      });
    }
  });

  function readInput() {
    const held = actions();
    return {
      up:held.has('up'), down:held.has('down'), left:held.has('left'), right:held.has('right'),
      sprint:held.has('sprint'), jumpHeld:held.has('jump'),
      jumpPressed:pulses.has('jump'), usePressed:pulses.has('use'), useHeld:held.has('use')
    };
  }

  function updateHUD(now, locator) {
    const remaining = Math.max(0, Math.ceil(run.duration-run.elapsed));
    const label = Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
    if (ui.timer.textContent !== label) ui.timer.textContent = label;
    ui.timer.classList.toggle('warning', remaining < 20);
    const level = run.water.toFixed(1)+' m';
    if (ui.water.textContent !== level) ui.water.textContent = level;
    const limit = run.mission.water?.[1] ?? 8.62;
    ui.meter.style.setProperty('--fill', Math.min(100,run.water/limit*100)+'%');
    const sector = (run.mission.sectors ?? sectors)[run.beat];
    if (ui.sector.textContent !== sector) ui.sector.textContent = sector;

    const playing = run.stage === 'playing' && !paused;
    const task = run.chapter === 1 || (run.chapter === 2 && run.beat === 4);
    ui['task-meter'].hidden = !(playing && task);
    if (playing && task) {
      const pumps = Number(Boolean(run.state.pumps & 1))+Number(Boolean(run.state.pumps & 2));
      const signal = run.state.signal/(run.mission.signalTime ?? 1);
      ui['task-label'].textContent = run.chapter === 1 ? 'Pumps '+pumps+' / 2'
        : signal >= 1 ? 'Rescue signal sent' : 'Rescue signal '+Math.floor(signal*100)+'%';
      ui['task-progress'].value = run.chapter === 1 ? pumps/2 : signal;
    }
    const newHint = playing ? game.hint(run) : '';
    if (newHint !== lastHint) {
      lastHint = newHint;
      ui.prompt.hidden = !newHint;
      if (newHint) {
        const [key, text] = hints[newHint];
        ui['action-key'].textContent = key;
        ui['action-key'].hidden = !key;
        ui['action-text'].textContent = text;
      }
    }
    ui.objective.hidden = !playing || locator.hidden || newHint === 'board' || newHint === 'launch';
    if (!ui.objective.hidden) {
      ui.objective.style.left = locator.x+'%';
      ui.objective.style.top = locator.y+'%';
      const label = (locator.behind ? '↓ ' : '')+locator.name;
      if (ui.destination.textContent !== label) ui.destination.textContent = label;
      ui.distance.textContent = locator.distance+' m';
    }
    if (run.radio && lastRadio !== run.radio) {
      lastRadio = run.radio;
      const [speaker, line] = (run.mission.radio ?? lines)[run.radio];
      ui.speaker.textContent = speaker+' · RADIO';
      ui.line.textContent = line;
      radioUntil = now+7200;
    }
    ui.radio.hidden = !playing || now > radioUntil;
    ui.checkpoint.hidden = !playing || now > checkpointUntil;
  }

  function frame(now) {
    const dt = Math.min(.05, Math.max(0,(now-lastFrame)/1000));
    lastFrame = now;
    if (!paused && (run.stage === 'playing' || run.stage === 'won')) {
      accumulator += dt;
      while (accumulator >= game.STEP) {
        game.update(run, readInput());
        pulses.clear();
        accumulator -= game.STEP;
      }
    }
    for (const event of run.events) {
      sound.play(event);
      if (event === 'checkpoint') checkpointUntil = now+2200;
    }
    run.events.length = 0;
    if (now > soundUpdate) {
      sound.mix(Math.min(1,run.elapsed/run.duration), paused);
      soundUpdate = now+110;
    }
    const locator = renderer.render(run, now/1000, dt);
    if (run.stage !== 'ready') updateHUD(now, locator);
    if (run.stage === 'lost') showDialog('lost');
    if (run.stage === 'won' && run.ending >= 3.45) showDialog('won');
    requestAnimationFrame(frame);
  }

  previewChapter();
  requestAnimationFrame(frame);
})();
