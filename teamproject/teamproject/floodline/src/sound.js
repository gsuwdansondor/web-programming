
function createSound() {
  let context, master, ambience, effects, noise, rainFilter, pulse, stormGain;
  let enabled = true;

  function start() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      context = new Audio();
      master = context.createGain();
      master.gain.value = enabled ? .60 : 0;
      master.connect(context.destination);
      ambience = context.createGain();
      ambience.gain.value = .55;
      ambience.connect(master);
      effects = context.createGain();
      effects.gain.value = .78;
      effects.connect(master);
      noise = context.createBuffer(1, context.sampleRate*3, context.sampleRate);
      const samples = noise.getChannelData(0);
      let previous = 0;
      for (let i=0; i<samples.length; i++) {
        const value = Math.random()*2-1;
        previous = previous*.72 + value*.28;
        samples[i] = value*.38 + previous*.63;
      }
      const bed = context.createBufferSource();
      bed.buffer = noise;
      bed.loop = true;
      rainFilter = context.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 870;
      stormGain = context.createGain();
      stormGain.gain.value = .43;
      bed.connect(rainFilter).connect(stormGain).connect(ambience);
      bed.start();
      const hum = context.createOscillator();
      hum.type = 'sine';
      hum.frequency.value = 48;
      pulse = context.createGain();
      pulse.gain.value = .045;
      hum.connect(pulse).connect(ambience);
      hum.start();
    }
    context.resume().catch(() => {});
  }

  function tone(frequency, duration, volume, type = 'sine', end = frequency, delay = 0) {
    const now = context.currentTime+delay;
    const wave = context.createOscillator();
    const level = context.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(frequency,now);
    wave.frequency.exponentialRampToValueAtTime(end,now+duration);
    level.gain.setValueAtTime(.0001,now);
    level.gain.exponentialRampToValueAtTime(volume,now+Math.min(.035,duration/3));
    level.gain.exponentialRampToValueAtTime(.0001,now+duration);
    wave.connect(level).connect(effects);
    wave.start(now);
    wave.stop(now+duration+.01);
  }

  function rustle(type, frequency, duration, volume) {
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type=type;
    filter.frequency.value=frequency;
    const level = context.createGain();
    level.gain.setValueAtTime(.0001,now);
    level.gain.exponentialRampToValueAtTime(volume,now+.012);
    level.gain.exponentialRampToValueAtTime(.0001,now+duration);
    source.connect(filter).connect(level).connect(effects);
    source.start(now,Math.random()*Math.max(0,noise.duration-duration-.02),duration+.015);
  }

  function play(event) {
    if (!context || !enabled) return;
    switch (event) {
      case 'step':
        rustle('lowpass',420+Math.random()*210,.09,.36);
        rustle('bandpass',1300+Math.random()*700,.10,.09);
        break;
      case 'land':
        rustle('lowpass',370,.19,.65);
        tone(82,.15,.12,'sine',43);
        break;
      case 'jump':
      case 'climb':
        rustle('bandpass',event==='climb'?740:1120,.16,.26);
        break;
      case 'pump':
        rustle('bandpass',230,.75,.33);
        tone(80,.69,.14,'triangle',110);
        break;
      case 'signal':
        tone(620,.35,.11,'sine',690);
        tone(800,.44,.11,'sine',890,.32);
        rustle('lowpass',235,2.8,.46);
        break;
      case 'checkpoint':
        tone(490,.22,.052,'sine',525);
        tone(660,.25,.043,'sine',660,.13);
        break;
      case 'hoist':
        rustle('bandpass',510,.36,.24);
        rustle('lowpass',220,2.7,.44);
        tone(48,2.7,.23,'triangle',68);
        break;
      case 'dock':
        rustle('lowpass',305,.19,.49);
        tone(120,.18,.09,'triangle',63);
        break;
      case 'radio':
        rainFilter.frequency.setTargetAtTime(540,context.currentTime,.1);
        rustle('bandpass',1550,.28,.21);
        tone(1260,.075,.048,'sine',1050,.024);
        tone(850,.10,.045,'sine',810,.13);
        break;
      case 'win':
        tone(385,.55,.14,'triangle',374);
        tone(502,.71,.09,'triangle',495,.18);
        tone(62,2.1,.21,'sine',104,.27);
        rustle('lowpass',530,1.4,.26);
        break;
      case 'lose':
        rustle('lowpass',340,.58,.54);
        tone(117,.44,.17,'sine',45);
        break;
    }
  }

  function mix(danger, paused) {
    if (!context) return;
    const now = context.currentTime;
    ambience.gain.setTargetAtTime(paused ? .08 : .55,now,.13);
    pulse.gain.setTargetAtTime(.045+danger*.12,now,.35);
    stormGain.gain.setTargetAtTime(.43+danger*.12,now,.3);
    rainFilter.frequency.setTargetAtTime((paused?570:870)+danger*350,now,.57);
  }

  function toggle() {
    enabled = !enabled;
    if (enabled) start();
    if (context) master.gain.setTargetAtTime(enabled ? .60 : 0,context.currentTime,.035);
    return enabled;
  }

  return { start, play, mix, toggle };
}
