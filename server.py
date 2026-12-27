"""Onze — serves the score keeper and keeps the family's game record.

GitHub Pages serves this folder without it; there, each device keeps its own
record. Behind this server the record is shared: anyone can open the page and
play, but reading or changing the record takes the family passcode.

    python server.py passcode     set the passcode (asks for it)
    python server.py              serve on 127.0.0.1:5157

data/games.json holds the games and data/secret.json the passcode's hash and
the cookie key. Both stay out of git.
"""
import getpass
import json
import os
import re
import secrets
import sys
import threading
import time
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, Response, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("ONZE_DATA", ROOT / "data"))
HOST = os.environ.get("ONZE_HOST", "127.0.0.1")
PORT = int(os.environ.get("ONZE_PORT", 5157))

FILES = {"styles.css", "app.js", "icon.svg", "apple-touch-icon.png", "manifest.webmanifest", "awake.mp4"}
FAMILY = ["Dad", "Mom", "Cole", "Cece"]
HANDS = 7
MAX_GAMES = 5000
SAME_GAME_MS = 36 * 3600 * 1000

_lock = threading.Lock()


# ─── Files ───────────────────────────────────────────────────────────────────

def _read(name, default):
    """A missing file is the default; one that won't parse raises, so a
    damaged record is never replaced by an empty one."""
    try:
        return json.loads((DATA / name).read_text())
    except FileNotFoundError:
        return default


def _write(name, value):
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = DATA / (name + ".tmp")
    with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(value, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, DATA / name)


def _secret():
    with _lock:
        sec = _read("secret.json", {})
        if "key" not in sec:
            sec["key"] = secrets.token_hex(32)
            _write("secret.json", sec)
        return sec


def _games():
    return _read("games.json", {"games": []})["games"]


# ─── App ─────────────────────────────────────────────────────────────────────

app = Flask(__name__, static_folder=None)
app.secret_key = _secret()["key"]
app.config.update(
    SESSION_COOKIE_NAME="onze",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("ONZE_INSECURE_COOKIE") != "1",
    PERMANENT_SESSION_LIFETIME=timedelta(days=365),
    MAX_CONTENT_LENGTH=16 * 1024,
)


def _same_site():
    """Whether a write came from the site's own page."""
    site = request.headers.get("Sec-Fetch-Site")
    if site:
        return site in ("same-origin", "none")
    origin = request.headers.get("Origin")
    return origin is None or urlsplit(origin).netloc == request.host


@app.before_request
def _gate():
    if request.method not in ("GET", "HEAD", "OPTIONS") and not _same_site():
        return jsonify(error="cross-site request refused"), 403
    if request.path.startswith("/api/games"):
        # The cookie carries a piece of the passcode's hash: a new passcode signs everyone out.
        mark = _secret().get("passcode", "")[-16:]
        if not mark or session.get("family") != mark:
            return jsonify(error="passcode needed"), 401
    return None


@app.after_request
def _headers(resp):
    resp.headers["X-Robots-Tag"] = "noindex, nofollow"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    api = request.path.startswith("/api/")
    resp.headers["Cache-Control"] = "no-store" if api or resp.status_code >= 400 else "no-cache"
    return resp


@app.get("/")
def index():
    # The mark tells app.js there is a record behind the page.
    page = (ROOT / "index.html").read_text().replace('<html lang="en">', '<html lang="en" data-record="server">', 1)
    return Response(page, mimetype="text/html")


@app.get("/robots.txt")
def robots():
    return Response("User-agent: *\nDisallow: /\n", mimetype="text/plain")


@app.get("/<name>")
def static_file(name):
    if name not in FILES:
        return Response("not found\n", status=404, mimetype="text/plain")
    return send_from_directory(ROOT, name)


# ─── Passcode ────────────────────────────────────────────────────────────────

_misses = []        # (time, address) of wrong passcodes in the last hour


@app.post("/api/signin")
def signin():
    ip = request.headers.get("CF-Connecting-IP") or request.remote_addr or "?"
    body = request.get_json(silent=True)
    code = body.get("passcode") if isinstance(body, dict) else None
    stored = _secret().get("passcode")
    now = time.time()
    with _lock:
        _misses[:] = [m for m in _misses if now - m[0] < 3600]
        if len(_misses) >= 30 or sum(1 for t, who in _misses if who == ip and now - t < 900) >= 5:
            return jsonify(error="too many tries"), 429
    if not stored or not isinstance(code, str) or not check_password_hash(stored, code):
        with _lock:
            _misses.append((now, ip))
        return jsonify(error="wrong passcode"), 403
    session.permanent = True
    session["family"] = stored[-16:]
    return jsonify(ok=True)


# ─── The record ──────────────────────────────────────────────────────────────

def _points(row):
    return (isinstance(row, list) and len(row) == len(FAMILY)
            and all(type(n) is int and 0 <= n < 10000 for n in row))


def _clean(gid, game):
    """The game as it is kept, or None if it isn't a finished family game."""
    if not isinstance(game, dict) or game.get("players") != FAMILY or type(game.get("at")) not in (int, float):
        return None
    hands, totals = game.get("hands"), game.get("totals")
    if hands is not None:
        if not isinstance(hands, list) or len(hands) != HANDS or not all(_points(row) for row in hands):
            return None
        totals = [sum(row[p] for row in hands) for p in range(len(FAMILY))]
    elif not _points(totals):
        return None
    return {"id": gid, "at": int(game["at"]), "players": FAMILY, "hands": hands, "totals": totals}


@app.get("/api/games")
def games():
    return jsonify(games=sorted(_games(), key=lambda g: -g["at"]))


@app.put("/api/games/<gid>")
def put_game(gid):
    game = _clean(gid, request.get_json(silent=True)) if re.fullmatch(r"[A-Za-z0-9_-]{1,40}", gid) else None
    if not game:
        return jsonify(error="not a finished family game"), 400
    with _lock:
        kept = _games()
        # The same game written down twice (a screenshot, then the site's own
        # copy): keep the one that has its hands.
        twin = next((g for g in kept if g["id"] != gid and g["totals"] == game["totals"]
                     and abs(g["at"] - game["at"]) < SAME_GAME_MS), None)
        if twin and (twin["hands"] or not game["hands"]):
            return jsonify(ok=True, kept=twin["id"])
        kept = [g for g in kept if g["id"] != gid and g is not twin]
        if len(kept) >= MAX_GAMES:
            return jsonify(error="the record is full"), 409
        _write("games.json", {"games": kept + [game]})
    return jsonify(ok=True, kept=gid)


@app.delete("/api/games/<gid>")
def delete_game(gid):
    with _lock:
        _write("games.json", {"games": [g for g in _games() if g["id"] != gid]})
    return jsonify(ok=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["passcode"]:
        code = getpass.getpass("New family passcode: ")
        if len(code) < 6:
            sys.exit("Use at least 6 characters.")
        if code != getpass.getpass("Again: "):
            sys.exit("Those didn't match.")
        sec = _secret()
        # Named, because macOS's own Python 3.9 has no scrypt, werkzeug's default.
        sec["passcode"] = generate_password_hash(code, method="pbkdf2:sha256")
        _write("secret.json", sec)
        print("Passcode set. Devices signed in with an old one are signed out.")
    else:
        from waitress import serve
        serve(app, host=HOST, port=PORT, threads=8, ident="onze")
