'use strict';
/* Pilote l'app dans une page : toucher, maintenir, balayer, et lire son état.
   Le service de compte (Supabase) est remplacé par un faux : aucun test ne contacte le vrai. */
const FAKE_SUPABASE = `export const createClient = () => ({ auth: {
  getSession: async () => ({ data: { session: null } }),
  onAuthStateChange() {},
  signInWithPassword: async () => ({ data: {}, error: { message: 'Invalid login credentials' } }),
} })`;

const ex = (name, dur) => ({ id: 'id-' + name, name, ...(dur ? { dur } : {}) });
const pause = (dur) => ({ id: 'pause', type: 'pause', dur });
const workout = (o = {}) => ({
  id: 'a', name: 'Full body', work: 40, rest: 20, rounds: 1, roundRest: 60, position: 1, createdAt: 1, updatedAt: 1,
  exercises: [ex('Squats'), pause(60), ex('Burpees')], ...o,
});

class App {
  constructor(page, mode, url) {
    Object.assign(this, { page, mode, url, errors: [] });
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => this.errors.push(e.message));
  }

  // ouvre l'accueil avec ces entraînements, puis l'éditeur du premier (sauf edit: false)
  async open({ workouts = [workout()], edit = true } = {}) {
    await this.page.route(/^https:/, (r) => (r.request().url().includes('supabase-js')
      ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE_SUPABASE })
      : r.abort()));
    await this.page.addInitScript((list) => {
      if (!localStorage.getItem('chrono.workouts.v1')) localStorage.setItem('chrono.workouts.v1', JSON.stringify(list));
    }, workouts);
    await this.page.goto(this.url);
    await this.page.waitForFunction(() => !!sb);
    if (edit) {
      await this.page.evaluate((id) => { location.hash = '#/edit/' + id; }, workouts[0].id);
      await this.page.waitForSelector('#w-name');
    }
  }

  wait(ms) { return this.page.waitForTimeout(ms); }
  key(k) { return this.page.keyboard.press(k); }
  type(s) { return this.page.keyboard.type(s); }
  count(sel) { return this.page.locator(sel).count(); }
  text(sel) { return this.page.locator(sel).first().textContent(); }
  get(fn, arg) { return this.page.evaluate(fn, arg); }
  focus() { return this.get(() => document.activeElement.id || document.activeElement.name || document.activeElement.className || ''); }

  // milieu de l'élément, amené au centre de l'écran s'il est caché par la barre du bas
  async center(sel) {
    const l = this.page.locator(sel).first();
    const hidden = await l.evaluate((e) => {
      const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !top || !(e.contains(top) || top.contains(e));
    });
    if (hidden) await l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const r = await l.boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }
  async tapAt(x, y) {
    if (this.mode === 'mouse') await this.page.mouse.click(x, y); else await this.page.touchscreen.tap(x, y);
    await this.wait(300); // le temps des petites animations
  }
  async tap(sel) { await this.tapAt(...await this.center(sel)); }

  async touch(type, x, y) {
    this.cdp ??= await this.page.context().newCDPSession(this.page);
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  }
  async down(x, y) { if (this.mode === 'mouse') { await this.page.mouse.move(x, y); await this.page.mouse.down(); } else await this.touch('touchStart', x, y); }
  async move(x, y) { if (this.mode === 'mouse') await this.page.mouse.move(x, y); else await this.touch('touchMove', x, y); }
  async up() { if (this.mode === 'mouse') await this.page.mouse.up(); else await this.touch('touchEnd'); await this.wait(80); }
  async hold(sel, ms) { await this.down(...await this.center(sel)); await this.wait(ms); await this.up(); }
  // balaie une carte vers la gauche, en partant de l'élément donné
  async swipe(sel) {
    let [x, y] = await this.center(sel);
    await this.down(x, y);
    for (let i = 0; i < 8; i++) await this.move(x -= 14, y);
    await this.up();
    await this.wait(400);
  }

  draft() { return this.get(() => JSON.parse(JSON.stringify(draft))); }
  saved() { return this.get(() => JSON.parse(localStorage.getItem('chrono.workouts.v1'))); }
  isSwiped() { return this.get(() => !!swiped); }
  inPlayer() { return this.get(() => !!P); }
}

module.exports = { App, workout, ex, pause };
