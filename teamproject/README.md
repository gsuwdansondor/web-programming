# Memory Match — team project
Shared team project by Sudip, Sondor, Eric and Abinash. Runs on GitHub Pages with no build or installation.

Synced from [the team’s reference copy](https://github.com/sudip09-sys/WebProgramming/tree/6b2fec8ffe711b92dde05a7a726682b8e242e593/teamproject). See the [project report](report.html) for the agreed contribution plan.

## Play
Open index.html using a local HTTP server, or open the [deployed game](https://gsuwdansondor.github.io/web-programming/teamproject/).
Choose difficulty and mode, then Start. Settings changes apply on restart.
Easy: 6 pairs / 120 seconds / 3 hints. Medium: 8 / 100 / 2. Hard: 12 / 90 / 1.
Timed challenge counts down even in background tabs. Practice has no timer.
Two-player duel is local: a match keeps the turn; a mismatch passes it. Most pairs wins.
Each match earns 100 points plus 25 per consecutive previous match, capped at 200.
A mismatch resets the streak. Peek shows cards for one second and deducts 50 points, floored at zero.

## Understand the code
- index.html: controls, scoreboard, board, and instructions.
- style.css: responsive layout and card states.
- engine.mjs: plain game data and rules, independent of the browser.
- game.mjs: buttons, rendering, and timers.
- engine.test.mjs: rule checks. Run node --test teamproject/engine.test.mjs from the repository root.

### Follow one turn
1. choose() updates the clock, then calls flip().
2. flip() ignores locked, matched, or already-open cards.
3. Two equal symbols become matched; score and pair count increase.
4. Different symbols set phase to mismatch, preventing a third flip.
5. After 800 ms, settle() hides the pair and switches the player in duel.
6. render() updates the existing buttons and scoreboard.

### Game phases
playing → mismatch → playing; playing → hint → playing.
The final pair changes phase to won. The timed clock reaching zero changes it to lost.
Restart cancels both timers before creating a fresh game.
The shuffle is Fisher–Yates: each remaining position swaps with a random earlier position.

## Suggested four-person division
Agree these roles with the team; these are proposed responsibilities, not a record of completed contributions.
1. HTML, instructions, and accessibility.
2. CSS, mobile layout, and presentation.
3. Matching, scoring, difficulty, and duel rules.
4. Timer, hints, integration, and tests.

## Demo outline
Show a match, a mismatch, a combo, one hint, then restart in hard mode.
Show duel turn changes, then explain flip() using two card indexes.
Use practice mode to explain the rules without time pressure.

## Scope
This is a playable project, not a submitted proposal or claim of professor approval.
No backend, accounts, online multiplayer, or saved scores are included.


## Arcade interface update
Each round opens with a three-second preview. Cards cannot be selected during preview; the round clock starts afterward. Card flips, matching highlights, a progress bar, combo feedback, and an end-of-round accuracy summary make progress visible. Reduced-motion preferences disable animation. No saved scores or accounts are used.

beginPreview() locks the engine; endPreview() unlocks it. game.mjs manages the preview deadline separately from the round countdown. The card front and back are spans rotated by CSS; the game rules still live in engine.mjs.

## Team and presentation package
Team: Sudip, Sondor, Eric, Abinash.

- [Browser presentation (12 slides)](presentation.html)
- [Project report](report.html)
- [Submission guide and demo checklist](submission.html)

Open these pages through GitHub Pages for the rendered version. The presentation supports arrow keys, fullscreen, and Print / PDF. Documents include Print / Save as PDF. Suggested duration: approximately 20 minutes including a live demo, with about five minutes per speaker. Speaking scripts should be kept separate from the audience slides. These are browser documents, not PPTX or DOCX files.

Speaking assignments are suggestions, not verified implementation contributions. Complete the report's contribution table before submitting.

Validation on 26 October 2026: all six existing engine tests passed with Node's test runner (zero failures). Browser and manual checks are separate from these engine tests.

## Online Duel

Open [Live Duel](online.html) and share the room link with a second player. See the [backend guide](backend/README.md) for the Convex service and the local SQLite demo.
