# LeagueFrontend

Angular 21 dashboard for tracking friends' League of Legends wins, losses and LP. It gets all of its data from [League-Backend](../League-Backend), which talks to the Riot API, so no API key is needed here.

## Features

- **Add friends** by Riot ID (`Name#TAG`).
- **Leaderboard**: everyone ranked by win rate, with Solo/Duo rank, W/L, last-10 form, streak, net LP and KDA.
- **Player cards**: profile icon, Solo/Duo and Flex rank, win rate and recent matches with champion, KDA, CS, duration and LP gained or lost per ranked game.
- **LP over time**: a chart per friend for Solo/Duo or Flex over 7 days, 30 days or all time, with a hover tooltip and a table view.
- **Filters**: by queue (All, Ranked Solo/Duo, Ranked Flex, Normals, ARAM) and number of matches (10/20/50).

Champion and profile icons come from Riot's Data Dragon CDN.

## Running

Start League-Backend first, using its `https` profile (`https://localhost:7012`). Then:

```bash
npm install
npm start
```

Open <http://localhost:4200>.

The dev server forwards `/api/*` to the backend (see `proxy.conf.mjs`), so the browser never needs CORS and the Riot key stays on the server. If you run the backend on its `http` profile instead, change the proxy `target` to `http://localhost:5099`.

## Scripts

| Command | Description |
|---|---|
| `npm start` | Dev server with live reload and the API proxy |
| `npm run build` | Production build into `dist/` |
| `npm test` | Unit tests (Vitest) |

## Project layout

```
src/app/
  app.ts / app.html     Dashboard page: add-player form, filters, leaderboard, cards
  league-api.ts         HTTP client and types for the backend API
  stats.ts              Win rate, streak, KDA and LP calculations, queue names, icon URLs
  player-card/          Per-friend card
  lp-chart/             LP-over-time SVG chart
src/styles.css          Global dark theme
proxy.conf.mjs          Dev-server proxy to League-Backend
```
