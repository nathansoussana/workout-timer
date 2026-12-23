'use strict';
/* Pilote l'app dans une page : toucher, maintenir, balayer, et lire son état.
   Le service de compte (Supabase) est remplacé par un faux : aucun test ne contacte le vrai. */
const FAKE_SUPABASE = `export const createClient = () => ({ auth: {
  getSession: async () => ({ data: { session: null } }),
  onAuthStateChange() {},
  signInWithPassword: async () => ({ data: {}, error: { message: 'Invalid login credentials' } }),
} })`;

/* Un faux compte partagé par plusieurs appareils : les tables vivent dans le test (cloud.tables), chaque requête
   de l'app y arrive par cloudCall. Comme le vrai service, il limite le nombre de lignes par réponse. */
class Cloud {
  constructor() { this.tables = { workouts: [], sessions: [] }; this.maxRows = 3; this.down = null; this.calls = []; }
  call({ table, op, rows, filters, count, me }) {
    this.calls.push(op + ' ' + table);
    if (this.down === table) return { data: null, error: { message: 'down' } };
    const all = this.tables[table], key = (r) => r.user_id + '/' + r.id;
    const hit = all.filter((r) => r.user_id === me && filters.every(([f, k, v]) => (f === 'eq' ? r[k] === v : f === 'gt' ? r[k] > v : v.includes(r[k]))));
    if (op === 'select') {
      hit.sort((a, b) => (a.id < b.id ? -1 : 1));
      return { data: hit.slice(0, this.maxRows), error: null, count: count ? hit.length : null };
    }
    if (op === 'delete') this.tables[table] = all.filter((r) => !hit.includes(r));
    if (op === 'update') for (const r of hit) Object.assign(r, rows);
    if (op === 'upsert') {
      for (const r of rows.map((x) => ({ user_id: me, ...x }))) {
        const old = all.find((x) => key(x) === key(r));
        if (!old) all.push(r); else if (table === 'workouts') Object.assign(old, r);
      }
    }
    return { data: hit, error: null };
  }
}
const cloudSupabase = (me) => `
  const session = { user: { id: '${me}', email: '${me}@exemple.fr', user_metadata: { lang: 'fr' } } };
  const query = (table) => {
    const q = { table, op: 'select', filters: [], me: '${me}' }, b = {
      select: (_c, o) => { q.count = !!o?.count; return b; },
      delete: () => { q.op = 'delete'; return b; },
      update: (rows) => { q.op = 'update'; q.rows = rows; return b; },
      upsert: (rows) => { q.op = 'upsert'; q.rows = rows; return b; },
      eq: (k, v) => { q.filters.push(['eq', k, v]); return b; }, gt: (k, v) => { q.filters.push(['gt', k, v]); return b; },
      in: (k, v) => { q.filters.push(['in', k, v]); return b; }, or: () => b, order: () => b,
      then: (ok, ko) => cloudCall(q).then(ok, ko),
    };
    return b;
  };
  const channel = { on: () => channel, subscribe: () => channel, state: 'joined' };
  export const createClient = () => ({ from: query, channel: () => channel, removeChannel() {}, rpc: async () => ({ error: null }), auth: {
    getSession: async () => ({ data: { session } }), getUser: async () => ({ data: session }), updateUser: async () => ({}),
    onAuthStateChange(cb) { window.authChange = cb; },
    signOut: async () => { window.authChange('SIGNED_OUT', null); return {}; },
  } });`;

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
  async open({ workouts = [workout()], edit = true, cloud = null, as = 'moi' } = {}) {
    if (cloud) await this.page.exposeFunction('cloudCall', (q) => cloud.call(q));
    await this.page.route(/^https:/, (r) => (r.request().url().includes('supabase-js')
      ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: cloud ? cloudSupabase(as) : FAKE_SUPABASE })
      : r.abort()));
    // pas de vrai plein écran : le navigateur de test l'accorde ou non selon les fois, et n'en sort pas avec Échap comme un vrai
    await this.page.addInitScript(() => { Element.prototype.requestFullscreen = async () => {}; });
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

  // un deuxième appareil, avec son propre stockage
  async another() {
    const context = await this.page.context().browser().newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
    return new App(await context.newPage(), 'mouse', this.url);
  }
  sync() { return this.get(() => syncFully()); }

  wait(ms) { return this.page.waitForTimeout(ms); }
  key(k) { return this.page.keyboard.press(k); }
  type(s) { return this.page.keyboard.type(s); }
  count(sel) { return this.page.locator(sel).count(); }
  text(sel) { return this.page.locator(sel).first().textContent(); }
  get(fn, arg) { return this.page.evaluate(fn, arg); }
  focus() { return this.get(() => document.activeElement.matches('div[role=button]') ? '' : document.activeElement.id || document.activeElement.name || document.activeElement.className || ''); }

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

module.exports = { App, Cloud, workout, ex, pause };
