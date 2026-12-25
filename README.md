# Intervals

A simple interval workout timer that runs in the browser and can be installed on a phone's home screen.

**Live app:** https://intervals-app.com

## Features

- Workouts made of exercises, work and rest durations, breaks and rounds; any exercise can have its own duration
- Undo and redo on every page, like a browser's back and forward: pages and changes, one at a time
- Everything works by touch, mouse, trackpad or keyboard
- Full-screen timer with a progress ring, countdown beeps and vibration
- Overview of the current session: past, current and upcoming exercises
- History of finished sessions by week, month or year
- Resume a session where you left off, even on another device
- Optional account to sync workouts and history across devices; works offline and without an account
- English, French, German or Spanish; light, dark or system theme

## Install on a phone

- **iPhone (Safari):** Share → Add to Home Screen
- **Android (Chrome):** menu → Install app

## How it works

Plain HTML, CSS and JavaScript, no build step, hosted on GitHub Pages. A service worker (`sw.js`) keeps the app available offline. Accounts and sync use [Supabase](https://supabase.com): a `workouts` table and a `sessions` table ([`supabase/sessions.sql`](supabase/sessions.sql)), both protected by Row Level Security, so the key in `app.js` is meant to be public.

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765.

## Tests

The tests drive the real app in Chromium, with a mouse and with simulated touch. They never contact the real account service.

```bash
npm install --no-save playwright && npx playwright install chromium   # first time only
node tests/run.js            # all tests
node tests/run.js escape     # only the tests whose name contains "escape"
```

## Publishing

Push to `main`. When changing CSS or JS, bump the `?v=` number in `index.html` and the `CACHE` name in `sw.js`.
