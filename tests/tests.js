'use strict';
const assert = require('assert');
const { Cloud, workout, ex, pause } = require('./app-driver');
const eq = assert.strictEqual, ok = assert.ok;

const row = (n) => `.ex-row:nth-child(${n})`;
const name = (n) => row(n) + ' .ex-name', dur = (n) => row(n) + ' .ex-dur';
const more = (n) => row(n) + ' [data-estep="1"]', less = (n) => row(n) + ' [data-estep="-1"]';
const card = (n) => `.w-row:nth-child(${n})`;
const PLUS = '[data-step=work][data-dir="1"]', MINUS = '[data-step=work][data-dir="-1"]';
const OPEN = '.ex-time.open', EDITING = 'input.ex-name', SHEET = '.sheet-backdrop:not(.closing)';
// séances passées, vues le mercredi 23 décembre 2026 : [jour, nom, minutes]
const PAST = [['2026-12-22', 'Full body', 13], ['2026-12-21', 'Jambes', 16], ['2026-12-19', 'Full <b>body', 13], ['2026-12-16', 'Abdos', 9],
  ['2026-11-05', 'Jambes', 50], ['2025-12-31', 'Full body', 13]]
  .map(([day, n, min], i) => ({ id: 's' + i, at: +new Date(day + 'T18:00:00'), w: 'a', name: n, secs: min * 60, user: null }));
async function openSessions(a, list = PAST) {
  await a.page.clock.setFixedTime(new Date('2026-12-23T10:00:00'));
  await a.open({ edit: false });
  await a.get((l) => localStorage.setItem('chrono.history.v1', JSON.stringify(l)), list);
  await a.tap('[data-account]');
  await a.tap('[data-page=sessions]');
}
const summary = async (a) => [await a.text('.s-nav h2'), ...await a.page.locator('#app .s-sum b').allTextContents(), await a.count('#app .s-row')].join(' | ').replace(/\u00a0/g, ' ');
// le trackpad, comme il l'envoie : une distance toutes les 16 ms (positive vers la droite), puis l'élan quand les doigts se lèvent
const FINGERS = [4, 12, 25, 40, 55, 60, 60];
const coast = (d) => { const l = []; for (; d > .5; d *= .93) l.push(Math.round(d)); return l; };
// rend où en est la période une fois qu'elle a rejoint les doigts, encore posés : [décalage, tenue]
// (plusieurs listes : les doigts marquent un court arrêt entre chacune)
const trackpad = (a, ...lists) => a.get(async (all) => {
  const x = () => Math.round(parseFloat(document.querySelector('#app .s-sum').style.translate) || 0), out = [];
  for (const l of all) {
    let at = performance.now();
    for (const d of l) {
      const e = new WheelEvent('wheel', { deltaX: -d, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: at += 16 });
      document.querySelector('#app .s-sum').dispatchEvent(e);
      if (d && !e.defaultPrevented) throw new Error('the browser would go back');
    }
    for (let last = null, now = performance.now(); gestureActive && performance.now() - now < 180 && x() !== last;) {
      last = x();
      for (let i = 0; i < 2; i++) await new Promise((r) => { requestAnimationFrame(r); });
    }
    out.push([x(), gestureActive].join());
  }
  return out.join(' ');
}, lists);
// les petits menus : ⋯ en haut de la page, ou celui d'une carte
const POP = '.pop-backdrop:not(.closing)';
const pick = (a, label) => a.tap(`${POP} [role=menuitem]:has-text("${label}")`);
const menuOf = (a) => a.page.locator(`${POP} [role=menuitem]`).allTextContents().then((l) => l.join(' | '));
async function dots(a, label) { await a.tap('[data-more]'); if (label) { await pick(a, label); await a.wait(400); } }
const three = [workout(), workout({ id: 'b', name: 'Jambes', position: 2 }), workout({ id: 'c', name: 'Abdos', position: 3 })];
const order = async (a) => (await a.saved()).map((w) => w.id).join();
const exNames = async (a) => (await a.draft()).exercises.map((x) => x.name || 'P').join();
async function dragGrip(a, from, to) {
  const [x, y] = await a.center(from + ' .grip'), [, y2] = await a.center(to + ' .grip');
  await a.down(x, y);
  for (let i = 1; i <= 8; i++) await a.move(x, y + (y2 - y) * i / 8);
  await a.up();
  await a.wait(500);
}
const P_END = 11; // dernière phase de 3 tours de deux exercices, préparation comprise
const short = [workout({ work: 5, rest: 0, exercises: [ex('Squats')] })]; // une séance de 5 s
const two = [workout(), workout({ id: 'b', name: 'Jambes', position: 2 })];

// dans un entraînement, ↓ passe d'abord par le nom, effort, repos et tours : juste avant le premier exercice
async function toCards(a) {
  await a.get(() => document.activeElement.blur());
  for (let i = 0; i < 4; i++) await a.key('ArrowDown');
}

