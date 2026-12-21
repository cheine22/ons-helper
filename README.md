# ons-helper

Score keeper for family games of Ons: seven hands, four players, lowest total wins.

Live at https://cheine22.github.io/ons-helper/

## How it works

- **Start Game** opens hand 1. Each hand shows what has to be laid down:
  2 sets · 1 set + 1 run · 2 runs · 3 sets · 2 sets + 1 run · 2 runs + 1 set · 3 runs.
- **Next Hand** asks for each player's points, shows the standings, then deals the next hand.
- **Score Sheet** lists every hand; **Edit** corrects one.
- The screen stays awake while the page is open, where the browser allows it (not in Low Power Mode).
- The game in progress is kept in the browser's `localStorage`, so a reload picks it up. Nothing leaves the device.

## Files

A static page: no build step, no dependencies.

- `index.html` — the three screens (landing, game, standings) and the dialogs
- `styles.css` — layout, colours, animation
- `app.js` — hands, scoring, saved game
- `icon.svg`, `apple-touch-icon.png`, `manifest.webmanifest` — home-screen icon

After changing `styles.css` or `app.js`, raise the `?v=` number on both in `index.html`: GitHub Pages lets browsers keep files for ten minutes, and an old script with a new page breaks it.

Players, the seven hands and the scoring direction (`LOW_SCORE_WINS`) are constants at the top of `app.js`.
