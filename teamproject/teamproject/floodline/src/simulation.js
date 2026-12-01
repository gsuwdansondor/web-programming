
const Floodline = (() => {
  'use strict';

  const STEP = 1 / 120;
  const { chapters } = FloodlineCampaign;
  const MODES = {
    story: { label: 'Story', duration: 150, checkpoint: true },
    trial: { label: 'Time Trial', duration: 75, checkpoint: false }
  };
  const SPAWN = { x: 0, y: 3.1, z: 7.6, surface: 'start' };
  const CHECKPOINT = { x: 0, y: 7.2, z: -30, surface: 'junction' };
  const HOIST = { x: 0, y: 7.2, near: -39.8, far: -48.2, depth: 3.6, width: 3.9, travel: 2.8, hold: 4 };
  const TRAM = { x: 0, y: 9.55, z: -95.5 };
  const platforms = [
    { id: 'start',    x1: -5.8, x2: 5.8,  z1: 1,    z2: 13,   top: 3.1 },
    { id: 'shops',    x1: -6.3, x2: 6.3,  z1: -10,  z2: 1,    top: 5.15 },
    { id: 'ledge',    x1: -6.3, x2: -1.8, z1: -12,  z2: -10,  top: 5.15 },
    { id: 'west',     x1: -7.8, x2: -1.1, z1: -25,  z2: -16,  top: 5.35 },
    { id: 'east',     x1: 3.6,  x2: 7.5,  z1: -21.6,z2: -10,  top: 5.20 },
    { id: 'bridge',   x1: 1.7,  x2: 7.5,  z1: -25,  z2: -21.6,top: 5.20 },
    { id: 'junction', x1: -8.6, x2: 8.6,  z1: -38,  z2: -25,  top: 7.2 },
    { id: 'depot',    x1: -8.8, x2: 8.8,  z1: -66,  z2: -50,  top: 7.2 },
    { id: 'upper',    x1: -8.8, x2: -1.8, z1: -77,  z2: -60,  top: 9.2 },
    { id: 'walkway',  x1: 2.0,  x2: 7.4,  z1: -74,  z2: -66,  top: 7.23 },
    { id: 'service',  x1: 2.0,  x2: 7.4,  z1: -80,  z2: -74,  top: 8.95 },
    { id: 'station',  x1: -8.6, x2: 8.6,  z1: -101, z2: -80,  top: 9.55 }
  ];

  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const floodLevel = (elapsed, duration) => 0.32 + 8.3 * elapsed / duration;
  const inside = (surface, x, z, margin = 0) =>
    x > surface.x1 - margin && x < surface.x2 + margin &&
    z > surface.z1 - margin && z < surface.z2 + margin;

  function createRun(mode = 'story', previous = null, chapter = previous?.chapter ?? 0) {
    const setting = MODES[mode];
    const mission = chapters[chapter];
    if (!setting || !mission) throw new Error('Unknown mission or mode');
    const saved = setting.checkpoint && previous?.chapter === chapter && previous.checkpoint;
    const start = saved ? (mission.checkpoint ?? CHECKPOINT) : (mission.spawn ?? SPAWN);
    const elapsed = saved ? saved.elapsed : 0;
    const duration = mission.duration?.[mode] ?? setting.duration;
    const hoist = chapter === 0 ? {
      cycle: -1, z: HOIST.near, phase: 'near',
      surface: { id: 'hoist', x1: -HOIST.width/2, x2: HOIST.width/2,
        z1: HOIST.near-HOIST.depth/2, z2: HOIST.near+HOIST.depth/2, top: HOIST.y }
    } : null;
    const state = saved?.state ? { ...saved.state } : { pumps: 0, signal: 0, approach: 0 };
    return {
      player: { ...start, vx: 0, vy: 0, vz: 0, yaw: 0,
        grounded: true, coyote: 0.10, buffer: 0, stride: 0, lastStep: 0, mantle: null },
      stage: 'ready', mode, chapter, mission, duration, elapsed, state,
      water: saved?.water ?? mission.water?.[0] ?? floodLevel(elapsed, duration),
      hoist, surfaces: hoist ? [...platforms, hoist.surface] : mission.platforms,
      beat: saved?.beat ?? 0, checkpoint: saved || null, retries: saved ? previous.retries+1 : 0,
      route: saved ? saved.route : '', radio: '', result: '', ending: 0, events: []
    };
  }

  function begin(run) {
    run.stage = 'playing';
    run.radio = run.checkpoint ? (run.chapter === 1 ? 'drain' : run.chapter === 2 ? 'tower' : 'junction') : 'start';
    run.events.push('radio');
  }

  const nearTram = p => p.surface === 'station' && p.grounded &&
    Math.abs(p.x-TRAM.x) < 1.57 && Math.abs(p.z-TRAM.z) < 1.18;

  function waypoint(run) {
    const p = run.player;
    const { chapter, mission, state } = run;
    if (chapter === 1) {
      if (p.surface === 'pumpEntry') return { x:0, y:mission.switches[0].y+.55, z:-7, label:'Control deck' };
      if (state.pumps !== 3) {
        const next = mission.switches.filter((_,i) => !(state.pumps & (1<<i)))
          .sort((a,b) => Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
        return { ...next, y:next.y+1.26 };
      }
      if (run.beat < 3 && p.surface !== 'channel') return { ...mission.gate, y:mission.gate.y+.65 };
      return p.surface === 'channel'
        ? { x:0, y:5.35, z:-43, label:'Service stairs' } : mission.exit;
    }
    if (chapter === 2) {
      if (state.signal >= mission.signalTime) return { ...mission.exit, y:mission.exit.y+1.55 };
      if (run.beat < 4) {
        return [
          { x:0, y:9, z:-7, label:'Transmitter roof' },
          { x:-2, y:10.8, z:-20, label:'Cable gap' },
          p.surface === 'terrace'
            ? { x:-2, y:11, z:-33, label:'Jump the gap' }
            : { x:0, y:12.75, z:-45, label:'Broadcast deck' },
          { x:0, y:14.6, z:-56, label:'Helipad' }
        ][run.beat];
      }
      return { ...mission.beacon, y:mission.beacon.y+1.25 };
    }
    switch (run.beat) {
      case 0:
        return { x: 0, y: 5.6, z: 1, label: 'Shop roof' };
      case 1:
        return run.route
          ? { x: p.x < 0 ? -4 : 4.5, y: 7.65, z: -25, label: 'Crane dock' }
          : { x: 5.5, y: 5.64, z: -10, label: 'Scaffold' };
      case 2:
        return p.surface === 'hoist' && run.hoist.phase !== 'near'
          ? { x: 0, y: 7.95, z: -51.5, label: 'Maintenance roof' }
          : { x: 0, y: 7.75, z: -38, label: 'Crane hoist' };
      case 3:
        return { x: p.x < -2.1 ? -4.2 : 4.6, y: 10.05, z: -80, label: 'Station' };
      default:
        return { ...TRAM, y: TRAM.y+2.95, label: 'Tram' };
    }
  }

  function findMantle(run, dx, dz) {
    const p = run.player;
    for (const distance of [0.5, 0.85, 1.2, 1.55]) {
      const x = p.x + dx * distance;
      const z = p.z + dz * distance;
      const surface = run.surfaces.find(item => item.id !== 'hoist' &&
        item.top > p.y + 0.38 && item.top < p.y + 2.45 && inside(item, x, z, -0.16));
      if (surface) return { x, y: surface.top, z, surface };
    }
    return null;
  }

  function hint(run) {
    const p = run.player;
    if (run.chapter) {
      const task = chapterHint(run);
      if (task) return task;
      if (!p.mantle && findMantle(run, Math.sin(p.yaw), -Math.cos(p.yaw))) return 'climb';
      return run.chapter === 2 && p.surface === 'terrace' && p.z < -28.55 ? 'jump' : '';
    }
    if (nearTram(p)) return 'board';
    if (p.surface === 'hoist') {
      if (run.hoist.phase === 'near') return 'launch';
      if (run.hoist.phase === 'far') return 'exit';
      return 'ride';
    }
    if (p.surface === 'junction' && Math.abs(p.x) < 2.45 && p.z < -35.5) {
      return run.hoist.phase === 'near' ? 'stepOn' : 'wait';
    }
    if (p.mantle) return '';
    if (findMantle(run, Math.sin(p.yaw), -Math.cos(p.yaw))) return 'climb';
    const atMarketGap = p.surface === 'ledge' && p.z < -10.9;
    const atDepotGap = p.surface === 'upper' && p.z < -75.8;
    if (atMarketGap || atDepotGap) return 'jump';
    if (p.surface === 'shops' && p.z < -5.3 && !run.route) return 'split';
    return '';
  }

  function moveHoist(run, dt) {
    const h = run.hoist;
    if (!h || h.cycle < 0) return;
    const p = run.player;
    const old = h.z;
    h.cycle += dt;
    const { travel, hold, near, far, depth } = HOIST;
    if (h.cycle < travel) {
      h.phase = 'out';
      h.z = mix(near, far, ease(h.cycle/travel));
    } else if (h.cycle < travel+hold) {
      if (h.phase !== 'far') run.events.push('dock');
      h.phase = 'far';
      h.z = far;
    } else if (h.cycle < 2*travel+hold) {
      h.phase = 'back';
      h.z = mix(far, near, ease((h.cycle-travel-hold)/travel));
    } else {
      h.phase = 'near';
      h.z = near;
      h.cycle = -1;
      run.events.push('dock');
    }
    h.surface.z1 = h.z-depth/2;
    h.surface.z2 = h.z+depth/2;
    if (p.grounded && p.surface === 'hoist') p.z += h.z-old;
  }

  function moveHorizontal(run, dt) {
    const p = run.player;
    const blocked = (x, z) => run.surfaces.some(s => p.y < s.top - 0.065 && inside(s, x, z, 0.22));
    const x = p.x + p.vx * dt;
    const z = p.z + p.vz * dt;
    if (!blocked(x, p.z)) p.x = x;
    else p.vx = 0;
    if (!blocked(p.x, z)) p.z = z;
    else p.vz = 0;
  }

  function saveCheckpoint(run) {
    if (!MODES[run.mode].checkpoint || run.checkpoint) return;
    run.checkpoint = {
      elapsed: run.elapsed, route: run.route, beat: run.beat,
      water: run.water, state: { ...run.state }
    };
    run.events.push('checkpoint');
  }

  function radio(run, message) {
    run.radio = message;
    run.events.push('radio');
  }

  function checkProgress(run, id) {
    if (run.chapter === 1) {
      if (id === 'control' && run.beat === 0) run.beat = 1;
      if (id === 'spillway' && run.beat === 2) {
        run.beat = 3;
        radio(run,'stairs');
      }
      return;
    }
    if (run.chapter === 2) {
      const beat = { stairs:1, terrace:2, tower:3, helipad:4 }[id];
      if (!beat || beat <= run.beat) return;
      run.beat = beat;
      if (id === 'terrace') radio(run,'terrace');
      if (id === 'tower') {
        radio(run,'tower');
        saveCheckpoint(run);
      }
      return;
    }
    if (!run.route && (id === 'west' || id === 'east')) run.route = id === 'west' ? 'Roof gap' : 'Scaffold';
    const beat = { shops: 1, junction: 2, depot: 3, station: 4 }[id];
    if (!beat || beat <= run.beat) return;
    run.beat = beat;
    radio(run,id);
    if (id === 'junction') saveCheckpoint(run);
  }

  function groundPlayer(run, surface) {
    const p = run.player;
    p.y = surface.top;
    p.vy = 0;
    p.grounded = true;
    p.coyote = 0.10;
    p.surface = surface.id;
    checkProgress(run, surface.id);
  }

  function movePlayer(run, input, dt) {
    const p = run.player;
    const x = Number(Boolean(input.right)) - Number(Boolean(input.left));
    const z = Number(Boolean(input.down)) - Number(Boolean(input.up));
    const length = Math.hypot(x, z) || 1;
    if (input.jumpPressed) p.buffer = 0.13;
    else p.buffer = Math.max(0, p.buffer - dt);
    if (p.mantle) {
      const m = p.mantle;
      m.time += dt;
      const t = clamp(m.time / 0.47, 0, 1);
      p.y = mix(m.from.y, m.to.y, 1-(1-t)**3) + Math.sin(t*Math.PI)*0.29;
      p.x = mix(m.from.x, m.to.x, t*t);
      p.z = mix(m.from.z, m.to.z, t*t);
      if (t === 1) {
        p.mantle = null;
        groundPlayer(run, m.to.surface);
      }
      return;
    }

    if (x || z) p.yaw = Math.atan2(x, -z);
    if (p.buffer > 0) {
      const ledge = findMantle(run, Math.sin(p.yaw), -Math.cos(p.yaw));
      if (ledge && (p.grounded || p.vy > -3.5)) {
        p.mantle = { from: { x: p.x, y: p.y, z: p.z }, to: ledge, time: 0 };
        p.vx = p.vy = p.vz = p.buffer = p.coyote = 0;
        p.grounded = false;
        run.events.push('climb');
        return;
      }
      if (p.grounded || p.coyote > 0) {
        p.vy = 8.15;
        p.grounded = false;
        p.coyote = p.buffer = 0;
        run.events.push('jump');
      }
    }

    const speed = input.sprint ? 8.8 : 5.25;
    const response = p.grounded ? 16 : 5.1;
    const acceleration = 1 - Math.exp(-response * dt);
    p.vx = mix(p.vx, x/length * speed, acceleration);
    p.vz = mix(p.vz, z/length * speed, acceleration);

    const prevY = p.y;
    const prevGrounded = p.grounded;
    moveHorizontal(run, dt);
    p.vy -= (p.vy > 0 && !input.jumpHeld ? 33 : 22) * dt;
    p.y += p.vy * dt;

    const surface = p.vy <= 0 && run.surfaces.find(s =>
      prevY >= s.top - 0.055 && p.y <= s.top && inside(s, p.x, p.z, 0.13));
    if (surface) {
      if (!prevGrounded && p.vy < -3) run.events.push('land');
      groundPlayer(run, surface);
      p.stride += Math.hypot(p.vx, p.vz) * dt * 0.87;
      const nextStep = Math.floor(p.stride * 2);
      if (nextStep > p.lastStep) {
        p.lastStep = nextStep;
        run.events.push('step');
      }
    } else {
      p.grounded = false;
      p.surface = '';
      p.coyote = Math.max(0, p.coyote - dt);
    }
  }

  const within = (p, spot, radius = 1.55) => p.grounded &&
    Math.abs(p.y-spot.y) < .38 && Math.hypot(p.x-spot.x,p.z-spot.z) < radius;

  function chapterHint(run) {
    const { player:p, mission, state } = run;
    if (run.chapter === 1) {
      const switchIndex = mission.switches.findIndex((spot,i) => within(p,spot) && !(state.pumps & (1<<i)));
      if (switchIndex >= 0) return 'pump';
      if (state.pumps === 3 && within(p,mission.exit)) return 'access';
      if (p.surface === 'control' && p.z < -21 && Math.abs(p.x) < 2.5 && run.water > mission.gate.y-.1) return 'drain';
      return '';
    }
    if (state.signal < mission.signalTime && within(p,mission.beacon,1.65)) return 'signal';
    if (state.signal >= mission.signalTime && state.approach < mission.approachTime) return 'approach';
    if (state.approach >= mission.approachTime && within(p,mission.exit,1.85)) return 'helicopter';
    return '';
  }

  function updateWater(run, dt) {
    const { chapter, mission, elapsed, duration, state } = run;
    if (!chapter) {
      run.water = floodLevel(elapsed,duration);
    } else if (chapter === 1 && state.pumps === 3) {
      const goal = mission.drained + .55*elapsed/duration;
      run.water = mix(run.water,goal,1-Math.exp(-dt*1.28));
    } else {
      run.water = mix(...mission.water,elapsed/duration);
    }
  }

  function win(run) {
    run.stage = 'won';
    run.events.push('win');
  }

  function advanceChapter(run, input, dt) {
    const { player:p, mission, state } = run;
    if (run.chapter === 1) {
      if (!input.usePressed) return;
      const index = mission.switches.findIndex(spot => within(p,spot));
      if (index >= 0 && !(state.pumps & (1<<index))) {
        state.pumps |= 1<<index;
        run.events.push('pump');
        if (state.pumps === 3) {
          run.beat = Math.max(2,run.beat);
          radio(run,'drain');
          saveCheckpoint(run);
        } else radio(run,'pumpOne');
      } else if (state.pumps === 3 && within(p,mission.exit)) win(run);
      return;
    }
    if (state.signal < mission.signalTime) {
      const transmitting = input.useHeld && within(p,mission.beacon,1.65);
      const delta = transmitting ? dt : -dt*.7;
      state.signal = clamp(state.signal+delta,0,mission.signalTime);
      if (state.signal === mission.signalTime) {
        radio(run,'signal');
        run.events.push('signal');
      }
      return;
    }
    if (state.approach < mission.approachTime) {
      state.approach = Math.min(state.approach+dt,mission.approachTime);
      if (state.approach === mission.approachTime) {
        radio(run,'landing');
        run.events.push('dock');
      }
      return;
    }
    if (input.usePressed && within(p,mission.exit,1.85)) win(run);
  }

  function update(run, input, dt = STEP) {
    if (run.stage === 'won') {
      run.ending = Math.min(run.ending + dt, 4);
      return;
    }
    if (run.stage !== 'playing') return;
    run.elapsed += dt;
    updateWater(run,dt);
    moveHoist(run, dt);
    movePlayer(run, input, dt);
    const p = run.player;

    if (run.elapsed >= run.duration || p.y < run.water - 0.09) {
      run.stage = 'lost';
      run.result = run.elapsed >= run.duration ? run.mission.loss : 'The current swept you off the route.';
      run.events.push('lose');
      return;
    }
    if (run.chapter) {
      advanceChapter(run,input,dt);
      return;
    }
    if (!input.usePressed) return;
    if (nearTram(p)) win(run);
    else if (p.surface === 'hoist' && run.hoist.phase === 'near') {
      run.hoist.cycle = 0;
      run.hoist.phase = 'out';
      run.events.push('hoist');
    }
  }

  return { MODES, chapters, STEP, SPAWN, TRAM, HOIST, platforms, clamp, mix, createRun, begin, nearTram, waypoint, hint, update };
})();