module.exports = {
  /* ---------- Deux colonnes, sur un grand écran ---------- */
  'wide: the settings and Start on the left, the exercises on the right, and the arrows follow': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await a.open({ workouts: [workout({ rounds: 2 })] }); // à un seul tour, la pause entre les tours est masquée
    const box = (sel) => a.page.locator(sel).first().boundingBox();
    const [left, list, launch] = [await box('.col-l'), await box('#ex-list'), await box('#launch')];
    ok(list.x > left.x + left.width, 'side by side');
    ok(launch.x + launch.width <= left.x + left.width + 1, 'Start under the settings');
    const on = () => a.get(() => document.activeElement.id || document.activeElement.closest('.ex-row')?.dataset.id || (document.activeElement.matches('.add-pause') ? 'add-pause' : ''));
    const ids = (await a.draft()).exercises.map((x) => x.id), seen = [];
    for (let i = 0; i < 8 + ids.length; i++) { await a.key('ArrowDown'); seen.push(await on()); }
    eq(seen.join(), ['w-name', 'val-work', 'val-rest', 'val-rounds', 'val-rr', 'launch', ...ids, 'add-input', 'add-pause'].join());
    await a.key('Escape');
    // Modifier : la barre sous la liste ; plus étroit, on en sort et tout revient en une colonne
    await a.key('e');
    await a.wait(400);
    const [bar, rows] = [await box('.select-bar'), await box('#ex-list')];
    ok(bar.y >= rows.y + rows.height - 1 && bar.x > left.x + left.width, 'under the list');
    await a.page.setViewportSize({ width: 900, height: 800 });
    await a.wait(500);
    eq(await a.count('.select-bar, .grip'), 0);
    ok((await box('#ex-list')).x < left.x + left.width, 'one column');
    ok((await box('#launch')).y > (await box('.add-pause')).y, 'Start at the bottom again');
    await a.key('Control+Enter');
    eq(await a.inPlayer(), true);
  } },
  'wide: a swiped card stays in its column': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await a.open();
    await a.get(async () => {
      for (let i = 0; i < 10; i++) {
        document.querySelector('.ex-row .ex-name').dispatchEvent(new WheelEvent('wheel', { deltaX: 12, bubbles: true, cancelable: true }));
        await new Promise((r) => { setTimeout(r, 16); });
      }
    });
    await a.wait(700);
    eq(await a.get(() => !!swiped), true);
    eq(await a.get(() => { const r = document.querySelector('#launch').getBoundingClientRect(), row = swiped.getBoundingClientRect(); return !!document.elementFromPoint(r.right - 8, row.y + row.height / 2)?.closest('.ex-row'); }), false);
    await a.key('Escape');
    await a.wait(400);
    eq(await a.get(() => !!swiped), false);
  } },
  'wide: the title and the buttons at the top stay in place from one page to the other': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await a.open({ workouts: two, edit: false });
    const at = () => a.get(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return [Math.round(r('.nav').left), Math.round(r('.nav').right), Math.round(r('[data-redo]').top), Math.round(r('.page-title, #w-name').left)].join();
    });
    const home = await at();
    const fab = await a.get(() => { const f = document.querySelector('.fab').getBoundingClientRect(), row = document.querySelector('.list').getBoundingClientRect(); return [Math.round(f.right), Math.round(row.right)]; });
    ok(Math.abs(fab[0] - fab[1]) <= 14, 'the add button is at the end of the rows: ' + fab);
    await a.get(() => goTo('#/sessions'));
    await a.wait(400);
    eq(await at(), home, 'history');
    await a.key('Escape');
    await a.wait(400);
    await a.tap(card(1) + ' h2');
    await a.wait(400);
    eq(await at(), home, 'workout');
  } },
  'menu: M opens it and closes it, on every page, never while writing nor in the timer': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const open = () => a.get(() => !!acct);
    const press = async (want, msg) => { await a.key('m'); await a.wait(400); eq(await open(), want, msg); };
    await press(true, 'home');
    eq(await a.count('.menu-list'), 1);
    await press(false, 'closed');
    eq(await a.get(() => document.activeElement === document.body), true, 'nothing framed');
    // depuis une carte encadrée : on y revient
    await a.key('ArrowDown');
    const on = () => a.get(() => focusedCard()?.dataset.id);
    const was = await on();
    ok(was);
    await press(true, 'from a card');
    await a.key('Escape');
    await a.wait(400);
    eq(await on(), was, 'back on the card');
    // aussi depuis une page du menu ; Ctrl + M reste au navigateur
    await press(true);
    await a.tap('[data-page=theme]');
    await press(false, 'from a page of the menu');
    await a.get(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true })));
    eq(await open(), false, 'Ctrl + M');
    await a.get(() => goTo('#/sessions'));
    await a.wait(400);
    await press(true, 'history');
    await press(false);
    await a.key('Escape');
    await a.wait(400);
    await a.tap(card(1) + ' h2');
    await a.wait(400);
    await press(true, 'workout');
    await press(false);
    await a.tap('#add-input');
    await press(false, 'while writing');
    eq(await a.page.inputValue('#add-input'), 'm');
    await a.page.fill('#add-input', '');
    await a.get(() => { document.activeElement.blur(); editPage(); });
    await a.wait(400);
    await press(false, 'while editing the list');
    await a.key('Escape');
    await a.wait(400);
    await a.get(() => startWorkout(workouts[0]));
    await a.wait(400);
    await press(false, 'timer');
  } },
  'nav: Escape held goes home from anywhere, and the workout under way can be resumed': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const hold = async (ms = 900) => { await a.page.keyboard.down('Escape'); await a.wait(ms); await a.page.keyboard.up('Escape'); await a.wait(500); };
    const at = () => a.get(() => [here, !!P, layers()].join());
    const workoutPage = async () => { await a.tap(card(1) + ' h2'); await a.wait(400); };
    const page = await (async () => { await workoutPage(); return at(); })();
    // de l'historique ouvert depuis un entraînement : un appui court y revient, un long va à l'accueil
    await a.get(() => goTo('#/sessions'));
    await a.wait(400);
    await a.key('Escape');
    await a.wait(900);
    eq(await at(), page, 'short');
    await a.get(() => goTo('#/sessions'));
    await a.wait(400);
    await hold();
    eq(await at(), 'home,false,0', 'history');
    // une page du menu, par-dessus un entraînement
    await workoutPage();
    await a.tap('[data-account]');
    await a.tap('[data-page=theme]');
    await hold();
    eq(await at(), 'home,false,0', 'menu');
    // le chrono, puis l'aperçu : la séance reste à reprendre
    for (const overview of [false, true]) {
      await workoutPage();
      await a.get(() => startWorkout(draft));
      await a.wait(400);
      await a.get(() => { skip(1); skip(1); });
      if (overview) { await a.key('l'); await a.wait(400); }
      await hold();
      eq(await at(), 'home,false,0', overview ? 'overview' : 'timer');
      eq(await a.get(() => started(workouts[0])), true, 'to resume');
    }
    // un appui court dans le chrono ne revient qu'à l'entraînement
    await workoutPage();
    await a.get(() => startWorkout(draft));
    await a.wait(400);
    await a.key('Escape');
    await a.wait(900);
    eq(await at(), page, 'short, timer');
    await hold();
    await hold();
    eq(await at(), 'home,false,0', 'already home');
  } },
  'wide: in the history, both columns change as a single page': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await openSessions(a, Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, at: +new Date('2026-12-22T18:00:00') - i * 36e5 * 30, w: 'a', name: 'N' + i, secs: 600, user: null })));
    await a.wait(400);
    // les animations figées au même instant : ce que chaque colonne montre alors
    const seen = (sel) => a.get(async (q) => {
      document.querySelector(q).click();
      const all = document.getAnimations(), parts = [...document.querySelectorAll('.s-sum, .s-list')], out = [];
      all.forEach((x) => x.pause());
      for (const ms of [0, 60, 150, 250]) {
        all.forEach((x) => { x.currentTime = ms; });
        const of = (ghost, sel) => { const e = parts.find((p) => !!p.closest('.s-ghost') === ghost && p.matches(sel)), s = getComputedStyle(e); return `${Math.round(new DOMMatrix(s.transform).m41)} ${(+s.opacity).toFixed(2)}`; };
        out.push([of(false, '.s-sum'), of(false, '.s-list'), of(true, '.s-sum'), of(true, '.s-list')]);
      }
      const frames = [...document.querySelectorAll('.col')].every((c) => getComputedStyle(c).overflowX === 'visible');
      all.forEach((x) => x.finish());
      return { out, frames };
    }, sel);
    for (const sel of ['#app [data-go="-1"]', '#app [data-unit=year]', '#app [data-unit=week]']) {
      const { out, frames } = await seen(sel);
      ok(frames, 'nothing cuts it between the columns');
      for (const [sum, list, oldSum, oldList] of out) { eq(list, sum, sel + ', the new ones'); eq(oldList, oldSum, sel + ', the old ones'); }
      ok(new Set(out.map(String)).size > 2, 'it does move');
      eq(out[0][0], sel.includes('go') ? '-28 0.00' : '0 0.00', 'a fade, that barely moves the way of the arrow');
      await a.wait(500);
      eq(await a.count('.s-ghost'), 0);
    }
    // au trackpad aussi
    await a.tap('#app [data-unit=month]');
    await a.wait(500);
    const now = () => a.get(() => ['.s-sum', '.s-list'].map((q) => { const s = getComputedStyle(document.querySelector('#app ' + q)); return [Math.round(parseFloat(s.translate) || 0), +(+s.opacity).toFixed(1)].join(' '); }));
    const month = () => a.text('.s-nav h2');
    // un petit geste : la page suit un peu en pâlissant, puis revient
    await trackpad(a, [10, 10, 10, 6]);
    const [sum, list] = await now(), [x, opacity] = sum.split(' ').map(Number);
    eq(list, sum, 'both columns');
    ok(x > 4 && x < 28 && opacity < 1 && opacity >= .5, sum);
    eq(await a.count('.s-ghost'), 0, 'no page next to it');
    await a.wait(900);
    eq((await now()).join(), '0 1,0 1');
    eq(await month(), 'Décembre 2026');
    // assez long : elle change sans attendre que les doigts se lèvent, une seule fois avec l'élan
    await trackpad(a, [20, 20, 20, 20]);
    eq(await month(), 'Novembre 2026', 'fingers still down');
    await a.wait(900);
    await a.tap('#app [data-go="1"]');
    await a.wait(500);
    await trackpad(a, [...FINGERS, 30, 60, 40, ...coast(60)]);
    await a.wait(900);
    eq(await month(), 'Novembre 2026', 'once per gesture');
    eq((await now()).join(), '0 1,0 1');
    eq(await a.count('.s-ghost'), 0);
    eq(await a.get(() => gestureActive), false);
    // de l'autre côté ; puis rien après décembre : elle résiste, sans pâlir
    await trackpad(a, [-20, -20, -20, -20]);
    await a.wait(900);
    eq(await month(), 'Décembre 2026');
    await trackpad(a, [-40, -40, -40, -40]);
    const [hx, ho] = (await now())[0].split(' ').map(Number);
    ok(hx < 0 && hx >= -24 && ho === 1, `${hx} ${ho}`);
    await a.wait(900);
    eq((await now()).join(), '0 1,0 1');
    eq(await month(), 'Décembre 2026');
  } },
  'wide: in the history, the period stays in place when the list scrolls, also while it is pulled': { only: 'touch', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await openSessions(a, Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, at: +new Date('2026-12-22T18:00:00') - i * 36e5 * 30, w: 'a', name: 'N' + i, secs: 600, user: null })));
    await a.wait(400);
    const top = (sel) => a.get((x) => Math.round(document.querySelector(x).getBoundingClientRect().top), sel);
    await a.get(() => scrollTo(0, 500));
    await a.wait(100);
    const was = await top('#app .s-sum');
    ok(was > 60 && was < 400, 'still on screen');
    const [x, y] = await a.center('#app .s-sum');
    await a.down(x, y);
    for (let i = 1; i <= 6; i++) await a.move(x + i * 15, y);
    // elle suit un peu le doigt en pâlissant, les deux colonnes ensemble, et ne change que quand il se lève
    const look = () => a.get(() => ['.s-sum', '.s-list', '.s-nav h2 span'].map((q) => { const s = getComputedStyle(document.querySelector('#app ' + q)); return [Math.round(parseFloat(s.translate) || 0), +(+s.opacity).toFixed(1)].join(' '); }));
    const [sum, list, title] = await look(), [dx, opacity] = sum.split(' ').map(Number);
    eq([list, title].join(), [sum, sum].join(), 'all together');
    ok(dx > 10 && dx <= 28 && opacity === .5, sum);
    eq(await top('#app .s-sum'), was, 'level');
    eq([await a.text('.s-nav h2'), await a.count('.s-ghost')].join(), 'Décembre 2026,0');
    // revenu : rien ne change
    for (let i = 6; i >= 0; i--) await a.move(x + i * 15, y);
    await a.up();
    await a.wait(600);
    eq([await a.text('.s-nav h2'), ...await look()].join(), 'Décembre 2026,0 1,0 1,0 1');
    await a.down(x, y);
    for (let i = 1; i <= 10; i++) await a.move(x + i * 15, y);
    await a.up();
    await a.wait(800);
    eq(await a.count('.s-ghost'), 0);
    eq([await a.text('.s-nav h2'), ...await look()].join(), 'Novembre 2026,0 1,0 1,0 1');
    eq(await a.get(() => gestureActive), false);
  } },
  'new workout: the hint for its name fits on a phone, in every language': { only: 'mouse', async run(a) {
    await a.open({ edit: false });
    await a.get(() => goTo('#/edit/new'));
    await a.wait(400);
    for (const width of [320, 390]) {
      await a.page.setViewportSize({ width, height: 700 });
      for (const lang of await a.get(() => Object.keys(STRINGS))) {
        const [need, has] = await a.get((l) => {
          const el = document.querySelector('#w-name'), s = document.createElement('span'), css = getComputedStyle(el), hint = getComputedStyle(el, '::placeholder');
          s.textContent = STRINGS[l].workoutName;
          s.style.cssText = `position: absolute; white-space: nowrap; font-family: ${css.fontFamily}; font-weight: ${css.fontWeight}; letter-spacing: ${css.letterSpacing}; font-size: ${hint.fontSize}`;
          document.body.append(s);
          const w = s.offsetWidth;
          s.remove();
          return [w, el.offsetWidth];
        }, lang);
        ok(need <= has, [lang, width, need, has].join());
      }
    }
  } },
  'session: the glow has the color of the step, and stays the same on pause': { async run(a) {
    await a.open({ edit: false });
    const glow = () => a.get(() => { const s = getComputedStyle(P.el, '::before'); return [s.getPropertyValue('--halo'), +s.opacity]; });
    const step = async (type) => { await a.get((x) => goSeg(P.segs.findIndex((s) => s.type === x), performance.now()), type); await a.wait(700); return glow(); };
    await a.get(() => startWorkout(workouts[0], { enter: false }));
    const [work, seen] = await step('work'), [rest, lit] = await step('rest');
    ok(seen > .1, 'visible');
    ok(work !== rest, 'one color for each');
    await a.get(() => togglePause());
    await a.wait(500);
    eq((await glow()).join(), [rest, lit].join());
  } },
  'home: the empty list sits between the title and the middle of the page': { async run(a) {
    await a.open({ workouts: [], edit: false });
    const r = await a.get(() => { const e = document.querySelector('.empty'), text = document.createRange(); text.selectNodeContents(e); const b = text.getBoundingClientRect(); return [document.querySelector('.page-title').getBoundingClientRect().bottom, b.top + b.height / 2, innerHeight / 2]; });
    ok(r[0] < r[1] && r[1] < r[2] + 20, r.join());
  } },

  /* ---------- Durées ---------- */
  'duration: one exercise can differ, the others follow the workout': { async run(a) {
    await a.open();
    await a.tap(dur(3));
    for (let i = 0; i < 4; i++) await a.tap(more(3));
    eq(await a.text(dur(3)), '1\u00a0min');
    eq(await a.text(dur(1)), '40\u00a0s');
    eq(await a.get(() => totalSeconds(draft)), 40 + 60 + 60);
    await a.tap(PLUS);
    eq(await a.text(dur(1)), '45\u00a0s');
    eq(await a.text(dur(3)), '1\u00a0min');
    eq((await a.saved())[0].exercises[2].dur, 60);
  } },
  'duration: back to the workout value, it follows it again': { async run(a) {
    await a.open();
    await a.tap(dur(1));
    await a.tap(more(1));
    eq((await a.draft()).exercises[0].dur, 45);
    await a.tap(less(1));
    eq((await a.draft()).exercises[0].dur, undefined);
  } },
  'duration: tapping the value lets you write it, in seconds or in minutes': { async run(a) {
    await a.open();
    const IN = '.dur-input', first = async () => (await a.draft()).exercises[0].dur;
    const write = async (sel, text, key = 'Enter') => { await a.tap(sel); eq(await a.count(IN), 1, text); await a.page.fill(IN, text); await a.key(key); eq(await a.count(IN), 0, text); };
    // un exercice : le premier toucher montre − et +, le suivant permet d'écrire
    await a.tap(dur(1));
    eq(await a.count(IN), 0);
    for (const [text, want, shown] of [['90', 90, '1:30'], ['1:15', 75, '1:15'], ['1,30', 90, '1:30'], ['2 min', 120, '2\u00a0min'], ['2:00', 120, '2\u00a0min'], ['1m05', 65, '1:05'], ['37', 37, '37\u00a0s']]) {
      await write(dur(1), text);
      eq(await first(), want, text);
      eq(await a.text(dur(1)), shown);
    }
    // 37 reste 37 ; + et − vont à la valeur ronde voisine
    eq((await a.saved())[0].exercises[0].dur, 37);
    await a.tap(more(1));
    eq(await first(), undefined, '40, like the workout');
    await write(dur(1), '37');
    await a.tap(less(1));
    eq(await first(), 35);
    // ni durée, ni changement ; Échap laisse comme avant ; trop long : la limite
    for (const [text, key] of [['abc', 'Enter'], ['', 'Enter'], ['50', 'Escape']]) { await write(dur(1), text, key); eq(await first(), 35, text + key); }
    eq(await a.count(OPEN), 1);
    await write(dur(1), '9999');
    eq(await first(), 3600);
    // toucher + pendant qu'on écrit : ce qui est écrit compte, puis + agit
    await a.tap(dur(1));
    await a.page.fill(IN, '52');
    await a.tap(more(1));
    eq(await first(), 55);
    // toucher ailleurs le garde
    await a.tap(dur(1));
    await a.page.fill(IN, '48');
    await a.tap('.section-title');
    eq(await first(), 48);
    // effort et repos : au premier toucher
    await write('#val-work', '33');
    eq((await a.draft()).work, 33);
    eq(await a.text('#val-work'), '33\u00a0s');
    eq(await a.text(dur(3)), '33\u00a0s', 'the others follow');
    await a.tap(MINUS);
    eq((await a.draft()).work, 30);
    await write('#val-rest', '0');
    eq((await a.draft()).rest, 0);
    // pause entre les tours, et une pause plus courte que le pas
    await a.tap('[data-rounds="1"]');
    await a.wait(400);
    await write('#val-rr', '1:20');
    eq((await a.draft()).roundRest, 80);
    await a.tap('[data-rr="1"]');
    eq((await a.draft()).roundRest, 85);
    // repos et pauses : au plus 10 min
    for (const [sel, key] of [['#val-rest', 'rest'], ['#val-rr', 'roundRest']]) {
      await write(sel, '20:00');
      eq((await a.draft())[key], 600, key);
    }
    // l'effort, jusqu'à 60 min
    for (const [text, want] of [['20:00', 1200], ['1 h', 3600], ['90 min', 3600]]) { await write('#val-work', text); eq((await a.draft()).work, want, text); }
    await a.tap(dur(2));
    await write(dur(2), '10');
    eq((await a.draft()).exercises[1].dur, 10);
    await a.tap(more(2));
    eq((await a.draft()).exercises[1].dur, 15);
    // cela s'annule comme le reste
    await a.wait(1100);
    await write(dur(2), '100');
    eq(await a.text(dur(2)), '1:40');
    await a.tap('[data-undo]');
    eq((await a.draft()).exercises[1].dur, 15);
  } },
  'duration: the steps grow with it, and come back through the same values': { async run(a) {
    await a.open();
    const set = (v) => a.get((x) => { draft.work = x; persist(); }, v), work = async () => (await a.draft()).work;
    for (const [from, up, down] of [[5, 10, 5], [37, 40, 35], [115, 120, 110], [120, 135, 115], [130, 135, 120], [585, 600, 570], [600, 660, 585], [615, 660, 600], [660, 720, 600], [3540, 3600, 3480], [3600, 3600, 3540]]) {
      await set(from);
      await a.get(() => document.querySelector('[data-step="work"][data-dir="1"]').click());
      eq(await work(), up, from + ' +');
      await set(from);
      await a.get(() => document.querySelector('[data-step="work"][data-dir="-1"]').click());
      eq(await work(), down, from + ' -');
    }
    // maintenu, on arrive vite au bout ; le chrono affiche tout
    await set(40);
    await a.hold(PLUS, 9500);
    eq(await work(), 3600);
    eq(await a.text('#val-work'), '60\u00a0min');
    await a.get(() => { startWorkout(draft); goSeg(1, performance.now()); });
    await a.wait(200);
    eq(await a.get(() => { const el = document.querySelector('.p-time'), r = document.createRange(); r.selectNodeContents(el); return [el.textContent, r.getBoundingClientRect().width < document.querySelector('.ring-wrap').clientWidth * .9].join(); }), '60:00,true');
  } },
  'duration: writing it moves nothing around it, and the field stays between the buttons': { async run(a) {
    await a.open({ workouts: [workout({ rounds: 2 })] });
    await a.tap(dur(1));
    await a.wait(400);
    for (const [width, long] of [[320], [375], [900], [320, true], [900, true]]) {
      await a.page.setViewportSize({ width, height: 700 });
      if (long) { // le plus large : « 10 min »
        await a.get(() => { draft.work = 3570; draft.rest = 600; draft.roundRest = 600; persist(); renderExList(false); for (const k of ['work', 'rest']) document.querySelector('#val-' + k).textContent = fmtSet(draft[k]); });
        eq(await a.text(dur(1)), '59:30');
        eq(await a.get(() => [...document.querySelectorAll('.rc-step span, .ex-time.open .ex-dur')].filter((x) => x.scrollWidth > x.clientWidth).length), 0, 'it fits');
        await a.get((s) => writeDuration(document.querySelector(s)), '#val-work');
        eq(await a.page.inputValue('.dur-input'), '59:30', 'written in full, Enter keeps it');
        await a.key('Enter');
        eq((await a.draft()).work, 3570);
      }
      for (const sel of ['#val-work', '#val-rest', '#val-rounds', '#val-rr', dur(1)]) {
        const boxes = () => a.get((s) => {
          const el = document.querySelector(s), box = el.closest('.rc-line, .ex-item');
          return [box, ...box.querySelectorAll('button:not(.del):not(.ex-dur)')].map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.width, r.height].map(Math.round).join(); }).join(' ');
        }, sel);
        const was = await boxes();
        await a.get((s) => writeDuration(document.querySelector(s)), sel);
        eq(await boxes(), was, sel + ' ' + width);
        eq(await a.get(() => {
          const f = document.querySelector('.dur-input').getBoundingClientRect();
          return [...document.querySelector('.dur-input').parentElement.querySelectorAll('button:not(.ex-dur)')].every((b) => { const r = b.getBoundingClientRect(); return r.right + 2 <= f.left || r.left - 2 >= f.right; });
        }), true, 'no overlap ' + sel + ' ' + width);
        await a.get(() => writing.finish(false));
      }
    }
  } },
  'duration: while writing one, tapping the duration of an exercise only ends the typing': { async run(a) {
    await a.open();
    const state = () => a.get(() => [document.querySelectorAll('.dur-input').length, document.querySelectorAll('.ex-time.open').length].join());
    // depuis un réglage
    await a.tap('#val-work');
    await a.page.fill('.dur-input', '55');
    await a.tap(row(3) + ' .ex-dur');
    eq(await state(), '0,0');
    eq((await a.draft()).work, 55, 'what was typed is kept');
    // depuis un exercice, vers un autre et vers une pause
    for (const to of [3, 2]) {
      await a.tap(row(1) + ' .ex-dur');
      eq(await state(), '0,1', 'the next tap opens it');
      await a.tap(row(1) + ' .ex-dur');
      await a.page.fill('.dur-input', String(30 + to));
      await a.tap(row(to) + ' .ex-dur');
      eq(await state(), '0,0');
      eq((await a.draft()).exercises[0].dur, 30 + to);
    }
    // avec − et +, sans rien écrire (ou une fois la saisie finie) : toucher une autre durée affiche aussitôt les siens
    const opened = () => a.get(() => [document.querySelectorAll('.dur-input').length, ...[...document.querySelectorAll('.ex-time.open')].map((x) => x.closest('.ex-row').dataset.id)].join());
    await a.tap(row(1) + ' .ex-dur');
    await a.tap(row(1) + ' [data-estep="1"]');
    await a.tap(row(3) + ' .ex-dur');
    eq(await opened(), '0,id-Burpees');
    await a.tap(row(3) + ' .ex-dur');
    await a.page.fill('.dur-input', '70');
    await a.tap(row(3) + ' [data-estep="1"]');
    eq((await a.draft()).exercises[2].dur, 75, 'the button acts on what was typed');
    await a.tap(row(1) + ' .ex-dur');
    eq(await opened(), '0,id-Squats');
  } },
  'duration: with the keyboard, a digit or Enter starts writing it': { only: 'mouse', async run(a) {
    await a.open();
    await a.page.locator('#val-work').focus();
    await a.type('90');
    eq(await a.count('.dur-input'), 1);
    await a.key('Enter');
    eq((await a.draft()).work, 90);
    eq(await a.get(() => document.activeElement.id), 'val-work', 'the frame comes back');
    await a.key('ArrowLeft');
    eq((await a.draft()).work, 85);
    await a.page.locator(dur(1)).focus();
    await a.type('5');
    eq(await a.count('.dur-input'), 0, 'not before - and + are shown');
    await a.key('Enter');
    eq(await a.count(OPEN), 1);
    await a.key('Enter');
    eq(await a.count('.dur-input'), 1);
    await a.type('1:07');
    await a.key('ArrowLeft');
    await a.key('Enter');
    eq((await a.draft()).exercises[0].dur, 67);
    await a.key('+');
    eq((await a.draft()).exercises[0].dur, 70);
    // Échap : d'abord la saisie, puis − et +, puis l'accueil
    await a.key('2');
    await a.key('Escape');
    eq(await a.count(OPEN), 1);
    eq((await a.draft()).exercises[0].dur, 70);
    await a.key('Escape');
    eq(await a.count(OPEN), 0);
    eq(await a.get(() => location.hash), '#/edit/a');
  } },
  'duration: tapping elsewhere or Escape closes it, a button still works': { async run(a) {
    await a.open();
    for (const target of [name(1), name(3), '.section-title', 'Escape']) {
      await a.tap(dur(3));
      eq(await a.count(OPEN), 1);
      if (target === 'Escape') await a.key(target); else await a.tap(target);
      eq(await a.count(OPEN), 0, target);
      eq(await a.count(EDITING), 0, target);
    }
    await a.tap(dur(3));
    await a.tap(PLUS);
    eq(await a.count(OPEN), 0);
    eq((await a.draft()).work, 45);
  } },
  'duration: used by the timer and shown in the overview': { async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Squats'), ex('Gainage', 90)] })] });
    await a.tap('#launch');
    for (const time of ['40', '20', '1:30']) { await a.tap('[data-next]'); eq(await a.text('#p-time'), time); }
    await a.tap('[data-overview]');
    eq((await a.page.locator('.ov-dur').allTextContents()).join(), '40\u00a0s,1:30');
  } },
  'duration: shown for every exercise in the overview, also when they are all the same': { async run(a) {
    await a.open({ edit: false });
    await a.tap('[data-play]');
    await a.tap('[data-overview]');
    eq((await a.page.locator('.ov-row:not(.ov-extra)').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).join(), '1 Squats 40 s,Pause 1 min,2 Burpees 40 s');
  } },
  'duration: changing it drops the interrupted session': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.tap('.p-top [data-close]');
    ok(await a.get(() => !!getProgress(draft)));
    await a.tap(dur(3));
    await a.tap(more(3));
    ok(!await a.get(() => !!getProgress(draft)));
  } },
  'break: a new one opens ready to be set, then works like the others': { async run(a) {
    await a.open();
    eq(await a.count(OPEN), 0);
    await a.tap('[data-add-pause]');
    eq(await a.count(row(4) + ' ' + OPEN), 1);
    await a.tap(less(4));
    eq((await a.draft()).exercises[3].dur, 55, 'the same step as everywhere');
    await a.tap('.section-title');
    eq(await a.count(OPEN), 0);
    await a.tap(dur(2));
    await a.tap(more(2));
    eq((await a.draft()).exercises[1].dur, 65);
  } },

  /* ---------- Appui long ---------- */
  'hold: the value runs, then stops on release': { async run(a) {
    await a.open();
    await a.hold(PLUS, 200);
    eq((await a.draft()).work, 45, 'a short press is one step');
    await a.hold(PLUS, 1500);
    const { work } = await a.draft();
    ok(work >= 65 && work <= 120, 'got ' + work);
    await a.wait(350);
    eq((await a.draft()).work, work, 'the release must not add a step');
    await a.tap(PLUS);
    eq((await a.draft()).work, work + 5);
  } },
  'hold: stops at the limit and when the finger slides away': { async run(a) {
    await a.open();
    await a.hold(MINUS, 2200);
    eq((await a.draft()).work, 5);
    await a.tap(PLUS);
    eq((await a.draft()).work, 10);
    const [x, y] = await a.center(PLUS);
    await a.down(x, y);
    await a.wait(600);
    await a.move(x, y + 150);
    await a.wait(100);
    const { work } = await a.draft();
    await a.wait(400);
    eq((await a.draft()).work, work);
    await a.up();
  } },
  'hold: works for rounds and for one exercise': { async run(a) {
    await a.open();
    await a.hold('[data-rounds="1"]', 900);
    ok((await a.draft()).rounds >= 3);
    await a.tap(dur(1));
    await a.hold(more(1), 900);
    ok((await a.draft()).exercises[0].dur >= 50);
    eq(await a.count(OPEN), 1);
  } },

  /* ---------- Saisie d'un nom ---------- */
  'name: the first tap elsewhere only ends the typing': { async run(a) {
    await a.open();
    for (const field of ['#w-name', name(1)]) {
      for (const target of [name(3), dur(3), PLUS, '.section-title', '[data-add-pause]', '#add-form button', '[data-back]', '#launch']) {
        const before = await a.draft();
        await a.tap(field);
        ok(/w-name|ex-name/.test(await a.focus()), 'not typing in ' + field);
        await a.tap(target);
        ok(!/w-name|ex-name|add-input/.test(await a.focus()), 'still typing after ' + target);
        eq(await a.count(EDITING) + await a.count(OPEN), 0, target);
        eq(await a.inPlayer(), false, target);
        const after = await a.draft();
        ok(after, target + ' left the editor');
        eq(after.work, before.work, target);
        eq(after.exercises.length, before.exercises.length, target);
      }
      const { work } = await a.draft();
      await a.tap(field);
      await a.hold(PLUS, 800);
      eq((await a.draft()).work, work, 'hold');
      await a.tap(PLUS);
      eq((await a.draft()).work, work + 5, 'the second tap works');
    }
  } },
  'name: what was typed is kept, Escape cancels, Enter confirms': { async run(a) {
    await a.open();
    const type = async (field, text) => { await a.tap(field); await a.key('ControlOrMeta+a'); await a.type(text); };
    await type(name(1), 'A <b>');
    await a.tap('.section-title');
    eq(await a.text(name(1)), 'A <b>');
    for (const [field, value] of [['#w-name', (d) => d.name], [name(1), (d) => d.exercises[0].name]]) {
      await type(field, 'Un');
      await a.key('Enter');
      eq(value(await a.draft()), 'Un');
      await type(field, 'Deux');
      await a.key('Escape');
      eq(value(await a.draft()), 'Un');
      ok(!/w-name|ex-name/.test(await a.focus()));
    }
  } },
  'name: selecting text with the mouse past the field keeps typing': { only: 'mouse', async run(a) {
    await a.open();
    await a.tap('#w-name');
    const [x, y] = await a.center('#w-name');
    await a.down(x, y);
    await a.move(x - 100, y + 60);
    await a.up();
    eq(await a.focus(), 'w-name');
  } },
  'add field: + keeps typing, and Add a break works at the first tap': { async run(a) {
    await a.open();
    await a.tap('#add-input');
    await a.type('Fentes');
    await a.wait(400); // la page défile pour montrer le champ
    await a.tap('#add-form button');
    eq(await a.focus(), 'add-input');
    eq(await a.count('.ex-row'), 4);
    await a.tap('[data-add-pause]');
    eq(await a.count('.ex-row'), 5);
  } },

  /* ---------- Cartes balayées ---------- */
  'duration: from an hour, a total is written « 1 h 18 min » everywhere, and it fits': { async run(a) {
    await a.open({ workouts: [workout({ work: 60, rest: 0, rounds: 1, exercises: Array.from({ length: 78 }, (_, i) => ex('E' + i)) })] });
    eq(await a.text('#sum-total'), '1\u00a0h\u00a018\u00a0min');
    eq(await a.get(() => [59, 3599, 3600, 3660, 4680, 7185].map(fmtDur).join().replace(/\u00a0/g, ' ')), '59 s,59 min 59 s,1 h,1 h 1 min,1 h 18 min,2 h');
    eq(await a.get(() => [0, 20, 3540, 3600, 3900, 1079280].map((s) => fmtTotal(s)).join().replace(/\u00a0/g, ' ')), '0 min,1 min,59 min,1 h,1 h 5 min,299 h 48 min');
    eq(await a.get(() => fmtTotal(3900, true).replace(/\u00a0/g, ' ')), '1 h 05', 'shorter in the charts');
    await openSessions(a, [{ id: 'long', at: +new Date('2026-12-22T18:00:00'), w: 'a', name: 'N', secs: 1079280, user: null }]);
    for (const width of [320, 390, 1100]) {
      await a.page.setViewportSize({ width, height: 700 });
      eq(await a.get(() => { const [n, b] = [...document.querySelectorAll('#app .s-sum b')].map((x) => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect(); }); return n.right < b.left && b.right <= document.querySelector('#app .s-sum').getBoundingClientRect().right + 1; }), true, 'fits ' + width);
    }
  } },
  'editor: the total time stays on one line, even on a very small screen': { only: 'touch', async run(a) {
    await a.open({ workouts: [workout({ work: 45, rest: 15, rounds: 5, exercises: Array.from({ length: 10 }, (_, i) => ex('E' + i)) })] }); // 53 min 45 s
    for (const width of [320, 360, 374, 390]) {
      await a.page.setViewportSize({ width, height: 640 });
      ok(await a.get(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#sum-total')); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size === 1; }), width + ' ' + await a.text('#sum-total'));
    }
  } },
  'editor: under the mouse, a value that can be written has the background of a card, without its − and +': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout({ rounds: 2 })] });
    const bg = (sel) => a.get((s) => { const c = getComputedStyle(document.querySelector(s)); return c.backgroundColor + ' ' + c.cursor; }, sel);
    const over = async (sel) => { await a.page.mouse.move(...await a.center(sel)); await a.wait(250); };
    await over(row(3));
    const card = (await bg(row(3) + ' .swipe-face')).replace(/ \w+$/, '');
    await a.tap(dur(1)); // − et + s'affichent autour
    for (const sel of ['#val-work', '#val-rest', '#val-rounds', '#val-rr', dur(1)]) {
      await a.page.mouse.move(2, 2);
      await a.wait(250);
      eq(await bg(sel), 'rgba(0, 0, 0, 0) text', sel);
      await over(sel);
      eq(await bg(sel), card + ' text', sel + ' hover');
    }
    eq(await bg(row(1) + ' .swipe-face') === card + ' text', false, 'the duration alone, not its line');
    await over('#val-work');
    eq(await bg(PLUS), 'rgba(0, 0, 0, 0) pointer', 'not its buttons');
  } },
  'editor: the name of an exercise is written on the same line as a new one, without a frame': { async run(a) {
    await a.open();
    const look = (el, pseudo) => a.get(([q, p]) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), c = getComputedStyle(e, p); return p ? [c.backgroundColor, c.height, c.opacity, Math.round(r.x + parseFloat(c.left)), Math.round(r.right - parseFloat(c.right))] : [c.borderBottomColor, c.borderBottomWidth, '1', Math.round(r.x), Math.round(r.right)]; }, [el, pseudo]);
    await a.tap('#add-input');
    await a.wait(300);
    const added = await look('#add-input');
    await a.key('Escape');
    // une durée ou un nombre aussi
    for (const sel of ['#val-work', '#val-rounds', dur(1), dur(2)]) {
      await a.tap(sel);
      if (!sel.startsWith('#')) await a.tap(sel);
      eq(await a.count('.dur-input'), 1, sel);
      const line = await a.get(() => { const e = document.querySelector('.dur-input').closest('.rc-line, .ex-row'), r = e.getBoundingClientRect(), c = getComputedStyle(e, '::after'); return [c.backgroundColor, c.height, c.opacity, Math.round(r.x + parseFloat(c.left)), Math.round(r.right - parseFloat(c.right)), getComputedStyle(document.querySelector('.dur-input')).backgroundImage].join(); });
      eq(line, added.join() + ',none', sel);
      await a.key('Escape');
      await a.key('Escape');
      await a.wait(200);
    }
    await a.tap(row(1) + ' .ex-name');
    await a.wait(300);
    eq(await a.count(EDITING), 1);
    eq((await look(row(1), '::after')).join(), added.join());
    eq(await a.get((q) => getComputedStyle(document.querySelector(q)).outlineStyle, row(1) + ' .swipe-face'), 'none');
    await a.key('Enter');
    eq(await a.get((q) => getComputedStyle(document.querySelector(q)).outlineStyle, row(1) + ' .swipe-face'), 'solid', 'back on the card, with the keyboard');
  } },
  'suggestions: names already used, the most used first, by the start of the name, without accents, nor those already in the workout': { async run(a) {
    await a.open({ workouts: [workout(), workout({ id: 'b', exercises: [ex('Pompes'), ex('Planche latérale'), ex('Élévations'), ex('Squats sautés')] }),
      workout({ id: 'c', exercises: [ex('Planche latérale'), ex('Pont'), ex('Pistols'), ex('BURPEES'), pause(30)] })] });
    const names = () => a.get(() => [...document.querySelectorAll('.suggest button')].map((b) => b.textContent).join());
    await a.tap('#add-input');
    eq(await names(), '', 'nothing before the first letter');
    for (const [typed, want] of [['p', 'Planche latérale,Pompes,Pont,Pistols'], ['LAT', ''], ['PLANCHE L', 'Planche latérale'], ['s', 'Squats sautés'], ['ele', 'Élévations'], ['squats', 'Squats sautés'],
      ['pont', ''], ['ompes', ''], ['burp', ''], ['-', ''], ['<b>', '']]) {
      await a.page.fill('#add-input', typed);
      eq(await names(), want, typed);
    }
    eq(await a.get(() => document.querySelector('.suggest').hidden), true);
  } },
  'suggestions: a tap adds the name and keeps typing, the field stays in place': { async run(a) {
    const list = [workout({ exercises: [...'ABCDEFGH'].map((n) => ex(n)) }), workout({ id: 'b', exercises: [ex('Pompes <b>'), ex('Pont fessier')] })];
    await a.open({ workouts: list });
    await a.tap('#add-input');
    await a.wait(500);
    const top = () => a.get(() => document.querySelector('#add-input').getBoundingClientRect().top);
    const before = await top();
    await a.type('po');
    await a.wait(300);
    eq(await a.count('.suggest button'), 2);
    ok(Math.abs(await top() - before) < 2, `the field stays: ${before} then ${await top()}`);
    await a.tap('.suggest button');
    eq(await a.focus(), 'add-input');
    eq(await a.page.inputValue('#add-input'), '');
    eq(await a.get(() => workouts[0].exercises.at(-1).name), 'Pompes <b>');
    eq(await a.count('.suggest button'), 0);
    await a.type('po');
    eq(await a.get(() => [...document.querySelectorAll('.suggest button')].map((b) => b.textContent).join()), 'Pont fessier', 'the one just added is not offered again');
    await a.key('Enter'); // Entrée ajoute exactement ce qui est tapé
    eq(await a.get(() => workouts[0].exercises.at(-1).name), 'po');
  } },
  'suggestions: tapping elsewhere closes them, and a button works at the first tap': { async run(a) {
    await a.open({ workouts: [workout({ exercises: [...'ABCDEFGH'].map((n) => ex(n)) }), workout({ id: 'b', exercises: [ex('Pompes')] })] });
    await a.tap('#add-input');
    await a.type('po');
    await a.wait(400);
    await a.tap('[data-add-pause]');
    eq(await a.count('.pause-item'), 1);
    eq(await a.count('.suggest button'), 0);
    await a.tap('#add-input');
    await a.type('pom');
    await a.wait(400);
    await a.tap('.section-title');
    eq(await a.count('.suggest button'), 0);
    eq(await a.page.inputValue('#add-input'), 'pom', 'what was typed is kept');
    await a.tap('#add-input');
    eq(await a.count('.suggest button'), 1, 'back in the field, they are back');
  } },
  'suggestions: with the keyboard, Tab goes to them, Enter picks, Escape goes back to the field': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout(), workout({ id: 'b', exercises: [ex('Pompes'), ex('Pont')] })] });
    await a.tap('#add-input');
    await a.type('po');
    await a.key('Tab');
    await a.wait(150);
    eq(await a.get(() => document.activeElement.textContent), 'Pompes');
    await a.key('Tab');
    await a.key('Enter');
    eq(await a.get(() => workouts[0].exercises.at(-1).name), 'Pont');
    eq(await a.focus(), 'add-input');
    await a.type('po');
    await a.key('Tab');
    await a.key('Escape');
    await a.wait(150);
    eq(await a.focus(), 'add-input');
    eq(await a.count('.suggest button'), 1, 'the names stay');
    await a.type('m');
    eq(await a.page.inputValue('#add-input'), 'pom', 'typing goes on');
    await a.key('Escape');
    await a.wait(150);
    eq(await a.count('.suggest button'), 0, 'a second one ends the typing');
    ok(await a.get(() => location.hash.startsWith('#/edit/')), 'still in the editor');
    eq(await a.page.inputValue('#add-input'), 'pom');
  } },
  'suggestions: ↑ or ↓ goes to them, the same arrow goes on, the other one comes back': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout(), workout({ id: 'b', exercises: [ex('Pompes'), ex('Pont')] })] });
    const on = () => a.get(() => { const el = document.activeElement; return el.dataset.suggest || el.id || (el.matches('.add-pause') ? 'pause' : el.closest('.ex-row') ? 'card' : el.tagName); });
    await a.tap('#add-input');
    await a.type('po');
    for (const [there, back, further] of [['ArrowDown', 'ArrowUp', 'pause'], ['ArrowUp', 'ArrowDown', 'card']]) {
      await a.key(there);
      eq(await on(), 'Pompes', there);
      eq(await a.get(() => { const el = document.activeElement, s = getComputedStyle(el); return [s.outlineStyle, s.outlineWidth, s.outlineColor === getComputedStyle(el.querySelector('b')).color].join(); }), 'solid,2px,true', 'framed in green, like its first letters');
      await a.key('ArrowRight');
      eq(await on(), 'Pont');
      await a.key(back);
      eq(await on(), 'add-input', back);
      eq(await a.page.inputValue('#add-input'), 'po');
      await a.key(there);
      await a.key(there);
      eq(await on(), further, `${there} again`);
      await a.key(back);
      eq(await on(), 'add-input', 'back in the field');
    }
    await a.key('ArrowDown');
    await a.key('Enter');
    eq(await a.get(() => workouts[0].exercises.at(-1).name), 'Pompes');
    eq(await on(), 'add-input');
    eq(await a.page.inputValue('#add-input'), '');
    await a.key('ArrowDown');
    eq(await on(), 'pause', 'without names, straight on');
  } },
  'suggestions: all the names, on a line that scrolls': { async run(a) {
    const names = Array.from({ length: 12 }, (_, i) => 'Pompes ' + 'abcdefghijkl'[i]);
    await a.open({ workouts: [workout(), workout({ id: 'b', exercises: names.map((n) => ex(n)) })] });
    await a.tap('#add-input');
    await a.wait(300);
    await a.type('p');
    await a.wait(300);
    eq(await a.count('.suggest button'), 12);
    const box = () => a.get(() => { const b = document.querySelector('.suggest'); return { x: b.scrollLeft, max: b.scrollWidth - b.clientWidth, edges: ['--l', '--r'].map((k) => b.style.getPropertyValue(k)).join() }; });
    ok((await box()).max > 100);
    eq((await box()).edges, '0px,28px', 'more on the right');
    const [x, y] = await a.center('.suggest button:nth-child(2)');
    if (await a.get(() => matchMedia('(pointer: fine)').matches)) {
      await a.page.mouse.move(x, y);
      await a.page.mouse.wheel(0, 120);
      await a.wait(200);
      ok((await box()).x > 50, 'the wheel of a mouse');
      eq((await box()).edges, '28px,28px');
      await a.page.mouse.wheel(5000, 0);
      await a.wait(200);
      eq((await box()).edges, '28px,0px', 'the end, on a trackpad');
      // au clavier
      await a.key('Tab');
      await a.key('ArrowRight');
      const on = () => a.get(() => document.activeElement.textContent || document.activeElement.id);
      eq(await on(), 'Pompes b');
      for (let i = 0; i < 12; i++) await a.key('ArrowRight');
      eq(await on(), 'Pompes l');
      eq(await a.get(() => { const r = document.activeElement.getBoundingClientRect(), b = document.querySelector('.suggest').getBoundingClientRect(); return r.left >= b.left && r.right <= b.right; }), true, 'in sight');
      for (let i = 0; i < 12; i++) await a.key('ArrowLeft');
      eq(await on(), 'add-input');
    } else {
      await a.touch('touchStart', x, y);
      for (let i = 1; i <= 8; i++) { await a.touch('touchMove', x - i * 15, y); await a.wait(16); }
      await a.touch('touchEnd');
      await a.wait(500);
      ok((await box()).x > 50, 'a finger');
      eq(await a.focus(), 'add-input', 'the keyboard stays');
      eq((await a.draft()).exercises.length, 3, 'nothing added');
    }
    ok(await a.get(() => document.documentElement.scrollWidth <= innerWidth));
  } },
  'suggestions: with thousands of exercises, twenty names at most, and one more letter finds the others': { only: 'touch', async run(a) {
    const names = Array.from({ length: 2000 }, (_, i) => 'Pompes ' + i);
    await a.open({ workouts: [workout(), ...Array.from({ length: 100 }, (_, w) => workout({ id: 'w' + w, exercises: names.slice(w * 20, w * 20 + 20).map((n) => ex(n)) }))] });
    await a.tap('#add-input');
    await a.type('p');
    eq(await a.count('.suggest button'), 20);
    await a.page.fill('#add-input', 'pompes 199');
    eq(await a.get(() => [...document.querySelectorAll('.suggest button')].map((b) => b.textContent.slice(-1)).sort().join('')), '0123456789', 'Pompes 1990 to 1999');
  } },
  'suggestions: a single line, even with long names': { only: 'touch', async run(a) {
    await a.open({ workouts: [workout(), workout({ id: 'b', exercises: [ex('Pompes ' + 'x'.repeat(50)), ex('Pompes diamant'), ex('Pompes inclinées')] })] });
    await a.tap('#add-input');
    await a.type('po');
    eq(await a.get(() => document.querySelector('.suggest').clientHeight - 8), 44);
    eq(await a.count('.suggest button'), 3);
    ok(await a.get(() => document.documentElement.scrollWidth <= innerWidth));
  } },
  'add field: an exercise typed but not added is never lost': { async run(a) {
    const names = () => a.get(() => workouts[0].exercises.map((x) => x.name || 'pause').join());
    await a.open();
    await a.page.fill('#add-input', 'Dips');
    await a.tap('[data-add-pause]');
    eq(await names(), 'Squats,pause,Burpees,Dips,pause');
    await a.page.fill('#add-input', 'Abdos');
    await a.tap('[data-back]');
    eq(await names(), 'Squats,pause,Burpees,Dips,pause,Abdos');
    // un nouvel entraînement, sans rien d'autre : il démarre, ou il est gardé en partant
    await a.get(() => { location.hash = '#/edit/new'; });
    await a.wait(200);
    ok(await a.page.locator('#launch').isDisabled());
    await a.page.fill('#add-input', 'Gainage');
    await a.get(() => { history.back(); });
    await a.wait(300);
    eq(await a.count('.w-row'), 2);
    eq(await names(), 'Gainage');
    await a.get(() => { location.hash = '#/edit/new'; });
    await a.wait(200);
    await a.page.fill('#add-input', 'Corde');
    await a.tap('#launch');
    eq(await a.get(() => P.w.exercises.map((x) => x.name).join()), 'Corde');
  } },
  'escape: in full screen, it closes the workout too, even when the browser keeps the key': { only: 'mouse', async run(a) {
    await a.open();
    const full = (on) => a.get((on) => { Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: on ? document.documentElement : null }); document.dispatchEvent(new Event('fullscreenchange')); }, on);
    const page = await a.get(() => location.hash);
    for (const done of [false, true]) {
      const start = async () => { await a.get((done) => { escapeKept = false; startWorkout(workouts[0]); escapeKept = false; if (done) finish(performance.now()); }, done); await a.wait(100); await a.get(() => { escapeKept = false; }); await full(true); };
      // la touche arrive à l'app
      await start();
      await a.key('Escape');
      eq(await a.inPlayer(), false, 'the key');
      await full(false);
      await a.wait(350);
      // le navigateur la garde, ou l'envoie juste après : une seule étape
      await start();
      await full(false);
      eq(await a.inPlayer(), false, 'kept by the browser');
      await a.key('Escape');
      eq(await a.get(() => location.hash), page, 'only one step');
      await a.wait(350);
    }
    // l'aperçu d'abord ; et F ne quitte que le plein écran
    await a.get(() => { startWorkout(workouts[0]); openOverview(); });
    await a.wait(100);
    await a.get(() => { escapeKept = false; });
    await full(true);
    await full(false);
    eq(await a.get(() => [!!P, !!P?.overview].join()), 'true,false', 'only the overview');
    await full(true);
    await a.get(() => { document.exitFullscreen = async () => {}; });
    await a.key('f');
    await full(false);
    eq(await a.inPlayer(), true, 'F');
  } },
  'escape: closes the last screen': { only: 'mouse', async run(a) {
    await a.open({ edit: false });
    await a.get(() => { startWorkout(workouts[0]); finish(performance.now()); });
    await a.key('Escape');
    eq(await a.inPlayer(), false);
  } },
  'swipe: tapping another card closes it, a button works at the first tap': { only: 'touch', async run(a) {
    await a.open({ workouts: two, edit: false });
    await a.swipe(card(1) + ' h2 + .meta');
    ok(await a.isSwiped());
    await a.tap(card(2) + ' h2');
    eq(await a.isSwiped(), false);
    eq(await a.get(() => location.hash.includes('edit')), false);
    await a.swipe(card(1) + ' h2 + .meta');
    await a.tap('[data-account]');
    eq(await a.isSwiped(), false);
    eq(await a.count(SHEET), 1);
    await a.tap('[data-close-sheet]');
    await a.swipe(card(1) + ' h2 + .meta');
    await a.tap(card(2) + ' [data-play]');
    ok(await a.inPlayer());
  } },
  'account: no dot when all is well, a red one when the sync fails': { async run(a) {
    const cloud = new Cloud();
    await a.open({ edit: false, cloud });
    await a.sync();
    const dot = () => a.get(() => { const s = getComputedStyle(document.querySelector('.acct-btn'), '::after'); return s.content === 'none' ? '' : s.backgroundColor; });
    eq(await dot(), '');
    await a.tap('[data-account]');
    await a.tap('[data-page=account]');
    eq(await a.page.locator('.signed-in .dot').isVisible(), false);
    await a.get(() => setSyncState('error'));
    eq(await a.page.locator('.signed-in .dot').isVisible(), true);
    ok(/^rgb\(2\d\d, \d\d, \d\d\)$/.test(await dot()));
  } },
  'trackpad: two fingers swipe a card, its buttons work, and far enough deletes it': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    // rend si le navigateur garde la main sur le premier événement (retour à la page d'avant, défilement)
    const wheel = (sel, l) => a.get(({ s, d }) => {
      let at = performance.now(), free = null;
      for (const [x, y] of d) {
        const e = new WheelEvent('wheel', { deltaX: -x, deltaY: y, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: at += 16 });
        document.querySelector(s).dispatchEvent(e);
        free ??= !e.defaultPrevented;
      }
      return free;
    }, { s: sel, d: l.map((d) => [].concat(d, 0).slice(0, 2)) });
    const left = (n, by = 20) => Array(n).fill(-by), h2 = (n) => card(n) + ' h2';
    // un peu : les boutons apparaissent, et restent
    eq(await wheel(h2(1), left(5)), false);
    await a.wait(700);
    ok(await a.isSwiped());
    eq(await order(a), 'a,b,c');
    await a.tap(card(1) + ' .swipe-dup');
    await a.wait(400);
    eq((await a.saved()).length, 4);
    await a.tap('[data-undo]');
    await a.wait(300);
    // vers la droite, elle se referme ; fermée, le geste revient au navigateur
    await wheel(h2(1), left(5));
    await a.wait(700);
    eq(await wheel(h2(1), [20, 20, 20, 20, 20]), false);
    await a.wait(700);
    eq(await a.isSwiped(), false);
    eq(await wheel(h2(1), [20, 20, 20]), true);
    await a.wait(300);
    // défiler ne balaie rien
    eq(await wheel(h2(1), [[-3, 40], [-8, 60], [-30, 60]]), true);
    await a.wait(300);
    eq(await a.count(OPEN), 0);
    // un coup sec : l'élan a beau aller loin, il ne supprime rien
    await wheel(h2(1), [-10, -30, -40, ...coast(37).map((d) => -d)]);
    await a.wait(800);
    ok(await a.isSwiped());
    eq(await order(a), 'a,b,c');
    await a.tap('h1:visible');
    await a.wait(300);
    eq(await a.isSwiped(), false);
    // loin : la corbeille s'étire, on peut encore revenir (d'un seul trait : la carte part dès que les doigts s'arrêtent)
    eq(await a.get(async (s) => {
      const row = document.querySelector(s).closest('.w-row'), out = [], frame = () => new Promise((r) => { requestAnimationFrame(r); });
      const send = (d) => row.querySelector('h2').dispatchEvent(new WheelEvent('wheel', { deltaX: d, bubbles: true, cancelable: true }));
      for (let i = 0; i < 20; i++) { send(20); await frame(); }
      out.push(row.matches('.far'), workouts.length);
      for (let i = 0; i < 12; i++) { send(-20); await frame(); }
      return [...out, row.matches('.far')].join();
    }, h2(1)), 'true,3,false');
    await a.wait(700);
    eq(await order(a), 'a,b,c');
    await a.tap('h1:visible');
    await a.wait(300);
    // loin, puis lâchée : supprimée, et annulable
    await wheel(h2(1), left(20));
    await a.wait(1100);
    eq(await order(a), 'b,c');
    await a.tap('[data-undo]');
    await a.wait(300);
    eq(await order(a), 'a,b,c');
    // un exercice ; rien en mode Modifier
    await a.tap(h2(1));
    await a.wait(300);
    await wheel(dur(1), left(20));
    await a.wait(1100);
    eq(await exNames(a), 'P,Burpees');
    await dots(a, 'Modifier les exercices');
    await a.wait(300);
    await wheel(row(1) + ' .swipe-face', left(20));
    await a.wait(700);
    eq(await exNames(a), 'P,Burpees');
  } },
  'trackpad: the card moves at every frame, without jumping, and a flick does not overshoot': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    // des distances par paquets irréguliers, puis l'élan ; on relève la place de la carte à chaque image
    const seen = await a.get(async (l) => {
      const face = document.querySelector('.w-row .swipe-face'), out = [];
      let at = performance.now(), on = true;
      const look = () => { out.push(swipeX(face.parentElement)); if (on) requestAnimationFrame(look); };
      requestAnimationFrame(look);
      for (const d of l) {
        const e = new WheelEvent('wheel', { deltaX: d, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: at += 16 });
        face.dispatchEvent(e);
        await new Promise((r) => { setTimeout(r, 16); });
      }
      await new Promise((r) => { setTimeout(r, 900); });
      on = false;
      return out;
    }, [6, 0, 24, 4, 30, 8, 28, ...coast(26)]);
    const end = seen.at(-1);
    eq(Math.round(end), -142);
    ok(Math.min(...seen) > end - 25, 'overshoot ' + Math.min(...seen));
    eq(await a.count('.far'), 0);
    ok(await a.isSwiped());
    eq(await a.get(() => [rowRun, gestureActive, document.querySelector('.w-row .swipe-face').style.willChange].join('|')), '|false|');
  } },
  'trackpad: the card settles once and for all, what is left of the momentum does not take it back': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    const seen = await a.get(async () => {
      const face = document.querySelector('.w-row .swipe-face'), out = [], wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      let on = true;
      const look = () => { out.push(swipeX(face.parentElement)); if (on) requestAnimationFrame(look); };
      requestAnimationFrame(look);
      for (const [x, ms] of [[4], [10], [16], [18], [14], [9], [5, 90], [3, 40], [3, 40], [3, 40], [2, 40], [1]]) {
        face.dispatchEvent(new WheelEvent('wheel', { deltaX: x, bubbles: true, cancelable: true }));
        await wait(ms || 16);
      }
      await wait(600);
      on = false;
      return out;
    });
    eq(seen.at(-1), -142);
    // toujours dans le même sens, à un demi-pixel près
    ok(seen.every((x, i) => !i || x < seen[i - 1] + .5), 'back and forth ' + seen.map(Math.round));
  } },
  'trackpad: nothing is deleted while the fingers still move, even when the events come irregularly': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    eq(await a.get(async () => {
      const row = document.querySelector('.w-row');
      // toujours 20 px, mais de plus en plus espacés : à l'horloge seule, on croirait un élan qui ralentit
      let at = performance.now(), gap = 8;
      for (let i = 0; i < 30; i++) {
        const e = new WheelEvent('wheel', { deltaX: 20, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: at += gap *= 1.04 });
        row.querySelector('.swipe-face').dispatchEvent(e);
        await new Promise((r) => { requestAnimationFrame(r); });
      }
      return [row.matches('.far'), workouts.length].join();
    }), 'true,3');
    await a.wait(900);
    eq(await order(a), 'b,c', 'then they leave');
  } },
  'trackpad: the trash only stretches when letting go would delete': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    // rend si la corbeille s'est étirée, ne serait-ce qu'une image, et ce qui reste
    const go = async (l) => {
      const far = await a.get(async (d) => {
        const row = document.querySelector('.w-row');
        let at = performance.now(), on = true, seen = false;
        const look = () => { seen ||= row.matches('.far') && !row.inert; if (on) requestAnimationFrame(look); };
        requestAnimationFrame(look);
        for (const x of d) {
          const e = new WheelEvent('wheel', { deltaX: x, bubbles: true, cancelable: true });
          Object.defineProperty(e, 'timeStamp', { value: at += 16 });
          row.querySelector('.swipe-face').dispatchEvent(e);
          await new Promise((r) => { setTimeout(r, 16); });
        }
        await new Promise((r) => { setTimeout(r, 1100); });
        on = false;
        return seen;
      }, l);
      const n = (await a.saved()).length;
      await a.get(() => closeSwiped());
      await a.wait(400);
      return `${far} ${n}`;
    };
    for (const v of [30, 45, 60]) eq(await go([10, 25, v, v, ...coast(v * .93)]), 'false 3', 'flick ' + v);
    eq(await go(Array(11).fill(18)), 'false 3', 'not far enough');
    // poussée loin d'un trait : supprimée sans s'arrêter en chemin (l'élan n'est pas attendu jusqu'au bout)
    eq(await go([10, 28, 45, 55, 58, 56, 50, 44, ...coast(40)]), 'true 2', 'one long push');
    await a.tap('[data-undo]');
    await a.wait(400);
    eq(await go(Array(24).fill(16)), 'true 2', 'far enough');
  } },
  'keyboard: N, E, arrows, Delete and Ctrl + Enter': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    const at = () => a.get(() => { const el = document.activeElement, row = el.closest('.w-row, .ex-row'); return row ? [...row.parentElement.children].indexOf(row) + 1 + ' ' + el.classList[0] : ''; });
    await a.key('ArrowDown');
    eq(await at(), '1 info');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    eq(await at(), '3 info');
    await a.key('ArrowUp');
    eq(await at(), '2 info');
    // E : Modifier, puis en sortir
    await a.key('e');
    eq(await a.count('.selecting'), 1);
    eq(await at(), '1 pick');
    await a.key('n');
    await a.key('Delete');
    eq(await order(a), 'a,b,c', 'nothing is checked');
    await a.key('ArrowDown');
    await a.key(' ');
    await a.key('e');
    eq(await a.count('.selecting'), 0);
    await a.wait(300);
    await a.key('e');
    await a.key('ArrowDown');
    await a.key(' ');
    await a.key('Backspace');
    await a.wait(500);
    eq(await order(a), 'a,c');
    eq(await a.count('.selecting'), 0);
    await a.key('Control+z');
    await a.wait(300);
    eq(await order(a), 'a,b,c');
    // rien quand un panneau est ouvert
    await a.tap('[data-account]');
    await a.key('n');
    await a.key('e');
    eq(await a.get(() => onHome() && !selecting), true);
    await a.key('Escape');
    await a.wait(400);
    // N : un nouvel entraînement ; ensuite, les lettres s'écrivent
    await a.key('n');
    await a.wait(300);
    eq(await a.get(() => location.hash), '#/edit/new');
    eq(await a.page.inputValue('#w-name'), '');
    await a.key('Control+Enter');
    eq(await a.inPlayer(), false, 'nothing to start');
    await a.tap('#w-name');
    await a.type('ne');
    eq(await a.page.inputValue('#w-name'), 'ne');
    await a.tap('#add-input');
    await a.type('Fentes');
    await a.key('Control+Enter');
    eq(await a.inPlayer(), true);
    eq((await a.saved())[0].exercises.map((x) => x.name).join(), 'Fentes');
  } },
  'select: Shift + arrows check the cards on the way, going back unchecks them': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout({ exercises: ['A', 'B', 'C', 'D', 'E'].map((n) => ex(n)) })] });
    await dots(a, 'Modifier les exercices');
    const on = () => a.get(() => [...document.querySelectorAll('.ex-row')].map((r) => (r.matches('.picked') ? 1 : 0)).join(''));
    const press = async (k, want) => { await a.key(k); eq(await on(), want, k); };
    await press('Shift+ArrowDown', '10000');
    await press('Shift+ArrowDown', '11000');
    await press('Shift+ArrowDown', '11100');
    await press('Shift+ArrowUp', '11000');
    await press('Shift+ArrowUp', '10000');
    // sans Maj, on se déplace sans rien changer ; la suite repart de là et garde le reste
    await press('ArrowDown', '10000');
    await press('ArrowDown', '10000');
    await press('Shift+ArrowDown', '10100');
    await press('Shift+ArrowDown', '10110');
    await press('Shift+ArrowDown', '10111');
    await press('Shift+ArrowDown', '10111');
    await press('Shift+ArrowUp', '10110');
    // depuis une carte cochée à la souris
    await a.key('Escape');
    await a.tap(row(3) + ' .pick');
    await a.get(() => document.activeElement.blur());
    await press('Shift+ArrowUp', '01100');
    eq(await a.count('.selecting'), 1);
    // l'ordre n'a pas changé ; hors du mode, Maj + flèche ne fait rien
    eq(await exNames(a), 'A,B,C,D,E');
    await a.key('e');
    await a.wait(300);
    await a.key('Shift+ArrowDown');
    eq([await a.count('.picked'), await a.count('.selecting')].join(), '2,0', 'the page stays as it is, from the card reached');
  } },
  'keyboard: the card reached with the arrows can be copied and pasted': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    const at = () => a.get(() => { const r = document.activeElement.closest('.w-row, .ex-row'); return r ? [...r.parentElement.children].indexOf(r) + 1 : 0; });
    await a.key('Control+c');
    await a.key('Control+v');
    eq((await a.saved()).length, 3, 'no card yet');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Control+c');
    eq((await a.saved()).length, 3);
    await a.key('Control+v');
    await a.wait(300);
    let l = (await order(a)).split(',');
    eq([l[0], l[1], l[3]].join(), 'a,b,c', 'just below');
    eq(await at(), 3, 'on the copy');
    await a.key('Control+z');
    await a.wait(300);
    eq(await order(a), 'a,b,c');
    // sous une autre carte
    await a.get(() => document.activeElement.blur());
    await a.key('ArrowDown');
    await a.key('Meta+v');
    await a.wait(300);
    l = (await order(a)).split(',');
    eq([l[0], l[2], l[3]].join(), 'a,b,c');
    // un exercice, puis une pause
    await a.get(() => goTo('#/edit/a'));
    await a.wait(300);
    const was = (await exNames(a)).split(',');
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('Control+c');
    await a.key('Control+v');
    await a.key('Control+v');
    eq(await exNames(a), [was[0], was[0], ...was].join());
    eq(await at(), 3);
    await a.key('ArrowDown');
    eq(await at(), 4);
  } },
  'keyboard: the card reached with the arrows can be deleted, and there is always one to go on from': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    const on = () => a.get(() => document.activeElement.closest('.w-row, .ex-row')?.dataset.id || '');
    const press = async (k, want, msg) => { await a.key(k); eq(await on(), want, `${k} ${msg}`); await a.wait(450); eq(await on(), want, `${k} ${msg}, once settled`); };
    await a.key('Delete');
    eq(await order(a), 'a,b,c', 'on no card');
    // coller puis supprimer, ou annuler : on revient où l'on était
    await press('ArrowDown', 'a', '');
    await press('ArrowDown', 'b', '');
    await a.key('Control+c');
    await a.key('Control+v');
    await a.wait(400);
    const copy = await on();
    ok(copy && copy !== 'b');
    await press('Backspace', 'b', 'the pasted card');
    eq(await order(a), 'a,b,c');
    await press('Control+z', copy, 'it is back');
    await press('Control+z', 'b', 'no longer pasted');
    eq(await order(a), 'a,b,c');
    // sinon la suivante, ou la précédente à la fin
    await press('Delete', 'c', 'the next one');
    eq(await order(a), 'a,c');
    await press('Delete', 'a', 'the one before');
    await press('Control+z', 'c', 'back');
    await press('Control+z', 'b', 'back');
    eq(await order(a), 'a,b,c');
    // dans un entraînement, une pause comme un exercice
    await a.get(() => goTo('#/edit/a'));
    await a.wait(300);
    const ids = await a.get(() => draft.exercises.map((x) => x.id));
    await toCards(a);
    await press('ArrowDown', ids[0], '');
    await a.key('Control+c');
    await a.key('Control+v');
    await press('Delete', ids[0], 'the pasted exercise');
    eq((await a.draft()).exercises.length, ids.length);
    await press('Delete', ids[1] || '', 'the next exercise');
    // en écrivant, la touche efface une lettre
    const n = (await a.draft()).exercises.length;
    await a.tap('#w-name');
    await a.key('Backspace');
    eq((await a.draft()).exercises.length, n);
    // tout supprimer ne laisse rien d'entouré, et rien ne casse
    await a.get(() => goTo('#/'));
    await a.wait(300);
    await a.get(() => document.activeElement.blur());
    await a.key('ArrowDown');
    for (let i = 0; i < 4; i++) { await a.key('Delete'); await a.wait(400); }
    eq((await a.saved()).length, 0);
    eq(await a.count('.empty'), 1);
  } },
  'keyboard: Alt + arrows move the card, which stays framed': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    const on = () => a.get(() => document.activeElement.closest('.w-row, .ex-row')?.dataset.id || '');
    await a.key('Alt+ArrowDown');
    eq(await order(a), 'a,b,c', 'on no card');
    await a.key('ArrowDown');
    for (const want of ['b,a,c', 'b,c,a', 'b,c,a']) { await a.key('Alt+ArrowDown'); eq(await order(a), want); eq(await on(), 'a'); }
    eq(await a.get(() => [...document.querySelectorAll('.w-row')].map((r) => r.dataset.id).join()), 'b,c,a');
    await a.key('Alt+ArrowUp');
    eq(await order(a), 'b,a,c');
    for (const want of ['b,c,a', 'b,a,c', 'a,b,c']) { await a.key('Control+z'); eq(await order(a), want); eq(await on(), 'a'); }
    // dans Modifier : pareil, et ce qui est coché le reste
    await a.key('e');
    await a.key(' ');
    await a.key('Alt+ArrowDown');
    eq(await order(a), 'b,a,c');
    eq(await a.get(() => document.activeElement.matches('.pick') && document.activeElement.closest('.w-row').matches('.picked')), true);
    eq(await on(), 'a');
    await a.key('Escape');
    await a.key('Escape');
    await a.wait(300);
    // un exercice, une pause
    await a.tap(card(2) + ' h2');
    await a.wait(300);
    const ids = await a.get(() => draft.exercises.map((x) => x.id));
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('Alt+ArrowDown');
    eq((await a.draft()).exercises.map((x) => x.id).join(), [ids[1], ids[0], ...ids.slice(2)].join());
    eq(await on(), ids[0]);
    await a.key('Alt+ArrowUp');
    eq((await a.draft()).exercises.map((x) => x.id).join(), ids.join());
  } },
  'keyboard: from the framed card, Shift + arrows or Ctrl + A check several, to copy, move or delete them': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout({ id: 'w', name: 'W', exercises: ['A', 'B', 'C', 'D', 'E'].map((n) => ex(n)) }), ...three], edit: false });
    const on = () => a.get(() => { const r = document.activeElement.closest('.w-row, .ex-row'); return r ? r.querySelector('h2, .ex-name').textContent : ''; });
    const picked = () => a.get(() => [...document.querySelectorAll('.picked')].map((r) => r.querySelector('h2, .ex-name').textContent).join(''));
    const press = async (k, want) => { await a.key(k); eq(await picked(), want, k); };
    const names = async () => (await exNames(a)).replaceAll(',', '');
    // sans carte entourée : la première, ou toutes ; la page reste comme elle est
    const none = () => a.get(() => { endSelect(); document.activeElement.blur(); });
    await a.key('Shift+ArrowUp');
    eq(await a.count('.picked'), 0);
    await a.key('Shift+ArrowDown');
    eq([await a.count('.picked'), await a.count('.selecting'), await on()].join(), '1,0,W');
    await a.key('Shift+ArrowDown');
    eq(await a.count('.picked'), 2);
    await none();
    await a.key('Control+a');
    eq([await a.count('.picked'), await a.count('.selecting')].join(), '4,0');
    await none();
    await a.get(() => goTo('#/edit/w'));
    await a.wait(300);
    await none();
    await press('Meta+a', 'ABCDE');
    await none();
    await press('Shift+ArrowDown', 'A');
    await press('Shift+ArrowDown', 'AB');
    // depuis un réglage, et depuis le champ d'ajout vide ; avec du texte, c'est lui
    await none();
    await a.get(() => document.querySelector('#val-work').focus());
    await press('Shift+ArrowDown', 'A');
    await none();
    await a.tap('#add-input');
    await press('Control+a', 'ABCDE');
    await none();
    await a.tap('#add-input');
    await a.type('xy');
    await press('ControlOrMeta+a', '');
    await a.page.fill('#add-input', '');
    await none();
    // déplacées aussitôt
    await a.key('Control+a');
    await a.key('Alt+ArrowDown');
    eq(await names(), 'ABCDE');
    await none();
    await a.get(() => goTo('#/sessions'));
    await a.wait(300);
    await a.key('Shift+ArrowDown');
    await a.key('Control+a');
    eq(await a.get(() => !!selecting), false, 'not in the history');
    await a.get(() => goTo('#/edit/w'));
    await a.wait(300);
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    eq(await on(), 'B');
    await press('Shift+ArrowDown', 'BC');
    await press('Shift+ArrowDown', 'BCD');
    // la page reste comme elle est
    eq(await a.count('.selecting, .pick, .grip, .select-head, .select-bar'), 0);
    ok(await a.page.locator('#launch').isVisible());
    await press('Shift+ArrowUp', 'BC');
    // déplacer : ensemble, jusqu'au bout ; en une seule étape
    await a.key('Alt+ArrowDown');
    eq(await names(), 'ADBCE');
    await a.key('Alt+ArrowDown');
    await a.key('Alt+ArrowDown');
    eq(await names(), 'ADEBC');
    eq(await picked(), 'BC');
    eq(await a.get(() => [...document.querySelectorAll('.ex-row .ex-name')].map((x) => x.textContent).join('')), 'ADEBC');
    await a.key('Control+z');
    eq(await a.get(() => !!selecting), false);
    eq(await names(), 'ADBCE');
    await a.key('Control+z');
    eq(await names(), 'ABCDE');
    await a.key('Control+Shift+z');
    eq(await names(), 'ADBCE');
    await a.key('Control+z');
    eq(await on(), 'C', 'still on the same card');
    // Échap : fini, sur la carte où l'on est
    await press('Shift+ArrowUp', 'BC');
    await a.key('Escape');
    eq(await a.get(() => !!selecting), false);
    eq(await on(), 'B');
    await a.wait(300);
    // copier, coller
    await press('Shift+ArrowDown', 'BC');
    await a.key('Control+c');
    await a.key('Control+v');
    eq(await names(), 'ABCBCDE');
    eq(await a.get(() => !!selecting), false);
    await a.key('Control+z');
    eq(await names(), 'ABCDE');
    // cartes séparées : celle qui est au bout attend les autres
    await a.wait(300);
    await a.get(() => document.activeElement.blur());
    await toCards(a);
    await a.key('ArrowDown');
    await press('Shift+ArrowUp', 'A'); // rien au-dessus : elle seule
    await press('Shift+ArrowDown', 'AB');
    await press('Shift+ArrowUp', 'A');
    await press('ArrowDown', '');
    eq(await on(), 'B', 'an arrow alone ends it');
    await a.key('e'); // cartes séparées : dans Modifier
    await a.key(' ');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await press(' ', 'AC');
    await a.key('Alt+ArrowUp');
    eq(await names(), 'ACBDE');
    await a.key('Alt+ArrowUp');
    eq(await names(), 'ACBDE');
    await a.key('e');
    await a.wait(300);
    await a.key('Control+z');
    eq(await names(), 'ABCDE');
    await a.wait(300);
    // un clic enlève la sélection, et agit
    await a.get(() => document.activeElement.blur());
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('Control+a');
    eq(await picked(), 'ABCDE');
    await a.tap('.section-title');
    eq(await picked(), '');
    await a.get(() => document.activeElement.blur());
    await toCards(a);
    for (let i = 0; i < 3; i++) await a.key('ArrowDown');
    // supprimer : on passe à la carte suivante
    eq(await on(), 'C');
    await press('Shift+ArrowUp', 'BC');
    await a.key('Delete');
    eq(await names(), 'ADE');
    await a.wait(500);
    eq(await on(), 'D');
    await a.key('Control+z');
    eq(await names(), 'ABCDE');
    // en bas de la page, la carte déplacée reste visible au-dessus des boutons
    await a.page.setViewportSize({ width: 640, height: 560 });
    await a.get(() => { document.activeElement.blur(); scrollTo(0, 0); });
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('Shift+ArrowUp');
    for (let i = 0; i < 4; i++) {
      await a.key('Alt+ArrowDown');
      await a.wait(350);
      ok(await a.get(() => document.querySelector('.picked').getBoundingClientRect().bottom <= document.querySelector('.bottom-bar .inner').getBoundingClientRect().top), 'visible, move ' + i);
    }
    await a.key('Escape');
    // à l'accueil
    await a.get(() => goTo('#/'));
    await a.wait(300);
    const start = await order(a), list = start.split(',');
    await a.get(() => document.activeElement.blur());
    await a.key('ArrowDown');
    await a.key('Shift+ArrowDown');
    await a.key('Alt+ArrowDown');
    eq(await order(a), [list[2], list[0], list[1], list[3]].join());
    await a.key('Control+z');
    await a.wait(300);
    eq(await order(a), start);
    await a.key('Meta+a');
    eq(await a.count('.picked'), 4);
    await a.key('Backspace');
    await a.wait(500);
    eq((await a.saved()).length, 0);
    await a.key('Control+z');
    await a.wait(300);
    eq(await order(a), start);
  } },
  'keyboard: Ctrl + X cuts one or several cards; they are pasted after the framed card, or at the end': { only: 'mouse', async run(a) {
    const w = (id, name, list, i) => workout({ id, name, position: 1000 * i, exercises: list.map((n) => ex(n)) });
    await a.open({ workouts: [w('a', 'Un', ['A', 'B', 'C', 'D'], 1), w('b', 'Deux', ['X', 'Y'], 2), w('c', 'Trois', ['Z'], 3)] , edit: false });
    const on = () => a.get(() => { const r = document.activeElement.closest('.w-row, .ex-row'); return r ? r.querySelector('h2, .ex-name').textContent : ''; });
    const names = async () => (await exNames(a)).replaceAll(',', '');
    const go = async (hash) => { await a.get((h) => goTo(h), hash); await a.wait(300); };
    const down = async (n) => { for (let i = 0; i < n; i++) await a.key('ArrowDown'); };
    await a.key('Control+x');
    eq((await a.saved()).length, 3, 'on no card');
    // un exercice, puis plusieurs, dans un autre entraînement
    await go('#/edit/a');
    await toCards(a);
    await down(2);
    await a.key('Control+x');
    eq(await names(), 'ACD');
    await a.wait(450);
    eq(await on(), 'C');
    await a.key('Control+v');
    eq(await names(), 'ACBD', 'after the framed card');
    eq(await on(), 'B');
    await a.key('Shift+ArrowUp');
    await a.key('Meta+x');
    eq(await names(), 'AD');
    eq(await a.count('.selecting'), 0);
    await a.wait(450);
    await go('#/edit/b');
    await a.key('Control+v');
    eq(await names(), 'XYCB', 'at the end without a framed card');
    await a.key('Control+z');
    eq(await names(), 'XY');
    await a.get(() => document.activeElement.blur());
    await toCards(a);
    await down(1);
    eq(await on(), 'X');
    await a.key('Control+v');
    eq(await names(), 'XCBY', 'after the framed card');
    eq((await a.saved()).find((x) => x.id === 'a').exercises.map((x) => x.name).join(''), 'AD');
    // copiés : les originaux restent
    await a.key('Shift+ArrowUp');
    await a.key('Control+c');
    await a.wait(100);
    await go('#/edit/c');
    await a.key('Control+v');
    eq(await names(), 'ZCB');
    eq((await a.saved()).find((x) => x.id === 'b').exercises.length, 4);
    // tout couper, et coller dans une liste vide
    await a.key('Control+a');
    await a.key('Control+x');
    await a.wait(450);
    eq(await names(), '');
    await a.key('Control+v');
    eq(await names(), 'ZCB');
    // dans un champ, couper reste couper du texte
    await a.tap('#w-name');
    await a.key('Control+x');
    eq(await names(), 'ZCB');
    // un entraînement coupé garde son nom et son identité à sa nouvelle place ; collé encore, c'est une copie
    await go('#/');
    await a.get(() => document.activeElement.blur());
    await down(1);
    await a.key('Control+x');
    await a.wait(450);
    eq(await order(a), 'b,c');
    await a.key('ArrowDown');
    await a.key('Control+v');
    await a.wait(300);
    eq(await order(a), 'b,c,a');
    eq((await a.saved()).find((x) => x.id === 'a').name, 'Un');
    eq(await a.get(() => loadDeletes().length), 0);
    await a.key('Control+v');
    await a.wait(300);
    const l = await a.saved();
    eq(l.length, 4);
    eq(l.filter((x) => x.name === 'Un (1)').length, 1);
    for (const want of ['b,c,a', 'b,c', 'a,b,c']) { await a.key('Control+z'); await a.wait(450); eq(await order(a), want); }
    // plusieurs, sans carte entourée : à la fin
    await a.get(() => document.activeElement.blur());
    await down(1);
    await a.key('Shift+ArrowDown');
    await a.key('Control+x');
    await a.wait(450);
    eq(await order(a), 'c');
    await a.key('Escape');
    await a.key('Control+v');
    await a.wait(300);
    eq(await order(a), 'c,a,b');
    // dans Modifier, rien de coché : après la carte entourée
    await a.key('Control+z');
    await a.wait(450);
    await a.get(() => document.activeElement.blur());
    await a.key('ArrowDown');
    await a.key('Control+z');
    await a.wait(450);
    eq(await order(a), 'a,b,c');
    await a.key('e');
    await a.key('ArrowDown');
    await a.key('Control+v');
    await a.wait(300);
    const k = (await order(a)).split(',');
    eq([k[0], k[1], k[4]].join(), 'a,b,c');
    // l'historique ne change pas : ni couper, ni coller
    await a.get(() => { addSession(workouts[0], 600, Date.now()); });
    await go('#/sessions');
    await a.key('ArrowDown');
    await a.key('Control+x');
    await a.key('Control+v');
    eq((await a.get(() => loadHistory())).length, 1);
  } },
  'keyboard: Ctrl + Enter on the home page starts the framed card; its panel gives the frame back, not the timer': { only: 'mouse', async run(a) {
    await a.open({ workouts: [...two, workout({ id: 'z', name: 'Vide', position: 9, exercises: [] })], edit: false });
    const on = () => a.get(() => { const el = document.activeElement; return el.matches('.info') ? el.closest('.w-row').dataset.id : el.tagName; });
    await a.key('Control+Enter');
    eq(await a.inPlayer(), false, 'on no card');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Meta+Enter');
    eq(await a.inPlayer(), true);
    eq(await a.get(() => P.w.id), 'b');
    await a.key('Escape');
    await a.wait(400);
    eq(await on(), 'BODY', 'nothing framed after the timer');
    // sans exercice, rien à démarrer
    for (let i = 0; i < 3; i++) await a.key('ArrowDown');
    eq(await on(), 'z');
    await a.key('Control+Enter');
    eq(await a.inPlayer(), false);
    // séance commencée : le panneau Reprendre, puis retour à la carte
    await a.key('ArrowUp');
    await a.key('Control+Enter');
    await a.key('ArrowRight');
    await a.key('ArrowRight');
    await a.key('Escape');
    await a.wait(400);
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Control+Enter');
    eq(await a.count(SHEET), 1);
    await a.key('Escape');
    await a.wait(400);
    eq(await on(), 'b');
    // Entrée seule ouvre toujours l'entraînement
    await a.key('Enter');
    eq(await a.get(() => location.hash), '#/edit/b');
  } },
  'keyboard: + and - change the framed duration, like the buttons': { only: 'mouse', async run(a) {
    await a.open();
    const durs = async () => (await a.draft()).exercises.map((x) => x.dur ?? '').join();
    const was = await durs();
    await a.key('+');
    eq(await durs(), was, 'on no duration');
    await a.page.locator(dur(1)).focus();
    await a.key('+');
    eq((await a.draft()).exercises[0].dur, 45);
    eq(await a.text(dur(1)), '45\u00a0s');
    await a.key('-');
    await a.key('-');
    eq((await a.draft()).exercises[0].dur, 35);
    eq(await a.get(() => document.activeElement.matches('.ex-row:nth-child(1) .ex-dur')), true, 'still there');
    await a.key('=');
    eq((await a.draft()).exercises[0].dur, undefined, 'back to the duration of the workout');
    // la pause suivante, avec la flèche ; à la limite, plus rien ne bouge
    await a.key('ArrowDown');
    const p = (await a.draft()).exercises[1].dur;
    await a.key('Enter');
    await a.key('+');
    eq((await a.draft()).exercises[1].dur, p + 5, 'the same step as everywhere');
    for (let i = 0; i < 40; i++) await a.key('-');
    const low = (await a.draft()).exercises[1].dur;
    eq(low, 5);
    await a.key('-');
    eq((await a.draft()).exercises[1].dur, low);
    // sur un bouton d'effort ou de tours aussi ; dans un champ, on écrit
    await a.page.locator(PLUS).focus();
    await a.key('-');
    eq((await a.draft()).work, 35);
    await a.page.locator('[data-rounds="1"]').focus();
    const n = (await a.draft()).rounds || 1;
    await a.key('+');
    eq((await a.draft()).rounds, n + 1);
    await a.tap('#w-name');
    await a.type('+-');
    ok((await a.draft()).name.includes('+-'));
    eq((await a.draft()).rounds, n + 1);
  } },
  'keyboard: L, or up and down, opens and closes the overview of the session, Escape closes only it': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 24 }, (_, i) => ex('E' + (i + 1))) })], edit: false });
    await a.get(() => startWorkout(workouts[0]));
    await a.key('ArrowDown');
    await a.wait(300);
    eq(await a.count('.overview'), 0, 'nothing to close');
    eq(await a.inPlayer(), true);
    await a.key('ArrowUp');
    await a.wait(500);
    eq(await a.count('.overview'), 1, 'up opens it');
    await a.key('ArrowDown');
    await a.wait(500);
    eq(await a.count('.overview'), 0, 'down closes it');
    eq(await a.inPlayer(), true);
    await a.key('l');
    await a.wait(500);
    eq(await a.count('.overview'), 1);
    // ouvert : ↑ ne fait rien défiler, Espace et ← → gardent leur rôle
    const top = () => a.get(() => Math.round(document.querySelector('.ov-list').scrollTop));
    const was = await top();
    await a.get(() => { document.querySelector('.ov-list').scrollTop = 300; });
    const there = await top();
    ok(there > was);
    for (let i = 0; i < 3; i++) await a.key('ArrowUp');
    await a.wait(400);
    eq(await top(), there, 'it does not scroll');
    eq(await a.count('.overview'), 1);
    await a.key(' ');
    eq(await a.get(() => P.paused), true);
    await a.key('Escape');
    await a.wait(500);
    eq(await a.count('.overview'), 0);
    eq(await a.inPlayer(), true);
    await a.key('Shift+L');
    await a.wait(300);
    eq(await a.count('.overview'), 1, 'again');
    await a.key('l');
    await a.wait(500);
    eq(await a.count('.overview'), 0);
    eq(await a.inPlayer(), true);
  } },
  'side: on a large screen the overview opens next to the timer, stays there, and the next session starts in the same view': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await a.open({ workouts: [workout({ rounds: 3 })], edit: false });
    const now = () => a.get(() => [!!P, !!P?.overview, layers(), document.querySelector('[data-overview]')?.getAttribute('aria-expanded')].join());
    const box = (s) => a.page.locator(s).first().boundingBox();
    const start = async () => { await a.get(() => startWorkout(workouts[0])); await a.wait(50); };
    await start();
    eq(await now(), 'true,false,1,false', 'closed the first time');
    const [alone, button] = [await box('.ring-wrap'), await box('[data-overview]')];
    await a.tap('[data-overview]');
    await a.wait(300);
    eq(await now(), 'true,true,1,true', 'part of the page, not a layer');
    eq(await a.count('.sheet-backdrop'), 0);
    const [ring, bar, list] = [await box('.ring-wrap'), await box('.p-progress'), await box('.ov-side')];
    ok(ring.x < alone.x - 200 && Math.abs(ring.y - alone.y) < .5 && Math.abs(ring.width - alone.width) < .5, 'the timer only moves to the left: ' + JSON.stringify([alone, ring]));
    ok(bar.x >= 16 && bar.x + bar.width < list.x && list.x + list.width <= 1280, 'side by side');
    eq(JSON.stringify(await box('[data-overview]')), JSON.stringify(button), 'the button stays in place');
    // la séance avance, Espace et ← → agissent, l'aperçu suit
    await a.key('ArrowRight');
    await a.key(' ');
    await a.wait(600);
    eq(await a.get(() => [P.paused, !!P.overview, document.querySelector('.ov-row.now .ov-name').textContent].join()), 'true,true,Squats');
    // Échap quitte le chrono ; la séance suivante commence avec l'aperçu, déjà en place
    await a.key('Escape');
    await a.wait(400);
    eq(await a.inPlayer(), false);
    await start();
    eq(await now(), 'true,true,1,true', 'same view');
    eq(Math.round((await box('.ring-wrap')).x), Math.round(ring.x), 'at once');
    await a.page.reload();
    await a.page.waitForFunction(() => !!sb);
    await start();
    eq(await now(), 'true,true,1,true', 'after a reload too');
    // la fin ne change pas le choix, reprendre depuis l'écran de fin non plus
    await a.get(() => { goSeg(P.segs.length - 1, performance.now()); skip(1); });
    eq(await now(), 'true,false,1,false');
    await a.get(() => unfinish());
    eq(await now(), 'true,true,1,true');
    // fermé : de même
    await a.tap('[data-overview]');
    await a.wait(400);
    eq(await now(), 'true,false,1,false');
    eq(await a.count('.ov-side'), 0);
    eq((await box('.ring-wrap')).x, alone.x, 'back in the middle');
    await a.key('Escape');
    await a.wait(400);
    await start();
    eq(await now(), 'true,false,1,false');
    // au clavier, et fermé pendant qu'il s'ouvre
    for (const [k, want] of [['l', true], ['l', false], ['ArrowUp', true], ['ArrowUp', true], ['ArrowDown', false]]) { await a.key(k); eq(await a.get(() => !!P.overview), want, k); }
    await a.wait(400);
    eq(await a.count('.ov-side'), 0);
    // fenêtre rétrécie : il se ferme, sans oublier le choix ; agrandie, il revient
    await a.key('l');
    await a.page.setViewportSize({ width: 900, height: 800 });
    await a.wait(400);
    eq(await now(), 'true,false,1,false');
    await a.key('l');
    await a.wait(400);
    eq(await now(), 'true,true,2,true', 'the panel, as before');
    await a.key('Escape');
    await a.wait(400);
    await a.page.setViewportSize({ width: 1280, height: 800 });
    await a.wait(400);
    eq(await now(), 'true,true,1,true');
  } },
  'side: nothing shows through the title of the round, and the wheel scrolls the list only': { only: 'mouse', async run(a) {
    await a.page.setViewportSize({ width: 1280, height: 700 });
    await a.open({ workouts: [workout({ rounds: 3, exercises: ['A', 'B', 'C', 'D', 'E', 'F'].map((x) => ex(x)) })], edit: false });
    await a.get(() => { startWorkout(workouts[0]); chooseOverview(true); });
    await a.wait(500);
    // pour chaque ligne, ce qui en reste visible : jamais deux au même endroit
    const overlap = () => a.get(() => {
      const top = document.querySelector('.ov-list').getBoundingClientRect().top, seen = [...document.querySelectorAll('.ov-list > li')].map((li) => {
        const r = li.getBoundingClientRect(), [a = 0, , b] = (li.style.clipPath.match(/[\d.]+/g) || []).map(Number), last = li.matches('.ov-round');
        return [Math.max(top, r.top + (last ? 0 : a)), r.bottom - (last ? b || 0 : 0)];
      }).filter(([x, y]) => y - x > .5).sort((x, y) => x[0] - y[0]);
      return seen.some(([x], i) => i && x < seen[i - 1][1] - 1);
    });
    const { x, y, width } = await a.page.locator('.ov-side').boundingBox();
    await a.page.mouse.move(x + width / 2, y + 200);
    for (let i = 0; i < 14; i++) { await a.page.mouse.wheel(0, 37); await a.wait(60); eq(await overlap(), false, 'step ' + i); }
    ok(await a.get(() => P.overview.exploring && document.querySelector('.ov-list').scrollTop > 300));
    await a.tap('[data-ov-back]');
    await a.wait(600);
    eq(await a.get(() => P.overview.exploring), false);
    eq(await overlap(), false);
    eq(await a.get(() => P.paused), false);
  } },
  'player: on a phone, every button answers even if the finger slips a little or the button is still moving': { only: 'touch', async run(a) {
    await a.open({ workouts: [workout({ rounds: 2 })], edit: false });
    await a.get(() => { startWorkout(workouts[0]); goSeg(1, performance.now()); });
    await a.wait(300);
    const press = async (sel, dx = 0, dy = 0) => {
      const r = await a.page.locator(sel).first().boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await a.down(x, y);
      for (let i = 1; i <= 4; i++) await a.move(x + dx * i / 4, y + dy * i / 4);
      await a.up();
    };
    const state = () => a.get(() => [P.idx, P.paused, !!P.overview].join());
    for (const [dx, dy] of [[0, 0], [0, -20], [0, 20], [20, 0], [-14, 14]]) {
      const slip = [dx, dy].join();
      await a.get(() => { goSeg(1, performance.now()); });
      await press('[data-next]', dx, dy);
      eq(await state(), '2,false,false', 'next ' + slip); // une seule fois
      await press('[data-prev]', dx, dy);
      eq(await state(), '1,false,false', 'previous ' + slip);
      await press('[data-pp]', dx, dy);
      eq(await state(), '1,true,false', 'pause ' + slip);
      await press('.ring-wrap', dx, dy);
      eq(await state(), '1,false,false', 'ring ' + slip);
      await press('[data-overview]', dx, dy);
      eq(await state(), '1,false,true', 'overview ' + slip);
      await a.wait(450);
      await press('.sheet-close', dx, dy);
      eq(await state(), '1,false,false', 'close ' + slip);
      await a.wait(450); // le cercle ne répond pas juste après
    }
    // la croix, pendant que le panneau monte encore
    for (const ms of [120, 200]) {
      await a.get((at) => { openOverview(); for (const x of P.overview.el.getAnimations({ subtree: true })) { x.pause(); x.currentTime = at; } }, ms);
      const r = await a.page.locator('.sheet-close').boundingBox();
      await a.down(r.x + r.width / 2, r.y + r.height / 2);
      const moved = await a.get((y) => { for (const x of P.overview.el.getAnimations({ subtree: true })) x.finish(); return y - document.querySelector('.sheet-close').getBoundingClientRect().y; }, r.y);
      ok(moved > 5, 'it moved: ' + moved);
      await a.up();
      eq(await state(), '1,false,false', 'still rising ' + ms);
      await a.wait(450);
    }
    // un second appui rapide dont Safari n'envoie que le clic compte aussi
    await press('[data-next]');
    eq(await state(), '2,false,false');
    const next = await a.page.locator('[data-next]').boundingBox();
    await a.page.mouse.click(next.x + 30, next.y + 30);
    eq(await state(), '3,false,false', 'click alone');
    await a.get(() => { goSeg(1, performance.now()); });
    // plus loin, ce n'est plus un appui : rien, ou l'aperçu en glissant vers le haut
    await press('[data-pp]', 60, 0);
    eq(await state(), '1,false,false', 'dragged away');
    await press('[data-pp]', 0, -240);
    eq(await state(), '1,false,true', 'swiped up');
    await a.wait(450);
    await press('.sheet-close');
    await press('.p-top [data-close]', 12, 12);
    eq(await a.inPlayer(), false);
  } },
  'side: on a tablet, a swipe up opens it and a swipe down closes it, not on the list': { only: 'touch', async run(a) {
    await a.page.setViewportSize({ width: 1180, height: 820 });
    await a.open({ workouts: [workout({ rounds: 4 })], edit: false });
    await a.get(() => startWorkout(workouts[0]));
    const swipe = async (x, y, dy) => { await a.down(x, y); for (let i = 1; i < 9; i++) await a.move(x, y + dy * i / 8); await a.up(); await a.wait(400); return a.get(() => !!P.overview); };
    eq(await swipe(500, 500, -160), true);
    const { x, width } = await a.page.locator('.ov-side').boundingBox();
    eq(await swipe(x + width / 2, 300, 160), true, 'the list scrolls');
    eq(await swipe(300, 300, 160), false);
    eq(await a.get(() => P.paused), false);
  } },
  'keyboard: left and right change a duration, from the value or either button': { only: 'mouse', async run(a) {
    await a.open();
    const first = async () => (await a.draft()).exercises[0].dur ?? 40;
    const is = (sel) => a.get((s) => document.activeElement.matches(s), sel);
    await a.page.locator(dur(1)).focus();
    await a.key('ArrowRight');
    eq(await first(), 45);
    await a.key('ArrowLeft');
    await a.key('ArrowLeft');
    eq(await first(), 35);
    // ← diminue même depuis le +, → augmente même depuis le −
    await a.wait(300);
    await a.page.locator(row(1) + ' [data-estep="1"]').focus();
    await a.key('ArrowLeft');
    eq(await first(), 30);
    eq(await is('[data-estep="1"]'), true, 'the frame does not move');
    await a.page.locator(row(1) + ' [data-estep="-1"]').focus();
    await a.key('ArrowRight');
    eq(await first(), 35);
    // au plus bas, le − s'éteint : on reste sur la durée, et → remonte
    for (let i = 0; i < 40; i++) await a.key('ArrowLeft');
    const low = await first();
    eq(await a.get(() => !!document.activeElement.closest('.ex-row:nth-child(1) .ex-time')), true);
    await a.key('ArrowRight');
    ok(await first() > low);
    // effort et tours
    await a.page.locator(PLUS).focus();
    await a.key('ArrowLeft');
    eq((await a.draft()).work, 35);
    await a.page.locator('[data-rounds="1"]').focus();
    await a.key('ArrowRight');
    eq((await a.draft()).rounds, 2);
    await a.key('ArrowLeft');
    eq((await a.draft()).rounds, 1);
    // dans un champ, les flèches déplacent le curseur
    await a.tap('#w-name');
    await a.key('ArrowLeft');
    eq((await a.draft()).rounds, 1);
  } },
  'keyboard: opening a workout, the arrows reach its durations and rounds, which can be changed and written': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const at = () => a.get(() => document.activeElement.id || document.activeElement.closest('.ex-row')?.dataset.id || '');
    const framed = () => a.get(() => [...document.querySelectorAll('.editor *, #app *')].filter((el) => getComputedStyle(el).outlineStyle !== 'none').map((el) => el.classList[0]).join());
    // tout au clavier, dès l'accueil
    await a.key('ArrowDown');
    await a.key('Enter');
    await a.wait(400);
    await a.key('ArrowDown');
    eq(await at(), 'w-name', 'the name first');
    await a.key('ArrowDown');
    eq(await at(), 'val-work');
    eq(await framed(), 'rc-line');
    await a.key('ArrowRight');
    eq((await a.draft()).work, 45);
    await a.key('ArrowDown');
    eq(await at(), 'val-rest');
    await a.type('90');
    await a.key('Enter');
    eq((await a.draft()).rest, 90);
    eq(await at(), 'val-rest');
    await a.key('ArrowDown');
    eq(await at(), 'val-rounds');
    eq(await framed(), 'rc-line');
    // les tours : + −, → ←, ou un nombre
    await a.key('+');
    eq((await a.draft()).rounds, 2);
    await a.key('ArrowLeft');
    eq((await a.draft()).rounds, 1);
    await a.type('12');
    await a.key('Enter');
    eq((await a.draft()).rounds, 12);
    eq(await a.text('#val-rounds'), '12');
    eq(await at(), 'val-rounds');
    for (const [text, want] of [['99', 20], ['1:30', 20], ['0', 1], ['3', 3]]) {
      await a.key('Enter');
      await a.page.fill('.dur-input', text);
      await a.key('Enter');
      eq((await a.draft()).rounds, want, text);
    }
    // plusieurs tours : la pause entre eux aussi, puis les exercices ; et retour
    await a.wait(400);
    await a.key('ArrowDown');
    eq(await at(), 'val-rr');
    await a.key('ArrowDown');
    const first = await a.get(() => draft.exercises[0].id);
    eq(await at(), first);
    for (const want of ['val-rr', 'val-rounds', 'val-rest', 'val-work', 'w-name']) { await a.key('ArrowUp'); eq(await at(), want); }
    // un seul tour : pas de pause entre les tours
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.type('1');
    await a.key('Enter');
    await a.key('ArrowDown');
    eq(await at(), first);
    // − et + d'un exercice se referment quand on le quitte
    await a.page.locator(dur(1)).focus();
    await a.key('Enter');
    eq(await a.count(OPEN), 1);
    await a.key('ArrowUp');
    eq(await a.count(OPEN), 0);
  } },
  'keyboard: left and right change the duration of the framed card; its - and + close when leaving it': { only: 'mouse', async run(a) {
    await a.open();
    const at = () => a.get(() => { const el = document.activeElement, row = el.closest('.ex-row'); return [...row.parentElement.children].indexOf(row) + 1 + ' ' + el.classList[0]; });
    const durs = async () => (await a.draft()).exercises.map((x) => x.dur ?? '-').join();
    const opened = () => a.get(() => [...document.querySelectorAll('.ex-row')].map((r) => +!!r.querySelector('.ex-time.open')).join(''));
    const framed = () => a.get(() => [...document.querySelectorAll('.ex-list *')].filter((el) => getComputedStyle(el).outlineStyle !== 'none').map((el) => el.classList[0]).join());
    const pause = (await a.draft()).exercises[1].dur;
    await toCards(a);
    await a.key('ArrowDown');
    eq([await at(), await opened()].join(), '1 ex-name,000');
    await a.key('ArrowRight');
    eq([await at(), await opened(), await durs()].join(), `1 ex-name,100,45,${pause},-`);
    eq(await framed(), 'ex-item', 'the whole card');
    await a.key('ArrowLeft');
    await a.key('ArrowLeft');
    eq(await durs(), `35,${pause},-`);
    // la pause, puis l'exercice suivant : toujours une seule carte ouverte
    await a.key('ArrowDown');
    eq([await at(), await opened()].join(), '2 ex-dur,000');
    await a.key('ArrowRight');
    eq([await opened(), await durs(), await framed()].join(), `010,35,${pause + 5},-,ex-item`);
    await a.key('ArrowDown');
    eq([await at(), await opened()].join(), '3 ex-name,000');
    await a.key('-');
    eq([await opened(), await durs()].join(), `001,35,${pause + 5},35`);
    // − et + affichés, un chiffre l'écrit
    await a.type('50');
    await a.key('Enter');
    eq(await durs(), `35,${pause + 5},50`);
    // de durée en durée : elles se referment aussi, même depuis leurs boutons, ou avec Tab
    eq(await at(), '3 ex-dur');
    await a.key('ArrowUp');
    await a.key('ArrowUp');
    eq([await at(), await opened()].join(), '1 ex-dur,000');
    await a.key('ArrowRight');
    await a.page.locator(more(1)).focus();
    await a.key('ArrowDown');
    eq([await at(), await opened()].join(), '2 ex-dur,000');
    await a.key('ArrowUp');
    await a.key('ArrowRight');
    eq(await opened(), '100');
    await a.wait(300);
    await a.key('Tab');
    eq(await opened(), '100', 'on its own +');
    for (let i = 0; i < 6 && (await at())[0] === '1'; i++) await a.key('Tab');
    eq(await opened(), '000');
  } },
  'keyboard: left and right work on a duration whose - and + are hidden, and after a click that gives no focus (Safari)': { only: 'mouse', async run(a) {
    await a.open();
    const first = async () => (await a.draft()).exercises[0].dur;
    await a.page.locator(dur(1)).focus();
    eq(await a.count(OPEN), 0);
    await a.key('ArrowRight');
    eq(await first(), 45);
    await a.key('Escape');
    eq(await a.count(OPEN), 0);
    await a.key('ArrowRight');
    eq(await first(), 50);
    for (const [sel, get, want] of [[dur(3), async () => (await a.draft()).exercises[2].dur, 45], [PLUS, async () => (await a.draft()).work, 50], ['[data-rounds="1"]', async () => (await a.draft()).rounds, 3]]) {
      await a.get(() => document.activeElement.blur());
      await a.get((s) => document.querySelector(s).click(), sel); // un clic sans focus
      await a.key('ArrowRight');
      eq(await get(), want, sel);
    }
  } },
  'keyboard: from the field to add an exercise, down goes to the break button, and Enter adds one and comes back': { only: 'mouse', async run(a) {
    await a.open();
    const on = () => a.get(() => { const el = document.activeElement; return el.id || el.closest('.ex-row')?.dataset.id || el.classList[0]; });
    const list = async () => (await a.draft()).exercises.map((x) => x.name || 'P').join();
    const was = await list();
    // un nom, une pause, un autre nom, sans quitter le clavier
    await a.tap('#add-input');
    await a.type('Gainage');
    await a.key('ArrowDown');
    eq(await on(), 'add-pause');
    eq(await list(), was, 'nothing added yet');
    await a.key('Enter');
    eq(await list(), was + ',Gainage,P');
    eq(await on(), 'add-input');
    eq(await a.count(OPEN), 0);
    await a.type('Fentes');
    await a.key('Enter');
    eq(await list(), was + ',Gainage,P,Fentes');
    // champ vide : la pause seule ; ↑ revient au champ, puis au dernier exercice, avec ce qui est tapé
    await a.key('ArrowDown');
    await a.key(' ');
    eq(await list(), was + ',Gainage,P,Fentes,P');
    await a.type('Ab');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    eq(await on(), 'launch', 'under the break button');
    await a.key('ArrowDown');
    eq(await on(), 'launch', 'the end');
    await a.key('ArrowUp');
    eq(await on(), 'add-pause');
    await a.key('ArrowUp');
    eq(await on(), 'add-input');
    await a.key('ArrowUp');
    eq(await on(), (await a.draft()).exercises.at(-1).id);
    eq(await a.get(() => document.querySelector('#add-input').value), 'Ab');
    await a.key('ArrowDown');
    eq(await on(), 'add-input');
    // à la souris, comme avant : la pause s'ouvre, prête à régler
    await a.page.fill('#add-input', '');
    await a.tap('.add-pause');
    eq(await a.count(OPEN), 1);
    ok(await on() !== 'add-input');
    // Démarrer : Échap enlève d'abord le cadre, Entrée lance la séance
    await a.get(() => document.activeElement.blur());
    await a.tap('#add-input');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Escape');
    eq([await a.get(() => onHome()), await on() === 'launch'].join(), 'false,false');
    await a.tap('#add-input');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Enter');
    eq(await a.inPlayer(), true);
    // un entraînement vide : rien à démarrer, on s'arrête à la pause
    await a.open({ workouts: [], edit: false });
    await a.get(() => goTo('#/edit/new'));
    await a.wait(350);
    await a.tap('#add-input');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    eq(await on(), 'add-pause');
  } },
  'keyboard: the whole app without the mouse, from a new workout to the end of the session': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout()], edit: false });
    const on = () => a.get(() => { const el = document.activeElement; return el.id || el.closest('.w-row, .ex-row')?.dataset.id || el.classList[0] || el.tagName; });
    // créer : nom, durées, tours, exercices
    await a.key('n');
    await a.wait(400);
    eq(await on(), 'w-name');
    await a.type('Clavier');
    await a.key('ArrowDown');
    eq(await on(), 'val-work');
    await a.type('5');
    await a.key('Enter');
    await a.key('ArrowDown');
    await a.type('0');
    await a.key('Enter');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    eq(await on(), 'add-input');
    await a.type('Squats');
    await a.key('Enter');
    await a.type('Fentes');
    await a.key('Enter');
    const d = await a.draft();
    eq([d.name, d.work, d.rest, d.exercises.map((x) => x.name).join()].join(), 'Clavier,5,0,Squats,Fentes');
    // démarrer, quitter : les flèches repartent
    await a.key('Control+Enter');
    eq(await a.inPlayer(), true);
    await a.key('Escape');
    await a.wait(400);
    eq(await a.inPlayer(), false);
    eq(await on(), 'BODY', 'nothing framed');
    await a.key('ArrowDown');
    eq(await on(), 'w-name');
    await a.key('ArrowDown');
    // Échap enlève d'abord le cadre, puis ramène à l'accueil, où rien n'est entouré ; ↓ mène à la première carte
    eq(await on(), 'val-work');
    await a.key('Escape');
    eq([await on(), await a.get(() => location.hash)].join(), 'BODY,#/edit/' + d.id);
    await a.key('Escape');
    await a.wait(400);
    eq(await on(), 'BODY');
    await a.key('ArrowDown');
    eq(await on(), d.id);
    await a.key('Enter');
    await a.wait(400);
    eq(await a.get(() => location.hash), '#/edit/' + d.id);
    await a.key('Escape');
    await a.wait(400);
    // une séance interrompue : Entrée la reprend
    await a.key('ArrowDown');
    await a.key('Control+Enter');
    await a.key('ArrowRight');
    await a.key('ArrowRight');
    await a.key('Escape');
    await a.wait(400);
    await a.key('ArrowDown');
    eq(await on(), d.id);
    await a.key('Control+Enter');
    await a.wait(300);
    eq(await a.count(SHEET), 1);
    await a.key('Enter');
    await a.wait(300);
    eq(await a.inPlayer(), true);
    // jusqu'à la fin, puis « Terminer »
    for (let i = 0; i < 5; i++) await a.key('ArrowRight');
    await a.page.waitForFunction(() => P.done);
    // Tab ne passe que par les boutons de la fin
    await a.get(() => { P.el.querySelector('.p-count').hidden = true; });
    const label = () => a.get(() => ['close', 'unfinish', 'restart'].find((k) => document.activeElement.matches(`.p-end [data-${k}]`)) || document.activeElement.className);
    await a.key('Tab');
    eq(await label(), 'close');
    await a.key('Tab');
    eq(await label(), 'unfinish');
    await a.key('Tab');
    eq(await label(), 'restart');
    await a.key('Enter');
    await a.wait(300);
    eq(await a.get(() => !!P && !P.done), true, 'started again');
    for (let i = 0; i < 8 && !(await a.get(() => P.done)); i++) await a.key('ArrowRight');
    await a.page.waitForFunction(() => P.done);
    await a.key('Enter');
    await a.wait(400);
    eq(await a.inPlayer(), false);
  } },
  'keyboard: Escape first takes the frame away, on the home page and in a workout': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const on = () => a.get(() => [location.hash, document.activeElement.closest('.w-row, .ex-row')?.dataset.id || document.activeElement.tagName].join());
    await a.key('ArrowDown');
    eq(await on(), ',a');
    await a.key('Escape');
    eq(await on(), ',BODY');
    await a.key('ArrowDown');
    await a.key('Enter');
    await a.wait(400);
    await toCards(a);
    await a.key('ArrowDown');
    await a.key('ArrowRight');
    const id = await a.get(() => draft.exercises[0].id);
    // − et +, puis le cadre, puis l'accueil
    await a.key('Escape');
    eq([await a.count(OPEN), await on()].join(), `0,#/edit/a,${id}`);
    await a.key('Escape');
    eq(await on(), '#/edit/a,BODY');
    await a.key('Escape');
    await a.wait(400);
    eq((await on()).split(',')[1], 'BODY');
  } },
  'keyboard: in the history, arrows go through the sessions, Delete removes one, and it can be undone': { only: 'mouse', async run(a) {
    await openSessions(a);
    await a.wait(400);
    await a.get(() => document.activeElement.blur());
    const on = () => a.get(() => document.activeElement.closest('.s-item')?.dataset.id || document.activeElement.dataset.month && 'month' || document.activeElement.tagName);
    const list = () => a.get(() => [...document.querySelectorAll('#app .s-item')].map((r) => r.dataset.id).join());
    eq(await list(), 's0,s1,s2,s3');
    await a.key('ArrowDown');
    eq(await on(), 's0');
    await a.key('ArrowDown');
    eq(await on(), 's1');
    eq(await a.get(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
    // rien de ce qui est propre aux entraînements
    for (const k of ['Alt+ArrowDown', 'Control+c', 'Control+v', '+']) await a.key(k);
    eq([await list(), await on()].join(), 's0,s1,s2,s3,s1');
    await a.key('Delete');
    eq(await on(), 's2', 'the next one');
    await a.wait(600);
    eq([await list(), await on()].join(), 's0,s2,s3,s2');
    await a.key('Control+z');
    await a.wait(500);
    eq([await list(), await on()].join(), 's0,s1,s2,s3,s1');
    await a.key('Escape');
    eq([await on(), await a.get(() => location.hash)].join(), 'BODY,#/sessions');
    // une séance cliquée n'est pas supprimée
    await a.tap('.s-item .s-info');
    await a.key('Delete');
    await a.wait(500);
    eq(await list(), 's0,s1,s2,s3');
    // ← : le mois d'avant, sauf sur une séance ; l'année : ses mois, qu'Entrée ouvre
    await a.get(() => document.activeElement.blur());
    await a.key('ArrowDown');
    await a.key('ArrowLeft');
    await a.key('Shift+ArrowRight');
    await a.wait(300);
    eq([await list(), await on()].join(), 's0,s1,s2,s3,s0', 'nothing moves');
    // ↑ sur la première : plus de cadre, tout en haut
    await a.page.setViewportSize({ width: 900, height: 420 });
    await a.key('ArrowDown');
    await a.key('ArrowUp');
    ok(await a.get(() => window.scrollY) > 0);
    await a.key('ArrowUp');
    eq(await on(), 'BODY');
    await a.page.waitForFunction(() => window.scrollY === 0);
    await a.page.setViewportSize({ width: 900, height: 800 });
    await a.key('ArrowLeft');
    await a.wait(600);
    eq([await list(), await on()].join(), 's4,BODY');
    await a.key('ArrowDown');
    eq(await on(), 's4');
    await a.tap('[data-unit=year]');
    await a.wait(600);
    await a.key('ArrowDown');
    eq(await on(), 'month');
    await a.key('ArrowDown');
    await a.key('Enter');
    await a.wait(600);
    eq(await list(), 's4');
    await a.key('Escape');
    await a.wait(400);
    eq(await a.get(() => location.hash), '#/');
  } },
  'history: opened from a workout, the arrow and Escape go back to it, where it was; otherwise to the home page': { async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 20 }, (_, i) => ex('E' + i)) })], edit: false });
    const at = () => a.get(() => location.hash);
    const history = async () => { await a.tap('[data-account]'); await a.tap('[data-page=sessions]'); await a.wait(400); eq(await at(), '#/sessions'); };
    await history();
    await a.tap('[data-back]');
    await a.wait(400);
    eq(await a.get(() => onHome()), true);
    await a.tap(card(1) + ' h2');
    await a.wait(400);
    for (const back of ['arrow', 'Escape']) {
      await a.get(() => window.scrollTo(0, 300));
      await history();
      if (back === 'Escape') await a.key('Escape'); else await a.tap('[data-back]');
      await a.wait(400);
      eq(await at(), '#/edit/a', back);
      eq(await a.get(() => Math.round(window.scrollY)), 300, back);
    }
    // de l'entraînement, toujours à l'accueil
    await a.tap('[data-back]');
    await a.wait(400);
    eq(await a.get(() => onHome()), true);
    await history();
    await a.tap('[data-back]');
    await a.wait(400);
    eq(await a.get(() => onHome()), true, 'the workout is forgotten');
    // un nouvel entraînement, dont le premier exercice est tapé mais pas encore ajouté
    await a.get(() => goTo('#/edit/new'));
    await a.wait(400);
    await a.page.fill('#add-input', 'Gainage');
    await a.get(() => goTo('#/sessions'));
    await a.wait(400);
    await a.tap('[data-back]');
    await a.wait(400);
    eq((await a.draft()).exercises.map((x) => x.name).join(), 'Gainage');
    ok((await at()).startsWith('#/edit/') && await at() !== '#/edit/new');
  } },
  'keyboard: in the history, week, month and year with 1, 2, 3, or one after the other with Shift + arrows': { only: 'mouse', async run(a) {
    await openSessions(a);
    await a.wait(400);
    await a.get(() => document.activeElement.blur());
    const is = async (k, want) => { await a.key(k); await a.wait(400); eq(await a.get(() => [shown.unit, document.querySelector('#app [aria-pressed=true]').dataset.unit].join()), want + ',' + want, k); };
    await is('Digit1', 'week');
    await is('Digit3', 'year');
    await is('Digit2', 'month');
    await is('Shift+ArrowRight', 'year');
    await is('Shift+ArrowRight', 'year');
    await is('Shift+ArrowLeft', 'month');
    await is('Shift+ArrowLeft', 'week');
    await is('Shift+ArrowLeft', 'week');
    eq(await a.get(() => document.activeElement.tagName), 'BODY');
    // avec Ctrl ou Cmd, la touche reste au navigateur
    const send = (o) => a.get((x) => document.dispatchEvent(new KeyboardEvent('keydown', { ...x, bubbles: true, cancelable: true })), o);
    for (const mod of ['metaKey', 'ctrlKey']) {
      for (const [key, code] of [['3', 'Digit3'], ['ArrowRight', 'ArrowRight'], ['ArrowLeft', 'ArrowLeft']]) eq(await send({ key, code, [mod]: true }), true, mod + key);
    }
    eq(await a.get(() => shown.unit), 'week');
    // sur une séance : les chiffres, mais pas ← →
    await a.key('ArrowDown');
    await is('Shift+ArrowRight', 'week');
    await is('Digit2', 'month');
    // un clavier français : la touche « 1 » envoie « & », ou « 1 » avec Maj
    await send({ key: '&', code: 'Digit1' });
    eq(await a.get(() => shown.unit), 'week');
    await send({ key: '3', code: 'Digit3', shiftKey: true });
    eq(await a.get(() => shown.unit), 'year');
  } },
  'keyboard: H goes home from any page; A opens the activity and goes back; not while typing, nor in the timer, where H must be held': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const is = async (k, want, msg) => { await a.key(k); await a.wait(400); eq(await a.get(() => location.hash.slice(1) || '/'), want, msg || k); };
    const go = async (to) => { await a.get((h) => goTo(h), '#' + to); await a.wait(400); };
    await is('h', '/', 'already home');
    await is('a', '/sessions', 'activity');
    await is('a', '/', 'and back');
    await a.key('e');
    await is('a', '/', 'while editing the list, nothing');
    eq(await a.get(() => !!selecting), true);
    await is('h', '/', 'while editing the list');
    eq(await a.get(() => !!selecting), false);
    await go('/sessions');
    await is('h', '/', 'activity');
    await go('/edit/a');
    await is('a', '/sessions', 'from a workout');
    await is('a', '/edit/a', 'back to it');
    await is('a', '/sessions');
    await is('h', '/', 'activity opened from a workout');
    await go('/edit/a');
    // dans un champ, on écrit ; dans un menu ou le chrono, rien
    await a.tap('#add-input');
    await is('h', '/edit/a', 'typing');
    await is('a', '/edit/a', 'typing');
    eq(await a.get(() => document.querySelector('#add-input').value), 'ha');
    await a.page.fill('#add-input', '');
    await a.key('Escape');
    await a.tap('[data-account]');
    await is('h', '/edit/a', 'menu open');
    await a.key('Escape');
    await a.wait(400);
    await a.key('Control+Enter');
    await is('h', '/edit/a', 'timer');
    await is('a', '/edit/a', 'timer');
    await a.wait(700);
    eq(await a.inPlayer(), true, 'a short press does nothing');
    await a.key('Escape');
    await a.wait(400);
    await is('h', '/', 'a workout');
    // gardée enfoncée dans le chrono, puis dans l'aperçu : l'accueil, la séance reste à reprendre
    for (const overview of [false, true]) {
      await go('/edit/a');
      await a.get(() => { startWorkout(draft); skip(1); skip(1); });
      await a.wait(400);
      if (overview) { await a.key('l'); await a.wait(400); }
      await a.page.keyboard.down('h');
      await a.wait(900);
      await a.page.keyboard.up('h');
      await a.wait(400);
      eq(await a.get(() => [here, !!P, layers(), started(workouts[0])].join()), 'home,false,0,true', 'held, overview ' + overview);
    }
  } },
  'new workout: its name can be written at once with a mouse; on a phone, the keyboard does not pop up': { async run(a) {
    await a.open({ workouts: two, edit: false });
    await a.tap('.fab');
    await a.wait(400);
    const on = () => a.get(() => document.activeElement.id || document.activeElement.tagName);
    const mouse = await a.get(() => matchMedia('(hover: hover) and (pointer: fine)').matches);
    eq(await on(), mouse ? 'w-name' : 'BODY');
    if (mouse) {
      await a.type('Dos');
      eq((await a.draft()).name, 'Dos');
      eq(await on(), 'w-name', 'once saved');
      await a.key('ArrowDown');
      eq(await on(), 'val-work');
      await a.key('Escape');
    }
    await a.tap('[data-back]');
    await a.wait(400);
    // un entraînement qui existe déjà : rien n'est choisi
    await a.tap(card(2) + ' h2');
    await a.wait(400);
    eq(await on(), 'BODY');
  } },
  'keyboard: the rounds are written with a tap too': { async run(a) {
    await a.open();
    await a.tap('#val-rounds');
    await a.page.fill('.dur-input', '4');
    await a.tap('.section-title');
    eq((await a.draft()).rounds, 4);
  } },
  'keyboard: the frame goes around the whole card': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    // ce qui est entouré : la carte, et rien dedans
    const framed = () => a.get(() => [...document.querySelectorAll('.list *, .ex-list *')].filter((el) => getComputedStyle(el).outlineStyle !== 'none').map((el) => el.classList[0]).join());
    eq(await framed(), '');
    await a.key('ArrowDown');
    eq(await framed(), 'w-card');
    await a.key('e');
    await a.key('ArrowDown');
    eq(await framed(), 'w-card');
    await a.key('Escape');
    await a.wait(300);
    await a.tap(card(1) + ' h2');
    await a.wait(300);
    await toCards(a);
    await a.key('ArrowDown');
    eq(await framed(), 'ex-item');
    await a.key('ArrowDown');
    eq(await framed(), 'ex-item', 'a break');
    // la durée d'un exercice garde son propre cadre
    await a.key('ArrowUp');
    await a.page.locator(dur(1)).focus();
    eq(await framed(), 'ex-dur');
  } },
  'keyboard: no line crosses the frame, above or below': { only: 'mouse', async run(a) {
    await a.open({ workouts: three, edit: false });
    // les lignes sous chaque carte : 1 visible, 0 cachée
    const lines = (sel) => a.get((s) => [...document.querySelectorAll(s)].map((el) => getComputedStyle(el, '::after').opacity).join(''), sel);
    eq(await lines('.w-row'), '111');
    await a.key('ArrowDown');
    eq(await lines('.w-row'), '011');
    await a.key('ArrowDown');
    eq(await lines('.w-row'), '001');
    await a.key('Escape');
    eq(await lines('.w-row'), '111');
    await a.get(() => goTo('#/edit/a'));
    await a.wait(300);
    await toCards(a);
    eq(await lines('.rc-line:not(.rr-line)'), '100', 'the rounds, and the line above');
    await a.key('ArrowDown');
    eq((await lines('.ex-row')).slice(0, 2), '01');
  } },
  'keyboard: arrows in a workout go through exercises and breaks': { only: 'mouse', async run(a) {
    await a.open();
    await toCards(a);
    const at = () => a.get(() => { const el = document.activeElement, row = el.closest('.ex-row'); return row ? [...row.parentElement.children].indexOf(row) + 1 + ' ' + el.classList[0] : ''; });
    for (const want of ['1 ex-name', '2 ex-dur', '3 ex-name']) { await a.key('ArrowDown'); eq(await at(), want); }
    await a.key('Meta+Enter');
    eq(await a.inPlayer(), true);
  } },
  'hover: what can be clicked reacts to the mouse, what cannot does not': { only: 'mouse', async run(a) {
    const bg = (sel) => a.page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    const reacts = async (sel) => {
      await a.page.mouse.move(1, 1);
      await a.wait(250);
      const rest = await bg(sel);
      await a.page.locator(sel).first().hover({ force: true });
      await a.wait(250);
      return await bg(sel) !== rest;
    };
    await a.open({ workouts: two, edit: false });
    for (const sel of ['.play-btn', '.fab', '[data-account]', '[data-more]']) eq(await reacts(sel), true, sel);
    eq(await reacts('[data-undo]'), false, 'nothing to undo');
    eq(await reacts('.w-card'), true, 'the line under the mouse');
    await a.tap(card(1) + ' h2');
    await a.wait(300);
    for (const sel of ['[data-back]', PLUS, '[data-rounds="1"]', '.add-pause', '.add-row [type=submit]', '.bottom-bar .btn']) eq(await reacts(sel), true, sel);
    eq(await reacts('[data-rounds="-1"]:disabled, .rc-line'), false, 'not a button');
  } },
  'select: with the keyboard, neighbours make a single block with the corners of a card': { only: 'mouse', async run(a) {
    await a.open({ workouts: [...'abcd'].map((id, i) => workout({ id, name: id, position: i })), edit: false });
    const corners = () => a.get(() => [...document.querySelectorAll('.w-row')].map((r) => {
      const s = getComputedStyle(r.querySelector('.swipe-face'));
      return r.classList.contains('picked') ? [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(parseFloat).join(' ') : '-';
    }).join());
    const lines = () => a.get(() => [...document.querySelectorAll('.w-row')].map((r) => getComputedStyle(r, '::after').opacity).join(''));
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Shift+ArrowDown');
    eq(await corners(), '-,14 14 0 0,0 0 14 14,-');
    eq((await lines())[0] + (await lines())[2], '00', 'no line around the block');
    await a.key('Shift+ArrowDown');
    eq(await corners(), '-,14 14 0 0,0 0 0 0,0 0 14 14');
    await a.key('Control+a');
    eq(await corners(), '14 14 0 0,0 0 0 0,0 0 0 0,0 0 14 14');
  } },
  'player: on a phone held sideways, the text is close to the ring, both centered, and the ring stays in place': { only: 'touch', async run(a) {
    await a.page.setViewportSize({ width: 844, height: 390 });
    await a.open({ workouts: [workout({ exercises: [ex('Squats'), ex('Pompes'), ex('Fentes sautées alternées avec haltères')] })] });
    await a.get(() => startWorkout(workouts[0]));
    await a.wait(400);
    const at = (i) => a.get(async (n) => {
      goSeg(n, performance.now()); draw(performance.now());
      await new Promise((f) => { setTimeout(f, 100); });
      const [h, g] = ['.p-head', '.ring-wrap'].map((s) => document.querySelector(s).getBoundingClientRect()), name = document.querySelector('.p-name');
      return { text: name.textContent, next: document.querySelector('.p-next').textContent, gap: g.left - h.right, off: Math.abs((h.left + g.right) / 2 - innerWidth / 2), ring: Math.round(g.left), cut: name.scrollHeight > name.clientHeight + 2, out: h.left < 0 || g.right > innerWidth };
    }, i);
    const n = await a.get(() => P.segs.length), seen = [];
    for (let i = 0; i < Math.min(n, 7); i++) seen.push(await at(i));
    for (const s of seen) ok(s.gap < 30 && s.off < 2 && !s.cut && !s.out, JSON.stringify(s));
    // un nom court, un nom sur deux lignes : ni le cercle ni « Revenir à… » ne bougent, et le cercle reste loin de la barre
    for (const [width, height] of [[844, 390], [667, 375], [568, 320], [932, 430]]) {
      await a.page.setViewportSize({ width, height });
      const spots = [];
      for (let i = 1; i < Math.min(n, 7); i++) {
        spots.push(await a.get(async (k) => {
          goSeg(k - 1, performance.now()); skip(1); draw(performance.now());
          await new Promise((f) => { setTimeout(f, 60); });
          const [g, b, bar] = ['.ring-wrap', '.p-back', '.p-bars'].map((s) => document.querySelector(s).getBoundingClientRect());
          return { at: [g.x, g.y, g.width, (b.left + b.right) / 2, b.y].map((x) => Math.round(x)).join(), room: bar.top - g.bottom, cut: ['.p-name', '.p-next'].some((q) => { const x = document.querySelector(q); return x.scrollHeight > x.clientHeight + 2; }) };
        }, i));
      }
      eq(new Set(spots.map((s) => s.at)).size, 1, width + ' ' + spots.map((s) => s.at).join(' | '));
      eq(spots.some((s) => s.cut), false, width + ' nothing is cut');
      ok(spots[0].room >= height * .06, width + ' far from the bar: ' + spots[0].room);
    }
  } },
  'player: the digits are in the middle of the ring, across and down': { async run(a) {
    await a.open();
    await a.get(() => { startWorkout(workouts[0]); togglePause(); });
    await a.wait(400);
    // l'encre des chiffres, mesurée avec la même police
    for (const font of ['', 'Liberation Sans', 'monospace']) {
      const off = await a.get((family) => ['88', '8:88', '88:88'].map((text) => {
        const el = document.querySelector('.p-time'), ring = document.querySelector('.ring-wrap').getBoundingClientRect();
        el.textContent = text; el.dataset.len = text.length; el.style.fontFamily = family;
        const css = getComputedStyle(el), c = document.createElement('canvas').getContext('2d'), r = document.createRange();
        c.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        const m = c.measureText(text), size = parseFloat(css.fontSize);
        r.selectNodeContents(el);
        const box = r.getBoundingClientRect(), base = box.top + (box.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
        return [(box.left + box.right + .05 * size) / 2 - (ring.left + ring.right) / 2, base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 - (ring.top + ring.bottom) / 2].map((x) => +x.toFixed(1));
      }), font);
      for (const [x, y] of off) ok(Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5, font + JSON.stringify(off));
    }
  } },
  'player: paused blurs the name, the ring and the bar, not the time left, and the way back is a sharp button in the middle, above the bar, on every screen': { only: 'touch', async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Fentes sautées alternées avec haltères'), ex('Planche latérale sur le côté gauche')] })] });
    await a.get(() => startWorkout(workouts[0]));
    const blur = () => a.get(() => ['.p-head', '.ring-wrap', '.p-under', '.p-progress', '.p-bars', '.p-times', '.p-ctrl'].map((s) => +(getComputedStyle(document.querySelector(s)).filter !== 'none')).join(''));
    for (const [width, height] of [[844, 390], [667, 375], [568, 320], [390, 844], [375, 667], [360, 640], [320, 568], [1280, 800], [1000, 600]]) {
      await a.page.setViewportSize({ width, height });
      await a.get(() => { if (P.paused) togglePause(); P.mark = null; showMark(); goSeg(1, performance.now()); draw(performance.now()); });
      await a.wait(300);
      eq(await blur(), '0000000', 'sharp while it runs');
      const colors = () => a.get(() => [getComputedStyle(document.querySelector('#p-ring')).stroke, getComputedStyle(document.querySelector('.p-time')).color, getComputedStyle(P.el, '::before').opacity].join());
      const ring = () => a.get(() => { const r = document.querySelector('.ring-wrap').getBoundingClientRect(); return [r.x, r.y].map(Math.round).join(); });
      await a.get(() => { goSeg(2, performance.now()); draw(performance.now()); });
      await a.wait(600);
      const before = await ring(), running = await colors();
      await a.get(() => { goSeg(1, performance.now()); draw(performance.now()); skip(1); togglePause(); });
      await a.wait(300);
      eq(await ring(), before, 'the ring stays in place');
      eq(await blur(), '1100100', 'the time left and what can be touched stay sharp');
      eq(await colors(), running, 'same colors while paused');
      const r = await a.get(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect(), [g, b, bars, n, h] = ['.ring-wrap', '.p-back', '.p-bars', '.p-next', '.p-head'].map(box);
        const side = innerWidth > innerHeight && innerHeight <= 500, top = side ? h.bottom : g.bottom, mid = (r) => (r.left + r.right) / 2;
        const hit = document.elementFromPoint(mid(b), b.y + b.height / 2);
        return {
          middle: Math.abs((b.top - top) - (bars.top - b.bottom)) < 3, clear: b.top >= top - 1 && b.bottom <= bars.top + 1, below: Math.abs(mid(b) - mid(side ? h : g)) < 2,
          inside: b.left >= 0 && b.right <= (side ? g.left : innerWidth), whole: g.top >= 0 && g.bottom <= bars.top, tap: !!hit?.closest('.p-back'),
          button: getComputedStyle(document.querySelector('.p-back')).backgroundColor !== 'rgba(0, 0, 0, 0)' && !!document.querySelector('.p-back .ico'),
        };
      });
      eq(Object.entries(r).filter(([, v]) => !v).map(([k]) => k).join(), '', `${width} x ${height}`);
    }
  } },
  'overview: the close button is level with the name on every screen, and paused adds nothing': { only: 'touch', async run(a) {
    await a.open();
    await a.tap('#launch');
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [999, 800]]) {
      await a.page.setViewportSize({ width, height });
      await a.key('l');
      await a.wait(600);
      const seen = () => a.get(() => { const mid = (s) => { const r = document.querySelector('.overview ' + s).getBoundingClientRect(); return r.y + r.height / 2; }; return { off: ['.ov-time', '.ov-now'].map((s) => mid(s) - mid('.sheet-close')), head: document.querySelector('.ov-now').innerText }; });
      const { off, head } = await seen();
      ok(off.every((d) => Math.abs(d) <= 1), `${width} x ${height}: ${off}`);
      await a.key('Space');
      eq((await seen()).head, head, 'paused');
      await a.key('Space');
      await a.key('l');
      await a.wait(500);
    }
  } },
  'overview: the current step has a background of its color, its text stays aligned with the others': { async run(a) {
    await a.open();
    await a.get(() => { startWorkout(workouts[0]); goSeg(1, performance.now()); draw(performance.now()); openOverview(); });
    await a.wait(700);
    for (const type of ['work', 'rest']) {
      await a.get((x) => { goSeg(P.segs.findIndex((s) => s.type === x), performance.now()); draw(performance.now()); }, type);
      await a.wait(700);
      const r = await a.get(() => {
        const now = [...document.querySelectorAll('.ov-row.now')], bg = (e) => getComputedStyle(e).backgroundColor, x = (e) => Math.round(e.querySelector('.ov-name').getBoundingClientRect().x), rows = [...document.querySelectorAll('.ov-row')];
        const none = 'rgba(0, 0, 0, 0)', list = document.querySelector('.ov-list');
        return [now.length, now.every((e) => bg(e) !== none), rows.filter((e) => !e.matches('.now')).every((e) => bg(e) === none), new Set(rows.map(x)).size, list.scrollWidth <= list.clientWidth].join();
      });
      eq(r, '1,true,true,1,true', type);
    }
  } },
  'select: Ctrl + C then Ctrl + V copies the checked cards, even into another workout': { only: 'mouse', async run(a) {
    await a.open({ workouts: two });
    const pick = (n) => a.tap(row(n) + ' .pick');
    // rien de coché, rien de copié : rien à coller
    await a.key('Control+v');
    eq(await exNames(a), 'Squats,P,Burpees');
    await dots(a, 'Modifier les exercices');
    await a.key('Control+c');
    await a.key('Control+v');
    eq(await exNames(a), 'Squats,P,Burpees');
    await pick(1);
    await pick(2);
    await a.key('Control+c');
    eq(await a.text('.select-head .title-sm'), '2 copiés');
    await a.wait(1600);
    eq(await a.text('.select-head .title-sm'), '2 sélectionnés');
    await a.key('Meta+v');
    eq(await exNames(a), 'Squats,P,Squats,P,Burpees');
    eq(await a.count('.selecting'), 0);
    eq(await a.get(() => new Set(draft.exercises.map((x) => x.id)).size), 5);
    // encore : sous ce que l'on vient de coller ; tout s'annule
    await a.key('Control+v');
    eq(await exNames(a), 'Squats,P,Squats,P,Squats,P,Burpees');
    await a.key('Control+z');
    await a.key('Control+z');
    eq(await exNames(a), 'Squats,P,Burpees');
    // dans un champ, coller reste coller du texte
    await a.tap('#add-input');
    await a.key('Control+v');
    eq(await exNames(a), 'Squats,P,Burpees');
    // sur l'accueil, des exercices ne se collent pas ; dans un autre entraînement, oui, à la fin
    await a.key('Escape');
    if (!(await a.get(() => onHome()))) await a.tap('[data-back]');
    await a.wait(300);
    await a.key('Control+v');
    eq((await a.saved()).length, 2);
    await a.tap(card(2) + ' h2');
    await a.wait(300);
    const was = await exNames(a);
    await a.key('Control+v');
    eq(await exNames(a), was + ',Squats,P');
    // des entraînements, sous celui qui est coché
    await a.tap('[data-back]');
    await a.wait(300);
    await dots(a, 'Modifier les entraînements');
    await a.tap(card(1) + ' .pick');
    await a.key('Control+c');
    await a.tap(card(1) + ' .pick');
    await a.tap(card(2) + ' .pick');
    await a.key('Control+v');
    await a.wait(300);
    const l = await a.saved();
    eq(l.length, 3);
    eq((await order(a)).split(',').slice(0, 2).join(), 'a,b');
    eq(l.find((w) => !['a', 'b'].includes(w.id)).name, 'Full body (1)');
    await a.key('Control+z');
    await a.wait(300);
    eq((await a.saved()).length, 2);
  } },
  'nav: every icon has the same color, signed in or not': { async run(a) {
    const colors = async (on) => {
      await a.get((x) => { document.querySelector('.acct-btn').classList.toggle('on', x); }, on);
      await a.wait(300); // à la souris, la couleur change en fondu
      return a.get(() => new Set([...document.querySelectorAll('.nav button')].map((b) => getComputedStyle(b).color)).size);
    };
    await a.open();
    eq([await colors(false), await colors(true)].join(), '1,1', 'in a workout');
    await a.tap('[data-back]');
    await a.wait(300);
    eq([await colors(false), await colors(true)].join(), '1,1', 'home');
  } },
  'swipe: far enough, the card is deleted when released, and can be brought back': { only: 'touch', async run(a) {
    await a.open({ workouts: three, edit: false });
    const pull = async (sel, ...xs) => {
      const [, y] = await a.center(sel), w = await a.get(() => innerWidth);
      await a.down(w - 40, y);
      let x = w - 40;
      for (const to of xs) { for (let i = 1; i <= 6; i++) await a.move(x + (w - 40 - to - x) * i / 6, y); x = w - 40 - to; await a.wait(150); }
    };
    // les boutons ne suivent plus l'écart : la corbeille prend toute la place
    await pull(card(1), 240);
    eq(await a.count('.far'), 1);
    const [trash, face] = await a.get(() => ['.far .swipe-del', '.far .swipe-face'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    ok(trash.width > 150 && trash.left > face.right, 'the trash fills the room');
    await a.up();
    await a.wait(600);
    eq(await order(a), 'b,c');
    eq(await a.count('.w-row'), 2);
    eq(await a.count(OPEN + ', .far'), 0);
    eq(await a.get(() => onHome() && !gestureActive && !swiped), true);
    await a.tap('[data-undo]');
    await a.wait(300);
    eq(await order(a), 'a,b,c');
    // garder un peu l'appui sur ▶ lance toujours la séance
    await a.hold(card(1) + ' [data-play]', 350);
    await a.wait(200);
    eq(await a.inPlayer(), true);
    await a.key('Escape');
    await a.wait(300);
    // revenir en arrière avant de relâcher : rien n'est supprimé, la carte reste ouverte
    await pull(card(1), 240, 130);
    eq(await a.count('.far'), 0);
    await a.up();
    await a.wait(400);
    eq(await order(a), 'a,b,c');
    ok(await a.isSwiped());
    // depuis la carte ouverte aussi
    const [, y] = await a.center(card(1));
    await a.down(180, y);
    for (let x = 170; x >= 40; x -= 10) await a.move(x, y);
    await a.wait(150);
    await a.up();
    await a.wait(600);
    eq(await order(a), 'b,c');
    await a.tap('[data-undo]');
    await a.wait(300);
    // la limite : juste après les boutons (le premier pas du geste, environ 27 px, n'y compte pas)
    await pull(card(1), 160);
    eq(await a.count('.far'), 0);
    await a.up();
    await a.wait(400);
    eq(await order(a), 'a,b,c');
    ok(await a.isSwiped());
    await a.tap('h1:visible');
    await a.wait(400);
    await pull(card(1), 195);
    eq(await a.count('.far'), 1);
    await a.up();
    await a.wait(600);
    eq(await order(a), 'b,c');
    // un exercice
    await a.tap(card(1) + ' h2');
    await pull(row(1), 240);
    await a.up();
    await a.wait(600);
    eq(await exNames(a), 'P,Burpees');
    eq(await a.count('.ex-row'), 2);
    await a.tap('[data-undo]');
    eq(await exNames(a), 'Squats,P,Burpees');
    // interrompu par le téléphone : rien n'est supprimé
    await pull(row(1), 240);
    await a.get(() => window.dispatchEvent(new PointerEvent('pointercancel', { isPrimary: true })));
    await a.up();
    await a.wait(400);
    eq(await exNames(a), 'Squats,P,Burpees');
  } },
  'swipe: an exercise can be swiped from its duration, copied and deleted': { only: 'touch', async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Squats', 50), ex('Burpees')] })] });
    await a.swipe(dur(1));
    ok(await a.isSwiped());
    eq(await a.count(OPEN), 0);
    await a.tap(row(1) + ' .swipe-dup');
    eq((await a.draft()).exercises.map((x) => x.dur).join(), '50,50,');
    await a.swipe(dur(1));
    await a.tap(row(1) + ' .swipe-del');
    await a.wait(300);
    eq(await a.count('.ex-row'), 2);
  } },

  /* ---------- Annuler une suppression ou une copie ---------- */
  'undo: a workout deleted in the editor opens again, one deleted on the home page stays there': { async run(a) {
    await a.open({ workouts: two });
    await dots(a, 'Supprimer l’entraînement');
    eq(await a.count('.w-row'), 1);
    await a.tap('[data-undo]');
    eq(await a.get(() => onHome()), true);
    eq((await a.saved()).map((w) => w.id).join(), 'a,b');
    eq(await a.count('.w-row'), 2);
    await a.get(() => document.querySelector('[data-delete-workout=b]').click());
    await a.wait(300);
    await a.tap('[data-undo]');
    eq(await a.get(() => onHome()), true);
    eq(await a.count('.w-row'), 2);
  } },
  'duplicate: from the editor, the copy slides in from the right, a little longer, and undoing goes back': { async run(a) {
    await a.open();
    const go = (sel) => a.get(async (s) => {
      const changed = new Promise((r) => { addEventListener('hashchange', r, { once: true }); });
      if (s) document.querySelector(s).click(); else duplicateWorkout(draft);
      await changed;
      const [x] = document.querySelector('.ex-list').getAnimations();
      return [document.querySelector('#w-name').value, x.effect.getKeyframes()[0].transform, x.effect.getTiming().duration].join('|');
    }, sel);
    eq(await go(), 'Full body (1)|translateX(28px)|360');
    await a.wait(500);
    eq(await go('[data-undo]'), 'Full body|translateX(-28px)|360');
    await a.wait(500);
    eq(await go('[data-redo]'), 'Full body (1)|translateX(28px)|360');
  } },
  'undo: a copy made in the editor goes back to the original, one made on the home page stays there': { async run(a) {
    await a.open({ workouts: two });
    const names = async () => (await a.saved()).map((w) => w.name).join();
    await dots(a, 'Dupliquer l’entraînement');
    eq(await names(), 'Full body,Full body (1),Jambes');
    eq(await a.count('.toast'), 0);
    await a.tap('[data-undo]');
    eq(await a.get(() => location.hash), '#/edit/a');
    eq(await a.page.inputValue('#w-name'), 'Full body');
    eq(await names(), 'Full body,Jambes');
    await a.tap('[data-back]');
    await a.get(() => document.querySelector('[data-duplicate-workout=b]').click());
    await a.wait(300);
    await a.tap('[data-undo]');
    await a.wait(400);
    eq(await a.get(() => onHome()), true);
    eq(await a.count('.w-row'), 2);
    eq(await names(), 'Full body,Jambes');
  } },
  'undo: a copy that was changed: first the changes, then the copy, and everything can come back': { async run(a) {
    await a.open({ workouts: two });
    await dots(a, 'Dupliquer l’entraînement');
    await a.wait(300);
    await a.tap(PLUS);
    eq((await a.draft()).work, 45);
    await a.tap('[data-undo]');
    eq((await a.draft()).work, 40);
    eq((await a.saved()).length, 3);
    await a.tap('[data-undo]');
    await a.wait(300);
    eq((await a.saved()).length, 2);
    eq(await a.get(() => location.hash), '#/edit/a');
    await a.tap('[data-redo]');
    await a.wait(300);
    eq((await a.saved()).length, 3);
    eq(await a.page.inputValue('#w-name'), 'Full body (1)');
  } },

  /* ---------- Menu ⋯, réorganiser, sélectionner ---------- */
  'more: the menu of each page, closed by a tap elsewhere, Escape or the phone back': { async run(a) {
    await a.open({ workouts: two, edit: false });
    await dots(a);
    eq(await menuOf(a), 'Modifier les entraînements');
    for (const close of [async () => a.tapAt(...await a.center(card(2) + ' h2')), () => a.key('Escape'), () => a.page.goBack()]) {
      if (!await a.count(POP)) await dots(a);
      await close();
      await a.wait(400);
      eq(await a.count(POP), 0);
      eq(await a.get(() => onHome() && !app.inert), true, 'nothing else happens');
    }
    const at = await a.page.locator('[data-more]').boundingBox();
    await a.tap(card(1) + ' h2');
    assert.deepStrictEqual(await a.page.locator('[data-more]').boundingBox(), at, 'same place on both pages');
    await dots(a);
    eq(await menuOf(a), 'Modifier les exercices | Dupliquer l’entraînement | Supprimer l’entraînement');
    await a.key('Escape');
    eq(await a.get(() => location.hash), '#/edit/a');
    await a.wait(300);
    await a.get(() => { location.hash = '#/edit/new'; });
    await a.wait(300);
    eq(await a.page.locator('[data-more]').isVisible(), false, 'nothing to act on yet');
    await a.tap('#w-name');
    await a.type('Dos');
    await a.key('Enter');
    await dots(a);
    eq(await menuOf(a), 'Dupliquer l’entraînement | Supprimer l’entraînement');
  } },
  'more: with the keyboard': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    await a.page.focus('[data-more]');
    await a.key('Enter');
    await a.key('ArrowUp');
    eq(await a.get(() => document.activeElement.textContent), 'Modifier les entraînements');
    await a.key('Escape');
    eq(await a.get(() => document.activeElement.matches('[data-more]')), true);
    await a.key('Enter');
    await a.key('End');
    await a.key('Enter');
    await a.key('Space');
    eq(await a.count('.picked'), 1);
    await a.key('Escape');
    await a.wait(300);
    eq(await a.count('.picked'), 0, 'first, nothing is checked any more');
    eq(await a.count('.pick, .select-head'), 3, 'still open');
    ok((await a.focus()).includes('pick'));
    await a.key('Escape');
    await a.wait(300);
    eq(await a.count('.pick, .select-head'), 0);
    eq(await a.get(() => document.activeElement === document.body), true, 'nothing framed');
    // aussi avec E, sur l'accueil et dans un entraînement ; sur une carte, on y reste
    for (const page of ['home', 'workout']) {
      if (page === 'workout') { await a.tap(card(1) + ' h2'); await a.wait(400); }
      for (const key of ['e', 'Escape']) {
        await a.key('e');
        await a.wait(300);
        await a.key(key);
        await a.wait(300);
        eq(await a.count('.pick, .select-head'), 0);
        eq(await a.get(() => document.activeElement === document.body), true, page + ' ' + key);
      }
      const on = () => a.get(() => { const el = keyedOn(); return el && !el.matches('.pick, [data-more]') ? [...document.querySelectorAll('.w-row, .ex-row')].indexOf(el.closest('.w-row, .ex-row')) : -1; });
      await a.get(() => focusCard(document.querySelectorAll('.w-row, .ex-row')[1].dataset.id));
      await a.key('e');
      await a.wait(300);
      await a.key('e');
      await a.wait(300);
      eq(await on(), 1, page + ': back on its card');
      await a.key('e');
      await a.key('ArrowDown');
      await a.key('ArrowUp');
      await a.wait(300);
      await a.key('Escape');
      await a.wait(300);
      eq(await on(), 0, page + ': on the card reached');
      await a.key('Escape');
    }
  } },
  'reorder: the handle moves a workout at once': { async run(a) {
    await a.open({ workouts: three, edit: false });
    await dots(a, 'Modifier les entraînements');
    await dragGrip(a, card(1), card(3));
    eq(await order(a), 'b,c,a');
    await dragGrip(a, card(2), card(1));
    eq(await order(a), 'c,b,a');
    await a.tap(card(1) + ' h2');
    eq(await a.get(() => onHome()), true, 'a card does not open meanwhile');
    await a.tap('[data-select-end]');
    eq(await a.page.locator('.w-row h2').allTextContents().then((l) => l.join()), 'Abdos,Jambes,Full body');
    ok(await a.get(() => [...document.querySelectorAll('.w-row')].every((r) => !r.style.transform && !r.style.translate)));
    await a.tap(card(1) + ' h2');
    eq((await a.draft()).id, 'c');
  } },
  'reorder: exercises, with the handle or the arrows, the numbers follow': { async run(a) {
    await a.open();
    await dots(a, 'Modifier les exercices');
    await dragGrip(a, row(1), row(3));
    eq(await exNames(a), 'P,Burpees,Squats');
    await a.page.focus(row(3) + ' .grip');
    for (let i = 0; i < 3; i++) await a.key('ArrowUp');
    await a.wait(300);
    eq(await exNames(a), 'Squats,P,Burpees');
    ok((await a.focus()).includes('grip'));
    await a.key('ArrowDown');
    await a.tap('[data-select-end]');
    eq(await a.page.locator('.ex-row .num').allTextContents().then((l) => l.join()), ',1,2');
    eq(await a.count('.pause-item.unused'), 1);
    eq((await a.saved())[0].exercises.map((x) => x.name || 'P').join(), 'P,Squats,Burpees');
  } },
  'organize: exercises are checked and moved in the same place, what is checked stays checked': { async run(a) {
    await a.open();
    await dots(a, 'Modifier les exercices');
    eq(await a.text('.select-head .title-sm'), 'Modifier');
    await a.tap(row(1) + ' .ex-name');
    await dragGrip(a, row(1), row(3));
    eq(await exNames(a), 'P,Burpees,Squats');
    await dragGrip(a, row(2), row(1));
    eq(await exNames(a), 'Burpees,P,Squats');
    await a.tap(row(2) + ' .grip');
    eq(await a.count('.picked'), 1, 'the handle does not check a card');
    eq(await a.text('.picked .ex-name'), 'Squats');
    await a.tap('[data-select-delete]');
    await a.wait(300);
    eq(await exNames(a), 'Burpees,P');
    await a.tap('[data-undo]');
    eq(await exNames(a), 'Burpees,P,Squats');
  } },
  'undo: every change of the editor can be undone and redone, one step for each setting': { async run(a) {
    await a.open();
    const state = () => a.get(() => snapshot(draft)), lit = () => a.get(() => ['undo', 'redo'].map((k) => +!document.querySelector(`[data-${k}]`).disabled).join(''));
    eq(await lit(), '00');
    const states = [await state()], did = async (fn) => { await fn(); await a.wait(350); states.push(await state()); };
    await did(async () => { await a.tap(PLUS); await a.tap(PLUS); await a.tap(PLUS); });
    await did(() => a.tap('[data-rounds="1"]'));
    await did(() => a.tap('[data-rr="1"]'));
    await did(async () => { await a.tap('#w-name'); await a.type(' bis'); await a.key('Enter'); });
    await did(async () => { await a.tap(name(1)); await a.type('Fentes'); await a.key('Enter'); });
    await did(() => a.tap('[data-add-pause]'));
    await did(() => a.get(() => exActions.move(0, 2)));
    await did(() => a.get(() => exActions.copy(new Set([draft.exercises[0].id]))));
    await did(() => a.get(() => exActions.remove(new Set([draft.exercises[2].id]))));
    eq(new Set(states).size, states.length);
    eq(await lit(), '10');
    for (let i = states.length - 2; i >= 0; i--) { await a.tap('[data-undo]'); eq(await state(), states[i], 'undo ' + i); }
    eq(await lit(), '01');
    eq(await a.page.inputValue('#w-name'), 'Full body');
    eq(await a.text('#val-work'), '40\u00a0s');
    eq(await a.text('#val-rounds'), '1');
    eq(await a.page.locator('.ex-row').count(), 3);
    for (let i = 1; i < states.length; i++) { await a.tap('[data-redo]'); eq(await state(), states[i], 'redo ' + i); }
    eq(JSON.stringify((await a.saved())[0].exercises), JSON.stringify(JSON.parse(states.at(-1)).exercises), 'saved');
    await a.tap('[data-undo]');
    await a.tap(PLUS);
    eq(await lit(), '10', 'a new change forgets what was undone');
    // les flèches suivent d'une page à l'autre
    await a.tap('[data-back]');
    await a.wait(300);
    eq(await lit(), '10');
    await a.tap(card(1) + ' h2');
    await a.wait(300);
    eq(await lit(), '10');
    eq(await a.count('.toast'), 0);
  } },
  'undo: right after typing a name, one tap brings the old one back': { async run(a) {
    await a.open();
    await a.tap('#w-name');
    await a.type(' bis');
    await a.tap('[data-undo]');
    eq(await a.page.inputValue('#w-name'), 'Full body');
    await a.tap(name(1));
    await a.type('Fentes');
    // les flèches s'allument quand la saisie se termine
    await a.key('Enter');
    await a.tap('[data-undo]');
    eq(await exNames(a), 'Squats,P,Burpees');
  } },
  'undo: on the home page, deleting, copying and moving, back and forth': { async run(a) {
    await a.open({ workouts: three, edit: false });
    const lit = () => a.get(() => ['undo', 'redo'].map((k) => +!document.querySelector(`[data-${k}]`).disabled).join(''));
    await dots(a, 'Modifier les entraînements');
    await dragGrip(a, card(1), card(3));
    await a.tap('[data-select-end]');
    await a.wait(300);
    eq(await order(a), 'b,c,a');
    await a.get(() => homeActions.remove(new Set(['c'])));
    await a.wait(400);
    await a.get(() => homeActions.copy(new Set(['b'])));
    await a.wait(400);
    const last = await order(a);
    for (const want of ['b,a', 'b,c,a', 'a,b,c']) { await a.tap('[data-undo]'); await a.wait(200); eq(await order(a), want); eq(await a.count('.w-row'), want.split(',').length); }
    eq(await lit(), '01');
    for (const want of ['b,c,a', 'b,a', last]) { await a.tap('[data-redo]'); await a.wait(200); eq(await order(a), want); eq(await a.count('.w-row'), want.split(',').length); }
    eq(await lit(), '10');
    const at = (await a.saved()).map((w) => w.position);
    ok(at.every((p, i) => !i || p > at[i - 1]), 'the order is kept once synced');
    await a.tap(card(1) + ' [data-play]');
    await a.key('Escape');
    await a.wait(300);
    eq(await lit(), '10', 'a session does not change the page');
  } },
  'undo: the arrows cover the whole app, and go to the page where it happened': { async run(a) {
    await a.open({ workouts: three, edit: false });
    const at = () => a.get(() => (onHome() ? 'home' : location.hash));
    const lit = () => a.get(() => ['undo', 'redo'].map((k) => +!document.querySelector(`[data-${k}]`).disabled).join(''));
    const go = async (h) => { await a.get((x) => goTo(x), h); await a.wait(350); };
    const undo = async () => { await a.tap('[data-undo]'); await a.wait(900); }, redo = async () => { await a.tap('[data-redo]'); await a.wait(900); };
    const work = (id) => a.get((i) => workouts.find((w) => w.id === i)?.work, id);
    // un réglage de « a », une carte supprimée à l'accueil, un réglage de « b », une séance supprimée
    await a.get(() => addSession(workouts[0], 600, Date.now()));
    const [wa, wb] = [await work('a'), await work('b')];
    await go('#/edit/a');
    await a.tap(PLUS);
    await go('#/');
    eq(await lit(), '10', 'still there on another page');
    await a.get(() => homeActions.remove(new Set(['c'])));
    await a.wait(400);
    await go('#/edit/b');
    await a.tap(PLUS);
    await go('#/sessions');
    await a.get(() => deleteSession(document.querySelector('.s-item')));
    await a.wait(400);
    await go('#/');
    // tout annuler : chaque fois sur la page concernée
    await undo();
    eq([await at(), (await a.get(() => mySessions())).length, await a.count('.s-item')].join(), '#/sessions,1,1');
    await undo();
    eq([await at(), await work('b')].join(), '#/edit/b,' + wb);
    eq(await a.get(() => document.querySelector('#val-work').textContent), await a.get(() => fmtSet(draft.work)));
    await undo();
    eq([await at(), await order(a), await a.count('.w-row')].join(), 'home,a,b,c,3');
    await undo();
    eq([await at(), await work('a')].join(), '#/edit/a,' + wa);
    eq(await lit(), '01');
    // tout rétablir
    await redo();
    ok(await work('a') > wa);
    await redo();
    eq([await at(), await order(a)].join(), 'home,a,b');
    await redo();
    eq(await at(), '#/edit/b');
    ok(await work('b') > wb);
    await redo();
    eq([await at(), (await a.get(() => mySessions())).length].join(), '#/sessions,0');
    eq(await lit(), '10');
  } },
  'undo: only changes count, not the pages opened: each tap undoes one, on its page': { async run(a) {
    await a.open({ workouts: two, edit: false });
    const at = () => a.get(() => [pageNow(), workouts.find((w) => w.id === 'a').work, ...['undo', 'redo'].map((k) => +!document.querySelector(`[data-${k}]`).disabled)].join());
    const go = async (h) => { await a.get((x) => goTo(x), h); await a.wait(400); }, tap = async (k) => { await a.tap(`[data-${k}]`); await a.wait(900); return at(); };
    await go('#/edit/b');
    await go('#/');
    eq(await at(), 'home,40,0,0', 'nothing changed, nothing to undo');
    await go('#/edit/a');
    await a.tap(PLUS);
    for (const h of ['#/', '#/edit/b', '#/sessions']) await go(h);
    eq(await tap('undo'), '#/edit/a,40,0,1');
    for (const h of ['#/', '#/edit/b']) await go(h);
    eq(await tap('redo'), '#/edit/a,45,1,0', 'going elsewhere does not forget it');
  } },
  'undo: the page is seen as it was before the change; two quick taps undo two; doing something else meanwhile wins': { async run(a) {
    await a.open({ workouts: two });
    await a.tap(PLUS);
    await a.get(() => goTo('#/'));
    await a.wait(400);
    await a.get(() => homeActions.move(0, 1));
    const at = () => a.get(() => [pageNow(), workouts.map((w) => w.id).join(''), workouts.find((w) => w.id === 'a').work].join());
    await a.tap('[data-undo]');
    eq(await at(), 'home,ab,45', 'first what was done on the home page');
    await a.wait(300);
    await a.get(() => document.querySelector('[data-undo]').click());
    await a.wait(120);
    eq([await at(), await a.text('#val-work')].join(), '#/edit/a,ab,45,45\u00a0s');
    await a.wait(800);
    eq([await at(), await a.text('#val-work')].join(), '#/edit/a,ab,40,40\u00a0s');
    // deux fois de suite, sans attendre
    await a.get(() => document.querySelector('[data-redo]').click());
    await a.wait(300);
    await a.get(() => document.querySelector('[data-redo]').click());
    await a.wait(900);
    eq(await at(), 'home,ba,45');
    await a.get(() => document.querySelector('[data-undo]').click());
    await a.wait(300);
    await a.get(() => document.querySelector('[data-undo]').click());
    await a.wait(100);
    await a.get(() => document.querySelector('[data-redo]').click());
    await a.wait(900);
    eq(await at(), '#/edit/a,ab,45');
    // un réglage touché avant : c'est lui qui compte
    await a.get(() => goTo('#/'));
    await a.wait(400);
    await a.get(() => document.querySelector('[data-undo]').click());
    await a.wait(100);
    await a.get(() => document.querySelector('[data-rounds="1"]').click());
    await a.wait(700);
    eq(await a.get(() => [draft.work, draft.rounds, steps.past.length].join()), '45,2,2');
  } },
  'undo: a new workout undone to nothing can come back, even from another page': { async run(a) {
    await a.open({ workouts: two, edit: false });
    await a.get(() => goTo('#/edit/new'));
    await a.wait(350);
    await a.tap('#add-input');
    await a.type('Fentes');
    await a.key('Enter');
    await a.key('Escape');
    const { id } = await a.draft();
    await a.tap('[data-undo]');
    await a.get(() => goTo('#/'));
    await a.wait(350);
    eq((await a.saved()).length, 2, 'empty, it leaves');
    await a.tap('[data-redo]');
    await a.wait(900);
    eq(await a.get(() => location.hash), '#/edit/' + id);
    eq(await exNames(a), 'Fentes');
    eq((await a.saved()).length, 3);
  } },
  'undo: the screen goes where it changes and lights it up; what leaves is seen leaving': { async run(a) {
    const many = Array.from({ length: 24 }, (_, i) => workout({ id: 'w' + i, name: 'W' + i, position: i }));
    many[0].exercises = Array.from({ length: 24 }, (_, i) => ex('E' + i));
    await a.open({ workouts: many, edit: false });
    // tout en haut ou tout en bas, puis la flèche : rend ce qui s'est éclairé, et ce qui est parti sous les yeux
    const go = async (key, end) => {
      await a.get((y) => window.scrollTo({ top: y, behavior: 'instant' }), end ? 1e6 : 0);
      await a.get((k) => {
        window.seen = [];
        const animate = Element.prototype.animate, on = (el) => { const r = el.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 60 ? '' : ' hidden'; };
        window.restoreAnimate = () => { Element.prototype.animate = animate; };
        Element.prototype.animate = function (f, o) {
          const row = this.closest('[data-id]')?.dataset.id || this.id || this.className.split(' ')[0];
          if (f[0]?.backgroundColor) window.seen.push('lit ' + row + on(this));
          else if (f[1]?.transform === 'translateX(-24px)') window.seen.push('left ' + row + on(this));
          return animate.call(this, f, o);
        };
        if (k.includes('+')) return;
        document.querySelector(`[data-${k}]`).click();
      }, key);
      if (key.includes('+')) await a.key(key);
      await a.wait(1300);
      return a.get(() => { window.restoreAnimate(); return window.seen.join(); });
    };
    await a.get(() => homeActions.remove(new Set(['w2'])));
    await a.wait(400);
    eq(await go('undo', true), 'lit w2');
    eq(await go('redo', true), 'left w2');
    eq(await a.count('[data-id=w2]'), 0);
    if (a.mode === 'mouse') { eq(await go('Control+z', true), 'lit w2'); eq(await go('Control+y', true), 'left w2'); }
    await a.get(() => homeActions.copy(new Set(['w20', 'w21'])));
    await a.wait(400);
    const copies = await a.get(() => workouts.filter((w) => w.name.includes('(1)')).map((w) => w.id));
    eq(await go('undo'), copies.map((x) => 'left ' + x).join());
    eq(await go('redo'), copies.map((x) => 'lit ' + x).join());
    await a.get(() => asOneStep(() => { homeActions.move(1, 0); homeActions.move(3, 2); }));
    eq((await go('undo', true)).split(',').length, 2, 'moved together, shown together');
    // dans un entraînement
    await a.get(() => goTo('#/edit/w0'));
    await a.wait(400);
    await a.get(() => { setExDur(draft.exercises[20], 77); persist(); exActions.move(2, 20); exActions.remove(new Set([draft.exercises[1].id])); });
    await a.wait(400);
    await a.tap(PLUS);
    eq(await go('undo', true), 'lit rc-line');
    eq(await go('undo', true), 'lit id-E1');
    eq(await go('undo', true), 'lit id-E2');
    eq(await go('undo'), 'lit id-E20');
    eq(await go('redo'), 'lit id-E20');
    eq(await go('redo'), 'lit id-E2');
    eq(await go('redo', true), 'left id-E1');
    eq(await a.page.locator('.ex-row').count(), 23);
    // plusieurs fois de suite, sans attendre : rien n'est perdu
    await a.get(() => { for (const k of ['undo', 'undo', 'undo', 'redo', 'redo', 'redo']) document.querySelector(`[data-${k}]`).click(); });
    await a.wait(1300);
    eq(await a.get(() => [...document.querySelectorAll('.ex-row')].map((x) => x.dataset.id).join() === draft.exercises.map((x) => x.id).join() && !document.querySelector('.ex-row[inert]')), true);
    // une séance, même depuis une autre période
    await a.get(() => { for (let i = 0; i < 14; i++) addSession(workouts[0], 600, Date.now() - i * 1000); goTo('#/sessions'); });
    await a.wait(400);
    const id = await a.get(() => { const x = document.querySelectorAll('.s-item')[12]; deleteSession(x); return x.dataset.id; });
    await a.wait(400);
    eq(await go('undo'), 'lit ' + id);
    await a.get(() => { shown = { unit: 'month', at: shown.at - 40 * 864e5 }; renderSessions({ keep: true }); });
    await a.wait(600);
    eq(await go('redo'), 'left ' + id);
    eq(await a.count('.s-item'), 13);
  } },
  'undo: an exercise typed but not added yet is not lost by changing page': { async run(a) {
    await a.open({ workouts: two, edit: false });
    await a.get(() => homeActions.copy(new Set(['b'])));
    await a.get(() => goTo('#/edit/a'));
    await a.wait(400);
    await a.page.fill('#add-input', 'Gainage');
    await a.tap('[data-undo]');
    eq([await a.get(() => location.hash), await exNames(a), (await a.saved()).length].join(), '#/edit/a,Squats,P,Burpees,3');
    await a.tap('[data-redo]');
    eq(await exNames(a), 'Squats,P,Burpees,Gainage');
  } },
  'undo: an exercise typed in a copy but not added yet is not lost when undoing': { async run(a) {
    await a.open({ workouts: two });
    await dots(a, 'Dupliquer l’entraînement');
    await a.wait(400);
    await a.page.fill('#add-input', 'Gainage');
    await a.tap('[data-undo]');
    eq([await exNames(a), (await a.saved()).length].join(), 'Squats,P,Burpees,3');
    await a.tap('[data-redo]');
    eq(await exNames(a), 'Squats,P,Burpees,Gainage');
  } },
  'undo: the same data in another order, as the account returns it, changes nothing': { async run(a) {
    await a.open();
    await a.tap(PLUS);
    await a.get(() => {
      const before = JSON.stringify(toRow(draft));
      draft.exercises = draft.exercises.map((x) => Object.fromEntries(Object.entries(x).reverse()));
      refreshEditor(before);
    });
    await a.tap('[data-undo]');
    eq((await a.draft()).work, 40);
  } },
  'undo: what another device changed or deleted since is left alone': { async run(a) {
    await a.open({ workouts: three, edit: false });
    const go = async (h) => { await a.get((x) => goTo(x), h); await a.wait(350); };
    await a.get(() => homeActions.move(0, 1));
    const moved = await order(a);
    for (const id of ['a', 'b']) { await go('#/edit/' + id); await a.tap(PLUS); }
    await go('#/');
    await a.get(() => { workouts.find((w) => w.id === 'b').rest = 95; workouts = workouts.filter((w) => w.id !== 'a'); renderHome(); });
    await a.tap('[data-undo]');
    await a.wait(900);
    eq(await a.get(() => onHome()), true);
    const b = await a.get(() => workouts.find((w) => w.id === 'b'));
    eq(b.rest, 95);
    eq(await a.get(() => steps.past.length + ' ' + steps.next.length), '0 1', 'on to the move made before');
    ok(moved.startsWith('b,a'));
  } },
  'undo: with the keyboard, but not while typing': { only: 'mouse', async run(a) {
    await a.open();
    await a.tap(PLUS);
    await a.tap('#add-input');
    await a.type('Fentes');
    await a.key('Enter');
    eq(await exNames(a), 'Squats,P,Burpees,Fentes');
    await a.type('ab');
    await a.key('Control+z');
    eq(await exNames(a), 'Squats,P,Burpees,Fentes', 'the field keeps its own undo');
    await a.page.fill('#add-input', '');
    await a.key('Control+z');
    eq(await exNames(a), 'Squats,P,Burpees', 'the empty field lets it through');
    await a.key('Meta+z');
    eq((await a.draft()).work, 40);
    await a.key('Meta+Shift+z');
    eq((await a.draft()).work, 45);
    await a.key('Control+y');
    eq(await exNames(a), 'Squats,P,Burpees,Fentes');
    await a.key('Escape');
    // au bout, le focus passe sur l'autre flèche
    await a.page.focus('[data-undo]');
    await a.key('Enter');
    await a.key('Enter');
    eq(await a.get(() => document.activeElement.matches('[data-redo]')), true);
    // rien quand un menu ou le mode Modifier est ouvert
    await a.key('Enter');
    await a.tap('[data-more]');
    await a.key('Control+z');
    eq((await a.draft()).work, 45);
  } },
  'nav: the title is under the bar on every page and screen, always the same size': { only: 'touch', async run(a) {
    await a.open({ edit: false });
    for (const hash of ['#/', '#/sessions']) {
      await a.get((h) => goTo(h), hash);
      await a.wait(300);
      for (const lang of await a.get(() => Object.keys(STRINGS))) for (const width of [320, 390, 700, 1200]) {
        await a.page.setViewportSize({ width, height: 700 });
        const r = await a.get(([l, key]) => {
          const all = document.querySelectorAll('h1'), h = all[0], text = document.createRange();
          h.textContent = STRINGS[l][key];
          text.selectNodeContents(h);
          const box = text.getBoundingClientRect();
          return [all.length, getComputedStyle(h).fontSize, box.right <= innerWidth - 16, h.getBoundingClientRect().top >= document.querySelector('.nav .steps').getBoundingClientRect().bottom].join();
        }, [lang, hash === '#/' ? 'workouts' : 'history']);
        eq(r, `1,${Math.min(36, width / 10)}px,true,true`, lang + ' ' + width);
      }
    }
  } },
  'nav: profile, arrows, then the menu, at the same place on the home page and in a workout': { async run(a) {
    await a.open({ workouts: two, edit: false });
    const at = () => a.get(() => ['[data-account]', '[data-undo]', '[data-redo]', '[data-more]'].map((x) => Math.round(document.querySelector(x).getBoundingClientRect().x)));
    const home = await at();
    ok(home.every((x, i) => !i || x > home[i - 1]), 'in this order');
    for (const hash of ['#/edit/a', '#/edit/new']) {
      await a.get((h) => goTo(h), hash);
      await a.wait(350);
      const [account, ...others] = await at();
      eq(others.join(), home.slice(1).join(), hash);
      // la flèche prend le bord, le profil la suit
      const back = await a.get(() => Math.round(document.querySelector('[data-back]').getBoundingClientRect().x));
      eq(back, home[0], hash);
      ok(account > back && account < back + 60, 'just after the arrow');
    }
  } },
  'nav: the same bar on every page, it stays in sight when scrolling': { async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 24 }, (_, i) => ex('E' + (i + 1))) })] });
    const x = () => a.get(() => ['undo', 'redo', 'more'].map((k) => Math.round(document.querySelector(`[data-${k}]`).getBoundingClientRect().x)).join());
    const at = await x();
    ok(!(await a.text('.nav')).includes('Modifier'));
    await a.get(() => { exActions.remove(new Set([draft.exercises[2].id])); });
    await a.wait(300);
    await a.get(() => scrollTo(0, 900));
    eq(await a.get(() => { const r = document.querySelector('[data-undo]').getBoundingClientRect(); return document.querySelector('[data-undo]').contains(document.elementFromPoint(r.x + 20, r.y + 20)); }), true);
    await a.tap('[data-undo]');
    await a.wait(700);
    eq((await a.draft()).exercises.length, 24);
    ok(await a.get(() => { const r = document.querySelector('.ex-row:nth-child(3)').getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 90; }), 'what came back is on screen');
    await a.tap('[data-account]');
    eq(await a.count('.sheet'), 1);
    await a.key('Escape');
    await a.wait(400);
    await a.tap('[data-back]');
    await a.wait(300);
    eq(await x(), at, 'at the same place on the home page');
  } },
  'select: several workouts are deleted or copied together, and it can be undone': { async run(a) {
    await a.open({ workouts: three, edit: false });
    await dots(a, 'Modifier les entraînements');
    eq(await a.page.locator('[data-select-delete]').isEnabled(), false);
    await a.tap(card(1) + ' h2');
    await a.tap(card(3) + ' .pick');
    eq(await a.text('.select-head .title-sm'), '2 sélectionnés');
    await a.tap('[data-select-delete]');
    await a.wait(400);
    eq(await order(a), 'b');
    eq(await a.count('.toast'), 0);
    await a.tap('[data-undo]');
    eq(await order(a), 'a,b,c');
    eq(await a.count('.w-row'), 3);
    await dots(a, 'Modifier les entraînements');
    await a.tap('[data-select-all]');
    await a.tap(card(2) + ' h2');
    await a.tap('[data-select-copy]');
    const names = async () => (await a.saved()).map((w) => w.name).join();
    eq(await names(), 'Full body,Jambes,Abdos,Full body (1),Abdos (1)', 'the copies stay together, below');
    const at = (await a.saved()).map((w) => w.position);
    ok(at.every((p, i) => !i || p > at[i - 1]), 'the order is kept once synced');
    await a.tap('[data-undo]');
    await a.wait(300);
    eq(await names(), 'Full body,Jambes,Abdos');
  } },
  'select: several exercises are deleted or copied together, and it can be undone': { async run(a) {
    await a.open();
    await dots(a, 'Modifier les exercices');
    await a.tap(row(1) + ' .ex-name');
    await a.tap(row(2) + ' .pause-label');
    eq(await a.count(EDITING), 0);
    await a.tap('[data-select-delete]');
    await a.wait(300);
    eq(await exNames(a), 'Burpees');
    await a.tap('[data-undo]');
    eq(await exNames(a), 'Squats,P,Burpees');
    eq(await a.count('.ex-row'), 3);
    await dots(a, 'Modifier les exercices');
    await a.tap('[data-select-all]');
    await a.tap('[data-select-copy]');
    eq(await exNames(a), 'Squats,P,Burpees,Squats,P,Burpees');
    await a.wait(400);
    await dots(a, 'Modifier les exercices');
    await a.tap(row(1) + ' .ex-name');
    await a.tap(row(3) + ' .ex-name');
    await a.tap('[data-select-copy]');
    eq(await exNames(a), 'Squats,P,Burpees,Squats,Burpees,Squats,P,Burpees', 'right below the last one chosen');
  } },
  'select: the cross, Escape and the phone back close it and change nothing': { async run(a) {
    await a.open({ workouts: two, edit: false });
    for (const close of [() => a.tap('[data-select-end]'), async () => { await a.key('Escape'); eq(await a.count('.picked'), 0); eq(await a.count('.select-head:not([inert])'), 1); await a.key('Escape'); }, () => a.page.goBack()]) {
      await dots(a, 'Modifier les entraînements');
      await a.tap('[data-select-all]');
      eq(await a.count('.picked'), 2);
      if (a.mode === 'touch') { await a.swipe(card(1) + ' h2'); eq(await a.isSwiped(), false); }
      await close();
      await a.wait(700);
      eq(await a.count('.pick, .picked, .select-head, .select-bar, .screen [inert]'), 0);
    }
    eq(await order(a), 'a,b');
    await a.tap(card(2) + ' h2');
    eq((await a.draft()).id, 'b');
  } },

  'select: sliding over the circles checks several cards, coming back unchecks them': { async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 16 }, (_, i) => ex('E' + (i + 1))) })] });
    await dots(a, 'Modifier les exercices');
    const on = () => a.get(() => [...document.querySelectorAll('.picked .ex-name')].map((x) => x.textContent.slice(1)).join());
    const slide = async (from, ...tos) => {
      let [x, y] = await a.center(row(from) + ' .pick');
      await a.down(x, y);
      for (const to of tos) {
        const y2 = (await a.page.locator(row(to) + ' .pick').boundingBox()).y + 12;
        for (let i = 1; i <= 5; i++) await a.move(x, y + (y2 - y) * i / 5);
        y = y2;
      }
      await a.up();
      await a.wait(200);
    };
    const top = await a.get(() => scrollY);
    await slide(2, 5);
    eq(await on(), '2,3,4,5');
    eq(await a.get(() => scrollY), top, 'the page does not scroll');
    await slide(4, 6);
    eq(await on(), '2,3', 'starting from a checked card unchecks');
    await slide(4, 6, 5);
    eq(await on(), '2,3,4,5', 'coming back');
    await slide(4, 1);
    eq(await on(), '5', 'upwards');
    await a.tap(row(5) + ' .pick');
    eq(await on(), '', 'a simple tap still works');
    // vers le bas de l'écran, la page défile et la sélection suit
    const [x, y] = await a.center(row(1) + ' .pick');
    await a.down(x, y);
    await a.move(x, y + 30);
    await a.move(x, await a.get(() => innerHeight - 20));
    await a.wait(2500);
    await a.up();
    await a.wait(200);
    ok(await a.get(() => scrollY) > top + 100);
    ok((await on()).startsWith('1,2,3,4,5,6,7,8,9,10'));
    eq(await a.get(() => gestureActive), false);
    eq(await a.count('.select-head'), 1);
  } },
  'select: sliding, on the home page, then leaving with Escape while sliding': { async run(a) {
    await a.open({ workouts: three, edit: false });
    await dots(a, 'Modifier les entraînements');
    const [x, y] = await a.center(card(1) + ' .pick'), [, y2] = await a.center(card(2) + ' .pick');
    await a.down(x - 14, y); // à côté du rond, au bord de la carte
    await a.move(x - 14, y + 20);
    await a.move(x - 14, y2);
    eq(await a.count('.picked'), 2);
    await a.key('Escape');
    await a.move(x - 14, y2 + 90);
    await a.up();
    await a.wait(500);
    eq(await a.count('.pick, .picked, .select-head'), 0);
    eq(await a.get(() => onHome() && !gestureActive), true);
    await a.tap(card(2) + ' h2');
    eq((await a.draft()).id, 'b');
  } },
  'select: Shift + click, or Shift + Space, checks everything in between': { only: 'mouse', async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 6 }, (_, i) => ex('E' + (i + 1))) })] });
    await dots(a, 'Modifier les exercices');
    const on = () => a.get(() => [...document.querySelectorAll('.picked .ex-name')].map((x) => x.textContent.slice(1)).join());
    const shift = async (n) => { await a.page.keyboard.down('Shift'); await a.tap(row(n) + ' .ex-name'); await a.page.keyboard.up('Shift'); };
    await shift(2);
    eq(await on(), '2', 'nothing before: a simple click');
    await shift(5);
    eq(await on(), '2,3,4,5');
    await shift(3);
    eq(await on(), '2,3', 'the end can still change');
    await shift(1);
    eq(await on(), '1,2', 'the other way');
    await a.tap(row(5) + ' .ex-name');
    await shift(6);
    eq(await on(), '1,2,5,6', 'what was checked before stays');
    await a.tap(row(6) + ' .ex-name');
    await shift(2);
    eq(await on(), '1', 'after unchecking, it unchecks');
    eq(await a.get(() => getSelection().toString()), '');
    await a.page.focus(row(3) + ' .pick');
    await a.key('Space');
    await a.page.focus(row(5) + ' .pick');
    await a.key('Shift+Space');
    eq(await on(), '1,3,4,5');
  } },
  'select: Ctrl + A or Cmd + A checks everything': { only: 'mouse', async run(a) {
    await a.open();
    await a.key('Control+a');
    eq(await a.count('.select-head'), 0);
    eq(await a.count('.picked'), 3);
    await dots(a, 'Modifier les exercices');
    for (const k of ['Control+a', 'Meta+a']) {
      await a.key(k);
      await a.key(k);
      eq(await a.count('.picked'), 3, k + ', twice: still everything');
      await a.tap('[data-select-all]');
      eq(await a.count('.picked'), 0);
    }
    eq(await a.get(() => getSelection().toString()), '');
    await a.key('a');
    eq(await a.count('.picked'), 0);
    await a.key('Escape');
    await a.wait(400);
    // dans un champ, il sélectionne le texte
    await a.tap('#w-name');
    await a.key('ControlOrMeta+a');
    await a.type('X');
    eq(await a.get(() => document.querySelector('#w-name').value), 'X');
  } },
  'select: a tap in the empty space closes it, a tap between two cards does not': { async run(a) {
    await a.open({ workouts: two, edit: false });
    await dots(a, 'Modifier les entraînements');
    await a.tap(card(1) + ' h2');
    const r1 = await a.page.locator(card(1)).boundingBox(), r2 = await a.page.locator(card(2)).boundingBox();
    await a.tapAt(r1.x + 60, (r1.y + r1.height + r2.y) / 2); // au doigt, le navigateur choisit parfois la carte voisine
    eq(await a.count('.select-head'), 1);
    ok(await a.count('.picked') > 0);
    await a.tapAt(r2.x + 60, r2.y + r2.height + 90);
    await a.wait(300);
    eq(await a.count('.pick, .select-head'), 0);
    eq(await a.get(() => onHome()), true);
    await a.tap(card(1) + ' h2');
    await dots(a, 'Modifier les exercices');
    await dragGrip(a, row(1), row(2)); // relâché n'importe où : ne ferme rien
    const [x, y] = await a.center(row(3) + ' .grip');
    await a.down(x, y);
    await a.move(x, y - 40);
    await a.move(x + (a.mode === 'mouse' ? 200 : 20), y + 90);
    await a.up();
    await a.wait(500);
    eq(await a.count('.select-head'), 1);
    const [tx, ty] = await a.center('.section-title');
    await a.tapAt(tx, ty); // la partie grisée compte comme du vide
    await a.wait(300);
    eq(await a.count('.pick, .select-head'), 0);
    ok((await a.get(() => location.hash)).includes('edit'));
  } },

  'select: leaving it is smooth, and the page stays where it is': { async run(a) {
    await a.open({ workouts: [workout({ exercises: Array.from({ length: 16 }, (_, i) => ex('E' + i)) })] });
    await dots(a, 'Modifier les exercices');
    await a.wait(400);
    await a.get(() => scrollBy(0, 60));
    const y = await a.get(() => Math.round(scrollY));
    ok(y > 0);
    const left = () => a.get(() => document.querySelector('.ex-row:nth-child(6) .ex-dur').getBoundingClientRect().left);
    const x0 = await left();
    const x1 = await a.get(() => { endSelect(); return document.querySelector('.ex-row:nth-child(6) .ex-dur').getBoundingClientRect().left; });
    ok(Math.abs(x1 - x0) < 2, 'the duration starts from where it was');
    await a.wait(500);
    ok(await left() > x0 + 20);
    eq(await a.get(() => Math.round(scrollY)), y);
    eq(await a.count('.pick, .grip, .select-head, .select-bar'), 0);
  } },

  /* ---------- Menu d'une carte ---------- */
  'card menu: a long press opens it, it stays once the finger is up': { only: 'touch', async run(a) {
    await a.open({ workouts: two, edit: false });
    eq(await a.get(() => getComputedStyle(document.querySelector('h1')).userSelect), 'none', 'a long press selects nothing');
    await a.hold(card(2) + ' h2', 800);
    await a.wait(500);
    eq(await menuOf(a), 'Démarrer | Dupliquer | Supprimer');
    eq(await a.count('#app .is-lifted'), 1);
    eq(await a.count('.pop button:focus'), 0, 'no frame around the first choice');
    eq(await a.text('.pop-card h2'), 'Jambes', 'the card stays lifted above the page');
    eq(await order(a), 'a,b');
    await a.tapAt(...await a.center(card(1) + ' h2'));
    await a.wait(300);
    eq(await a.count(POP + ', .is-lifted'), 0);
    eq(await a.get(() => onHome()), true);
    await a.hold(card(2) + ' h2', 800);
    await a.wait(400);
    await pick(a, 'Dupliquer');
    eq((await a.saved()).map((w) => w.name).join(), 'Full body,Jambes,Jambes (1)');
    await a.hold(card(1) + ' h2', 800);
    await a.wait(400);
    await pick(a, 'Supprimer');
    await a.wait(300);
    eq((await a.saved()).map((w) => w.name).join(), 'Jambes,Jambes (1)');
    await a.tap('[data-undo]');
    eq(await a.count('.w-row'), 3);
  } },
  'card menu: moving the finger closes it and moves the card': { only: 'touch', async run(a) {
    await a.open({ workouts: two, edit: false });
    const [x, y] = await a.center(card(1) + ' h2'), [, y2] = await a.center(card(2) + ' h2');
    await a.down(x, y);
    await a.wait(700);
    eq(await a.count(POP), 1);
    for (let i = 1; i <= 8; i++) await a.move(x, y + (y2 - y) * i / 8);
    eq(await a.count('.pop-backdrop, .is-lifted'), 0, 'gone at once, the card follows the finger');
    await a.up();
    await a.wait(500);
    eq(await order(a), 'b,a');
    eq(await a.count(POP), 0);
    eq(await a.get(() => !gestureActive && !app.inert), true);
  } },
  'card menu: a single workout, an exercise and a past session have it too': { only: 'touch', async run(a) {
    await a.open();
    await a.hold(name(1), 800);
    await a.wait(400);
    eq(await a.count(EDITING), 0);
    await pick(a, 'Dupliquer');
    eq(await exNames(a), 'Squats,Squats,P,Burpees');
    await a.hold(row(3) + ' .pause-label', 800);
    await a.wait(400);
    await pick(a, 'Supprimer');
    await a.wait(300);
    eq(await exNames(a), 'Squats,Squats,Burpees');
    await a.tap('[data-back]');
    await a.hold(card(1) + ' h2', 800);
    eq(await menuOf(a), 'Démarrer | Dupliquer | Supprimer');
    await a.page.goBack();
    await a.wait(400);
    eq(await a.count(POP), 0);
    eq(await a.get(() => onHome()), true);
  } },
  'card menu: a past session can be deleted from it': { only: 'touch', async run(a) {
    await openSessions(a);
    const n = await a.count('#app .s-row');
    await a.hold('.s-item .s-info', 800);
    eq(await menuOf(a), 'Supprimer');
    await pick(a, 'Supprimer');
    await a.wait(300);
    eq(await a.count('#app .s-row'), n - 1);
  } },
  'card menu: right click, and the arrows then Enter': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const [x, y] = await a.center(card(1) + ' h2');
    await a.page.mouse.click(x, y, { button: 'right' });
    eq(await menuOf(a), 'Démarrer | Dupliquer | Supprimer');
    const box = await a.page.locator('.pop').boundingBox();
    ok(Math.abs(box.x - x) < 3 && Math.abs(box.y - y) < 5, 'where the mouse is');
    eq(await a.get(() => { closePop(); const r = document.querySelector('.w-row h2').getBoundingClientRect(); document.querySelector('.w-row h2').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 })); const pop = document.querySelector('.pop-backdrop:not(.closing) .pop'); return pop.getAnimations().length === 1 && +getComputedStyle(pop).opacity >= .6; }), true, 'animated, and visible from the first frame');
    eq(await a.get(() => new Set([...document.querySelectorAll('.w-row .swipe-face')].map((c) => getComputedStyle(c).boxShadow)).size), 1, 'the card itself does not change');
    await a.key('ArrowDown');
    await a.key('ArrowDown');
    await a.key('Enter');
    await a.wait(400);
    eq(await order(a), 'b');
  } },
  'card menu: on the home page, it starts the workout, or resumes or restarts it at once': { async run(a) {
    await a.open({ workouts: [workout(), workout({ id: 'b', name: 'Jambes' }), workout({ id: 'c', name: 'Vide', exercises: [] })], edit: false });
    const open = async (n) => { if (a.mode === 'mouse') await a.page.mouse.click(...await a.center(card(n) + ' h2'), { button: 'right' }); else await a.hold(card(n) + ' h2', 800); await a.wait(400); };
    await open(1);
    eq(await menuOf(a), 'Démarrer | Dupliquer | Supprimer');
    await pick(a, 'Démarrer');
    eq(await a.get(() => P?.w.id), 'a');
    // interrompu en cours de route : les deux choix, sans panneau
    await a.get(() => { goSeg(1, performance.now()); P.segStart -= 5e3; });
    await a.tap('.p-top [data-close]');
    await a.wait(400);
    await open(1);
    eq(await menuOf(a), 'Reprendre | Recommencer | Dupliquer | Supprimer');
    await pick(a, 'Reprendre');
    eq(await a.count(SHEET), 0);
    eq(await a.get(() => [P.w.id, !!P.segs[P.idx].resume, Math.round(P.resumeAt.el)].join()), 'a,true,5');
    await a.tap('.p-top [data-close]');
    await a.wait(400);
    await open(1);
    await pick(a, 'Recommencer');
    eq(await a.count(SHEET), 0);
    eq(await a.get(() => [P.w.id, P.idx, !!P.segs[P.idx].resume].join()), 'a,0,false', 'from the start');
    await a.get(() => goSeg(1, performance.now()));
    await a.tap('.p-top [data-close]');
    await a.wait(400);
    // un autre : prévenir d'abord
    await open(2);
    await pick(a, 'Démarrer');
    eq(await a.count('[data-sheet-replace]'), 1);
    await a.tap('.resume-sheet .sheet-close');
    await a.wait(400);
    await open(3);
    eq(await menuOf(a), 'Dupliquer | Supprimer', 'nothing to start');
  } },

  /* ---------- Menu et panneaux ---------- */
  'menu: same lines with or without an account, the arrow goes back': { async run(a) {
    await a.open({ edit: false });
    const lines = async () => (await a.page.locator('.menu-row').allTextContents()).map((s) => s.trim()).join(' | ');
    await a.tap('[data-account]');
    eq(await lines(), 'CompteSe connecter | Activité | ThèmeSystème | LangueFrançais');
    await a.tap('[data-page=account]');
    eq(await a.count('input[name=password]'), 1);
    await a.tap('input[name=email]');
    await a.type('x@y.fr');
    await a.tap('[data-forgot]');
    eq(await a.count('input[name=password]'), 0);
    await a.tap('.sheet [data-back]');
    eq(await a.count('input[name=password]'), 1);
    eq(await a.page.inputValue('input[name=email]'), 'x@y.fr');
    await a.tap('.sheet [data-back]');
    eq(await lines(), 'CompteSe connecter | Activité | ThèmeSystème | LangueFrançais');
    await a.get(() => { user = { id: 'x', email: 'moi@exemple.fr' }; refreshAccountUI(); });
    eq(await lines(), 'Comptemoi@exemple.fr | Activité | ThèmeSystème | LangueFrançais');
    await a.tap('[data-page=account]');
    await a.tap('[data-delete-account]');
    eq(await a.count('[data-delete-confirm]'), 1);
    await a.tap('[data-delete-cancel]');
    eq(await a.count('[data-signout]'), 1);
    await a.tap('.sheet [data-back]');
    eq(await a.count('.menu-row'), 4);
  } },
  'menu: a chosen theme wins over the device, and is kept': { async run(a) {
    await a.open({ edit: false });
    const look = () => a.get(() => [getComputedStyle(document.body).backgroundColor === 'rgb(14, 16, 20)' ? 'dark' : 'light',
      getComputedStyle(document.documentElement).colorScheme, [...document.querySelectorAll('meta[name=theme-color]')].find((m) => matchMedia(m.media).matches).content].join(' '));
    const DARK = 'dark dark #0e1014', LIGHT = 'light light #ffffff';
    const choose = async (id) => { await a.tap('[data-page=theme]'); await a.tap(`[data-theme-pick=${id}]`);
      eq(await a.get(() => document.querySelector('[data-theme-pick][aria-pressed=true]').dataset.themePick), id);
      await a.tap('.sheet [data-back]'); };
    eq(await look(), LIGHT);
    await a.tap('[data-account]');
    await choose('dark');
    eq(await a.text('[data-page=theme] em'), 'Sombre');
    eq(await look(), DARK);
    await a.page.reload();
    eq(await look(), DARK);
    await a.page.emulateMedia({ colorScheme: 'dark' });
    await a.tap('[data-account]');
    await choose('light');
    eq(await look(), LIGHT);
    await choose('system');
    eq(await look(), DARK);
    await a.page.emulateMedia({ colorScheme: 'light' });
    eq(await look(), LIGHT);
  } },
  'theme: both light blocks of style.css are the same': { only: 'mouse', async run() {
    const css = require('fs').readFileSync(require('path').join(__dirname, '../style.css'), 'utf8');
    const block = (sel) => css.split(sel + ' {')[1].split('}')[0].replace(/\s+/g, ' ');
    eq(block(':root[data-theme="light"]'), block(':root:not([data-theme])'));
  } },
  'menu: choosing a language applies it and shows it': { async run(a) {
    await a.open({ edit: false });
    await a.tap('[data-account]');
    await a.tap('[data-page=lang]');
    eq(await a.text('[data-lang][aria-pressed=true]'), 'Français');
    await a.tap('[data-lang=de]');
    eq(await a.text('[data-lang][aria-pressed=true]'), 'Deutsch');
    eq(await a.text('.sheet h2'), 'Sprache');
    await a.tap('.sheet [data-back]');
    eq(await a.text('[data-page=lang] em'), 'Deutsch');
    eq(await a.text('h1:visible'), 'Trainings');
    await a.page.reload();
    await a.wait(200);
    eq(await a.text('h1:visible'), 'Trainings');
  } },
  'menu: a sync error or a lost session shows on the account line': { async run(a) {
    await a.open({ edit: false });
    await a.get(() => { user = { id: 'x', email: 'moi@exemple.fr' }; refreshAccountUI(); });
    await a.tap('[data-account]');
    const dot = () => a.get(() => getComputedStyle(document.querySelector('.menu-dot')).display !== 'none');
    eq(await dot(), false);
    await a.get(() => setSyncState('error'));
    eq(await dot(), true);
    await a.get(() => { setSyncState('ok'); user = null; workouts[0].synced = true; refreshAccountUI(); });
    eq(await a.count('.menu-dot.lost'), 1);
  } },
  'account: tapping outside while typing keeps what was typed': { async run(a) {
    await a.open({ edit: false });
    await a.tap('[data-account]');
    await a.tap('[data-page=account]');
    await a.tap('input[name=email]');
    await a.type('x@y.fr');
    await a.tapAt(20, 20);
    eq(await a.count(SHEET), 1);
    eq(await a.page.inputValue('input[name=email]'), 'x@y.fr');
    await a.tap('input[name=password]');
    await a.type('secret1');
    await a.tap('.sheet .btn.primary');
    eq(await a.count('.form-error'), 1, 'the button works at the first tap');
    await a.tapAt(20, 20);
    eq(await a.count(SHEET), 0);
  } },
  'escape: ends the typing, then closes the account panel': { async run(a) {
    await a.open({ edit: false });
    await a.tap('[data-account]');
    await a.tap('[data-page=account]');
    await a.tap('input[name=email]');
    await a.type('x@y.fr');
    await a.key('Escape');
    eq(await a.count(SHEET), 1);
    eq(await a.page.inputValue('input[name=email]'), 'x@y.fr');
    await a.key('Escape');
    eq(await a.count(SHEET), 0);
  } },
  'escape: closes the resume panel and keeps the session': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.tap('.p-top [data-close]');
    await a.tap('#launch');
    eq(await a.count('.resume-sheet'), 1);
    await a.key('Escape');
    eq(await a.count(SHEET), 0);
    ok(await a.get(() => !!getProgress(draft)));
    await a.tap('#launch');
    await a.tap('[data-sheet-resume]');
    ok(await a.inPlayer());
  } },
  'resume: starting another workout warns that the current one will be lost': { async run(a) {
    await a.open({ workouts: two, edit: false });
    const current = () => a.get(() => workouts.filter((w) => getProgress(w)).map((w) => w.id).join());
    await a.tap('[data-play=a]');
    await a.tap('[data-next]');
    await a.tap('.p-top [data-close]');
    await a.tap('[data-play=b]');
    eq(await a.inPlayer(), false);
    ok((await a.text('.resume-sheet p')).startsWith('Full body est déjà en cours.'));
    eq(await a.count('[data-sheet-resume], [data-sheet-restart]'), 0);
    await a.key('Escape');
    eq(await a.count(SHEET), 0);
    eq(await a.get(() => document.activeElement === document.body), true, 'opened by a tap: nothing framed');
    await a.page.locator('[data-play=b]').focus();
    await a.key('Enter');
    await a.key('Escape');
    ok(await a.get(() => document.activeElement.dataset.play === 'b'), 'opened with the keyboard: back on the button');
    await a.key('Enter');
    eq(await a.count(SHEET), 1);
    await a.wait(400); // le panneau a fini de monter
    await a.tap('.sheet-cancel');
    eq(await a.count(SHEET), 0);
    eq(await a.inPlayer(), false);
    eq(await current(), 'a');
    // le ✕ aussi
    await a.tap('[data-play=b]');
    await a.wait(400);
    await a.tap('.resume-sheet .sheet-close');
    eq(await a.count(SHEET), 0);
    eq(await a.inPlayer(), false);
    eq(await current(), 'a');
    // l'entraînement en cours garde son propre panneau
    await a.tap('[data-play=a]');
    eq(await a.count('[data-sheet-resume]'), 1);
    eq(await a.count('[data-sheet-replace]'), 0);
    await a.tap('.resume-sheet [data-close-sheet]');
    // commencer quand même : la première n'est oubliée qu'une fois la préparation passée
    await a.page.locator('[data-play=b]').focus();
    await a.page.keyboard.down('Enter');
    await a.page.keyboard.down('Enter'); // Entrée restée enfoncée : ne valide rien
    await a.page.keyboard.up('Enter');
    eq(await a.count(SHEET), 1);
    eq(await a.inPlayer(), false);
    await a.key('Enter'); // le premier bouton a le focus
    eq(await a.get(() => P.w.id), 'b');
    await a.tap('.p-top [data-close]');
    eq(await current(), 'a');
    await a.tap('[data-play=b]');
    await a.tap('[data-sheet-replace]');
    await a.tap('[data-next]');
    await a.tap('.p-top [data-close]');
    eq(await current(), 'b');
  } },
  'escape: frames nothing, neither the button of what it closes nor the workout it leaves': { only: 'mouse', async run(a) {
    await a.open({ workouts: two, edit: false });
    const framed = () => a.get(() => [...document.querySelectorAll(':focus-visible')].filter((el) => el !== document.body && el !== document.documentElement).map((el) => el.id || el.className).join());
    const escape = async (msg) => { await a.key('Escape'); await a.wait(400); eq(await framed(), '', msg); };
    await a.tap(card(1) + ' h2');
    await a.wait(400);
    await a.tap('#launch');
    await a.tap('[data-overview]');
    await escape('overview');
    await escape('timer, to the workout');
    await a.key('Control+Enter');
    await escape('started with the keyboard');
    await a.tap('[data-more]');
    await escape('menu of the page');
    await a.tap('[data-account]');
    await escape('main menu');
    await escape('workout, to the home page');
    eq(await a.get(() => onHome()), true);
    await a.tap('[data-play=a]');
    await escape('timer, to the home page');
    // au clavier, le menu rend le cadre au bouton d'où il vient
    await a.page.locator('[data-more]').focus();
    await a.key('Enter');
    await a.wait(400);
    await a.key('Escape');
    await a.wait(300);
    ok(await a.get(() => document.activeElement.matches('[data-more]:focus-visible')));
  } },
  'escape: goes back home from the editor and the history': { async run(a) {
    await a.open();
    await a.key('Escape');
    eq(await a.get(() => location.hash), '#/');
    await a.wait(200);
    await a.get(() => { location.hash = '#/sessions'; });
    await a.wait(200);
    await a.key('Escape');
    eq(await a.get(() => location.hash), '#/');
  } },
  'enter: during a session, never starts a second one': { async run(a) {
    await a.open();
    await a.page.locator('#launch').focus();
    await a.key('Enter');
    await a.wait(200);
    await a.key('Enter');
    eq(await a.count('.player'), 1);
  } },
  'back: closes what is open, one layer at a time, and stays on the page': { async run(a) {
    await a.open();
    const here = await a.get(() => location.hash);
    const back = async () => { await a.get(() => { history.back(); }); await a.wait(500); };
    await a.tap('#launch');
    await a.tap('[data-overview]');
    await a.wait(100);
    await back();
    eq(await a.count(SHEET), 0);
    ok(await a.inPlayer());
    await back();
    eq(await a.inPlayer(), false);
    eq(await a.get(() => location.hash), here);
  } },
  'pages: they slide in, the phone back does not, and the list is found where it was': { async run(a) {
    await a.open({ edit: false, workouts: Array.from({ length: 20 }, (_, i) => workout({ id: 'w' + i, name: 'N' + i, position: i })) });
    // change de page, puis rend l'animation de la nouvelle : décalage de départ, ou rien
    const go = (how) => a.get(async (how) => {
      const changed = new Promise((r) => { window.addEventListener('hashchange', r, { once: true }); });
      if (how === 'back') history.back();
      else if (how === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      else document.querySelector(how).click();
      await changed;
      if (document.querySelector('.nav').getAnimations().length) throw new Error('the bar stays still');
      return document.querySelector('.cols .col > *, .screen > :not(.nav, .cols)').getAnimations().map((x) => x.effect.getKeyframes()[0].transform).join();
    }, how);
    const y = () => a.get(() => Math.round(window.scrollY));
    await a.get(() => window.scrollTo(0, 600));
    eq(await y(), 600);
    eq(await go('.w-row:nth-child(9) .info'), 'translateX(28px)');
    ok(await a.get(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not get wider');
    eq(await y(), 0);
    eq(await go('[data-back]'), 'translateX(-28px)');
    eq(await y(), 600);
    await go('.w-row:nth-child(9) .info');
    eq(await go('Escape'), 'translateX(-28px)');
    await go('.w-row:nth-child(9) .info');
    eq(await go('back'), '');
    await a.wait(100);
    eq(await y(), 600);
    // une séance ouverte puis fermée ne déplace pas la liste
    await a.get(() => { document.querySelector('.w-row:nth-child(9) [data-play]').click(); });
    await a.key('Escape');
    await a.wait(300);
    eq(await a.inPlayer(), false);
    eq(await y(), 600);
    // un nouvel entraînement est en haut : on y revient en haut
    await go('.fab');
    await a.page.fill('#w-name', 'Nouveau');
    await go('[data-back]');
    eq(await y(), 0);
    eq(await a.text('.w-row h2'), 'Nouveau');
  } },
  'menu: pages come from the right, and from the left when going back': { async run(a) {
    await a.open({ edit: false });
    const click = (sel) => a.get((sel) => {
      document.querySelector(sel).click();
      return document.querySelector('.sheet-body').getAnimations().map((x) => x.effect.getKeyframes()[0].transform).join();
    }, sel);
    eq(await click('[data-account]'), '');
    eq(await click('[data-page=theme]'), 'translateX(20px)');
    eq(await click('.sheet [data-back]'), 'translateX(-20px)');
    await click('[data-page=account]');
    eq(await click('[data-switch]'), 'translateY(6px)');
    await click('[data-switch]');
    eq(await click('[data-forgot]'), 'translateX(20px)');
    eq(await click('.sheet [data-back]'), 'translateX(-20px)');
  } },
  'menu: a panel let go by the finger keeps its speed, closed otherwise it does not change': { only: 'touch', async run(a) {
    await a.open({ edit: false });
    const closing = () => a.get(() => {
      const [x] = document.querySelector('.closing .sheet').getAnimations(), { duration } = x.effect.getTiming();
      return { duration, easing: x.effect.getKeyframes()[0].easing };
    });
    await a.tap('[data-account]');
    await a.wait(200);
    const r = await a.page.locator('.sheet').boundingBox(), x = r.x + r.width / 2;
    await a.down(x, r.y + 12);
    for (let i = 1; i <= 10; i++) await a.move(x, r.y + 12 + i * 15);
    await a.touch('touchEnd');
    const thrown = await closing();
    ok(thrown.easing.startsWith('cubic-bezier('), thrown.easing);
    ok(thrown.duration >= 120 && thrown.duration <= 240, String(thrown.duration));
    await a.wait(400);
    eq(await a.count('.sheet-backdrop'), 0);
    await a.tap('[data-account]');
    await a.wait(200);
    await a.get(() => { document.querySelector('[data-close-sheet]').click(); });
    eq((await closing()).easing, 'ease-in');
  } },
  'overview: the title of the round stays at the top while scrolling, above the current exercise': { async run(a) {
    const look = () => a.get(() => {
      const l = document.querySelector('.ov-list').getBoundingClientRect(), x = l.x + l.width / 2, now = document.querySelector('.ov-row.now').getBoundingClientRect();
      const top = document.elementFromPoint(x, l.y + 15), title = top.closest('.ov-round');
      return [title ? title.textContent : '-', title ? Math.round(title.getBoundingClientRect().y - l.y) : '', title ? Math.round(now.y - title.getBoundingClientRect().bottom) : Math.round(now.y - l.y)].join('|');
    });
    const exercises = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => ex(n));
    await a.open({ edit: false, workouts: [workout({ rounds: 3, exercises })] });
    const openAt = (round, rank) => a.get(([round, rank]) => {
      if (!P) startWorkout(workouts[0]);
      goSeg(P.segs.findIndex((s) => s.type === 'work' && s.round === round && s.rank === rank), performance.now());
      if (!P.paused) togglePause();
      if (!P.overview) openOverview();
    }, [round, rank]);
    for (const [round, rank] of [[1, 1], [2, 1], [2, 4], [3, 6]]) {
      await openAt(round, rank);
      await a.wait(700);
      eq(await look(), `Tour ${round}|0|0`);
    }
    // on défile : le titre est celui du tour que l'on regarde, et « Étape en cours » ramène
    const scroll = (n) => a.get((n) => { const l = document.querySelector('.ov-list'); l.scrollTop = document.querySelectorAll('.ov-row')[n].offsetTop - 60; }, n);
    await scroll(3);
    await a.wait(100);
    ok((await look()).startsWith('Tour 1|0|'));
    ok(await a.get(() => document.querySelector('.ov-back').classList.contains('on')));
    await a.tap('[data-ov-back]');
    await a.wait(700);
    eq(await look(), 'Tour 3|0|0');
  } },
  'overview: taller than the menu, it takes a little longer to open on a phone, not to close': { async run(a) {
    await a.open({ edit: false });
    const times = (open, close) => a.get(async ([open, close]) => {
      const ms = (sel) => { const e = document.querySelector(sel); return [e, e.parentElement].map((x) => Math.round(parseFloat(getComputedStyle(x).animationDuration) * 1000)).join('+'); };
      window.eval(open);
      const up = ms('.sheet-backdrop:not(.closing) .sheet');
      document.querySelector(close).click();
      const down = ms('.closing .sheet');
      await new Promise((r) => { setTimeout(r, 255); });
      const left = document.querySelectorAll('.closing .sheet').length; // jamais retiré avant la fin
      await new Promise((r) => { setTimeout(r, 200); });
      return [up, down, left, document.querySelectorAll('.sheet').length].join(' ');
    }, [open, close]);
    eq(await times('openMenu()', '[data-close-sheet]'), '320+300 240+240 0 0');
    eq(await times('startWorkout(workouts[0]); openOverview()', '.overview [data-close-sheet]'), a.mode === 'touch' ? '420+400 240+240 0 0' : '320+300 240+240 0 0');
  } },
  'menu: a panel starts at the speed of the finger, slow or fast': { only: 'touch', async run(a) {
    await a.open({ edit: false });
    const start = (left, v) => a.get(([left, v]) => { // vitesse de départ de la courbe, en px par ms
      const el = document.createElement('div');
      keepMomentum(el, left, v);
      const [x, y] = el.style.getPropertyValue('--out-curve').match(/[\d.]+/g).map(Number);
      return y / x * left / parseFloat(el.style.getPropertyValue('--out'));
    }, [left, v]);
    for (const v of [0, .2, .7, 1.4]) ok(Math.abs(await start(200, v) - v) < .02, 'speed ' + v);
  } },
  'home: the empty list and the workout brought back fade in': { async run(a) {
    await a.open({ edit: false });
    const fades = (sel) => a.get((sel) => { const e = document.querySelector(sel); return !!e && e.getAnimations().length > 0; }, sel);
    await a.get(() => { workouts.length = 0; renderHome({ animate: true }); });
    ok(await fades('.empty'));
    await a.get(() => { renderHome(); });
    eq(await fades('.empty'), false);
  } },
  'escape: closes the overview without leaving the session': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.tap('[data-overview]');
    await a.key('Escape');
    eq(await a.count(SHEET), 0);
    ok(await a.inPlayer());
  } },

  /* ---------- Première ouverture ---------- */
  'languages: every text exists in each one, with the same values to fill in': { only: 'mouse', async run(a) {
    await a.open({ edit: false });
    const problems = await a.get(() => {
      const slots = (v) => [...new Set(JSON.stringify(v).match(/\{\w+\}|<\w+>/g))].sort().join();
      return Object.keys(LANGS).flatMap((l) => [
        ...Object.keys(STRINGS.en).filter((k) => !(k in STRINGS[l]) || slots(STRINGS.en[k]) !== slots(STRINGS[l][k])),
        ...Object.keys(STRINGS[l]).filter((k) => !(k in STRINGS.en)),
      ].map((k) => l + '.' + k));
    });
    eq(problems.join(), '');
  } },
  'example: offered on an empty list, then a workout like any other': { async run(a) {
    await a.open({ workouts: [], edit: false });
    await a.tap('[data-example]');
    await a.wait(200);
    eq(await a.page.inputValue('#w-name'), 'Circuit découverte');
    eq(await a.count('.ex-row'), 5);
    eq(await a.text(dur(5)), '45\u00a0s');
    eq(await a.count('.ex-time.own'), 1);
    eq(await a.get(() => totalSeconds(draft)), 510);
    await a.page.reload();
    eq((await a.saved()).length, 1);
    await a.page.waitForSelector('#launch');
    await a.tap('[data-back]');
    eq(await a.count('.w-row'), 1);
    eq(await a.count('[data-example]'), 0);
  } },
  'example: in every language': { only: 'mouse', async run(a) {
    await a.open({ workouts: [], edit: false });
    const all = await a.get(() => Object.keys(LANGS).map((l) => [STRINGS[l].tryExample, STRINGS[l].exampleName, STRINGS[l].exampleExercises.length]));
    for (const [button, name, n] of all) { ok(button && name); eq(n, 5); }
  } },

  /* ---------- Historique ---------- */
  'sessions: by week, month and year, and back in time': { async run(a) {
    await openSessions(a);
    eq(await summary(a), 'Décembre 2026 | 4 | 51 min | 4');
    eq((await a.page.locator('.s-info small').allTextContents()).join(', '), 'Hier, Lundi 21 décembre, Samedi 19 décembre, Mercredi 16 décembre');
    eq(await a.text('.s-item:nth-child(3) b'), 'Full <b>body');
    ok(await a.page.locator('#app [data-go="1"]').isDisabled());
    await a.tap('[data-go="-1"]');
    eq(await summary(a), 'Novembre 2026 | 1 | 50 min | 1');
    await a.tap('[data-go="-1"]');
    eq(await summary(a), 'Octobre 2026 | 0 | 0 min | 0');
    eq(await a.count('.s-none'), 1);
    await a.tap('[data-go="-1"]');
    await a.tap('[data-unit=year]');
    eq(await summary(a), '2026 | 5 | 1 h 41 min | 2');
    await a.tap('.s-row:nth-child(2)');
    eq(await summary(a), 'Novembre 2026 | 1 | 50 min | 1');
    await a.tap('[data-unit=year]');
    await a.tap('[data-go="-1"]');
    eq(await summary(a), '2025 | 1 | 13 min | 1');
    ok(await a.page.locator('#app [data-go="-1"]').isDisabled(), 'nothing before 2025');
    await a.tap('[data-back]');
    eq(await a.count('.w-row'), 1);
  } },
  'sessions: weeks start on Monday and can cross a year': { async run(a) {
    await openSessions(a);
    await a.tap('[data-unit=week]');
    eq((await summary(a)).replace(/\s?–\s?/, '-'), '21-27 décembre | 2 | 29 min | 2');
    await a.tap('[data-go="-1"]');
    eq((await summary(a)).replace(/\s?–\s?/, '-'), '14-20 décembre | 2 | 22 min | 2');
    const [from, to] = await a.get(() => period('week', new Date(2026, 0, 1)).map((d) => d.toDateString()));
    eq(from + ' ' + to, 'Mon Dec 29 2025 Mon Jan 05 2026');
  } },
  'sessions: training days and months are shown, and open their sessions': { async run(a) {
    await openSessions(a);
    const days = async () => (await a.page.locator('.s-days .on b').allTextContents()).join();
    eq(await days(), '16,19,21,22');
    eq(await a.count('.s-days > :not(small)'), 1 + 31); // le 1er décembre 2026 est un mardi
    eq(await a.text('.s-days .today b'), '23');
    eq(await a.page.locator('.s-days .on').first().getAttribute('aria-label'), 'Mercredi 16 décembre, 1 séance, 9\u00a0min');
    await a.tap('.s-days .on');
    eq(await summary(a), 'Décembre 2026 | 4 | 51 min | 4');
    await a.tap('[data-unit=week]');
    eq(await days(), '21,22');
    eq((await a.page.locator('.s-week .on em').allTextContents()).join(), '16\u00a0min,13\u00a0min');
    await a.tap('[data-unit=year]');
    eq(await a.count('.s-year > button'), 2);
    eq(await a.text('.s-year em'), '51\u00a0min');
    await a.tap('.s-year > button');
    eq(await summary(a), 'Novembre 2026 | 1 | 50 min | 1');
    eq(await days(), '5');
  } },
  'sessions: one can be deleted, and brought back': { async run(a) {
    await openSessions(a);
    const remove = async () => {
      if (a.mode === 'touch') { await a.swipe('.s-item .s-info'); ok(await a.isSwiped()); await a.tap('.s-item .swipe-del'); }
      else { await a.page.hover('.s-item .s-row'); await a.tap('.s-item .hover-trash'); }
      await a.wait(300);
    };
    await remove();
    eq(await summary(a), 'Décembre 2026 | 3 | 38 min | 3');
    eq((await a.get(() => loadHistory())).length, 5);
    await a.tap('[data-undo]');
    eq(await summary(a), 'Décembre 2026 | 4 | 51 min | 4');
    eq(await a.text('.s-info small'), 'Hier');
    for (let i = 0; i < 4; i++) await remove();
    eq(await summary(a), 'Décembre 2026 | 0 | 0 min | 0');
    await a.page.reload();
    await a.page.waitForSelector('.s-nav');
    eq(await summary(a), 'Décembre 2026 | 0 | 0 min | 0');
  } },
  'sessions: the whole period follows the finger, less when there is nothing on that side': { only: 'touch', async run(a) {
    await openSessions(a);
    const parts = ['.s-nav h2 span', '.s-sum', '.s-viz', '.s-list, .s-none'];
    const shifts = () => a.get((l) => l.map((s) => { const e = document.querySelector(s); return e && Math.round(parseFloat(getComputedStyle(e).translate) || 0); }).join(), parts);
    // toutes ensemble, et de combien (à peu près : le navigateur retient les premiers pixels du doigt)
    const together = async (min, max) => {
      const l = (await shifts()).split(',').filter(Boolean).map(Number);
      ok(l.length >= 3 && l.every((n) => n === l[0]) && l[0] >= min && l[0] <= max, l.join());
      return l.length;
    };
    const drag = async (dir) => {
      let [x, y] = await a.center('.s-sum');
      await a.down(x, y);
      for (let i = 0; i < 10; i++) await a.move(x += 10 * dir, y);
    };
    const drop = async () => { await a.up(); await a.wait(1100); };
    await drag(-1); // vers le futur : rien
    eq(await together(-12, -6), 4);
    eq(await a.get(() => new DOMMatrix(getComputedStyle(document.querySelector('[data-go]')).transform).m41), 0);
    await drop();
    eq(await shifts(), '0,0,0,0');
    eq(await summary(a), 'Décembre 2026 | 4 | 51 min | 4');
    await drag(1);
    eq(await together(80, 100), 4); // exactement sous le doigt
    const [here, near] = await a.get(() => ['#app', '.s-ghost'].map((r) => document.querySelector(r + ' .s-sum').getBoundingClientRect().x));
    eq(Math.round(here - near), await a.get(() => document.querySelector('#app .screen').clientWidth), 'the earlier period is right beside');
    eq(await a.text('.s-ghost h2'), 'Novembre 2026');
    ok(await a.get(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not get wider');
    await drop();
    eq(await shifts(), '0,0,0,0');
    eq(await summary(a), 'Novembre 2026 | 1 | 50 min | 1');
    // une année sans séance n'a pas de graphique : le reste bouge quand même
    await a.get((l) => { saveHistory(l); renderSessions(); }, PAST.slice(-1));
    await a.tap('[data-unit=year]');
    await drag(-1);
    eq(await together(-12, -6), 3);
    await drop();
    eq(await summary(a), '2026 | 0 | 0 min | 0');
  } },
  'sessions: two fingers on the trackpad change the period, once per gesture': { only: 'mouse', async run(a) {
    await openSessions(a);
    const shift = () => a.get(() => Math.round(parseFloat(getComputedStyle(document.querySelector('.s-sum')).translate) || 0));
    const wheel = async (...list) => { for (const [x, y = 0] of list) await a.page.mouse.wheel(x, y); };
    const DEC = 'Décembre 2026 | 4 | 51 min | 4', NOV = 'Novembre 2026 | 1 | 50 min | 1';
    await a.page.mouse.move(...await a.center('.s-sum'));
    // doigts vers la gauche, vers le futur : rien, cela résiste et revient
    await wheel([40], [40], [40], [40]);
    await a.page.waitForFunction(() => parseFloat(document.querySelector('.s-sum').style.translate));
    const held = await shift();
    ok(held < 0 && held >= -24, String(held));
    await a.wait(1100);
    eq(await shift(), 0);
    eq(await summary(a), DEC);
    // un petit geste revient
    await wheel([-8], [-8], [-6]);
    await a.page.waitForFunction(() => document.querySelector('.s-sum').style.translate === '16px'); // 6 px pour reconnaître le geste, puis exactement les doigts
    eq(await a.text('.s-ghost h2'), 'Novembre 2026');
    await a.wait(1100);
    eq(await shift(), 0);
    eq(await a.count('.s-ghost'), 0);
    eq(await summary(a), DEC);
    // défiler de haut en bas, même un peu de travers, ne change rien
    await wheel([-5, 40], [-60, 80], [-60, 20]);
    await a.wait(1100);
    eq(await summary(a), DEC);
    // vers la droite, avec un long élan : une seule période
    await trackpad(a, [...FINGERS, ...coast(60)]);
    await a.wait(1100);
    eq(await summary(a), NOV);
    eq(await shift(), 0);
    eq(await a.get(() => gestureActive), false);
    // de retour, puis hors de la période : rien
    await wheel([50], [90]);
    await a.wait(1100);
    eq(await summary(a), DEC);
    await a.page.mouse.move(...await a.center('.s-item'));
    await wheel([-60], [-60]);
    await a.wait(1100);
    eq(await summary(a), DEC);
  } },
  'sessions: the old period leaves from where it was while the new one comes in': { async run(a) {
    await openSessions(a);
    const r = await a.get(() => {
      document.querySelector('.s-sum').style.translate = '30px'; // tirée par le doigt
      document.querySelector('[data-go="-1"]').click();
      const frames = (root) => document.querySelector(root + ' .s-sum').getAnimations()[0].effect.getKeyframes().map((k) => new DOMMatrix(k.transform).m41);
      const y = (root) => Math.round(document.querySelector(root + ' .s-sum').getBoundingClientRect().y);
      return { old: frames('.s-ghost').join(), now: frames('#app').join(), y: y('.s-ghost') - y('#app'),
        w: document.querySelector('#app .screen').clientWidth, clicks: getComputedStyle(document.querySelector('.s-ghost')).pointerEvents };
    });
    eq(JSON.stringify(r), JSON.stringify({ old: `30,${r.w}`, now: `${30 - r.w},0`, y: 0, w: r.w, clicks: 'none' })); // côte à côte
    ok(await a.get(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not get wider');
    // rien ne dépasse de la colonne, même sur un grand écran, et rien ne s'efface
    eq(await a.get(() => ['#app', '.s-ghost'].map((r) => {
      const page = document.querySelector(r + ' .screen');
      return getComputedStyle(page).overflowX + Math.round(page.clientWidth - document.querySelector('#app .screen').clientWidth) + getComputedStyle(document.querySelector(r + ' .s-sum')).opacity;
    }).join()), 'clip01,clip01');
    // changer très vite ne laisse jamais deux anciennes périodes
    await a.get(() => { document.querySelector('[data-go="-1"]').click(); document.querySelector('[data-go="1"]').click(); });
    eq(await a.count('.s-ghost'), 1);
    await a.wait(1100);
    eq(await a.count('.s-ghost'), 0);
    eq(await summary(a), 'Novembre 2026 | 1 | 50 min | 1');
  } },
  'sessions: the trackpad behaves like the finger': { only: 'mouse', async run(a) {
    await openSessions(a);
    const shift = () => a.get(() => Math.round(parseFloat(getComputedStyle(document.querySelector('.s-sum')).translate) || 0));
    const month = () => a.text('.s-nav h2');
    const drag = Array(10).fill(20); // 200 px, à vitesse constante
    // les doigts freinent, s'arrêtent un instant : la période attend sous eux, même loin
    // puis ils reviennent en arrière et lâchent près du départ : rien ne change
    eq(await trackpad(a, [...drag, ...drag, 14, 5, 1], [...drag, ...drag].map((d) => -d)), '414,true 14,true');
    await a.wait(1100);
    eq(await shift(), 0);
    eq(await month(), 'Décembre 2026');
    // lâcher loin, sans élan : la période change
    await trackpad(a, drag);
    eq(await month(), 'Décembre 2026');
    await a.wait(1100);
    eq(await month(), 'Novembre 2026');
    // un coup sec et court suffit
    await trackpad(a, [6, 14, 22, ...coast(20)]);
    await a.wait(1100);
    eq(await month(), 'Octobre 2026');
    // tirer vers la droite puis lancer vers la gauche : elle revient, sans partir de l'autre côté avec l'élan
    await trackpad(a, [...drag, -20, -40, -40, ...coast(38).map((d) => -d)]);
    await a.wait(1100);
    eq(await shift(), 0);
    eq(await month(), 'Octobre 2026');
  } },
  'sessions: let go, the period goes on at the speed of the fingers': { async run(a) {
    await a.open({ edit: false });
    const r = await a.get(() => [[-300, .5], [-300, 2], [-600, 0], [40, .3], [40, -.1], [-300, 6]].map(([from, v]) => {
      const p = landing(from, v), step = 1000 / 60;
      return { creep: p.length - 1 - p.findIndex((x) => Math.abs(x) < 5), start: Math.abs((p[1] - p[0]) / step - v) < .3 * Math.max(1, Math.abs(v)), end: p.at(-1),
        over: from < 0 ? Math.max(...p) <= 0 : Math.min(...p) >= 0 };
    }));
    ok(r.slice(0, 5).every((x) => x.start), 'no jump in speed: ' + JSON.stringify(r));
    ok(r.every((x) => x.creep <= 6), 'the last pixels do not drag on: ' + JSON.stringify(r));
    ok(r.every((x) => x.end === 0 && x.over), 'it stops in place, without going past: ' + JSON.stringify(r));
  } },
  'sessions: a fast trackpad gesture brakes into place, never past it': { only: 'mouse', async run(a) {
    await openSessions(a);
    for (const [fingers, month] of [[[10, 40, 80, 110, 120, 120], 'Novembre 2026'], [[20, 80, 160, 220, 240, 200], 'Octobre 2026']]) {
      const r = await a.get(async (l) => {
        for (let d = l.at(-1) * .94; d > .5; d *= .94) l.push(Math.round(d)); // l'élan
        const title = () => document.querySelector('#app h2').textContent, before = title(), xs = [];
        for (let i = 0; i < Math.max(60, l.length); i++) {
          await new Promise((r) => { requestAnimationFrame(r); });
          if (l[i]) document.querySelector('#app .s-sum').dispatchEvent(new WheelEvent('wheel', { deltaX: -l[i], bubbles: true, cancelable: true }));
          // la période qui part : à l'écran, puis par-dessus la nouvelle
          const e = document.querySelector((title() === before ? '#app' : '.s-ghost') + ' .s-sum');
          if (e) xs.push(e.getBoundingClientRect().x);
        }
        return { width: document.querySelector('#app .screen').clientWidth, xs: xs.map((x) => Math.round(x - xs[0])) };
      }, fingers);
      ok(r.xs.every((x, i) => !i || x >= r.xs[i - 1]), 'it never goes back: ' + r.xs.join(' '));
      ok(Math.max(...r.xs) <= r.width, 'nor too far: ' + r.xs.join(' '));
      await a.wait(600);
      eq(await a.text('.s-nav h2'), month, 'one period per gesture');
    }
    // déjà arrivée, ou lâchée en s'éloignant : elle ne repart pas
    eq(await a.get(() => landing(0, 6).join()), '0,0');
    ok(await a.get(() => Math.max(...landing(20, 5)) < 40));
  } },
  'sessions: a medium trackpad gesture moves at every frame, even with irregular events': { only: 'mouse', async run(a) {
    await openSessions(a);
    const r = await a.get(async () => {
      const l = [3, 8, 15, 22, 26, 28, 28, 27];
      for (let d = 25; d > .5; d *= .94) l.push(Math.round(d)); // l'élan
      const title = () => document.querySelector('#app h2').textContent, before = title(), xs = [], send = (d) =>
        document.querySelector('#app .s-sum').dispatchEvent(new WheelEvent('wheel', { deltaX: -d, bubbles: true, cancelable: true }));
      let then = 0;
      for (let i = 0; i < 45; i++) {
        const now = await new Promise((r) => { requestAnimationFrame(r); }); // l'heure que voit l'app dans cette image
        await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); // l'image est faite
        const e = document.querySelector((title() === before ? '#app' : '.s-ghost') + ' .s-sum');
        const ms = now - then;
        then = now;
        if (e && ms > 2) xs.push([e.getBoundingClientRect().x, ms]);
        // un paquet sur quatre arrive une image trop tard, avec le suivant
        if (i % 4 !== 2) { if (i % 4 === 3 && l[i - 1]) send(l[i - 1]); if (l[i]) send(l[i]); }
      }
      const v = xs.slice(1).map(([x, ms], i) => (x - xs[i][0]) / Math.max(1, ms));
      await new Promise((r) => { setTimeout(r, 500); });
      return { after: title(), holes: v.filter((q, i) => i > 3 && v[i + 1] !== undefined && Math.min(v[i - 1], v[i + 1]) > .3 && q < .6 * Math.min(v[i - 1], v[i + 1])), v: v.map((q) => q.toFixed(1)).join(' ') };
    });
    eq(r.after, 'Novembre 2026');
    ok(!r.holes.length, 'no frame slower than its neighbours: ' + r.v);
  } },
  'sessions: after the trackpad, the page is replaced once the period is in place, or as soon as something else is touched': { only: 'mouse', async run(a) {
    const flick = () => a.get(async () => {
      for (const d of [8, 16, 24, 28, 28, 26, 25, 23, 22, 20, 19, 18, 17, 16, 15, 14, 13, 12, 12, 11, 10, 10]) {
        if (arriving) break;
        document.querySelector('#app .s-sum').dispatchEvent(new WheelEvent('wheel', { deltaX: -d, bubbles: true, cancelable: true }));
        await new Promise((r) => { requestAnimationFrame(r); });
      }
      for (let i = 0; i < 20 && !arriving; i++) await new Promise((r) => { requestAnimationFrame(r); });
      await new Promise((r) => { setTimeout(r, 60); });
      return !!arriving + ' ' + document.querySelector('#app h2').textContent;
    });
    const state = () => a.get(() => !!arriving + ' ' + document.querySelector('#app h2')?.textContent);
    await openSessions(a);
    eq(await flick(), 'true Décembre 2026');
    await a.wait(1100);
    eq(await state(), 'false Novembre 2026');
    eq(await a.count('.s-ghost'), 0);
    eq(await a.get(() => [...document.querySelectorAll('#app .sessions *')].filter((e) => e.style.transform || e.style.translate || e.style.willChange).length), 0, 'nothing left on the page');
    // une flèche du clavier en chemin : elle compte à partir de la période qui arrive
    eq(await flick(), 'true Novembre 2026');
    await a.page.keyboard.press('ArrowRight');
    await a.wait(1100);
    eq(await state(), 'false Novembre 2026');
    // un bouton touché en chemin
    eq(await flick(), 'true Novembre 2026');
    await a.page.mouse.move(5, 5);
    eq(await state(), 'false Octobre 2026');
    await a.wait(1100);
    // quitter en chemin ne laisse rien par-dessus
    await flick();
    await a.get(() => { location.hash = '#/'; });
    await a.wait(700);
    eq(await a.count('.s-ghost'), 0);
    eq(await a.count('.sessions'), 0);
  } },
  'sessions: let go by the finger, the period leaves at once at its speed, then slows down': { only: 'touch', async run(a) {
    await openSessions(a);
    // une animation du navigateur (plus fluide sur téléphone), qui part au moins vivement
    for (const [left, speed] of [[240, .2], [240, 1], [120, 2]]) {
      const { ms, ease } = await a.get(([l, v]) => throwCurve(l, v), [left, speed]);
      ok(ms >= 220 && ms <= 420, ms + ' ms');
      const [x, y] = ease.match(/[\d.]+/g).map(Number), start = y / x * left / ms;
      ok(start >= speed * .95 && y / x >= 1.19, 'starts at ' + start.toFixed(2) + ' for ' + speed);
    }
    const [x, y] = await a.center('.s-sum');
    await a.down(x - 100, y);
    for (let i = 1; i <= 12; i++) await a.move(x - 100 + i * 14, y);
    await a.touch('touchEnd');
    eq(await a.get(() => ['#app', '.s-ghost'].map((r) => document.querySelector(r + ' .s-sum').getAnimations().length).join()), '1,1');
    await a.wait(700);
    eq(await a.get(() => document.querySelector('#app h2').textContent), 'Novembre 2026');
  } },
  'sessions: let go by the finger, the old period leaves for good and never comes back over the new one': { only: 'touch', async run(a) {
    await openSessions(a);
    for (const [dir, title, old] of [[1, 'Novembre 2026', 'Décembre 2026'], [-1, 'Décembre 2026', 'Novembre 2026']]) {
      const [x, y] = await a.center('.s-sum'), from = x - dir * 100;
      await a.down(from, y);
      for (let i = 1; i <= 12; i++) await a.move(from + dir * i * 14, y);
      // la place de chaque période à chaque image, jusqu'au bout
      await a.get(() => {
        window.seen = [];
        const f = () => {
          seen.push(Object.fromEntries([...document.querySelectorAll('.sessions')].map((p) => [p.querySelector('h2').textContent, p.querySelector('.s-sum').getBoundingClientRect().x])));
          if (seen.length < 70) requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      await a.touch('touchEnd');
      await a.wait(1400);
      const seen = await a.get(() => window.seen);
      const ghosts = seen.map((q) => q[old]).filter((q) => q !== undefined), pages = seen.map((q) => q[title]);
      eq(await a.text('.s-nav h2'), title);
      ok(ghosts.length > 5, 'both are seen: ' + ghosts.length);
      ok(ghosts.every((q, i) => !i || (q - ghosts[i - 1]) * dir > -.6), 'the old one only goes away: ' + ghosts.map(Math.round));
      ok(pages.every((q, i) => !i || (q - pages[i - 1]) * dir > -.6), 'the new one only comes in: ' + pages.map(Math.round));
      eq(await a.count('.s-ghost'), 0);
    }
  } },
  'sessions: the neighbours are ready as soon as the finger is down, and gone if it does not swipe': { only: 'touch', async run(a) {
    await openSessions(a);
    await a.get(() => document.querySelector('[data-go="-1"]').click());
    await a.wait(600);
    const [x, y] = await a.center('.s-sum');
    await a.down(x, y);
    await a.wait(120);
    eq(await a.get(() => [...document.querySelectorAll('.s-ghost h2')].map((h) => h.textContent).join()), 'Octobre 2026,Décembre 2026');
    ok(await a.get(() => [...document.querySelectorAll('.s-ghost .s-sum')].every((e) => { const r = e.getBoundingClientRect(); return r.right <= 0 || r.left >= innerWidth; })), 'out of sight');
    await a.up();
    await a.wait(60);
    eq(await a.count('.s-ghost'), 0, 'a tap');
    await a.down(x, y);
    await a.wait(120);
    for (let i = 1; i <= 5; i++) await a.move(x, y - i * 8);
    eq(await a.count('.s-ghost'), 0, 'a scroll');
    await a.up();
    eq(await a.text('.s-nav h2'), 'Novembre 2026');
  } },
  'sessions: a finger can swipe again, or tap an arrow, while the period is still coming in': { only: 'touch', async run(a) {
    await openSessions(a);
    const [x, y] = await a.center('.s-sum');
    const swipe = async () => {
      await a.down(x - 100, y);
      for (let i = 1; i <= 12; i++) await a.move(x - 100 + i * 14, y);
      await a.touch('touchEnd');
    };
    const place = () => a.get(() => [...document.querySelectorAll('.sessions')].find((p) => p.querySelector('h2').textContent === 'Novembre 2026').querySelector('.s-sum').getBoundingClientRect().x);
    await swipe();
    await a.wait(40);
    ok(await a.count('.s-ghost') === 1, 'still coming in');
    const before = await place();
    await a.down(x - 100, y);
    const after = await place();
    ok(after >= before - 1, `it goes on from where it was: ${before} then ${after}`);
    for (let i = 1; i <= 12; i++) await a.move(x - 100 + i * 14, y);
    await a.touch('touchEnd');
    await a.wait(1200);
    eq(await a.text('.s-nav h2'), 'Octobre 2026');
    eq([await a.count('.s-ghost'), await a.count('.sessions')].join(), '0,1');
    const arrow = await a.center('[data-go="1"]');
    await swipe(); // septembre
    await a.wait(40);
    await a.down(...arrow);
    await a.touch('touchEnd');
    await a.wait(1200);
    eq(await a.text('.s-nav h2'), 'Octobre 2026');
    eq([await a.count('.s-ghost'), await a.count('.sessions')].join(), '0,1');
  } },
  'sessions: a new trackpad gesture counts even before the first one has died down': { only: 'mouse', async run(a) {
    await openSessions(a);
    await trackpad(a, [...FINGERS, ...coast(60).slice(0, 20), ...FINGERS, ...coast(60)]);
    await a.wait(1100);
    eq(await a.text('.s-nav h2'), 'Octobre 2026');
    // et dans l'autre sens
    await trackpad(a, [...FINGERS, ...coast(60).slice(0, 20), ...[...FINGERS, ...coast(60)].map((d) => -d)]);
    await a.wait(1100);
    eq(await a.text('.s-nav h2'), 'Octobre 2026');
  } },
  'sessions: tapping elsewhere closes a swiped one': { only: 'touch', async run(a) {
    await openSessions(a);
    await a.swipe('.s-item .s-info');
    await a.tap('.s-item:nth-child(2) .s-info');
    eq(await a.isSwiped(), false);
    eq(await a.count('.s-row'), 4);
  } },
  'history sync: shared between devices, and what was there before is sent': { async run(a) {
    const cloud = new Cloud(), b = await a.another();
    await a.page.addInitScript((l) => { if (!localStorage.getItem('chrono.history.v1')) localStorage.setItem('chrono.history.v1', JSON.stringify(l)); }, PAST);
    await a.open({ edit: false, cloud });
    await a.sync();
    eq(cloud.tables.sessions.length, 6);
    await b.open({ edit: false, cloud, workouts: [] });
    await b.sync();
    const list = (x) => x.get(() => mySessions().map((s) => [s.id, s.at, s.name, s.secs, s.w].join()).join(' '));
    eq(await list(b), await list(a));
    // finie sur l'un, vue sur l'autre, dont la page est ouverte
    await a.get(() => { location.hash = '#/sessions'; });
    await b.get(() => addSession(workouts[0], 60, Date.now()));
    await b.sync();
    await a.sync();
    eq(await a.get(() => mySessions().length), 7);
    ok((await a.page.locator('.s-info b').allTextContents()).includes('Full body'));
    eq(await a.count('.s-note'), 0);
    // supprimée sur l'un, partie sur l'autre, et elle n'y revient pas
    await a.get(() => { deleteSession(document.querySelector('.s-item')); });
    await a.sync();
    await b.sync();
    await a.sync();
    eq(await b.get(() => mySessions().length), 6);
    eq(cloud.tables.sessions.length, 6);
    // annulée après l'envoi de la suppression : elle revient partout
    await a.tap('[data-undo]');
    await a.sync();
    await b.sync();
    eq(await b.get(() => mySessions().length), 7);
    eq(b.errors.join(), '');
  } },
  'history sync: a failure loses nothing and is retried': { only: 'mouse', async run(a) {
    const cloud = new Cloud();
    await a.open({ edit: false, cloud });
    await a.sync();
    cloud.down = 'sessions';
    await a.get(() => addSession(workouts[0], 60, Date.now()));
    await a.sync();
    eq(await a.get(() => syncState), 'error');
    eq(await a.get(() => mySessions().length), 1);
    await a.get(() => { openMenu(); showPage('account'); });
    await a.tap('[data-signout]'); // refusé : cette séance serait perdue
    ok(await a.get(() => !!user));
    cloud.down = null;
    await a.sync();
    eq(await a.get(() => syncState), 'ok');
    eq(cloud.tables.sessions.length, 1);
    await a.tap('[data-signout]');
    await a.wait(300);
    eq(await a.get(() => loadHistory().length + ' ' + owner()), '0 null');
    eq(cloud.tables.sessions.length, 1);
  } },
  'history sync: each account only gets its own': { only: 'mouse', async run(a) {
    const cloud = new Cloud(), b = await a.another();
    await a.open({ edit: false, cloud });
    await b.open({ edit: false, cloud, as: 'autre', workouts: [] });
    await a.get(() => addSession(workouts[0], 60, Date.now()));
    await a.sync();
    await b.sync();
    eq(await b.get(() => loadHistory().length), 0);
  } },
  'history sync: a session finished or deleted during the exchange is kept or stays deleted': { only: 'mouse', async run(a) {
    const cloud = new Cloud();
    await a.open({ edit: false, cloud });
    await a.sync();
    await a.get(() => { addSession(workouts[0], 60, 1e12); });
    const call = cloud.call.bind(cloud);
    let once = true;
    cloud.call = async (q) => {
      const res = call(q);
      if (once && q.op === 'upsert' && q.table === 'sessions') {
        once = false;
        await a.get(() => { const s = mySessions()[0]; saveHistory([]); saveHistoryDeletes([s.id]); addSession(workouts[0], 90, 2e12); });
      }
      return res;
    };
    await a.sync();
    await a.sync();
    eq(await a.get(() => mySessions().map((s) => s.secs).join()), '90');
    eq(cloud.tables.sessions.map((s) => s.secs).join(), '90');
  } },
  'sessions: the back arrow always returns home, from the menu or after a workout': { async run(a) {
    await openSessions(a);
    await a.tap('.sessions [data-back]');
    eq(await a.count(SHEET), 0);
    eq(await a.count('.w-row'), 1);
    await a.tap('[data-play]');
    await a.wait(300);
    await a.get(() => { document.querySelector('[data-sessions]').click(); });
    await a.wait(400);
    await a.tap('.sessions [data-back]');
    eq(await a.count(SHEET), 0);
    eq(await a.count('.w-row'), 1);
  } },
  'player: one piece of bar per round, and only the time left': { async run(a) {
    const bars = (idx, el) => a.get(([i, s]) => {
      if (i) { goSeg(i, performance.now()); drawProgress(progressPos(s)); }
      return [...document.querySelectorAll('.p-bar .bar-fill')].map((l) => Math.round(parseFloat(l.getAttribute('x2')))).join();
    }, [idx, el]);
    // un tour : 40 + 20 + 40 = 100 s, puis 60 s de pause entre les tours
    await a.open({ edit: false, workouts: [workout({ rounds: 3, exercises: [ex('Squats'), ex('Burpees')] })] });
    await a.tap('[data-play]');
    await a.tap('[data-pp]');
    eq(await bars(), '0,0,0');
    eq(await a.text('.p-progress'), '\n      \n      −7:00\n    ');
    eq(await bars(3, 20), '80,0,0');
    eq(await bars(3, 40), '100,0,0');
    eq(await bars(4, 30), '100,0,0'); // pendant la pause entre deux tours, le tour fini reste plein
    eq(await bars(4, 60), '100,0,0');
    eq(await bars(5, 16), '100,16,0');
    await a.tap('[data-overview]'); // le détail est dans la liste ; l'en-tête ne garde que le nom, et « En pause »
    eq(await a.get(() => document.querySelector('.ov-now').innerText.replace(/\s+/g, ' ').trim()), 'Squats');
    eq(await a.get(() => document.querySelector('.ov-row.now').innerText.replace(/\s+/g, ' ').trim()), '1 Squats 40 s');
    await a.key('Escape');
    await a.wait(300);
    const w = await a.get(() => [...document.querySelectorAll('.p-bars > div')].map((d) => d.offsetWidth));
    ok(w.every((x) => Math.abs(x - w[0]) <= 1), w.join()); // la même taille, à l'arrondi près
    eq(await bars(P_END, 40), '100,100,100');
  } },
  'player: a single round has a single bar': { only: 'touch', async run(a) {
    await a.open({ edit: false });
    await a.tap('[data-play]');
    eq(await a.count('.p-bar'), 1);
    ok((await a.text('#p-remaining')).startsWith('−2:'));
  } },
  'sessions: empty at first': { async run(a) {
    await openSessions(a, []);
    eq(await a.count('.sessions .empty'), 1);
    eq(await a.count('.seg-ctl'), 0);
  } },
  'sessions: a finished one is counted, and shown from the last screen': { async run(a) {
    await a.open({ workouts: short });
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.page.waitForSelector('.player.done', { timeout: 9000 });
    const [s, ...others] = await a.get(() => loadHistory());
    eq(others.length, 0);
    eq(s.name, 'Full body');
    eq(s.secs, 5);
    eq(await a.text('.p-count'), '1re séance ce mois-ci');
    await a.wait(500);
    await a.tap('.p-count');
    eq(await a.count('.s-row'), 1);
    eq(await a.text('.s-info small'), 'Aujourd’hui');
    eq(await a.inPlayer(), false);
  } },
  'sessions: getting ready does not count, at the start or when resuming': { async run(a) {
    await a.open({ workouts: [workout({ work: 5, rest: 0, exercises: [ex('Squats'), ex('Burpees')] })] });
    await a.tap('#launch');
    await a.wait(500);
    await a.tap('[data-pp]');
    await a.wait(700);
    await a.tap('[data-pp]');
    await a.get(() => { P.segStart -= 8500; P.startTs -= 8500; }); // la préparation va à son terme
    await a.page.waitForFunction(() => P.idx === 2, null, { timeout: 9000 });
    await a.wait(1200);
    await a.tap('.p-top [data-close]');
    await a.tap('#launch');
    await a.tap('[data-sheet-resume]');
    await a.wait(700);
    await a.tap('[data-pp]');
    await a.tap('[data-next]'); // préparation passée pendant une pause
    await a.wait(500);
    await a.tap('[data-pp]');
    await a.page.waitForSelector('.player.done', { timeout: 9000 });
    const [s] = await a.get(() => loadHistory());
    eq(s.secs, 10);
    ok((await a.text('#p-stats')).endsWith('10\u00a0s'));
  } },
  'player: only the ring and the button pause and resume, nothing elsewhere; not a swipe, nor the second press of a double one': { async run(a) {
    await a.open();
    const paused = () => a.get(() => P.paused);
    await a.tap('#launch');
    await a.wait(400);
    const { width, height } = a.page.viewportSize();
    let want = false;
    for (const [name, x, y] of [['side', 8, height / 2], ['top', width / 2, 30], ['right', width - 8, height * .7]]) {
      await a.tapAt(x, y);
      eq(await paused(), false, name);
    }
    for (const sel of ['#p-name', '.p-bars', '#p-remaining']) { await a.tap(sel); eq(await paused(), false, sel); }
    const ring = await a.page.locator('.ring-wrap').boundingBox();
    await a.tapAt(ring.x + ring.width * .06, ring.y + ring.height * .06);
    eq(await paused(), false, 'the corner, outside the circle');
    for (const k of [.5, .1, .5]) { await a.tapAt(ring.x + ring.width * k, ring.y + ring.height / 2); eq(await paused(), want = !want, 'the ring ' + k); }
    // les boutons gardent leur rôle
    await a.tap('[data-pp]');
    eq(await paused(), want = !want, 'the button, once');
    if (!want) { await a.tap('[data-pp]'); want = true; }
    await a.tap('[data-next]');
    await a.tap('[data-next]');
    eq(await paused(), true, 'next');
    // l'aperçu : ni l'ouvrir, ni le toucher, ni le fermer
    await a.tap('[data-overview]');
    await a.wait(400);
    await a.tap('.ov-now');
    await a.tapAt(6, 6);
    eq(await a.get(() => !!P.overview), false);
    eq(await paused(), true, 'overview');
    await a.wait(400);
    // en glissant, à la souris ou au doigt
    const [cx, cy] = await a.center('.ring-wrap');
    await a.down(cx - 40, cy);
    for (let i = 1; i <= 6; i++) { await a.move(cx - 40 + i * 12, cy); await a.wait(16); }
    await a.up();
    await a.wait(300);
    eq(await paused(), true, 'dragging');
    // deux appuis rapides sur un bouton qui disparaît
    await a.get(() => { P.calmUntil = 0; P.mark = null; goSeg(1, performance.now()); P.segStart = P.pausedAt - 20e3; skip(1); });
    await a.wait(300);
    const [x, y] = await a.center('.p-back');
    for (let i = 0; i < 2; i++) { if (a.mode === 'mouse') await a.page.mouse.click(x, y); else await a.page.touchscreen.tap(x, y); }
    eq(await a.get(() => P.idx), 1);
    eq(await paused(), true, 'pressed twice');
    await a.tap('[data-close]');
    eq(await a.inPlayer(), false);
    if (a.mode === 'mouse') { await a.page.mouse.dblclick(...await a.center('#launch')); await a.wait(200); eq(await a.count('.player') ? await paused() : false, false, 'Start pressed twice'); }
  } },
  'session: after next or previous, a button goes back to the very second': { async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Squats'), ex('Burpees'), ex('Gainage')] })] }); // 40 s, repos 20 s
    await a.tap('#launch');
    // en pause, rien ne bouge : les secondes se comparent exactement
    const at = () => a.get(() => { const s = P.segs[P.idx]; return `${P.idx} ${s.type} ${Math.round((P.pausedAt - P.segStart) / 1000)}`; });
    const go = (idx, el) => a.get(([i, e]) => { P.mark = null; showMark(); goSeg(i, performance.now()); P.segStart = P.pausedAt - e * 1000; draw(performance.now()); }, [idx, el]);
    const next = () => a.tap('[data-next]'), prev = () => a.tap('[data-prev]');
    const shown = () => a.page.locator('.p-back').isVisible();
    await a.tap('[data-pp]');
    await next();
    eq(await shown(), false, 'nothing to find again before the first exercise');
    await go(1, 25);
    await next();
    eq(await at(), '2 rest 0');
    ok(await shown());
    eq(await a.text('.p-back'), 'Revenir à Squats0:15');
    await a.tap('.p-back');
    eq(await at(), '1 work 25', 'after next');
    eq(await a.text('#p-time'), '15');
    await a.wait(300);
    eq(await shown(), false);
    await prev();
    eq(await at(), '1 work 0');
    await a.tap('.p-back');
    eq(await at(), '1 work 25', 'after previous');
    // plusieurs appuis de suite : l'endroit d'avant le premier
    for (let i = 0; i < 3; i++) await next();
    eq(await at(), '4 rest 0');
    await a.tap('.p-back');
    eq(await at(), '1 work 25', 'three presses');
    await go(2, 5);
    await next();
    eq(await a.text('.p-back'), 'Revenir au repos0:15');
    // au clavier, comme partout : Ctrl (ou Cmd) + Z
    await a.key('Control+z');
    eq(await at(), '2 rest 5');
    await a.key('ArrowLeft');
    await a.key('Meta+z');
    eq(await at(), '2 rest 5');
    await a.key('Control+z');
    eq(await at(), '2 rest 5', 'nothing more to undo');
  } },
  'session: previous never goes back to a preparation': { async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Squats'), ex('Burpees')] })] });
    const at = () => a.get(() => { const s = P.segs[P.idx]; return `${s.type} ${s.item?.name ?? ''} ${Math.round((playNow(performance.now()) - P.segStart) / 1000)}`; });
    await a.tap('#launch');
    // sans pause
    await a.tap('[data-next]');
    await a.key('ArrowLeft');
    eq((await at()).slice(0, 11), 'work Squats', 'running');
    await a.tap('[data-pp]');
    await a.tap('[data-prev]');
    eq(await at(), 'work Squats 0', 'button');
    await a.key('ArrowLeft');
    eq(await at(), 'work Squats 0', 'keyboard');
    // reprise à 25 s de Squats : ⏭ y ramène, ⏮ le reprend au début
    for (const [key, el] of [['ArrowRight', 25], ['ArrowLeft', 0]]) {
      await a.get(() => { goSeg(1, performance.now()); P.segStart = P.pausedAt - 25000; saveProgress(); closePlayer(); startWorkout(draft); togglePause(); });
      eq(await a.get(() => !!P.segs[P.idx].resume), true);
      await a.key(key);
      eq(await at(), `work Squats ${el}`, key);
      eq(await a.get(() => P.segs.some((s) => s.resume)), false);
    }
  } },
  'session: the button to go back leaves after a few seconds; it stays during a pause, and leaves when it ends': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.get(() => { P.segStart -= 20e3; });
    await a.tap('[data-next]');
    const on = () => a.count('.can-back');
    eq(await on(), 1);
    await a.tap('[data-pp]');
    await a.get(() => { P.pausedAt -= 60e3; P.segStart -= 60e3; P.pausedTotal -= 60e3; }); // une minute de pause
    await a.wait(100);
    eq(await on(), 1, 'still there while paused');
    // la séance reprend, au bouton ou au clavier : il part aussitôt, et Ctrl + Z ne ramène plus en arrière
    const idx = await a.get(() => P.idx);
    await a.tap('[data-pp]');
    eq(await on(), 0, 'resumed');
    await a.key('Control+z');
    eq(await a.get(() => P.idx), idx);
    await a.key('Space');
    await a.key('ArrowLeft');
    eq(await on(), 1);
    await a.key('Space');
    eq(await on(), 0, 'resumed with the keyboard');
    // sans pause, il part après huit secondes de séance
    await a.get(() => { P.segStart -= 5e3; });
    await a.key('ArrowRight');
    eq(await on(), 1);
    await a.get(() => { P.pausedTotal -= 8e3; });
    await a.wait(300);
    eq(await on(), 0);
    ok(await a.page.locator('.p-back').isHidden());
    const last = await a.get(() => P.idx);
    await a.key('Control+z');
    eq(await a.get(() => P.idx), last, 'too late');
  } },
  'session: during a pause, the button to go back stays, even through the end screen': { async run(a) {
    await a.open({ workouts: [workout({ exercises: [ex('Squats'), ex('Burpees')] })] }); // préparation, Squats, repos, Burpees
    await a.tap('#launch');
    await a.get(() => { goSeg(1, performance.now()); P.segStart -= 25e3; });
    await a.tap('[data-pp]');
    const label = () => a.get(() => (P.el.classList.contains('can-back') ? P.el.querySelector('.p-back').textContent : '')), last = 'Revenir à Squats0:15';
    for (let i = 0; i < 2; i++) await a.tap('[data-next]');
    eq(await label(), last);
    for (const undo of [() => a.tap('[data-unfinish]'), () => a.key('Control+z')]) {
      await a.tap('[data-next]');
      eq(await a.get(() => P.done), true);
      await a.wait(500);
      await undo();
      eq(await a.get(() => P.paused && !P.done), true);
      eq(await label(), last, 'still paused, still there');
    }
    await a.key('Control+z');
    eq(await a.get(() => `${P.idx} ${Math.round((P.pausedAt - P.segStart) / 1000)}`), '1 25');
    // la dernière étape seule passée : « Reprendre » y ramène déjà, rien d'autre à proposer
    await a.get(() => { goSeg(3, performance.now()); P.segStart -= 5e3; });
    await a.tap('[data-next]');
    await a.wait(500);
    await a.tap('[data-unfinish]');
    eq(await label(), '');
  } },
  'session: next pressed by mistake on the last step can be undone from the end screen': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.get(() => { goSeg(P.segs.length - 1, performance.now()); P.segStart -= 25e3; P.startTs -= 90e3; });
    const active = () => a.get(() => (performance.now() - P.startTs - P.pausedTotal) / 1000);
    const was = await active();
    await a.tap('[data-next]');
    eq(await a.count('.player.done'), 1);
    eq((await a.get(() => loadHistory())).length, 1);
    await a.wait(1500);
    await a.tap('[data-unfinish]');
    eq(await a.count('.player.done'), 0);
    eq((await a.get(() => loadHistory())).length, 0, 'the session is not finished yet');
    const t1 = +await a.text('#p-time');
    ok(t1 <= 15 && t1 >= 13, 'got ' + t1);
    ok(await active() - was < 1.4, 'the time on the end screen does not count');
    eq(await a.get(() => { const p = getProgress(draft); return !!p && p.idx > 0; }), true, 'kept again if the app is closed');
    // Ctrl + Z aussi ; terminée pour de bon, rien à reprendre
    await a.tap('[data-next]');
    await a.key('Control+z');
    eq(await a.count('.player.done'), 0);
    await a.get(() => { const d = (P.segs[P.idx].dur - 1) * 1000 - (performance.now() - P.segStart); P.segStart -= d; P.startTs -= d; });
    await a.page.waitForSelector('.player.done');
    ok(await a.page.locator('[data-unfinish]').isHidden());
    await a.key('Control+z');
    eq(await a.count('.player.done'), 1);
    eq((await a.get(() => loadHistory())).length, 1);
  } },
  'full screen: Escape closes the overview first, then the timer and the full screen together': { only: 'mouse', async run(a) {
    await a.open();
    await a.get(() => {
      window.calls = [];
      Object.defineProperty(navigator, 'keyboard', { configurable: true, value: { lock: async (k) => { calls.push('lock ' + k); }, unlock: () => { calls.push('unlock'); } } });
      const full = (on) => Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: on ? document.documentElement : null });
      Element.prototype.requestFullscreen = async () => { full(true); };
      document.exitFullscreen = async () => { full(false); };
    });
    const now = () => a.get(() => [!!P, !!P?.overview, !!document.fullscreenElement].map(Number).join(''));
    await a.tap('#launch');
    eq(await now(), '101');
    await a.key('l');
    eq(await now(), '111');
    await a.key('Escape');
    eq(await now(), '101', 'only the overview');
    await a.key('Escape');
    eq(await now(), '000', 'then the timer and the full screen');
    eq(await a.get(() => calls.join()), 'lock Escape,unlock');
    // F : en sortir et y revenir, sans toucher à la séance ; pas ailleurs que dans le chrono
    await a.key('f');
    eq(await now(), '000', 'only in the timer');
    await a.tap('#launch');
    eq(await now(), '101');
    await a.key('f');
    eq(await now(), '100', 'F leaves the full screen');
    await a.key('f');
    eq(await now(), '101', 'and comes back to it');
    await a.key('l');
    await a.key('f');
    eq(await now(), '110', 'the overview stays open');
    eq(await a.get(() => P.paused), false);
  } },
  'sessions: one skipped through does not count': { async run(a) {
    await a.open();
    await a.tap('#launch');
    for (let i = 0; i < 4; i++) await a.tap('[data-next]');
    eq(await a.count('.player.done'), 1);
    eq((await a.get(() => loadHistory())).length, 0);
    ok(await a.page.locator('.p-count').isHidden());
  } },
  'sessions: finished while the app was away, the time away does not count': { async run(a) {
    await a.open({ workouts: short });
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.get(() => { P.segStart -= 3600e3; P.startTs -= 3600e3; }); // une heure s'écoule
    await a.page.waitForSelector('.player.done');
    const [s] = await a.get(() => loadHistory());
    ok(s.secs <= 7, 'got ' + s.secs);
    ok(Date.now() - s.at > 3500e3, 'the end is an hour ago');
  } },
  'sessions: each account has its own, those without account join it': { async run(a) {
    await openSessions(a, PAST.slice(0, 2));
    const count = () => a.get(() => mySessions().length);
    const login = (id) => a.get((i) => { user = { id: i, email: i + '@exemple.fr' }; ownHistory(); }, id);
    await login('ana');
    eq(await count(), 2);
    await a.get(() => { user = null; clearDevice(); });
    eq(await count(), 0, 'hidden once signed out');
    await login('bob');
    eq(await count(), 0, 'not shown to someone else');
    await a.get(() => { user = null; clearDevice(); });
    await login('ana');
    eq(await count(), 2, 'back when signing in again');
  } },

  'name: a long one wraps instead of being cut, and stays a single line of text': { async run(a) {
    const long = 'Renforcement musculaire du haut du corps et gainage complet';
    await a.open({ workouts: [workout({ name: long })] });
    const box = () => a.get(() => { const f = document.querySelector('#w-name'); return { h: f.offsetHeight, cut: f.scrollHeight > f.offsetHeight || f.scrollWidth > f.clientWidth }; });
    const size = () => a.get(() => parseFloat(getComputedStyle(document.querySelector('#w-name')).fontSize));
    const tall = await box();
    ok(!tall.cut, 'cut');
    // plus petit seulement au-delà de 2 lignes, selon la place
    const view = a.page.viewportSize();
    await a.page.fill('#w-name', 'Haut du corps et gainage');
    await a.page.setViewportSize({ width: 390, height: 700 });
    await a.wait(100);
    const normal = await size();
    eq(normal, 36, 'two lines keep the normal size');
    await a.page.fill('#w-name', long);
    ok(await size() < normal, 'three lines are smaller');
    await a.page.setViewportSize({ width: 900, height: 700 });
    await a.wait(100);
    ok(await size() >= normal, 'wider, it fits on two lines again');
    ok(!(await box()).cut, 'cut once wider');
    await a.page.setViewportSize(view);
    await a.wait(100);
    await a.page.fill('#w-name', 'Court');
    const short = await box();
    ok(!short.cut && short.h < tall.h, 'back to one line');
    await a.page.fill('#w-name', 'A'.repeat(60));
    ok(!(await box()).cut, 'one long word');
    await a.page.fill('#w-name', 'Haut\ndu corps');
    eq((await a.draft()).name, 'Haut du corps');
    await a.tap('#w-name');
    await a.key('Enter');
    eq(await a.focus(), '', 'Enter ends the typing');
    eq((await a.draft()).name, 'Haut du corps');
    await a.tap('#w-name');
    await a.page.fill('#w-name', long);
    await a.key('Escape');
    eq((await a.draft()).name, 'Haut du corps');
    eq((await box()).h, short.h, 'Escape gives the height back');
    eq(await a.count('#w-name'), 1, 'still on the page');
    await a.page.fill('#w-name', long);
    await a.key('Enter');
    await a.tap('[data-undo]');
    eq((await box()).h, short.h, 'undo gives the height back');
  } },

  /* ---------- Séance ---------- */
  'session: runs to the end with rounds and breaks': { async run(a) {
    await a.open({ workouts: [workout({ rounds: 2, exercises: [ex('Squats'), pause(30), ex('Burpees', 50)] })] });
    eq((await a.get(() => plan(draft).map((s) => s.dur))).join(), '40,30,50,60,40,30,50');
    await a.tap('#launch');
    for (let i = 0; i < 8; i++) await a.tap('[data-next]');
    eq(await a.count('.player.done'), 1);
  } },
  'session: time goes by and pause stops it': { async run(a) {
    await a.open();
    await a.tap('#launch');
    await a.tap('[data-next]');
    await a.wait(1500);
    const t1 = +await a.text('#p-time');
    ok(t1 < 40 && t1 >= 36, 'got ' + t1);
    await a.tap('[data-pp]');
    const t2 = await a.text('#p-time');
    await a.wait(1300);
    eq(await a.text('#p-time'), t2);
  } },
};
