
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../src/simulation.js', import.meta.url), 'utf8');
const campaign = readFileSync(new URL('../src/campaign.js', import.meta.url), 'utf8');
const game = runInNewContext(campaign+'\n'+source+'\nFloodline;');
const tick = (run, input={}) => game.update(run,input);
const advance = (run, seconds, input={}) => {
  for(let count=0;count<Math.round(seconds/game.STEP);count++) tick(run,input);
};

function follow(run,x,z) {
  const p=run.player;
  for(let count=0;count<1000;count++) {
    if (Math.hypot(x-p.x,z-p.z)<.25) return;
    assert.equal(run.stage,'playing', 'Lost en route to '+[x,z]);
    tick(run,{up:p.z>z+.14,down:p.z<z-.14,left:p.x>x+.14,right:p.x<x-.14});
  }
  assert.fail('Failed to reach '+[x,z].join(', ')+' from '+JSON.stringify(p));
}
function launch(mode='story', from=null) {
  const run=game.createRun(mode,from);
  game.begin(run);
  return run;
}
function climb(run, roof) {
  assert.equal(game.hint(run),'climb');
  tick(run,{up:true,jumpPressed:true,jumpHeld:true});
  advance(run,.52,{up:true});
  assert.equal(run.player.surface,roof);
}
function sprintJump(run, roof) {
  assert.equal(game.hint(run),'jump');
  advance(run,.12,{up:true,sprint:true});
  tick(run,{up:true,sprint:true,jumpPressed:true,jumpHeld:true});
  advance(run,.90,{up:true,sprint:true,jumpHeld:true});
  assert.equal(run.player.surface,roof);
}
function reachHoist(run, route) {
  advance(run,1.4,{up:true});
  climb(run,'shops');
  if(route==='Scaffold'){
    follow(run,5.5,-8.8);
    follow(run,5.5,-24.7);
  } else {
    follow(run,-4.2,-11.54);
    sprintJump(run,'west');
    follow(run,-4.2,-24.75);
  }
  assert.equal(run.route,route);
  climb(run,'junction');
  assert.equal(run.beat,2);
}
function crossHoist(run) {
  follow(run,0,-37.0);
  assert.equal(game.hint(run),'stepOn');
  tick(run,{usePressed:true});
  assert.equal(run.hoist.phase,'near');
  follow(run,0,game.HOIST.near);
  assert.equal(run.player.surface,'hoist');
  assert.equal(game.hint(run),'launch');
  tick(run,{usePressed:true});
  advance(run,game.HOIST.travel+.15);
  assert.equal(game.hint(run),'exit');
  assert.ok(Math.abs(run.player.z-game.HOIST.far)<.5);
  follow(run,0,-52);
  assert.equal(run.player.surface,'depot');
  assert.equal(run.beat,3);
}
function finish(run, highRoute) {
  if (highRoute) {
    follow(run,-4.25,-59.67);
    climb(run,'upper');
    follow(run,-4.25,-76.55);
    sprintJump(run,'station');
  } else {
    follow(run,4.5,-61);
    follow(run,4.5,-73.7);
    climb(run,'service');
    follow(run,4.5,-79.7);
    climb(run,'station');
  }
  follow(run,0,game.TRAM.z+.40);
  assert.equal(game.hint(run),'board');
  tick(run,{usePressed:true});
  assert.equal(run.stage,'won');
  advance(run,4.5);
  assert.equal(run.ending,4);
}

for(const mode of ['story','trial']){
  for(const route of ['Scaffold','Roof gap']){
    const run=launch(mode);
    reachHoist(run,route);
    assert.equal(Boolean(run.checkpoint),mode==='story');
    crossHoist(run);
    finish(run,route==='Roof gap');
    console.log(game.MODES[mode].label+' · '+route+' · '+run.elapsed.toFixed(2)+'s');
    if (mode==='story') {
      const resumed=launch('story',run);
      assert.equal(resumed.player.surface,'junction');
      assert.equal(resumed.retries,1);
      assert.equal(resumed.elapsed,run.checkpoint.elapsed);
      assert.equal(resumed.route,run.route);
      assert.equal(resumed.hoist.phase,'near');
      assert.ok(resumed.water<run.water);
      crossHoist(resumed);
      finish(resumed,false);
    }
  }
}
const fell=launch();
advance(fell,2,{down:true,sprint:true});
assert.equal(fell.stage,'lost');
assert.match(fell.result,/current/);
const timed=launch('trial');
Object.assign(timed.player,{x:0,y:game.TRAM.y,z:-90,surface:'station'});
advance(timed,76);
assert.equal(timed.stage,'lost');
assert.match(timed.result,/tram left/);
const early=launch();
tick(early,{usePressed:true});
assert.equal(early.stage,'playing');

const rider=launch();
reachHoist(rider,'Scaffold');
follow(rider,0,game.HOIST.near);
tick(rider,{usePressed:true});
advance(rider,2*game.HOIST.travel+game.HOIST.hold+.1);
assert.equal(rider.hoist.phase,'near');
assert.equal(rider.player.surface,'hoist');
assert.ok(Math.abs(rider.player.z-game.HOIST.near)<.5);
assert.equal(launch('trial',rider).elapsed,0);
console.log('Checkpoint restoration, hoist return, flood, deadline and interaction checks passed.');
