# Memory Match Online Backend

This repository integrates the shared Team 14 backend from [Sudip Sah’s project repository](https://github.com/sudip09-sys/WebProgramming/tree/f6c36b424d0edc3857f643be1b74eabb9c8fcaef/teamproject/backend). The Live Duel page uses the team's existing Convex deployment.

[Play Team 14’s Live Duel](https://gsuwdansondor.github.io/web-programming/teamproject/online.html) from two devices. The public arcade connects to Convex. A standalone Node.js and SQLite version is also available for local development.

## Live Duel with Convex

The Live Duel page uses Convex to synchronize two browsers in the same room. Each seat has a random session token, and the server stores its SHA-256 hash. A query sends each player only the cards they can see. Mutations check the turn and board version before changing a card.

When two cards do not match, a scheduled mutation turns them face down and passes the turn. When the match ends, the final board and result are saved in the same transaction. The match feed updates as players join, match pairs, and hand off turns. Both players can request a rematch to start another round with the same room code.

| Source | Responsibility |
| --- | --- |
| [`convex/schema.ts`](convex/schema.ts) | Rooms and completed matches, indexed by room code and completion time |
| [`convex/rooms.ts`](convex/rooms.ts) | Room sessions, move validation, turn scheduling, results and rematches |
| [`convex/values.ts`](convex/values.ts) | Shared validators for state and public responses |
| [`../online.mjs`](../online.mjs) | Live subscriptions, invite links and board rendering |
| [`convex.test.ts`](convex.test.ts) | Two-player test covering a full round and rematch |

From `teamproject/backend`, install dependencies and run the checks:

```text
npm ci
npm run convex:typecheck
npm run test:convex
```

### Publish Live Duel

1. In your [Convex dashboard](https://dashboard.convex.dev/), select the production deployment for Memory Match. Generate a deploy key under **Settings → Deploy Keys**.
2. Store the key in the GitHub repository's **Settings → Secrets and variables → Actions** as the repository secret `CONVEX_DEPLOY_KEY`.
3. From this directory, run `npm run convex:typecheck`, `npm run test:convex`, and `npm run convex:deploy` with `CONVEX_DEPLOY_KEY` set for your deployment.
4. Use the public Convex URL from the deployment output in [`../online-config.mjs`](../online-config.mjs). GitHub Pages serves [`../online.html`](../online.html). Only the public URL belongs in the browser configuration.

## Run the local SQLite demo

Install Node.js 24 or newer, open a terminal in the repository, and run:

```text
node teamproject/backend/server.mjs
```

1. Open [Online Rooms](http://127.0.0.1:4174/teamproject/rooms.html). Enter a nickname, select a difficulty, and create a room.
2. Copy its invite link. Open it in a private window or on another device that can reach the server, enter a different nickname, and join.
3. Flip two cards. Show how both browsers see the same move. A match keeps the turn and a mismatch passes it to the opponent.
4. Complete the board and refresh **Recent matches**. Restart the server to demonstrate that the result remains in SQLite.

Use the local server’s room URL to exercise the SQLite API. GitHub Pages routes room links to Live Duel on Convex.

## Code and database

| File | Responsibility |
| --- | --- |
| [server.mjs](server.mjs) | HTTP routes, request limits, and the room page |
| [rooms.mjs](rooms.mjs) | Room creation, player sessions, turn validation, and match recording |
| [schema.sql](schema.sql) | SQLite rooms, completed matches, and indexes |
| [../engine.mjs](../engine.mjs) | Matching and turn rules used on the server and in the original game |
| [../rooms.mjs](../rooms.mjs) | Browser requests, room updates, and results |
| [server.test.mjs](server.test.mjs) | HTTP integration test with two clients and a database restart |

Each browser receives its own session token. The server only returns symbols for flipped or matched cards, rejects outdated moves, and writes a result in the same transaction as the final board change. Rooms expire after two hours without a move. Completed matches retain the two nicknames shown in the results table.

## API

| Method and route | Action |
| --- | --- |
| `GET /api/health` | Check the API and database |
| `POST /api/rooms` | Create a room using `name` and `difficulty` |
| `POST /api/rooms/:code/join` | Join using `name` |
| `GET /api/rooms/:code` | Read the board with a player’s bearer token |
| `POST /api/rooms/:code/flip` | Submit `index` and `version` with a player’s bearer token |
| `GET /api/results` | Read the ten most recent completed duels |

Run the integration test from the repository root:

```text
node --test teamproject/backend/server.test.mjs
```

## Hosting

The service can serve the room page and API from one origin. Bind `HOST=0.0.0.0` and set `PORT` to the host’s service port. Set `DB_PATH` to a writable location on a persistent volume for a hosted database. Local development uses `teamproject/backend/data/arcade.sqlite`.

The Dockerfile builds from the repository root:

```text
docker build -f teamproject/backend/Dockerfile -t memory-match-online .
docker run --rm -p 8080:8080 -v memory-match-data:/data memory-match-online
```

To connect a GitHub Pages copy to a separately hosted API, set `data-api-origin` in [rooms.html](../rooms.html) to that API’s HTTPS origin and list the Pages origins in the server’s comma-separated `ALLOWED_ORIGINS` variable. The room link itself uses the host’s `/teamproject/rooms.html` path.
