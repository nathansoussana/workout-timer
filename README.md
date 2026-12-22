# Workouts

A simple interval workout timer that runs in the browser and can be installed on a phone's home screen.

**Live app:** https://nathansoussana.github.io/workout-timer/

## Features

- Create workouts: set work (5 s to 5 min) and rest (0 to 5 min: at 0 the exercises follow each other) durations, the − and + buttons grey out at the limits; add exercises and breaks, rename an exercise with a tap. While adding exercises, the input field and the add-break button stay in view, even with a long list
- Same gestures on the home screen and in the editor, for workouts, exercises and breaks:
  - Reorder: on a phone, press and hold a card for a quarter of a second, then drag it; on a computer, grab the card and drag it
  - Delete: on a phone, swipe the card to the left and tap the trash icon; on a computer, hover the card and click the trash icon. An « Undo » message appears for a few seconds
- The order of workouts is saved in the account (a `position` column) and follows you to all your devices
- In the editor, durations of a minute or more are shown as "1:15" (Work, Rest and breaks)
- Breaks: insert a break anywhere in the list (15 s to 10 min). It replaces the usual rest at that point; breaks next to each other add up; a break before the first exercise or after the last one has no effect and is greyed out
- Voice announcements (the device's own voices, in the app language): "Get ready. First exercise: Push-ups", "Get ready. Resuming: Plank" when resuming (the preparation subtitle reads "First exercise: …" or "Resuming: …" too), the exercise name when it starts ("Last exercise: …" for the last one), "Rest. Next: Squats" at each rest ("Break. Next: Round 2, Push-ups" between rounds), "Round 2. Push-ups" at the first exercise of each round (round 1 included), "Workout complete" at the end. Spoken just after the phase-change beep, silent while paused. A speaker button at the top right of the timer turns the voice on or off; the choice is kept on the device and in the account (with the language), on by default
- Music from another app: where the browser supports it (Audio Session API, Safari 16.4+), the app asks for its beeps and voice to play over the music instead of stopping it. Some iOS versions may still interrupt the music for the voice, which the browser hands to the system
- Rounds: repeat the whole circuit up to 20 times (a "Rounds" row under Work and Rest). From 2 rounds, a "Break between rounds" line appears in the same card (0 to 5 min in 15 s steps, 1:00 by default; at 0 the rounds follow each other). Workouts that used a break at the end of the list as the break between rounds were converted once to this setting (a `round_rest` column). The card shows "6 exercises × 3"
- Optional account (email + password) to save workouts and sync them across devices
- Works without an account too: workouts are then saved on the device only
- Full-screen timer, kept deliberately simple:
  - a title (the exercise, Rest, Break or Get ready) above a progress ring that never moves between phases
  - during get-ready, rest and breaks, a subtitle announces what comes next; during an exercise it only shows its rank ("3 / 30"), breaks not counted; with several rounds, its rank in the round ("1 / 3"), the round being shown above the title ("Round 1")
  - with several rounds, a small "Round 2 / 3" label above the title (the break between rounds belongs to the round it ends; the label changes when the next round's first exercise starts)
  - a progress bar with elapsed and remaining time for the whole session, with a small notch at the start of each phase (like video chapters). Get-ready countdowns are not counted, so the times match the duration shown on the workout card
- 10-second get-ready countdown before the first exercise
- 3-2-1 countdown with beeps and vibration at the end of each phase
- Pause by tapping anywhere. ⏭ skips to the next phase; ⏮ restarts the current phase, or goes back to the previous one if it has just started
- Closing the timer mid-session remembers where you were (on this device, until 4 a.m. local time, so an evening session can still be resumed after midnight, as long as the workout is not changed): the card shows a progress bar. With an account, the position is shared between devices (a `progress` column): start on the phone and resume on the computer, or the other way round, exactly where you left off. It is sent when you pause, close the timer or the app goes to the background, and every 15 seconds while the session runs. Resuming a session on one device pauses it on the other one ("Resumed on another device"); pressing play there takes it back. Play then opens a panel from the bottom of the screen that says where you were ("You were at Squats · Round 2 / 3", time left), with Resume (after a 10-second get-ready countdown) and Restart; tapping outside closes it. "Restart workout" is also on the pause screen
- Deleting an exercise, a break or a workout shows a short message with Undo; a green dot on the account icon shows you are signed in (the same dot precedes "Signed in as" in the account panel); it turns red when syncing fails
- English, French or German, chosen in the account sheet; the choice is saved in the account and follows the user to all their devices
- Light and dark mode following the device settings
- No double-tap zoom on phones, so quick taps on buttons (like + and −) register as taps
- Works offline once loaded; changes sync when the connection is back

## Install on a phone

Open the live app, then:

- **iPhone (Safari):** Share → Add to Home Screen
- **Android (Chrome):** menu → Install app

## How it works

- Plain HTML, CSS and JavaScript, no build step. Hosted on GitHub Pages from the `main` branch.
- `sw.js` is a service worker that caches the app for offline use (network first, cache as fallback). The page reloads itself once when a new version is published.
- Accounts and sync use [Supabase](https://supabase.com):
  - Auth: email + password, email confirmation disabled.
  - Data: a `workouts` table protected by Row Level Security, so each user can only read and change their own workouts.
  - The key in `app.js` is Supabase's *publishable* key, which is meant to be public; access is enforced by the table's policies.
- Workouts are always kept in `localStorage` first, then synced to the account in the background. Changes made on another device show up live (about a second) through Supabase Realtime: the `workouts` table is in the `supabase_realtime` publication with `replica identity full`, and the app subscribes to its own rows (`user_id=eq.<id>`) and resyncs on any change. It also resyncs when the window gets focus or goes back online; coming back to the foreground also reopens the realtime subscription (a phone can drop it in the background without the page noticing), and while the app is on screen a safety resync runs every 30 seconds. When the same workout was changed on two devices, the most recent change wins (the online version is read before sending). An open editor redraws with changes from another device, after any typing in progress; a workout deleted elsewhere closes its editor.
- Languages: all interface texts live in `i18n.js` (one dictionary per language, plurals with `Intl.PluralRules`). The first time, the app uses the phone's language if it is offered, otherwise English. The choice is kept in `localStorage` and, when signed in, in the account's `user_metadata.lang` (no table needed). When signing in on a device, the account's language wins; a change made while offline is sent when the connection is back.

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765.

## Publishing a new version

Commit and push to `main`. GitHub Pages updates the live app within a minute or two. When changing CSS or JS, bump the `?v=` number in `index.html` and the `CACHE` name in `sw.js` so browsers pick up the new files.
