# Memory Match and Floodline

Web Programming team project by Sudip, Sondor, Eric, and Abinash.

| Game | Description | Play |
| --- | --- | --- |
| [Memory Match](index.html) | Play timed, practice, daily, local duel, or online duel from one mode menu. | [Open Memory Match](https://gsuwdansondor.github.io/web-programming/teamproject/) |
| [Floodline](floodline/README.md) | A three-chapter 3D rescue campaign with checkpoints and Time Trial. | [Open Floodline](https://gsuwdansondor.github.io/web-programming/teamproject/floodline/) |

Both games run in the browser. For local play, serve this repository with a local HTTP server and open `teamproject/`. Floodline can also be opened directly from `teamproject/floodline/index.html` in a WebGL-capable browser.

The main game includes the [Daily Challenge](index.html#daily) and [personal records](index.html#scores). The [four-card tutorial](guide.html) teaches matching. The daily board is shared by UTC date and uses eight pairs, a 100-second timer, and no peeks. Records are saved in the current browser. Finished rounds have a copyable result.

## Memory Match

From the [title screen](https://gsuwdansondor.github.io/web-programming/teamproject/index.html), select **Play Memory Match**. For a solo or local duel, pick a mode, choose a difficulty, then select **Start round**. Each solo or local round starts with a three-second preview. The timed clock begins after the preview and continues in background tabs. In local duel, a match keeps your turn and a mismatch passes play to the other player. Practice mode gives you time to learn the board.

| Difficulty | Pairs | Time | Hints |
| --- | ---: | ---: | ---: |
| Easy | 6 | 120 s | 3 |
| Medium | 8 | 100 s | 2 |
| Hard | 12 | 90 s | 1 |

A match earns 100 points plus 25 for each consecutive previous match, capped at 200. A mismatch resets the streak. Peek reveals the cards for one second and deducts up to 50 points.

The screen flow and deep links live in `play.mjs`. The rules live in `engine.mjs`, and `game.mjs` handles the controls, timers, and card rendering. `index.html` defines the board and scoreboard. `portfolio-theme.css` defines the shared black-and-red visual style. Two matching cards update the score immediately. A mismatch temporarily locks the board until `settle()` hides the cards. Restart clears the previous timers before starting a round.

## Online rooms and backend

Choose **Online duel** in the same mode menu to play on two devices. Select **Create a room**, enter a nickname and difficulty, then copy the invite link. It takes the other player straight to **Join a room** with the code filled in. Both players see card flips and turn changes as they happen. After the final pair, either player can request a rematch.

Convex checks each move, schedules turn changes, and saves the result. The [backend README](backend/README.md) describes the shared room data and includes instructions for running the standalone Node.js and SQLite demo.

## Floodline

Cross the rooftops to the evacuation tram, drain the pump station, and signal a rescue helicopter from the broadcast tower. Play Story to unlock the chapters in order. Replay an unlocked chapter in Time Trial to improve its record. Chapter unlocks and records are saved in the current browser.

The [Floodline README](floodline/README.md) covers the maps, controls, and source layout. Its `assets/`, `src/`, and `tests/` folders contain the shared arcade theme, game code, and mission checks.

## Test and demonstrate

From the repository root, run:

```sh
node --test teamproject/engine.test.mjs
node --test teamproject/backend/server.test.mjs
node teamproject/floodline/tests/mission.mjs
node teamproject/floodline/tests/campaign.mjs
```

For Memory Match, demonstrate a match, a mismatch, Peek, and a turn change in Duel. For Floodline, show the route split, the pump controls lowering the water, and the rescue signal above the helipad.

## Team presentation

- [Team project guidance](guidance.html)
- [Browser presentation and slides](presentation.html)
- [Project report and contribution table](report.html)
- [Submission guide and demo checklist](submission.html)
- [Recorded presentation](index.html#recording)

Open the presentation through GitHub Pages for fullscreen, keyboard navigation, and Print / Save as PDF. Allow about 20 minutes for the presentation and live demo. Use the contribution table to record the team's agreed roles and completed work.

