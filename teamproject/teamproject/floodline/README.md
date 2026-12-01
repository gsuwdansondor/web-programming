# Floodline — The Evacuation Campaign

Floodline is the 3D campaign in the Memory Match team project. Play Ji-won, a courier trying to bring her brother Min-jun to safety as a flood cuts through Seoul.

## Start playing

Open **Play Floodline** on your team's [Memory Match page](../index.html), or open this folder's `index.html` in a WebGL-capable browser. The campaign requires no build or package installation.

Choose **Play story** to start. Use **Continue** after each clear to unlock the next chapter. Story includes a retry checkpoint in every chapter. **Time Trial** is available for each unlocked chapter and uses a shorter clock. Your browser saves unlocked chapters and the best full clear in each chapter and mode.

| Chapter | Mission | Story | Time Trial |
| --- | --- | --- | --- |
| 1. The Last Tram | Cross the market rooftops and ride the crane hoist to the last evacuation tram. | 2:30 | 1:15 |
| 2. Kill the Current | Start both pumps, wait for the walkway to surface, and cross the spillway. | 2:25 | 1:20 |
| 3. Last Signal | Climb the broadcast tower, transmit the rescue signal, and board the helicopter. | 2:35 | 1:25 |

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Direction buttons |
| Sprint | Shift | Sprint |
| Jump or climb | Space | Jump / climb |
| Operate a control or board | E | Tap Interact |
| Transmit the rescue signal | Hold E at the beacon | Hold Interact at the beacon |
| Pause | Esc or P | Pause |

The menu, scoreboard, and results use the same black-and-red presentation as Memory Match. The WebGL scene stays visible behind the menu and HUD.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Chapter menu, HUD, touch controls and result screens |
| `assets/floodline.css` | Memory Match theme and responsive layouts |
| `src/campaign.js` | Chapter maps, objectives, dialogue and timings |
| `src/simulation.js` | Player movement, water and mission state |
| `src/renderer.js` | WebGL city, characters, vehicles and weather |
| `src/sound.js` | Synthesized ambience and mission sounds |
| `src/main.js` | Controls, menus, records and unlocks |
| `tests/` | Deterministic mission checks |

Run the checks from this folder with Node.js.

```sh
node tests/mission.mjs
node tests/campaign.mjs
```
