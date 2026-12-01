
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const sources = ['campaign','simulation'].map(name =>
  readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'));
const game = runInNewContext(sources.join('\n')+'\nFloodline;');
const tick = (run, input={}) => game.update(run,input);
const advance = (run, seconds, input={}) => {
  for (let n=0;n<Math.ceil(seconds/game.STEP);n++) tick(run,input);
};
function start(chapter,mode,previous=null) {
  const run = game.createRun(mode,previous,chapter);
  game.begin(run);
  return run;
}
function move(run,x,z) {
  const p=run.player;
  for(let count=0;count<1200;count++){
    if(Math.hypot(x-p.x,z-p.z)<.24) return;
    assert.equal(run.stage,'playing');
    tick(run,{up:p.z>z+.14,down:p.z<z-.14,left:p.x>x+.14,right:p.x<x-.14});
  }
  assert.fail('Unreachable '+[x,z]+' from '+JSON.stringify(p));
}
function climb(run,id) {
  assert.equal(game.hint(run),'climb');
  tick(run,{up:true,jumpPressed:true,jumpHeld:true});
  advance(run,.59,{up:true});
  assert.equal(run.player.surface,id);
}

for (const mode of ['story','trial']) {
  const pump=start(1,mode);
  move(pump,0,-6.72);
  climb(pump,'control');

  const [a,b]=mode==='story' ? pump.mission.switches : [...pump.mission.switches].reverse();
  move(pump,a.x,a.z);
  assert.equal(game.hint(pump),'pump');
  tick(pump,{usePressed:true});
  const first=pump.state.pumps;
  assert.ok(first===1||first===2);
  tick(pump,{usePressed:true});
  assert.equal(pump.state.pumps,first,'One switch cannot count as two');
  move(pump,b.x,b.z);
  const fullWater=pump.water;
  tick(pump,{usePressed:true});
  assert.equal(pump.state.pumps,3);
  assert.equal(Boolean(pump.checkpoint),mode==='story');
  if (mode==='story') {
    const resumed=start(1,mode,pump);
    assert.equal(resumed.state.pumps,3);
    assert.equal(resumed.player.surface,'control');
    assert.equal(resumed.water,pump.checkpoint.water);
    advance(resumed,2);
    assert.ok(resumed.water<3.35);
    assert.equal(start(2,mode,pump).checkpoint,null);
  }
  move(pump,0,-22.8);
  advance(pump,2);
  assert.ok(pump.water<3.35&&pump.water<fullWater,'Draining reveals the walkway');
  move(pump,0,-42.69);
  assert.equal(pump.player.surface,'channel');
  climb(pump,'spillway');
  move(pump,0,-52.72);
  climb(pump,'serviceExit');
  move(pump,pump.mission.exit.x,pump.mission.exit.z);
  assert.equal(game.hint(pump),'access');
  tick(pump,{usePressed:true});
  assert.equal(pump.stage,'won');
  console.log('Kill the Current · '+mode+' · '+pump.elapsed.toFixed(2)+'s');

  const tower=start(2,mode);
  move(tower,0,-6.72);
  climb(tower,'stairs');
  move(tower,-2,-19.72);
  climb(tower,'terrace');
  move(tower,-2,-29.48);
  assert.equal(game.hint(tower),'jump');
  advance(tower,.12,{up:true,sprint:true});
  tick(tower,{up:true,sprint:true,jumpPressed:true,jumpHeld:true});
  advance(tower,.83,{up:true,sprint:true,jumpHeld:true});
  assert.equal(tower.player.surface,'mast');
  move(tower,-2,-44.7);
  climb(tower,'tower');
  assert.equal(Boolean(tower.checkpoint),mode==='story');
  move(tower,-2,-55.7);
  climb(tower,'helipad');
  const { beacon, exit, signalTime, approachTime }=tower.mission;
  move(tower,exit.x,exit.z);
  tick(tower,{usePressed:true,useHeld:true});
  assert.equal(tower.state.signal,0,'Signal requires the beacon');
  assert.equal(tower.stage,'playing','Cannot board before the helicopter arrives');
  move(tower,beacon.x,beacon.z);
  assert.equal(game.hint(tower),'signal');
  advance(tower,1,{useHeld:true});
  const signalBefore=tower.state.signal;
  advance(tower,.5);
  assert.ok(tower.state.signal<signalBefore,'Interrupted signal loses progress');
  advance(tower,signalTime+.05,{useHeld:true});
  assert.equal(tower.state.signal,signalTime);
  assert.equal(game.hint(tower),'approach');
  advance(tower,approachTime+.05);
  assert.equal(tower.radio,'landing');
  move(tower,exit.x,exit.z);
  assert.equal(game.hint(tower),'helicopter');
  tick(tower,{usePressed:true});
  assert.equal(tower.stage,'won');
  console.log('Last Signal · '+mode+' · '+tower.elapsed.toFixed(2)+'s');
}
