# Onze

Score keeper for games of Onze: seven hands, four to six players, lowest total wins.
(The repo's name, `ons-helper`, is an old misspelling kept so the address doesn't change.)

Live at https://cheine22.github.io/ons-helper/

## How it works

- **Start Game** deals hand 1 to Dad, Mom, Cole and Cece. **Other Players** changes the names and adds up to two more; write-in names get a random number card.
- Each hand shows what has to be laid down:
  2 sets · 1 set + 1 run · 2 runs · 3 sets · 2 sets + 1 run · 2 runs + 1 set · 3 runs.
- **Next Hand** asks for each player's points, then shows the standings: each card drops with its points, and shows how far behind the leader it is.
- Going out while everyone else is caught with more than 50 is a **coup**.
- **Score Sheet** lists every hand; **Edit** corrects one.
- The screen stays awake while the page is open: by the Screen Wake Lock, and on an iPhone or iPad also by a silent 12-second clip (`awake.mp4`) that starts on the first touch. The dot beside the logo is green while either is holding.
- The game in progress is kept in the browser's `localStorage`, so a reload picks it up.

## Files

No build step. On GitHub Pages it is a static page and nothing leaves the device.

- `index.html` — the three screens (landing, game, standings) and the dialogs
- `styles.css` — layout, colours, animation
- `app.js` — hands, scoring, saved game, the family's game record
- `icon.svg`, `apple-touch-icon.png`, `manifest.webmanifest` — home-screen icon
- `awake.mp4` — black, silent clip that keeps an iPad's screen on
- `cloudflare-worker.js` — runs on Cloudflare: serves this site at its own address and tells search engines not to index it. Pushing doesn't deploy it
- `server.py`, `requirements.txt` — only for the game record (below); GitHub Pages doesn't run them

After changing `styles.css` or `app.js`, raise the `?v=` number on both in `index.html`: GitHub Pages lets browsers keep files for ten minutes, and an old script with a new page breaks it.

Players, cards, the seven hands, the scoring direction (`LOW_SCORE_WINS`) and the headlines (`QUIPS`) are constants in `app.js`.

## The game record (not switched on yet)

Finished games between Dad, Mom, Cole and Cece: wins, averages, bests, worsts and every score sheet. It needs a server, so its buttons stay hidden on GitHub Pages. Finished family games are kept on the device meanwhile, in `localStorage`.

`server.py` serves this folder and keeps the record in `data/games.json`. Anyone can open the page and play; the record takes the family passcode.

    python -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/python server.py passcode
    .venv/bin/python server.py            # 127.0.0.1:5157; ONZE_PORT changes it

`data/` is gitignored and has to be backed up on its own. **Copy Games** and **Add Games** in the record move games between devices and addresses as text.
