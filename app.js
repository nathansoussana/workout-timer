'use strict';

/* =========================================================
   Utilitaires
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const PREP = 10;            // secondes de préparation avant le 1er exercice
// limites des réglages : effort de 5 s à 60 min (vélo, course…), repos de 0 (exercices enchaînés) à 10 min
const LIMITS = { work: [5, 3600], rest: [0, 600] };
const KEY = 'chrono.workouts.v1';

/* ---------- Animations ----------
   Avec « Réduire les animations » (réglage de l'appareil), tout est immédiat : ici, et dans style.css. */
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const play = (el, frames, duration, easing) => el.animate(frames, { duration: calmMotion() ? 0 : duration, easing });
// Listes de cartes : on note la place de chaque rangée avant de redessiner, puis chacune glisse de l'ancienne à la nouvelle
const rowTops = (list) => new Map([...(list?.children || [])].map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
function slideRows(list, before) {
  if (!list || !before.size) return;
  for (const li of list.children) {
    const old = before.get(li.dataset.id);
    if (old === undefined) { play(li, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], 220, 'ease-out'); continue; }
    const delta = old - li.getBoundingClientRect().top;
    if (delta) play(li, [{ transform: `translateY(${delta}px)` }, { transform: 'none' }], 240, 'cubic-bezier(.2,.8,.2,1)');
  }
}
// petite sortie d'une rangée, avant de redessiner la liste sans elle
function leaveRow(li, done) {
  li.inert = true;
  if (li.matches('.far')) { // balayée loin : elle continue sur sa lancée, et la corbeille s'efface avec elle
    setSwipe(li, -li.offsetWidth - 24, '.24s cubic-bezier(.3,.6,.3,1)', true);
    play(li, [{ opacity: 1 }, { opacity: 1, offset: .35 }, { opacity: 0 }], 240, 'ease-out').onfinish = () => { li.style.opacity = '0'; done(); };
    return;
  }
  play(li, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-24px)' }], 160, 'ease-in')
    .onfinish = () => { li.style.opacity = '0'; done(); };
}
// plusieurs à la fois : done une seule fois, quand toutes sont sorties
function leaveRows(rows, done) {
  let left = rows.length;
  for (const row of rows) leaveRow(row, () => { if (!--left) done(); });
}
// ferme un panneau ou le chrono en douceur ; pendant ce temps, il ne réagit plus à rien
function fadeAway(el, ms) {
  if (calmMotion()) { el.remove(); return; }
  el.inert = true;
  const sheet = el.querySelector('.sheet.enter');
  if (sheet) {
    // fermé pendant qu'il monte encore : il redescend de là où il est
    const { transform } = getComputedStyle(sheet);
    sheet.classList.remove('enter');
    if (transform !== 'none') sheet.style.transform = transform;
  }
  el.classList.add('closing');
  setTimeout(() => el.remove(), ms);
}
const SHEET_OUT_MS = 240, PLAYER_OUT_MS = 180; // comme dans style.css

// Barre de progression en traits SVG, et non en couleurs de fond : les extensions qui assombrissent les pages
// (Noir, Dark Reader…) foncent les fonds clairs, et la barre devenait invisible ; elles gardent les traits visibles.
const barSVG = (cls, pct, attrs = '') => `<svg class="${cls}" aria-hidden="true"><line class="bar-track" x1="0" x2="100%" y1="50%" y2="50%"/><line class="bar-fill" ${attrs} x1="0" x2="${pct.toFixed(1)}%" y1="50%" y2="50%"/></svg>`;
const svg = (inner, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const ICON = {
  // − et + dessinés : les caractères de la police tombent un peu bas
  stepMinus: svg('<path d="M6 12h12"/>', 'pm'),
  stepPlus: svg('<path d="M12 6v12M6 12h12"/>', 'pm'),
  // triangle centré optiquement (centre de gravité légèrement à droite du centre géométrique)
  play: svg('<path d="M7 5.6v12.8a1.2 1.2 0 0 0 1.84 1.02l10.3-6.4a1.2 1.2 0 0 0 0-2.04l-10.3-6.4A1.2 1.2 0 0 0 7 5.6z"/>', 'fill'),
  pause: svg('<rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/>', 'fill'),
  next: svg('<path d="M5 5.5v13l9.5-6.5z"/><rect x="16.5" y="5" width="2.6" height="14" rx="1"/>', 'fill'),
  prev: svg('<path d="M19 5.5v13L9.5 12z"/><rect x="4.9" y="5" width="2.6" height="14" rx="1"/>', 'fill'),
  up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4.2 6h.01M4.2 12h.01M4.2 18h.01"/>'),
  forward: svg('<path d="M9 5l7 7-7 7"/>'),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7.5V12l3 2"/>'),
  contrast: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>'),
  timer: svg('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4M9.5 3h5"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c4.7 5.3 4.7 12.7 0 18M12 3c-4.7 5.3-4.7 12.7 0 18"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  copy: svg('<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 5.5A2 2 0 0 0 13.5 3.5h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>'),
  undo: svg('<path d="M8.5 5L4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3"/>'),
  restart: svg('<path d="M5 5v5h5M5.6 10A7.5 7.5 0 1 1 4.6 14"/>'),
  redo: svg('<path d="M15.5 5L20 9.5 15.5 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3"/>'),
  more: svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.6"/>'),
  select: svg('<path d="M3.5 7l1.8 1.8L9 5M3.5 17l1.8 1.8L9 15M13 7h7.5M13 17h7.5"/>'),
  grip: svg('<path d="M5 8h14M5 12h14M5 16h14"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
};

// Durées. Le nombre et son unité ne se séparent jamais en fin de ligne : espace insécable
// à partir d'une heure, sans les secondes : « 1 h 18 min »
function fmtHours(m) { return `${Math.floor(m / 60)}\u00a0h` + (m % 60 ? `\u00a0${m % 60}\u00a0min` : ''); }
function fmtDur(s) {
  s = Math.round(s);
  if (s < 60) return s + '\u00a0s';
  if (s >= 3600) return fmtHours(Math.round(s / 60));
  const m = Math.floor(s / 60), r = s % 60;
  return m + '\u00a0min' + (r ? ' ' + r + '\u00a0s' : '');
}
// réglages de l'éditeur : « 40 s », « 2 min », sinon « 1:15 » (plus court que « 1 min 15 s », tient sur une ligne)
const fmtSet = (s) => (s < 60 ? s + '\u00a0s' : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s / 60 + '\u00a0min');
const exCount = (n) => t('exercises', { n });
/* La liste « exercises » d'un entraînement contient des exercices { id, name }
   et des pauses { id, type: 'pause', dur } placées librement par l'utilisateur. */
const isPause = (x) => x?.type === 'pause';
// une durée écrite : « 90 » (secondes), « 1:30 », « 1m30 », « 2 min »… ; « 1,30 » et « 1.30 » aussi, le clavier du téléphone n'a pas de « : »
function parseDur(text) {
  const s = text.trim().toLowerCase();
  let m = s.match(/^(\d+)\s*(?:s|sec|")?$/);
  if (m) return +m[1];
  m = s.match(/^(\d+)\s*(?:m|mn|min|')$/);
  if (m) return m[1] * 60;
  m = s.match(/^(\d)\s*h$/);
  if (m) return m[1] * 3600;
  m = s.match(/^(\d*)\s*(?::|'|min|mn|m|[.,\s])\s*(\d{1,2})\s*(?:s|sec|")?$/);
  return m ? m[1] * 60 + +m[2] : null;
}
// − et + : par pas de 5 s jusqu'à 2 min, de 15 s jusqu'à 10 min, puis de 1 min ; en redescendant, les mêmes valeurs.
// Ils vont à la valeur ronde d'avant ou d'après : de 37, à 35 ou 40
function stepTo(v, dir, lo, hi) {
  const near = v + dir * .5; // du côté où l'on va : à 2 min tout juste, + avance de 15 s et − recule de 5 s
  const by = near < 120 ? 5 : near < 600 ? 15 : 60;
  return Math.min(hi, Math.max(lo, (dir > 0 ? Math.floor(v / by) + 1 : Math.ceil(v / by) - 1) * by));
}
const PAUSE_DEFAULT = 60, PAUSE_MIN = 5, PAUSE_MAX = 600;
const exercisesOf = (w) => w.exercises.filter((x) => !isPause(x));
// Tours : le circuit est enchaîné w.rounds fois
// durée d'effort d'un exercice : la sienne si elle a été réglée (dur), sinon celle de l'entraînement
const workOf = (w, x) => x.dur ?? w.work;

const ROUNDS_MAX = 20;
const roundsOf = (w) => Math.max(1, w.rounds || 1);
// pause entre deux tours : de 0 (les tours s'enchaînent) à 10 min
const ROUND_REST = { def: 60, min: 0, max: 600 };
const roundRestOf = (w) => w.roundRest ?? ROUND_REST.def;
// Avant ce réglage, la pause placée en fin de liste servait de pause entre les tours (et sans elle, le repos
// habituel). Une seule fois par entraînement (roundRest encore vide), on reporte cela dans le réglage, pour
// que la séance reste la même ; la pause de fin de liste est retirée. Renvoie true si l'entraînement a changé.
// Au chargement, la conversion reste locale : elle n'est renvoyée en ligne qu'à partir de la version en ligne
// (fromRowMigrated), pour ne jamais écraser des modifications faites entre-temps sur un autre appareil.
function migrateRoundRest(w) {
  if (w.roundRest != null) return false;
  const items = w.exercises || [];
  let last = items.length - 1;
  while (last >= 0 && isPause(items[last])) last--;
  const tail = items.slice(last + 1);
  if (roundsOf(w) > 1 && last >= 0) {
    const was = tail.length ? tail.reduce((s, x) => s + x.dur, 0) : w.rest;
    w.roundRest = Math.min(ROUND_REST.max, Math.max(ROUND_REST.min, was));
    w.exercises = items.slice(0, last + 1);
  } else {
    w.roundRest = ROUND_REST.def;
  }
  return true;
}
// « 6 exercices », ou « 6 exercices × 3 » quand il y a plusieurs tours
const exMeta = (w) => exCount(exercisesOf(w).length) + (roundsOf(w) > 1 ? ` × ${roundsOf(w)}` : '');

// Enchaînement réel de la séance (sans la préparation) :
// entre deux exercices, le repos normal, ou les pauses placées à cet endroit (qui le remplacent et s'additionnent).
// Une pause avant le premier exercice n'a pas d'effet ; une pause après le dernier non plus,
// sauf s'il y a plusieurs tours : c'est alors la pause entre deux tours (sinon, le repos habituel).
function plan(w) {
  // un tour
  const one = [];
  let pause = 0, started = false;
  for (const it of w.exercises) {
    if (isPause(it)) { if (started) pause += it.dur; continue; }
    if (started && (pause || w.rest)) one.push({ type: 'rest', dur: pause || w.rest, pause: pause > 0 }); // repos à 0 : on enchaîne
    one.push({ type: 'work', dur: workOf(w, it), item: it });
    started = true;
    pause = 0;
  }
  // une pause après le dernier exercice ne sert à rien : la pause entre les tours a son propre réglage
  // rang de chaque exercice dans son tour
  let rank = 0;
  for (const x of one) if (x.type === 'work') x.rank = ++rank;
  // les tours ; chaque phase sait à quel tour elle appartient
  const segs = [];
  for (let r = 1; r <= roundsOf(w) && one.length; r++) {
    // la pause entre deux tours clôt le tour qui se termine : le suivant commence avec son premier exercice
    if (r > 1 && roundRestOf(w)) segs.push({ type: 'rest', dur: roundRestOf(w), pause: true, roundBreak: true, round: r - 1 });
    for (const x of one) segs.push({ ...x, round: r });
  }
  return segs;
}
const totalSeconds = (w) => plan(w).reduce((sum, seg) => sum + seg.dur, 0);

/* Séance interrompue : on mémorise sur cet appareil où l'on en était, pour la reprendre.
   La position est oubliée à la fin de la séance, avec « Recommencer », quand une autre séance commence, si l'entraînement est modifié, ou au changement de journée (à 4 h du matin, heure de l'appareil). */
const KEY_PROGRESS = 'chrono.progress.v1';
// début de la « journée » d'un instant : 4 h du matin, la veille si on est entre minuit et 4 h
// (une séance du soir reste reprenable après minuit)
const DAY_START_HOUR = 4;
const dayOf = (ts) => { const d = new Date(ts - DAY_START_HOUR * 3600 * 1000); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const loadProgress = () => { try { return JSON.parse(localStorage.getItem(KEY_PROGRESS)) || {}; } catch { return {}; } };
const saveProgressMap = (m) => localStorage.setItem(KEY_PROGRESS, JSON.stringify(m));
// empreinte de ce qui détermine l'enchaînement : si elle change, la position ne correspond plus à rien
// (le nombre de tours ne s'y ajoute qu'à partir de 2, pour qu'une séance en cours avant leur arrivée reste reprenable)
const planSig = (w) => JSON.stringify([w.work, w.rest, w.exercises.map((x) => (isPause(x) ? 'p' + x.dur : x.dur ? `${x.id}:${x.dur}` : x.id)),
  ...(roundsOf(w) > 1 ? [roundsOf(w), roundRestOf(w)] : [])]);
/* La position est aussi partagée entre les appareils du compte (colonne « progress ») : on peut commencer
   une séance sur le téléphone et la reprendre sur l'ordinateur, et inversement.
   Chaque position porte l'appareil qui l'a écrite (dev) et si la séance y tourne (run). Un appareil qui lance
   ou reprend une séance la « prend » (claim) : sa position remplace celle en ligne quoi qu'il arrive. Ensuite,
   il ne met à jour la position en ligne que tant qu'elle est encore la sienne : un appareil qui a été relayé
   ne peut plus écraser la séance reprise ailleurs. Une séance terminée ou recommencée laisse une position
   « effacée » (cleared), pour l'effacer aussi sur les autres appareils.
   Une position pas encore envoyée est marquée pending. */
const KEY_DEVICE = 'chrono.device.v1';
const KEY_SIDE = 'chrono.side.v1'; // l'aperçu à droite du chrono (grand écran) : ouvert ou non, la dernière fois
const DEVICE = localStorage.getItem(KEY_DEVICE) || (() => {
  const id = Math.random().toString(36).slice(2, 10);
  localStorage.setItem(KEY_DEVICE, id);
  return id;
})();
const stillValid = (w, pr) => !!pr && !pr.cleared && pr.sig === planSig(w) && dayOf(pr.at) === dayOf(Date.now());
function getProgress(w) {
  const m = loadProgress(), pr = m[w.id];
  if (!pr || pr.cleared) return null;
  if (!stillValid(w, pr)) { delete m[w.id]; saveProgressMap(m); return null; }
  // une seule séance en cours : s'il en reste plusieurs (appareils pas encore synchronisés), la plus récente compte
  if (workouts.some((x) => x.id !== w.id && m[x.id]?.at > pr.at && stillValid(x, m[x.id]))) return null;
  return pr;
}
// Une séance qui commence pour de bon efface celles qui étaient en cours, ici et sur les autres appareils
// (run : si l'une d'elles tourne ailleurs, elle s'y met en pause)
function dropOtherSessions(id) {
  for (const [other, e] of Object.entries(loadProgress())) {
    if (other !== id && !e.cleared) clearProgress({ id: other }, { claim: true, run: true, other: true });
  }
}
// enregistre une position sur cet appareil ; une prise de séance pas encore envoyée le reste
function setProgress(id, entry, { claim = false } = {}) {
  const m = loadProgress();
  const prev = m[id];
  m[id] = { ...entry, at: Date.now(), dev: DEVICE, pending: true, claim: claim || !!(prev?.pending && prev.claim) };
  saveProgressMap(m);
}
// other : effacée parce qu'un autre entraînement a commencé (l'appareil mis en pause le dira ainsi)
function clearProgress(w, { claim = false, run = false, other = false } = {}) {
  setProgress(w.id, { cleared: true, run, ...(other && { other }) }, { claim });
  pushProgress(w.id, true);
}

// Envoi de la position en ligne. Pendant la séance, au plus toutes les 15 s ; tout de suite à la pause,
// en fermant, en passant en arrière-plan. Renvoie la position envoyée, ou null.
const progressPushedAt = {};
async function pushProgress(id, now = false) {
  if (!sb || !user || !workouts.find((w) => w.id === id)?.synced) return null;
  if (!now && Date.now() - (progressPushedAt[id] || 0) < 15000) return null;
  const e = loadProgress()[id];
  if (!e?.pending) return null;
  progressPushedAt[id] = Date.now();
  const { pending, claim, ...body } = e;
  let q = sb.from('workouts').update({ progress: body }).eq('id', id);
  // sans prise de séance : seulement si la position en ligne est encore celle de cet appareil (ou vide)
  if (!claim) q = q.or(`progress.is.null,progress->>dev.eq.${DEVICE}`);
  const { data, error } = await q.select('id');
  if (error) { console.warn('Progress sync failed', error); return null; }
  const m = loadProgress();
  if (m[id]?.at === e.at) { m[id] = body; saveProgressMap(m); } // pas de nouvelle position entre-temps
  if (!data.length) { scheduleSync(0); return null; } // la séance a été reprise ailleurs
  return body;
}

// Position venue d'un autre appareil
function applyRemoteProgress(id, rp) {
  if (!rp) return;
  const m = loadProgress();
  // cette séance est ouverte ici, mais un autre appareil l'a prise depuis : pause ici, sa position l'emporte
  const takenOver = P && P.w.id === id && P.claimed && !P.done && !P.handedOff && rp.dev !== DEVICE && rp.run;
  if (m[id]?.pending && !takenOver) return; // la nôtre n'est pas encore envoyée : elle passera d'abord
  if (JSON.stringify(m[id]) !== JSON.stringify(rp)) { m[id] = rp; saveProgressMap(m); }
  if (takenOver) handOff(rp.other);
}
// part de la séance déjà faite (préparation comprise), entre 0 et 1
function progressRatio(w, pr) {
  const segs = buildSegments(w);
  const total = segs.reduce((sum, x) => sum + x.dur, 0);
  const done = segs.slice(0, pr.idx).reduce((sum, x) => sum + x.dur, 0) + pr.el;
  return Math.min(1, done / total);
}

/* =========================================================
   Stockage (localStorage)
   ========================================================= */
function loadWorkouts() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function saveWorkouts() { localStorage.setItem(KEY, JSON.stringify(workouts)); }

let workouts = loadWorkouts() || [];
// Les entraînements créés avant la synchronisation n'ont pas de dates : on leur en donne, dans l'ordre actuel.
workouts.forEach((w, i) => {
  if (!w.createdAt) w.createdAt = Date.now() - i * 1000;
  if (!w.updatedAt) w.updatedAt = w.createdAt;
  // ordre de l'accueil (croissant) ; par défaut, du plus récent au plus ancien
  if (w.position == null) w.position = -w.createdAt;
  if (!w.rounds) w.rounds = 1;
  migrateRoundRest(w);
});
workouts.sort((a, b) => a.position - b.position);
// position d'un nouvel entraînement : tout en haut de la liste
const topPosition = () => Math.min(0, ...workouts.map((w) => w.position ?? 0)) - 1000;

const app = $('#app');
let draft = null;

/* =========================================================
   Navigation (hash)
   ========================================================= */
const onHome = () => !/^#\/(edit\/|sessions$)/.test(location.hash);
let here = null;   // page à l'écran
let homeY = 0;     // où l'on en était dans la liste de l'accueil, retrouvé en y revenant
let byApp = false; // changement de page venu de l'app, et non du retour du téléphone, qui a sa propre animation
// L'historique ouvert depuis un entraînement y ramène (flèche, Échap), là où l'on en était ; sinon, à l'accueil
let cameFrom = null, editY = 0; // cameFrom : l'adresse de cet entraînement
function leaveSessions() {
  if (!cameFrom) { goTo('#/'); return; }
  goTo(cameFrom);
  slide = { dir: -1 };
}
function goTo(hash) {
  if (location.hash === hash) return;
  if (here === 'home') homeY = window.scrollY;
  if (hash === '#/sessions') editY = window.scrollY;
  byApp = true;
  location.hash = hash;
}
// La position dans la page est gérée ici : sinon, fermer un menu ou le mode Modifier ferait sauter la page là où elle était à l'ouverture.
// À redire à chaque page : Safari l'oublie quand l'adresse change
const keepScroll = () => { history.scrollRestoration = 'manual'; };
function route() {
  keepScroll();
  const before = here, y = window.scrollY, animate = byApp, how = slide;
  here = onHome() ? 'home' : location.hash;
  byApp = false;
  slide = null;
  closePop();
  endSelect();
  writing?.finish(true);
  addTyped();
  here = onHome() ? 'home' : location.hash; // enregistré en partant, un nouvel entraînement s'est cru encore à l'écran
  dropIfEmpty(draft);
  const returning = before === '#/sessions' && here === cameFrom;
  if (here !== before) {
    const saved = !!draft && workouts.includes(draft); // un nouvel entraînement a pu prendre son adresse, un entraînement vide disparaître
    cameFrom = here !== '#/sessions' || !before?.startsWith('#/edit/') ? null : saved ? '#/edit/' + draft.id : before === '#/edit/new' ? before : null;
  }
  trip = null;
  clearTimeout(heading?.timer);
  slidePage.from = $('.acct-btn')?.getBoundingClientRect().left;
  const m = location.hash.match(/^#\/edit\/(.+)$/);
  if (m) keepStepFocus(() => renderEdit(decodeURIComponent(m[1])));
  else if (location.hash === '#/sessions') keepStepFocus(() => renderSessions());
  else renderHome();
  window.scrollTo(0, before === here ? y : here === 'home' ? homeY : returning ? editY : 0);
  // un nouvel entraînement : on écrit aussitôt son nom. Pas au doigt, où le clavier cacherait la moitié de la page
  if (here === '#/edit/new' && before !== here && matchMedia('(hover: hover) and (pointer: fine)').matches) $('#w-name').focus({ preventScroll: true });
  if (heading?.page === pageNow()) heading.timer = setTimeout(arrived, calmMotion() ? 0 : ARRIVE_WAIT); // venu ici pour annuler ou rétablir
  else heading = null;
  if (animate && before && before !== here) slidePage(how?.dir ?? (here === 'home' ? -1 : 1), how?.ms);
}
// D'un entraînement à sa copie, et retour : les deux se ressemblent, la page glisse donc un peu plus longuement
let slide = null; // { dir, ms }
function goCopy(w, dir = 1) {
  if (location.hash === '#/edit/' + w.id) return;
  goTo('#/edit/' + w.id);
  slide = { dir, ms: 360 };
}
// la page arrive de la droite quand on avance, l'accueil de la gauche quand on y revient ; ce qui est fixé en bas apparaît sur place
// les éléments d'une page, sortis de leurs colonnes (entraînement et historique, voir .cols dans style.css)
const pageParts = () => [...$('.screen').children].flatMap((el) => (el.matches('.cols') ? [...el.children].flatMap((col) => [...col.children]) : [el]));
function slidePage(dir, ms = 220) {
  const fixed = [...app.children].filter((el) => !el.matches('.screen')), page = pageParts().filter((el) => !el.matches('.nav'));
  for (const el of [...fixed, $('.nav [data-back]')]) if (el) play(el, [{ opacity: 0 }, {}], ms, 'cubic-bezier(.2,.8,.2,1)'); // la barre du haut ne bouge pas
  // le profil fait place à la flèche de retour, ou reprend la sienne
  const user = $('.acct-btn'), by = slidePage.from - user.getBoundingClientRect().left;
  if (by) play(user, [{ transform: `translateX(${by}px)` }, { transform: 'none' }], ms, 'cubic-bezier(.2,.8,.2,1)');
  for (const el of page) play(el, [{ opacity: 0, transform: `translateX(${dir * 28}px)` }, {}], ms, 'cubic-bezier(.2,.8,.2,1)');
}
window.addEventListener('hashchange', route);

/* =========================================================
   Barre du haut, commune à toutes les pages sauf le chrono : à gauche la flèche de retour puis le profil, à droite l'édition : annuler, rétablir et ⋯
   ========================================================= */
// le titre est sous la barre et défile avec la page, comme le nom d'un entraînement
const titleHTML = (key) => `<h1 class="page-title">${t(key)}</h1>`;
const navHTML = (left, more = '') => `<header class="bar nav"><div class="nav-l">${left}
        <button class="icon-btn acct-btn ${user ? 'on' : ''} ${sessionLost() ? 'lost' : ''} ${syncState === 'error' ? 'err' : ''}" data-account aria-label="${t('menu')}">${ICON.user}</button></div>
        <div class="steps"><button data-undo aria-label="${t('undo')}" ${steps.past.length ? '' : 'disabled'}>${ICON.undo}</button><button data-redo aria-label="${t('redo')}" ${steps.next.length ? '' : 'disabled'}>${ICON.redo}</button></div>${more}</header>`;
const backHTML = () => `<button class="icon-btn" data-back aria-label="${t('back')}">${ICON.back}</button>`;
function navClick(tgt) {
  if (tgt.closest('[data-undo]')) travel(-1);
  else if (tgt.closest('[data-redo]')) travel(1);
  else if (tgt.closest('[data-account]')) openMenu();
  else return false;
  return true;
}

/* ---------- Annuler, rétablir ----------
   Tout ce que l'on a modifié dans l'app, dans l'ordre, une modification à la fois : chaque étape sait se défaire et se refaire, sur sa page
   (step.page), où l'on va d'abord. Ouvrir une page sans rien y changer ne compte pas. leaves : l'étape change elle-même de page.
   fits : faux si un autre appareil a changé cela depuis. */
let steps = { past: [], next: [] };
let heading = null; // en route vers la page d'une étape : { step, dir, page, timer }
const ARRIVE_WAIT = 320; // le temps de voir la page telle qu'elle est, avant que cela change
const pageNow = () => (onHome() ? 'home' : location.hash);
const emptied = new Map(); // entraînements partis parce que vides : annuler ou rétablir peut les remplir de nouveau
const STEPS_MAX = 100;
let stepGroup = null; // plusieurs étapes qui n'en font qu'une
function addStep(step, page = pageNow()) {
  if (stepGroup) { stepGroup.push(step); return; }
  step.page = page;
  steps.past.push(step);
  if (steps.past.length > STEPS_MAX) steps.past.shift();
  steps.next = [];
  updateSteps();
}
function asOneStep(act) {
  const all = stepGroup = [];
  try { act(); } finally { stepGroup = null; }
  if (all.length) addStep(all.length === 1 ? all[0] : {
    fits: (dir, w) => { const x = all.at(dir < 0 ? -1 : 0); return !x.fits || x.fits(dir, w); },
    undo() { showTogether(() => [...all].reverse().forEach((x) => x.undo())); },
    redo() { showTogether(() => all.forEach((x) => x.redo())); },
  });
}
/* Annuler ou rétablir amène l'écran là où cela change, puis le montre : ce qui revient, a bougé ou a changé s'éclaire un instant ;
   ce qui s'en va ne part qu'une fois sous les yeux. */
let trip = null; // en chemin : ce qu'il reste à montrer en arrivant
let together = null; // plusieurs étapes en une : tout ce qu'elles changent, montré ensemble à la fin
function showTogether(act) {
  const all = together = [];
  try { act(); } finally { together = null; }
  showChanged([...new Set(all)]);
}
// what : des cartes (leur id) ou des éléments
function showChanged(what, then) {
  if (together && !then) { together.push(...what); return; }
  trip?.();
  const els = what.map((x) => (typeof x === 'string' ? cardOf(x) : x)).filter((el) => el?.isConnected);
  if (!els.length) return;
  const arrive = trip = () => { trip = null; if (then) then(els.filter((el) => el.isConnected)); else els.forEach(lightUp); };
  // sa place une fois posé, sans le mouvement en cours
  let top = 0;
  for (let el = els[0]; el; el = el.offsetParent) top += el.offsetTop;
  const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(els[0]), from = parseFloat(scrollMarginTop) || 84, to = innerHeight - (parseFloat(scrollMarginBottom) || 110);
  const high = els[0].offsetHeight, y = window.scrollY, most = document.documentElement.scrollHeight - innerHeight;
  const goal = Math.round(Math.max(0, Math.min(most, top + high / 2 - (from + to) / 2)));
  if ((top - y >= from - 1 && top + high - y <= to + 1) || Math.abs(goal - y) < 2) { arrive(); return; }
  window.scrollTo({ top: goal, behavior: calmMotion() ? 'instant' : 'smooth' });
  const start = performance.now();
  let last = -1, still = 0;
  (function wait() {
    if (trip !== arrive) return;
    still = window.scrollY === last ? still + 1 : 0;
    last = window.scrollY;
    if (Math.abs(last - goal) < 2 || still > 8 || performance.now() - start > 1500) arrive(); // still : le doigt ou la molette a arrêté le défilement
    else requestAnimationFrame(wait);
  })();
}
function lightUp(el) {
  const tint = { backgroundColor: 'color-mix(in srgb, var(--rest) 32%, var(--bg))' };
  ($('.swipe-face', el) || el).animate([tint, { ...tint, offset: .35 }, {}], { duration: 1100, easing: 'ease-out' });
}
function dropSteps(page) { steps = { past: steps.past.filter((x) => x.page !== page), next: steps.next.filter((x) => x.page !== page) }; updateSteps(); }
function travel(dir) {
  if (heading?.timer) arrived(); // une flèche touchée de nouveau aussitôt : rien n'est perdu
  const [from, to] = dir < 0 ? [steps.past, steps.next] : [steps.next, steps.past];
  if (!from.length || heading || pressing || gestureActive || selecting) return;
  closeSwiped();
  const step = from.at(-1), page = step.leaves ? null : step.page;
  // sur le point de quitter la page : un exercice tapé mais pas encore ajouté l'est d'abord, c'est donc la dernière chose faite
  if (page !== pageNow() && addTyped()) { renderExList(); travel(dir); return; }
  if (page?.startsWith('#/edit/')) {
    const id = page.slice(7), w = workouts.find((x) => x.id === id) || emptied.get(id);
    // supprimé ou changé sur un autre appareil : ses étapes ne valent plus rien, on passe à la suivante
    if (!w || (step.fits && !step.fits(dir, w))) { dropSteps(page); travel(dir); return; }
    if (!workouts.includes(w)) restoreWorkouts([[w, workouts.filter((x) => x.position < w.position).length]]);
  }
  if (page && page !== pageNow()) {
    heading = { step, dir, page };
    goTo(page === 'home' ? '#/' : page);
    return; // la suite une fois la page affichée, voir route
  }
  from.pop();
  to.push(step);
  if (dir < 0) step.undo(); else step.redo();
  updateSteps();
}
// sur la page de l'étape : elle se fait, sauf si l'on a déjà changé autre chose
function arrived() {
  const { step, dir, page, timer } = heading;
  clearTimeout(timer);
  heading = null;
  if (page === pageNow() && (dir < 0 ? steps.past : steps.next).at(-1) === step) travel(dir);
}
function updateSteps() {
  for (const [sel, list] of [['[data-undo]', steps.past], ['[data-redo]', steps.next]]) for (const b of app.querySelectorAll(sel)) {
    if (b.disabled && list.length) play(b, [{ opacity: .3, transform: 'scale(.75)' }, {}], 260, 'cubic-bezier(.2,.8,.2,1)'); // elle s'allume
    const had = b === document.activeElement;
    b.disabled = !list.length;
    if (had && b.disabled) b.parentElement.querySelector('button:enabled')?.focus({ preventScroll: true }); // au clavier, arrivé au bout : l'autre flèche
  }
}
// La carte où l'on est au clavier (↑ ↓), entourée
const CARD_FOCUS = '.info, div.ex-name, .ex-dur, div.s-row';
const FRAMED = `${CARD_FOCUS}, [data-write], .add-pause, #launch, .s-row`; // entouré avec ↑ ↓ : Échap enlève d'abord ce cadre
function focusedCard() {
  const el = document.activeElement;
  return (!selecting || selecting.quick) && el?.matches?.(CARD_FOCUS) ? el.closest('.w-row, .ex-row, .s-item') : null;
}
// En fermant un panneau ou un menu, le focus revient là où l'on était au clavier. Ouvert à la souris ou au doigt, rien n'est entouré :
// après Échap, le navigateur montrerait sinon un cadre que l'on n'a pas demandé
const keyedOn = () => { const el = document.activeElement; return el !== document.body && el?.matches(':focus-visible') ? el : null; };
function focusCard(id) { $(CARD_FOCUS, cardOf(id) || document.createElement('i'))?.focus({ preventScroll: true }); }
// une liste redessinée laisse sur la même carte
function keepCard(draw) {
  const row = focusedCard(), dur = !!row && document.activeElement.matches('.ex-dur');
  draw();
  if (!row || row.contains(document.activeElement)) return;
  const now = cardOf(row.dataset.id);
  if (now) $(dur ? '.ex-dur' : CARD_FOCUS, now)?.focus({ preventScroll: true });
}
const pastedUnder = new Map(); // copie → la carte où l'on était en la collant
// Supprimer, annuler ou rétablir au clavier : on reste toujours sur une carte. Celle qui revient ; ou, si la nôtre est partie,
// celle où l'on était avant de la coller, sinon la suivante, sinon la précédente
function stayOnCard(act, scroll = true) { // scroll : faux si act amène déjà l'écran au bon endroit
  const row = focusedCard();
  if (!row) { act(); return; }
  const page = location.hash, { id } = row.dataset, ids = () => (onHome() ? workouts : page === '#/sessions' ? within(mySessions(), period(shown.unit, shown.at)) : draft?.exercises || []).map((x) => x.id);
  const was = ids(), i = was.indexOf(id);
  act();
  if (location.hash !== page) return;
  const now = ids(), back = now.find((x) => !was.includes(x));
  const to = back || (now.includes(id) ? null : [pastedUnder.get(id), ...was.slice(i + 1), ...was.slice(0, Math.max(0, i)).reverse()].find((x) => now.includes(x)));
  if (!to) return;
  focusCard(to);
  if (scroll) cardOf(to)?.scrollIntoView({ block: 'nearest', behavior: calmMotion() ? 'auto' : 'smooth' });
}
// une page redessinée garde le focus sur la même flèche
function keepStepFocus(draw) {
  const sel = ['[data-undo]', '[data-redo]'].find((x) => document.activeElement?.matches?.(x));
  draw();
  if (sel) ($(`${sel}:enabled`) || $('.steps button:enabled'))?.focus({ preventScroll: true });
}
// Ctrl (ou Cmd) + Z : annuler ; avec Maj, ou Ctrl + Y : rétablir. Dans un champ, le raccourci reste celui de la saisie,
// sauf dans le champ d'ajout vide, où l'on reste entre deux exercices
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(), redo = (k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey);
  if ((k !== 'z' && !redo) || !(e.ctrlKey || e.metaKey) || e.altKey || P || layers() || pop || gestureActive) return;
  if (e.target.matches?.('input, textarea') && !(e.target.id === 'add-input' && !e.target.value)) return;
  e.preventDefault();
  stayOnCard(() => travel(redo ? 1 : -1), false);
});

// En quittant l'éditeur, un entraînement vidé de tout contenu (ni nom ni exercice) n'a rien à faire sur l'accueil
function dropIfEmpty(w) {
  if (!w || w._new || !workouts.includes(w) || location.hash === '#/edit/' + w.id) return;
  if (w.name.trim() || w.exercises.length) return;
  emptied.set(w.id, w);
  dropWorkouts([w]);
}

/* =========================================================
   Accueil
   ========================================================= */
// Redessin demandé par une synchronisation : jamais sous le doigt ni quand une carte est ouverte (elle se refermerait,
// ou le déplacement serait perdu). Il attend alors la fin du geste.
let homeStale = false;
const onCard = () => pressing || gestureActive || !!swiped || !!pop || !!selecting;
function refreshHome() {
  if (P || !onHome()) return;
  if (onCard()) homeStale = true; else renderHome();
}
// appelé à la fin d'un geste (accueil ou éditeur) : laisse d'abord la carte finir son mouvement
function catchUp() { setTimeout(() => { if (homeStale) refreshHome(); if (sessionsStale) refreshSessions(); redrawEditor(); }, 400); }

function renderHome(o) { keepStepFocus(() => keepCard(() => drawHome(o))); }
function drawHome({ animate = false } = {}) {
  endSelect();
  homeStale = false;
  const before = animate ? rowTops($('.w-row')?.parentElement) : new Map();
  draft = null;
  swiped = null;
  const cards = workouts.map((w) => {
    const n = exercisesOf(w).length;
    const pr = n ? getProgress(w) : null;
    return `
      <div class="w-row" data-id="${w.id}">
      <button class="swipe-btn swipe-dup" data-duplicate-workout="${w.id}" tabindex="-1" aria-label="${t('duplicateWorkout')}">${ICON.copy}</button>
      <button class="swipe-btn swipe-del" data-delete-workout="${w.id}" tabindex="-1" aria-label="${t('deleteWorkout')}">${ICON.trash}</button>
      <div class="w-card swipe-face" data-id="${w.id}">
        ${pr ? barSVG('w-progress', progressRatio(w, pr) * 100) : ''}
        <div class="info" role="button" tabindex="0">
          <h2>${esc(w.name || t('untitled'))}</h2>
          <div class="meta">${exMeta(w)} · <b>${fmtDur(totalSeconds(w))}</b></div>
        </div>
        <button class="icon-btn hover-trash hover-dup" data-duplicate-workout="${w.id}" aria-label="${t('duplicateWorkout')}">${ICON.copy}</button>
        <button class="icon-btn hover-trash" data-delete-workout="${w.id}" aria-label="${t('deleteWorkout')}">${ICON.trash}</button>
        <button class="play-btn" data-play="${w.id}" aria-label="${t(pr ? 'resume' : 'start')}" ${n ? '' : 'disabled'}>${ICON.play}</button>
      </div>
      </div>`;
  }).join('');

  app.innerHTML = `
    <div class="screen wide home">
      ${navHTML('', workouts.length ? moreHTML() : '')}${titleHTML('workouts')}
      ${workouts.length ? `<div class="list">${cards}</div>` : `
        <div class="empty">
          ${ICON.timer}
          <p>${t('noWorkouts')}</p>
          <button class="btn primary" data-new>${ICON.plus} ${t('createWorkout')}</button>
          <button class="link-btn" data-example>${t('tryExample')}</button>
        </div>`}
    </div>
    ${workouts.length ? `<button class="fab" data-new aria-label="${t('newWorkout')}">${ICON.plus}</button>` : ''}`;

  slideRows($('.list'), before);
  // la dernière carte est partie, ou la première revient : pas de rangée à faire glisser, un simple fondu
  if (animate && (!workouts.length || !before.size)) play($('.empty, .list'), [{ opacity: 0 }, {}], 220, 'ease-out');
  if (workouts.length) enableRowGestures($('.list'), { onMove: moveWorkout, afterDrop: () => renderHome(), menu: (id) => cardMenu(id, homeActions), remove: (id) => homeActions.remove(new Set([id])) });

  app.onclick = (e) => {
    if (selectClick(e.target, e.shiftKey)) return;
    if (navClick(e.target)) return;
    const del = e.target.closest('[data-delete-workout]');
    if (del) { homeActions.remove(new Set([del.dataset.deleteWorkout])); return; }
    const dup = e.target.closest('[data-duplicate-workout]');
    if (dup) { homeActions.copy(new Set([dup.dataset.duplicateWorkout])); return; }
    // une carte balayée (boutons Dupliquer et Supprimer visibles) : toucher ailleurs la referme, sans rien ouvrir
    if (closeSwiped()) return;
    const play = e.target.closest('[data-play]');
    if (play) { launch(workouts.find((w) => w.id === play.dataset.play)); return; }
    const more = e.target.closest('[data-more]');
    if (more) { openPop([{ icon: 'select', label: t('editWorkouts'), run: editPage }], more); return; }
    if (e.target.closest('[data-example]')) { addExample(); return; }
    if (e.target.closest('[data-new]')) { goTo('#/edit/new'); return; }
    const card = e.target.closest('.w-card');
    if (card) goTo('#/edit/' + card.dataset.id);
  };
}

// Entraînement d'exemple, proposé quand la liste est vide : un circuit sans matériel, dont le dernier exercice
// a sa propre durée. C'est ensuite un entraînement comme les autres ; il s'ouvre pour montrer comment il est fait.
function addExample() {
  const names = STRINGS[lang].exampleExercises, now = Date.now();
  const w = {
    id: uid(), name: t('exampleName'), work: 30, rest: 15, rounds: 2, roundRest: ROUND_REST.def,
    exercises: names.map((name, i) => ({ id: uid(), name, ...(i === names.length - 1 ? { dur: 45 } : {}) })),
    position: topPosition(), createdAt: now, updatedAt: now, dirty: true,
  };
  workouts.unshift(w);
  saveWorkouts();
  scheduleSync();
  goTo('#/edit/' + w.id);
}

/* =========================================================
   Éditeur
   ========================================================= */
// Champ en cours de saisie au moment où le doigt (ou la souris) se pose : au clic, il a déjà pu perdre le curseur
let fieldAtDown = null, downTarget = null; // downTarget : là où il s'est posé
document.addEventListener('pointerdown', (e) => {
  const a = document.activeElement;
  fieldAtDown = a?.matches('input, textarea') ? a : null;
  downTarget = e.target;
}, true);

const isName = (field) => !!field?.matches('#w-name, .ex-name'); // nom de l'entraînement ou d'un exercice

/* Appui long sur − ou + : la valeur défile, de plus en plus vite, jusqu'au relâchement ou à la limite.
   Chaque pas est un clic simulé : il suit le même chemin qu'un toucher. */
const HOLD_WAIT = 400, HOLD_SLOW = 140, HOLD_FAST = 60, HOLD_STEPS = 8; // en ms ; accélère après HOLD_STEPS pas
const STEPPERS = '[data-step], [data-estep], [data-rounds], [data-rr]';
let holdTimer = 0, held = false; // held : des pas ont défilé, le clic du relâchement ne compte pas
function stopHold() {
  if (!holdTimer) return;
  clearTimeout(holdTimer);
  holdTimer = 0;
  pressing = false;
  setTimeout(() => { if (!holdTimer) held = false; }, 300);
  catchUp();
}
app.addEventListener('pointerdown', (e) => {
  stopHold();
  held = false;
  const btn = e.target.closest(STEPPERS);
  if (!btn || btn.disabled || isName(fieldAtDown) || e.button > 0 || !e.isPrimary) return;
  pressing = true; // pas de redessin par une synchronisation pendant l'appui
  let n = 0;
  const step = () => {
    if (!btn.isConnected || btn.disabled) { stopHold(); return; }
    held = true;
    btn.click();
    n++;
    // les tours vont peu loin : ils n'accélèrent pas
    holdTimer = setTimeout(step, n < HOLD_STEPS || btn.dataset.rounds ? HOLD_SLOW : HOLD_FAST);
  };
  holdTimer = setTimeout(step, HOLD_WAIT);
});
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, stopHold);
document.addEventListener('visibilitychange', stopHold);
app.addEventListener('pointerout', (e) => { if (holdTimer && e.target.closest(STEPPERS) && !e.target.closest(STEPPERS).contains(e.relatedTarget)) stopHold(); });
app.addEventListener('contextmenu', (e) => { if (e.target.closest(STEPPERS)) e.preventDefault(); });
app.addEventListener('click', (e) => {
  if (!held || !e.isTrusted) return;
  held = false;
  e.stopPropagation();
  e.preventDefault();
}, true);

// Le nom de l'entraînement passe à la ligne s'il est long : .name-box en garde une copie invisible, qui donne sa hauteur au champ
function showName() {
  const field = $('#w-name');
  if (field.value !== draft.name) field.value = draft.name; // sinon le curseur sauterait à la fin
  field.parentElement.dataset.name = draft.name;
  fitName();
}
// plus de 2 lignes à la taille normale : il s'écrit en plus petit
function fitName() {
  const field = $('#w-name'), box = field?.parentElement;
  if (!box) return;
  box.classList.remove('long');
  const { lineHeight, paddingBottom } = getComputedStyle(field);
  box.classList.toggle('long', box.offsetHeight - parseFloat(paddingBottom) > parseFloat(lineHeight) * 2.5);
}
window.addEventListener('resize', fitName); // téléphone tourné, fenêtre élargie

function renderEdit(id) {
  editorStale = false;
  endSelect();
  let w = workouts.find((x) => x.id === id);
  if (!w) {
    if (id !== 'new') { goTo('#/'); return; }
    w = (draft && draft._new) ? draft : { id: uid(), name: '', work: 40, rest: 20, rounds: 1, roundRest: ROUND_REST.def, exercises: [], _new: true };
  }
  if (draft !== w) { openDur = null; edited = { now: snapshot(w) }; }
  draft = w;

  app.innerHTML = `
    <div class="screen wide">
      ${navHTML(backHTML(), moreHTML(w._new))}

      <div class="cols"><div class="col col-l">
      <div class="name-box"><textarea class="name-input" id="w-name" rows="1" placeholder="${t('workoutName')}" maxlength="60" autocomplete="off" enterkeyhint="done"></textarea></div>

      <div class="rounds-row">
        ${stepperHTML('work', t('work'), w.work)}
        ${stepperHTML('rest', t('rest'), w.rest)}
        <div class="rc-line">
          <span class="rc-lbl">${t('rounds')}</span>
          <div class="rc-step">
            <button data-rounds="-1" aria-label="${t('decrease')}">${ICON.stepMinus}</button>
            <span id="val-rounds" data-write="rounds" role="button" tabindex="0"></span>
            <button data-rounds="1" aria-label="${t('increase')}">${ICON.stepPlus}</button>
          </div>
        </div>
        <div class="rr-wrap ${roundsOf(w) > 1 ? 'open' : ''}" id="rr-line" ${roundsOf(w) > 1 ? '' : 'inert'}>
          <div class="rr-inner">
            <div class="rc-line rr-line">
              <span class="rc-lbl">${t('roundRest')}</span>
              <div class="rc-step">
                <button data-rr="-1" aria-label="${t('decrease')}">${ICON.stepMinus}</button>
                <span id="val-rr" data-write="rr" role="button" tabindex="0"></span>
                <button data-rr="1" aria-label="${t('increase')}">${ICON.stepPlus}</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      </div><div class="col col-r">
      <div class="section-title"><h3>${t('exercisesTitle')}</h3></div>
      <ul class="ex-list" id="ex-list"></ul>
      <form class="add-row" id="add-form">
        <input id="add-input" placeholder="${t('addExercise')}" maxlength="60" autocomplete="off" enterkeyhint="done">
        <div class="suggest" id="suggest" role="group" aria-label="${t('suggestions')}" hidden></div>
        <button type="submit" aria-label="${t('add')}">${ICON.plus}</button>
      </form>
      <button class="add-pause" data-add-pause>${t('addPause')}</button>
      </div></div>
    </div>

    <div class="bottom-bar"><div class="inner">
      <div class="sum"><b id="sum-total"></b><small id="sum-detail"></small></div>
      <button class="btn go" id="launch"></button>
    </div></div>`;
  placeLaunch();

  renderExList();
  updateSummary();

  showName();
  $('#w-name').addEventListener('input', (e) => {
    const { value, selectionEnd } = e.target;
    draft.name = value.replace(/[\r\n]+/g, ' '); // un texte collé peut avoir des retours à la ligne, pas un nom
    showName();
    if (draft.name !== value) e.target.setSelectionRange(selectionEnd, selectionEnd);
    persist();
  });
  // certains claviers de téléphone n'annoncent pas la touche Entrée autrement
  $('#w-name').addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
    e.preventDefault();
    e.target.blur();
  });
  // comme le nom d'un exercice : Entrée termine la saisie, Échap l'annule
  let nameBefore = w.name;
  $('#w-name').addEventListener('focus', () => { nameBefore = draft.name; edited.key = ''; }); // une saisie du nom : une seule étape
  $('#w-name').addEventListener('keydown', (e) => {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    if (e.key === 'Enter') e.preventDefault(); // pas de retour à la ligne
    if (e.key === 'Escape' && draft.name !== nameBefore) { draft.name = nameBefore; showName(); persist(); }
    e.target.blur();
  });
  $('#add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!addTyped()) return;
    renderExList();
    $('#add-input').focus();
    keepAddVisible();
  });
  $('#add-input').addEventListener('input', () => { updateSummary(); updateSuggestions(); }); // un premier exercice tapé suffit pour démarrer
  $('#add-input').addEventListener('focus', updateSuggestions);
  $('#add-form').addEventListener('focusout', leaveSuggestions);
  $('#suggest').addEventListener('scroll', suggestEdges, { passive: true });
  // une souris n'a qu'une molette verticale : sur les noms, elle les fait défiler
  $('#suggest').addEventListener('wheel', (e) => {
    const box = e.currentTarget;
    if (e.deltaX || e.ctrlKey || e.shiftKey || box.scrollWidth <= box.clientWidth) return;
    e.preventDefault();
    box.scrollLeft += e.deltaY;
  }, { passive: false });
  $('#suggest').addEventListener('keydown', (e) => { // ← → : d'un nom à l'autre ; avant le premier, le champ
    const to = { ArrowLeft: 'previousElementSibling', ArrowRight: 'nextElementSibling' }[e.key];
    if (!to || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    (e.target[to] || (e.key === 'ArrowLeft' ? $('#add-input') : e.target)).focus({ preventScroll: true });
    document.activeElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  // ↑ ou ↓ : du champ au premier nom suggéré ; la même flèche continue plus loin, l'autre revient au champ
  let entered = 'ArrowUp'; // avec Tab : comme à l'écran, le champ est en dessous
  const plainArrow = (e) => (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !(e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey);
  $('#add-input').addEventListener('focus', () => { entered = 'ArrowUp'; });
  $('#add-input').addEventListener('keydown', (e) => {
    const first = $('[data-suggest]');
    if (!first || !plainArrow(e)) return;
    e.preventDefault();
    entered = e.key;
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  $('#suggest').addEventListener('keydown', (e) => { // Échap : revenir au champ, ce qui est tapé y reste
    if (e.key === 'Escape') e.stopPropagation();
    if (e.key === 'Escape' ? e.repeat : !plainArrow(e) || e.key === entered) return;
    e.preventDefault();
    $('#add-input').focus({ preventScroll: true });
  });
  // pendant la saisie : le champ reste visible au-dessus du clavier et de la barre du bas
  $('#add-input').addEventListener('focus', () => setTimeout(() => keepAddVisible(true), 50));
  // toucher « + » ou un nom suggéré ne doit pas fermer le clavier entre deux exercices
  for (const type of ['pointerdown', 'mousedown']) $('#add-form').addEventListener(type, (e) => { if (e.target.closest('button')) e.preventDefault(); });

  app.onclick = (e) => {
    const tgt = e.target;
    if (selectClick(tgt, e.shiftKey)) return;
    // une saisie ou une durée en cours : toucher ailleurs la termine, sans rien ouvrir. Un bouton agit quand même,
    // sauf quand on quitte un nom : ce premier toucher ne fait que terminer la saisie
    const field = downTarget === fieldAtDown ? null : fieldAtDown; // parti du champ : du texte sélectionné à la souris, on y reste
    const naming = isName(field);
    fieldAtDown = null;
    // depuis le champ d'ajout, « + » garde le clavier, pour enchaîner les exercices
    const leaving = !!field && !tgt.closest('input, textarea') && (naming || !tgt.closest('#add-form'));
    if (leaving) field.blur(); // l'iPhone ne quitte pas toujours le champ de lui-même
    if (tgt.closest('.dur-input')) return;
    writing?.finish(true); // l'iPhone laisse le champ actif quand on touche un bouton
    const closing = !!openDur && !tgt.closest('.ex-time');
    if (closing) closeDuration();
    if (leaving && naming && !tgt.closest('[data-undo]')) { e.preventDefault(); return; } // « annuler » reprend aussitôt le nom tapé
    if ((leaving || closing) && !tgt.closest('button, input, textarea, [data-write]')) return;
    if (field?.matches('.dur-input') && tgt.closest('[data-ex-dur]')) { closeDuration(); return; } // on écrivait une durée : toucher celle d'un exercice termine la saisie, sans afficher ses − et +
    if (tgt.closest('[data-back]')) { goTo('#/'); return; }
    if (navClick(tgt)) return;
    const pick = tgt.closest('[data-suggest]');
    if (pick) {
      $('#add-input').value = pick.dataset.suggest;
      addTyped();
      renderExList();
      $('#add-input').focus();
      keepAddVisible();
      return;
    }
    if (tgt.closest('#launch')) { if (addTyped()) renderExList(); if (!draft.name.trim()) { draft.name = defaultName(); persist(); } launch(draft); return; }
    const more = tgt.closest('[data-more]');
    if (more) {
      if (addTyped()) renderExList();
      openPop([
        ...(draft.exercises.length ? [{ icon: 'select', label: t('editExercises'), run: editPage }] : []),
        { icon: 'copy', label: t('duplicateWorkout'), run: () => duplicateWorkout(draft), split: true },
        { icon: 'trash', label: t('deleteWorkout'), run: () => deleteWorkout(draft), danger: true },
      ], more);
      return;
    }
    if (tgt.closest('[data-add-pause]')) {
      const byKey = e.detail === 0 && document.activeElement === tgt.closest('[data-add-pause]'); // Entrée : on revient écrire l'exercice suivant
      addTyped();
      const added = { id: uid(), type: 'pause', dur: PAUSE_DEFAULT };
      draft.exercises.push(added);
      openDur = byKey ? null : added.id; // une nouvelle pause s'ouvre prête à régler ; ensuite, sa carte se comporte comme les autres
      persist();
      renderExList();
      if (byKey) $('#add-input').focus({ preventScroll: true }); else keepAddVisible();
      return;
    }
    const estep = tgt.closest('[data-estep]');
    if (estep) {
      const ex = draft.exercises.find((x) => x.id === estep.closest('.ex-row').dataset.id);
      const { lo, hi } = durRange(ex);
      setExDur(ex, stepTo(workOf(draft, ex), +estep.dataset.estep, lo, hi));
      persist();
      return;
    }
    const durBtn = tgt.closest('[data-ex-dur]');
    if (durBtn) {
      const id = durBtn.closest('.ex-row').dataset.id;
      if (openDur === id) { writeDuration(durBtn); return; } // − et + sont là : la toucher permet de l'écrire
      openDur = id;
      updateDurations();
      return;
    }
    const write = tgt.closest('[data-write]');
    if (write) { writeDuration(write); return; }
    const rd = tgt.closest('[data-rounds]');
    if (rd) {
      draft.rounds = Math.min(ROUNDS_MAX, Math.max(1, roundsOf(draft) + +rd.dataset.rounds));
      persist(); // la ligne « Pause entre les tours » apparaît à partir de 2 tours
      return;
    }
    const rr = tgt.closest('[data-rr]');
    if (rr) {
      draft.roundRest = stepTo(roundRestOf(draft), +rr.dataset.rr, ROUND_REST.min, ROUND_REST.max);
      persist();
      return;
    }
    const step = tgt.closest('[data-step]');
    if (step) {
      const key = step.dataset.step, dir = +step.dataset.dir;
      const [lo, hi] = LIMITS[key];
      draft[key] = stepTo(draft[key], dir, lo, hi);
      $(`#val-${key}`).textContent = fmtSet(draft[key]);
      persist();
      return;
    }
    const del = tgt.closest('[data-del-ex]');
    if (del) { exActions.remove(new Set([del.closest('.ex-row').dataset.id])); return; }
    const dupEx = tgt.closest('[data-dup-ex]');
    if (dupEx) { exActions.copy(new Set([dupEx.closest('.ex-row').dataset.id])); return; }
    const nameEl = tgt.closest('div.ex-name');
    if (nameEl) editExerciseName(nameEl);
  };

  enableRowGestures($('#ex-list'), {
    ignore: 'button:not(.ex-dur), input', // la durée est au bord de la carte : on peut aussi la balayer ou la soulever de là
    onMove: moveExercise,
    afterDrop: () => renderExList(false),
    menu: (id) => cardMenu(id, exActions),
    remove: (id) => exActions.remove(new Set([id])),
  });
}

// « Démarrer » : une barre en bas de l'écran ou, sur grand écran, la suite des réglages, dans leur colonne.
// La barre change vraiment de place : Tab et ↑ ↓ suivent ainsi ce que l'on voit
const WIDE = matchMedia('(min-width: 1000px)'); // comme dans style.css
function placeLaunch() {
  const bar = $('#launch')?.closest('.bottom-bar');
  if (bar) (WIDE.matches ? $('.col-l') : app).append(bar);
}
WIDE.addEventListener('change', () => { if (selecting && !selecting.quick) endSelect(); placeLaunch(); });

// Exercice tapé dans le champ d'ajout, pas encore ajouté : il l'est aussi en démarrant, en ajoutant une pause,
// en dupliquant ou en quittant l'éditeur. Rien de ce qui est tapé n'est perdu.
function addTyped() {
  const inp = $('#add-input'), name = inp?.value.trim();
  if (!name || !draft) return false;
  inp.value = '';
  updateSuggestions();
  const here = location.hash;
  draft.exercises.push({ id: uid(), name });
  persist();
  if (location.hash !== here && !here.startsWith('#/edit/')) history.replaceState(history.state, '', here); // un nouvel entraînement prend son adresse : on est déjà parti ailleurs
  return true;
}

// Noms suggérés au-dessus du champ d'ajout, dès la première lettre : ceux des exercices déjà enregistrés, les plus utilisés d'abord,
// sans ceux déjà dans cet entraînement. Sur une seule ligne, qui défile. Une lettre reste une lettre (sans accent ni majuscule), le reste une espace : même longueur que le nom.
const plainOf = (s) => [...s.normalize('NFC')].map((c) => { const b = c.normalize('NFD')[0].toLowerCase(); return /[\p{L}\p{N}]/u.test(b) ? b[0] : ' '; }).join('');
const plainNames = new Map(); // déjà calculés : avec des milliers d'exercices, chaque lettre tapée reste instantanée
function plain(s) {
  let p = plainNames.get(s);
  if (p === undefined) { if (plainNames.size > 20000) plainNames.clear(); plainNames.set(s, p = plainOf(s)); }
  return p;
}
const SUGGEST_MAX = 20; // au-delà, une lettre de plus trouve mieux que faire défiler
function suggestedNames(typed) {
  const q = plain(typed.trim());
  if (!q.trim()) return [];
  const here = new Set(exercisesOf(draft).map((x) => plain(x.name))), found = new Map();
  for (const w of workouts) for (const { name } of exercisesOf(w)) {
    const key = plain(name), at = key.search(/\S/); // au début du nom, pas de chaque mot
    if (key === q || here.has(key) || !key.startsWith(q, at)) continue;
    if (found.has(key)) found.get(key).n++; else found.set(key, { name, at, len: q.length, n: 1 });
  }
  return [...found.values()].sort((a, b) => b.n - a.n).slice(0, SUGGEST_MAX);
}
function updateSuggestions() {
  const box = $('#suggest'), inp = $('#add-input');
  if (!box || !draft) return;
  const list = $('#add-form').contains(document.activeElement) ? suggestedNames(inp.value) : [], was = !box.hidden;
  const top = inp.getBoundingClientRect().top;
  box.innerHTML = list.map(({ name, at, len }) => {
    const c = [...name.normalize('NFC')];
    return `<button type="button" data-suggest="${esc(name)}"><span>${esc(c.slice(0, at).join(''))}<b>${esc(c.slice(at, at + len).join(''))}</b>${esc(c.slice(at + len).join(''))}</span></button>`;
  }).join('');
  box.hidden = !list.length;
  box.scrollLeft = 0;
  suggestEdges();
  if (was === !box.hidden) return;
  // le champ ne bouge pas sous les yeux : c'est la liste au-dessus qui fait de la place
  window.scrollBy({ top: inp.getBoundingClientRect().top - top, behavior: 'instant' });
  if (!was) play(box, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 180, 'ease-out');
}
// un bord s'estompe quand d'autres noms suivent de ce côté
function suggestEdges() {
  const box = $('#suggest');
  if (!box) return;
  box.style.setProperty('--l', box.scrollLeft > 1 ? '28px' : '0px');
  box.style.setProperty('--r', box.scrollLeft < box.scrollWidth - box.clientWidth - 1 ? '28px' : '0px');
}
window.addEventListener('resize', suggestEdges);
// champ quitté : les noms partent une fois le toucher fini, pour que rien ne bouge sous le doigt ou la souris
let pointerHeld = false;
for (const [type, held] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) window.addEventListener(type, () => { pointerHeld = held; }, { capture: true, passive: true });
function leaveSuggestions() {
  setTimeout(() => {
    if (pointerHeld) window.addEventListener('pointerup', leaveSuggestions, { once: true });
    else if (!$('#add-form')?.contains(document.activeElement)) updateSuggestions(); // Tab passe du champ aux noms sans les fermer
  }, 60);
}

// Retire ces entraînements, ici et dans le compte ; rend de quoi les remettre à leur place
function dropWorkouts(list) {
  const gone = workouts.map((w, idx) => [w, idx]).filter(([w]) => list.includes(w));
  gone.forEach(([w]) => markDeleted(w));
  workouts = workouts.filter((w) => !list.includes(w));
  saveWorkouts();
  scheduleSync();
  return gone;
}
// les cartes sortent, puis l'accueil est redessiné sans elles, seulement si on y est encore
function leaveHome(list) {
  leaveRows(list.map((w) => $(`.w-row[data-id="${w.id}"]`)).filter(Boolean), () => { if (!P && onHome()) renderHome({ animate: true }); });
}
// annulées ou rétablies : on va d'abord les voir
function leaveInSight(list) {
  if (P || !onHome()) return;
  const ids = list.map((w) => w.id);
  for (const id of ids) if (cardOf(id)) cardOf(id).inert = true;
  showChanged(ids, () => leaveHome(list));
}
const showWorkouts = (list) => { if (!P && onHome()) showChanged(list.map((w) => w.id)); };
const byIds = (list) => { const ids = new Set(list.map((w) => w.id)); return workouts.filter((w) => ids.has(w.id)); };
// supprime ces entraînements, et rend l'étape qui les remet
function removeStep(list) {
  let gone = dropWorkouts(list);
  return { undo() { restoreWorkouts(gone); showWorkouts(list); }, redo() { const l = byIds(list); gone = dropWorkouts(l); leaveInSight(l); } };
}
function copyStep(copies) {
  let gone = [];
  return { undo() { const l = byIds(copies); gone = dropWorkouts(l); leaveInSight(l); }, redo() { restoreWorkouts(gone); showWorkouts(copies); } };
}
function moveStep(id, from, to) {
  const put = (position) => {
    const w = workouts.find((x) => x.id === id);
    if (!w) return; // supprimé ailleurs entre-temps
    Object.assign(w, { position, updatedAt: Date.now(), dirty: true });
    workouts.sort((a, b) => a.position - b.position);
    saveWorkouts();
    scheduleSync();
    renderHome({ animate: true });
    showChanged([id]);
  };
  return { undo: () => put(from), redo: () => put(to) };
}
// ce que l'on fait depuis l'accueil, sur une carte ou sur plusieurs ; on y reste
const homeActions = {
  // au menu de la carte : démarrer, comme son bouton ▶ ; déjà en cours, reprendre ou recommencer aussitôt, sans le panneau. Rien si elle n'a aucun exercice
  play(id) {
    const w = workouts.find((x) => x.id === id), now = () => workouts.find((x) => x.id === id) || w; // une synchronisation a pu le remplacer, menu ouvert
    if (!w || !exercisesOf(w).length) return null;
    if (!started(w)) return [{ icon: 'play', label: t('start'), run: () => { if (focusedCard()) launchedFrom = id; launch(now()); } }];
    return [{ icon: 'play', label: t('resume'), run: () => startWorkout(now()) }, { icon: 'restart', label: t('restart'), run: () => { clearProgress(w); startWorkout(now()); } }];
  },
  remove(ids) {
    const list = workouts.filter((w) => ids.has(w.id));
    if (!list.length) return;
    addStep(removeStep(list));
    leaveHome(list);
  },
  copy(ids) {
    // les copies ensemble, dans le même ordre, sous le dernier entraînement choisi
    const chosen = workouts.filter((w) => ids.has(w.id)), copies = [];
    for (const w of chosen) copies.push(copyWorkout(w, copies.at(-1) || chosen.at(-1)));
    if (!copies.length) return;
    renderHome({ animate: true });
    addStep(copyStep(copies));
  },
  take: (ids) => structuredClone(workouts.filter((w) => ids.has(w.id))),
  // cut : coupés, ils reviennent eux-mêmes à leur nouvelle place ; collés une fois de plus, ce sont des copies
  paste(items, id, cut) {
    const copies = [], after = workouts.find((w) => w.id === id) || workouts.at(-1);
    for (const w of items) copies.push(copyWorkout(w, copies.at(-1) || after, cut && !workouts.some((x) => x.id === w.id)));
    renderHome({ animate: true });
    addStep(copyStep(copies));
    return copies.at(-1).id;
  },
  move: moveWorkout,
};
// Nom d'une copie : « Jambes » → « Jambes (1) », puis « Jambes (2) »… (copier « Jambes (1) » donne aussi « Jambes (2) »)
function copyName(name) {
  const split = (s) => { const m = s.trim().match(/^(.*\S)\s*\((\d{1,3})\)$/); return m ? [m[1], +m[2]] : [s.trim(), 0]; };
  const [base] = split(name || t('untitled'));
  const n = 1 + Math.max(0, ...workouts.map((w) => split(w.name)).filter(([b]) => b === base).map(([, k]) => k));
  const suffix = ` (${n})`;
  return base.slice(0, 60 - suffix.length).trimEnd() + suffix; // 60 : longueur maximale d'un nom
}
// Copie placée juste sous l'original
function copyWorkout(w, after = w, same = false) { // after : l'entraînement sous lequel la copie se place ; same : c'est lui-même, coupé puis collé
  const idx = workouts.indexOf(after), next = workouts[idx + 1], now = Date.now();
  if (same) saveDeletes(loadDeletes().filter((id) => id !== w.id)); // suppression pas encore envoyée : on l'oublie
  const copy = {
    ...(same ? { ...structuredClone(w), id: w.id, name: w.name } : { id: uid(), name: copyName(w.name) }), work: w.work, rest: w.rest, rounds: roundsOf(w), roundRest: roundRestOf(w),
    exercises: w.exercises.map((x) => ({ ...x, id: same ? x.id : uid() })),
    position: !after ? topPosition() : next ? (after.position + next.position) / 2 : after.position + 1000,
    createdAt: same && w.createdAt || now, updatedAt: now, dirty: true,
  };
  workouts.splice(idx + 1, 0, copy);
  saveWorkouts();
  scheduleSync();
  return copy;
}
// Depuis l'éditeur : on revient à l'accueil, où la flèche « annuler » remet l'entraînement
function deleteWorkout(w) {
  addStep(removeStep([w]), 'home');
  goTo('#/');
}
// Depuis l'éditeur, la copie s'ouvre ; l'annuler ramène à l'original
function duplicateWorkout(w) {
  if (!workouts.includes(w)) return;
  const copy = copyWorkout(w), step = copyStep([copy]), { undo, redo } = step;
  step.leaves = true;
  step.undo = () => { undo(); if (workouts.includes(w)) goCopy(w, -1); else goTo('#/'); };
  step.redo = () => { redo(); goCopy(copy); };
  addStep(step);
  goCopy(copy);
}

function restoreWorkouts(gone) {
  for (const [w, idx] of gone) {
    if (workouts.some((x) => x.id === w.id)) continue;
    saveDeletes(loadDeletes().filter((id) => id !== w.id)); // suppression pas encore envoyée : on l'oublie
    w.updatedAt = Date.now();
    w.dirty = true; // déjà supprimé en ligne : il sera renvoyé
    workouts.splice(Math.min(idx, workouts.length), 0, w);
  }
  saveWorkouts();
  scheduleSync();
  if (!P && onHome()) renderHome({ animate: true });
}

function stepperHTML(key, label, val) {
  return `
    <div class="rc-line">
      <span class="rc-lbl">${label}</span>
      <div class="rc-step">
        <button data-step="${key}" data-dir="-1" aria-label="${t('decrease')}">${ICON.stepMinus}</button>
        <span id="val-${key}" data-write="${key}" role="button" tabindex="0">${fmtSet(val)}</span>
        <button data-step="${key}" data-dir="1" aria-label="${t('increase')}">${ICON.stepPlus}</button>
      </div>
    </div>`;
}

function defaultName() {
  let i = workouts.length + (draft && draft._new ? 1 : 0);
  return t('workoutN', { n: Math.max(1, i) });
}

/* Une étape dans l'éditeur : l'entraînement avant et après. Le même réglage touché plusieurs fois de suite, ou un nom en cours
   de saisie, ne font qu'une étape. edited : { now (dernier état connu), key (le réglage en cours), at (quand) } */
let edited = { now: '' };
const STEP_MERGE = 1000;
const snapshot = (w) => JSON.stringify({ name: w.name, work: w.work, rest: w.rest, rounds: roundsOf(w), roundRest: roundRestOf(w), exercises: w.exercises });
// le compte peut rendre les mêmes données dans un autre ordre
const sortKeys = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const sameState = (a, b) => a === b || JSON.stringify(JSON.parse(a), sortKeys) === JSON.stringify(JSON.parse(b), sortKeys);
// le réglage changé entre deux états : « work », « dur:id »… ; vide si c'est autre chose (ajout, suppression, ordre)
function changedKey(a, b) {
  const keys = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (keys.length !== 1) return '';
  if (keys[0] !== 'exercises') return keys[0];
  if (a.exercises.length !== b.exercises.length) return '';
  const diff = a.exercises.filter((x, i) => JSON.stringify(x) !== JSON.stringify(b.exercises[i]));
  const twin = b.exercises.find((x) => x.id === diff[0]?.id);
  return diff.length === 1 && twin && twin.name === diff[0].name ? 'dur:' + twin.id : '';
}
function recordEdit() {
  const now = snapshot(draft), was = edited.now;
  if (now === was) return;
  const key = changedKey(JSON.parse(was), JSON.parse(now)), last = steps.past.at(-1);
  const same = key && key === edited.key && last === edited.step && (key === 'name' || Date.now() - edited.at < STEP_MERGE);
  if (same) {
    last.after = now;
    steps.next = [];
    if (last.before === now) { steps.past.pop(); edited = { now }; } // revenu au point de départ : rien à annuler
    else Object.assign(edited, { now, at: Date.now() });
    updateSteps();
    return;
  }
  const step = {
    before: was, after: now,
    fits(dir, w) { return sameState(snapshot(w), dir < 0 ? this.after : this.before); },
    undo() { applyEdit(this.after, this.before); },
    redo() { applyEdit(this.before, this.after); },
  };
  edited = { now, key, step, at: Date.now() };
  addStep(step, '#/edit/' + draft.id);
}
function applyEdit(from, to) {
  const a = JSON.parse(from), b = JSON.parse(to);
  Object.assign(draft, b);
  edited = { now: to };
  openDur = null;
  showName();
  for (const k of ['work', 'rest']) $(`#val-${k}`).textContent = fmtSet(draft[k]);
  persist();
  // des cartes s'en vont : on va d'abord les voir partir
  const w = draft, kept = new Set(b.exercises.map((x) => x.id)), lost = [...$('#ex-list').children].filter((li) => !kept.has(li.dataset.id));
  if (lost.length) {
    for (const li of lost) li.inert = true;
    showChanged(lost, (rows) => leaveRows(rows, () => { if (draft === w && $('#ex-list')) renderExList(); }));
    return;
  }
  renderExList();
  showChange(a, b);
}
// les cartes qui ont changé de place : celles hors de la plus longue suite restée dans l'ordre
function movedIds(a, b) {
  const at = new Map(b.map((x, i) => [x.id, i])), ids = a.map((x) => x.id).filter((id) => at.has(id)), best = [];
  ids.forEach((id, i) => {
    best[i] = [id];
    for (let k = 0; k < i; k++) if (at.get(ids[k]) < at.get(id) && best[k].length >= best[i].length) best[i] = [...best[k], id];
  });
  const calm = new Set(best.reduce((x, y) => (y.length > x.length ? y : x), []));
  return ids.filter((id) => !calm.has(id));
}
function showChange(a, b) {
  const old = new Map(a.exercises.map((x) => [x.id, JSON.stringify(x)]));
  const changed = b.exercises.filter((x) => old.get(x.id) !== JSON.stringify(x)).map((x) => x.id);
  const set = a.name !== b.name ? '#w-name'
    : a.work !== b.work ? '.rc-line:has(#val-work)' : a.rest !== b.rest ? '.rc-line:has(#val-rest)'
    : a.rounds !== b.rounds || a.roundRest !== b.roundRest ? '.rounds-row' : '';
  showChanged(set ? [$(set)] : changed.length ? changed : movedIds(a.exercises, b.exercises));
}

function persist() {
  if (draft._new) {
    const empty = !draft.name.trim() && !draft.exercises.length;
    if (empty) { updateSummary(); return; }
    delete draft._new;
    draft.createdAt = Date.now();
    draft.position = topPosition();
    workouts.unshift(draft);
    history.replaceState(history.state, '', '#/edit/' + draft.id);
    here = location.hash;
    homeY = 0; // il est en haut de l'accueil
    // l'entraînement existe désormais : menu ⋯ visible
    $('[data-more]').classList.remove('is-hidden');
  }
  recordEdit();
  draft.updatedAt = Date.now();
  draft.dirty = true;
  saveWorkouts();
  scheduleSync();
  updateSummary();
}

const durRange = (x) => (isPause(x) ? { lo: PAUSE_MIN, hi: PAUSE_MAX } : { lo: LIMITS.work[0], hi: LIMITS.work[1] });
const durHTML = (x) => `
        <div class="ex-time ${x.id === openDur ? 'open' : ''}">
          <button data-estep="-1" aria-label="${t('decrease')}">${ICON.stepMinus}</button>
          <button class="ex-dur" data-ex-dur></button>
          <button data-estep="1" aria-label="${t('increase')}">${ICON.stepPlus}</button>
        </div>`;
// Durée de chaque exercice ou pause, à droite de son nom. Un toucher fait apparaître − et + autour (une seule carte à la fois).
// Mise à jour sur place, sans redessiner la liste. En vert : différente de celle de l'entraînement.
let openDur = null; // exercice ou pause dont on règle la durée
// revenu à la durée de l'entraînement : l'exercice la suit de nouveau (une pause garde toujours la sienne)
function setExDur(ex, dur) { if (!isPause(ex) && dur === draft.work) delete ex.dur; else ex.dur = dur; }
/* Écrire une durée : la valeur devient un champ. Entrée, ou toucher ailleurs, la garde ; Échap la laisse comme avant.
   Ce qui n'est pas une durée ne change rien ; trop court ou trop long, c'est ramené à la limite. */
let writing = null; // { finish }
function writeDuration(el, first = '') {
  writing?.finish(true);
  const w = draft, id = el.closest('.ex-row')?.dataset.id, key = el.dataset.write;
  const ex = id && w.exercises.find((x) => x.id === id);
  if (id && !ex) return;
  const count = key === 'rounds'; // un nombre de tours, pas une durée
  const now = ex ? workOf(w, ex) : count ? roundsOf(w) : key === 'rr' ? roundRestOf(w) : w[key];
  const { lo, hi } = ex ? durRange(ex) : count ? { lo: 1, hi: ROUNDS_MAX } : key === 'rr' ? { lo: ROUND_REST.min, hi: ROUND_REST.max } : { lo: LIMITS[key][0], hi: LIMITS[key][1] };
  const inp = document.createElement('input');
  Object.assign(inp, { className: 'dur-input', value: first || (count ? String(now) : now < 60 || now % 60 ? fmtSet(now).replace(/\D+$/, '') : now / 60 + ':00'), inputMode: count ? 'numeric' : 'decimal', maxLength: 9, autocomplete: 'off', enterKeyHint: 'done' });
  inp.setAttribute('aria-label', el.getAttribute('aria-label') || el.closest('.rc-line').querySelector('.rc-lbl').textContent);
  el.classList.add('is-writing');
  el.after(inp);
  inp.focus();
  if (!first) inp.select();
  const me = writing = {
    finish(save, keyboard = false) {
      if (writing !== me) return;
      writing = null;
      const s = !save ? null : !count ? parseDur(inp.value) : /^\s*\d+\s*$/.test(inp.value) ? +inp.value : null;
      inp.remove();
      el.classList.remove('is-writing');
      if (s !== null && draft === w) {
        const dur = Math.min(hi, Math.max(lo, s));
        if (dur !== now) {
          if (ex) { const x = w.exercises.find((y) => y.id === id); if (x) setExDur(x, dur); } else if (count) w.rounds = dur; else if (key === 'rr') w.roundRest = dur; else { w[key] = dur; el.textContent = fmtSet(dur); }
          persist();
        }
      }
      if (keyboard) el.focus({ preventScroll: true });
    },
  };
  inp.addEventListener('keydown', (e) => {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape') || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    me.finish(e.key === 'Enter', true);
  });
  inp.addEventListener('blur', () => me.finish(true));
}
function closeDuration() { openDur = null; if (draft) updateDurations(); }
// Échap ferme ce qui est ouvert, sinon ramène à l'accueil (le chrono a ses propres touches, voir onPlayerKey).
// Pendant une saisie, il la termine d'abord : ce qui est tapé n'est pas perdu.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing || e.repeat || P) return;
  if (pop) closePop();
  else if (e.target.matches?.('input, textarea')) e.target.blur();
  else if (acct) closeAccount();
  else if (resumeSheet) closeResumeSheet();
  else if (selecting?.ids.size && !selecting.quick && !gestureActive) pickAll(false); // d'abord décocher, puis quitter
  else if (selecting) endSelect();
  else if (openDur) closeDuration();
  else if (closeSwiped()) return;
  else if (document.activeElement?.matches(FRAMED) && document.activeElement.matches(':focus-visible')) document.activeElement.blur(); // d'abord le cadre
  else if (location.hash === '#/sessions') leaveSessions();
  else if (!onHome()) goTo('#/');
});
// Entrée ou Espace sur une carte ou un nom d'exercice : comme un toucher. ← → : la période d'avant ou d'après, dans l'historique.
document.addEventListener('keydown', (e) => {
  const upTo = e.shiftKey && !!selecting && e.target.matches?.('.pick'); // cocher jusqu'à cette carte
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || (e.shiftKey && !upTo) || (layers() && !selecting)) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('div[role=button], span[role=button], .pick')) {
    e.preventDefault();
    if (!e.repeat) { if (upTo) selectClick(e.target, true); else e.target.click(); }
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && location.hash === '#/sessions') {
    const go = $(`[data-go="${e.key === 'ArrowLeft' ? -1 : 1}"]`), was = document.activeElement;
    if (!go || go.disabled || was.closest('.s-list')) return; // sur une séance, ← → ne changent pas de période
    e.preventDefault();
    go.click();
    if (was === document.body) document.activeElement.blur();
  }
});
// Historique : 1, 2, 3 : semaine, mois, année ; Maj + ← → : de l'un à l'autre, sauf sur une séance (comme ← →).
// Sans Ctrl ni Cmd : le navigateur s'en sert pour changer d'onglet ou de page
document.addEventListener('keydown', (e) => {
  if (location.hash !== '#/sessions' || !shown || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || P || gestureActive || layers()) return;
  const by = e.shiftKey && { ArrowLeft: -1, ArrowRight: 1 }[e.key], n = e.code.match(/^(?:Digit|Numpad)([123])$/)?.[1]; // la touche elle-même : sur un clavier français, « 1 » s'écrit avec Maj
  if ((!by && !n) || !$('[data-unit]', app) || (by && document.activeElement.closest('.s-list'))) return;
  e.preventDefault();
  const unit = by ? UNITS[UNITS.indexOf(shown.unit) + by] : UNITS[n - 1], was = document.activeElement;
  if (e.repeat || !unit || unit === shown.unit) return;
  $(`[data-unit="${unit}"]`, app).click();
  if (!was.matches('[data-unit]')) document.activeElement.blur();
});
// une séance de l'historique ne se choisit qu'au clavier : seulement cliquée, Suppr ne la supprime pas
document.addEventListener('mousedown', (e) => { if (e.target.closest?.('div.s-row') && !e.target.closest('button')) { e.preventDefault(); if (document.activeElement?.matches('.s-row')) document.activeElement.blur(); } });
// Une seule touche, hors d'une saisie. N : nouvel entraînement (accueil) ; E : Modifier, et en sortir ; H : l'accueil ; A : l'activité, et en revenir (hors de Modifier) ;
// Suppr ou retour arrière : supprimer ce qui est coché, ou la carte où l'on est ; ↑ ↓ : d'une carte à l'autre, avec Maj : cocher en chemin (Modifier).
// Dans un entraînement, ↑ ↓ passent d'abord par son nom et ses réglages (effort, repos, tours, pause entre les tours),
// et après les exercices par le champ d'ajout, puis « Ajouter une pause » et « Démarrer » (en deux colonnes, il suit les réglages)
const SETTING = '.rc-line', ADDING = '#add-form, .add-pause, #launch:enabled', ALONE = '#w-name, .add-pause, #launch, button.s-row'; // ALONE : prend lui-même le focus
let durColumn = false; // on descend de durée en durée, plutôt que de carte en carte
function stops() {
  const editing = !selecting && !!$('#ex-list');
  const settings = !editing ? [] : [...document.querySelectorAll('[data-write]')].filter((el) => !el.closest('[inert]')).map((el) => el.closest(SETTING));
  const cards = [...($('.list, #ex-list, .s-list', app)?.children || [])];
  if (!editing) return cards;
  // « Démarrer » vient en dernier ou, en deux colonnes, après les réglages : comme à l'écran
  const last = [...document.querySelectorAll(ADDING)].filter((el) => !WIDE.matches || el.id !== 'launch');
  return [$('#w-name'), ...settings, ...(WIDE.matches ? document.querySelectorAll('#launch:enabled') : []), ...cards, ...last];
}
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || P || gestureActive || (layers() && !selecting)) return;
  // du nom de l'entraînement et du champ d'ajout aussi, ↑ ↓ mènent plus loin : ce qui est tapé y reste
  if (e.target.matches?.('input, textarea') && !(e.target.matches('#w-name, #add-input') && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))) return;
  const k = e.key.toLowerCase();
  let extend = e.shiftKey && !!selecting && k.startsWith('arrow');
  // hors de Modifier, Maj + ↑ ↓ sur une carte : elle est sélectionnée avec sa voisine, puis la suite l'est en chemin
  if (e.shiftKey && !extend) {
    const at = document.activeElement?.closest?.('.w-row, .ex-row');
    const row = (k === 'arrowdown' || (k === 'arrowup' && at)) && !e.target.matches?.('input, textarea') && selectFrom();
    if (!row) return;
    pickRow(row.dataset.id);
    if (!at) { e.preventDefault(); row.scrollIntoView({ block: 'nearest' }); return; } // aucune encadrée : la première visible, seule
    extend = true;
  }
  if (k === 'arrowup' || k === 'arrowdown') {
    const all = stops(), was = document.activeElement;
    // la carte choisie au clavier, sinon la dernière cochée à la souris
    const row = was?.closest?.(`.w-row, .ex-row, .s-item, button.s-row, ${SETTING}, ${ADDING}, #w-name`) || (was === document.body && selecting?.end && all.find((li) => li.dataset.id === selecting.end));
    if (!all.length) return;
    // la première visible, si aucune n'est choisie : la page ne saute pas
    const next = row ? all[all.indexOf(row) + (k === 'arrowup' ? -1 : 1)] : k === 'arrowdown' && all.find((li) => li.getBoundingClientRect().top > 60);
    if (!next && !row) return;
    e.preventDefault();
    if (extend) {
      // d'abord la carte où l'on est, seule ; ensuite les suivantes, une par une ; revenir en arrière raccourcit la suite
      const { ids } = selecting, id = (row || next).dataset.id;
      if (!selecting.from || selecting.end !== id) { if (ids.has(id)) Object.assign(selecting, { from: { id, on: true, base: new Set(ids) }, end: id }); else { pickRow(id); $('.pick', row || next).focus({ preventScroll: true }); return; } }
      if (row && next) pickUpTo(next.dataset.id);
    }
    if (!next) {
      // au-dessus de la première carte : plus de cadre, et tout en haut de la page
      if (k === 'arrowup' && !selecting) { was.blur(); window.scrollTo({ top: 0, behavior: calmMotion() ? 'auto' : 'smooth' }); }
      return;
    }
    const main = selecting && !selecting.quick ? '.pick' : '.info, .ex-name, .s-row, [data-write], #add-input';
    if (openDur && next.dataset.id !== openDur) closeDuration();
    if (!row || !row.matches(':has(.pause-item)')) durColumn = was.matches('.ex-time *'); // une pause n'a que sa durée : on garde le chemin suivi
    (next.matches(ALONE) ? next : (!selecting && durColumn && $('.ex-dur', next)) || $(main, next) || $('.ex-dur', next)).focus({ preventScroll: true });
    if (next.id === 'w-name') next.setSelectionRange(next.value.length, next.value.length); // on écrit à la suite
    next.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (e.repeat) return;
  if ((k === 'delete' || k === 'backspace') && selecting?.ids.size) {
    e.preventDefault();
    removePicked();
  } else if ((k === 'delete' || k === 'backspace') && focusedCard()) {
    e.preventDefault();
    const { id } = focusedCard().dataset, past = location.hash === '#/sessions';
    closeSwiped();
    stayOnCard(() => (past ? deleteSession(cardOf(id)) : (onHome() ? homeActions : exActions).remove(new Set([id]))));
  } else if (k === 'e' && (onHome() || $('#ex-list'))) {
    e.preventDefault();
    closeSwiped();
    if (selecting) endSelect(); else editPage();
  } else if (k === 'n' && onHome() && !selecting) {
    e.preventDefault(); // le « n » ne s'écrit pas dans le nom
    goTo('#/edit/new');
  } else if (k === 'h') {
    e.preventDefault();
    goHome();
  } else if (k === 'a' && !selecting) { // l'activité, et en revenir ; pas dans Modifier : un Ctrl + A raté perdrait ce qui est coché
    e.preventDefault();
    closeSwiped();
    if (location.hash === '#/sessions') leaveSessions(); else goTo('#/sessions');
  }
});
// M : le menu, et le refermer, de toutes ses pages sans saisie. Rien dans le chrono, ni pendant Modifier
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'm' || e.repeat || e.isComposing || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || P || gestureActive || e.target.matches?.('input, textarea')) return;
  if (acct) {
    if (acct.busy || acct.confirmDelete || $('input', acct.el)) return;
    e.preventDefault();
    closeAccount();
  } else if (!layers() && $('[data-account]', app)) {
    e.preventDefault();
    closeSwiped();
    if (selecting) endSelect();
    openMenu();
  }
});
// Échap gardée enfoncée : l'accueil, d'où que l'on soit, chrono et aperçu compris (la séance reste à reprendre).
// Le premier instant fait déjà ce que fait un appui court : fermer, sinon revenir. H aussi, dans le chrono, où un appui court ne fait rien
const HOLD_MS = 600;
let holding = 0;
const letGo = () => { clearTimeout(holding); holding = 0; };
window.addEventListener('keydown', (e) => {
  const h = !!P && e.key.toLowerCase() === 'h';
  if (e.key !== 'Escape' && !h) { letGo(); return; }
  if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  letGo();
  holding = setTimeout(() => { holding = 0; if (!gestureActive && !acct?.busy) goHome(); }, HOLD_MS);
}, true);
window.addEventListener('keyup', (e) => { if (e.key === 'Escape' || e.key.toLowerCase() === 'h') letGo(); }, true);
window.addEventListener('blur', letGo);
function goHome() {
  closeSwiped();
  for (let k = 0; k < 9 && layers(); k++) closeTopLayer();
  if (!onHome()) goTo('#/');
}
// + et −, ou → et ← : comme les boutons à l'écran, sur le réglage où l'on est (effort, repos, tours), ou la carte (exercice, pause),
// dont − et + s'affichent alors. Depuis l'un de ces boutons aussi, quel qu'il soit : ← diminue même depuis le +
document.addEventListener('keydown', (e) => {
  const by = { '+': 1, '=': 1, ArrowRight: 1, '-': -1, '−': -1, ArrowLeft: -1 }[e.key]; // « = » : la même touche que « + », sans Maj, sur certains claviers
  if (!by || (e.shiftKey && e.key.startsWith('Arrow')) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || P || gestureActive || layers() || e.target.matches?.('input, textarea')) return;
  const was = document.activeElement, box = was?.closest?.('.ex-time, .rc-line') || $('.ex-time', focusedCard() || document.createElement('i'));
  if (!box) return;
  e.preventDefault();
  if (box.matches('.ex-time:not(.open)')) { closeSwiped(); openDur = box.closest('.ex-row').dataset.id; updateDurations(); }
  $(['estep', 'rounds', 'rr', 'dir'].map((k) => `[data-${k}="${by}"]`).join(), box)?.click();
  // arrivé au bout, le bouton où l'on était s'éteint : on passe sur l'autre, sans perdre la durée
  if (was.disabled) $('button:enabled', box)?.focus({ preventScroll: true });
});
// Safari ne place pas le focus sur un bouton cliqué : on l'y met, pour continuer avec les flèches
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.ex-dur, .ex-time button, .rc-line button');
  if (btn?.isConnected && !btn.disabled && !writing && document.activeElement === document.body) btn.focus({ preventScroll: true });
});
// un chiffre sur une durée : on commence à l'écrire
document.addEventListener('keydown', (e) => {
  if (!/^\d$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || P || gestureActive || layers()) return;
  const was = document.activeElement, el = was?.matches?.('[data-write]') ? was : $('.ex-time.open .ex-dur', focusedCard() || document.createElement('i'));
  if (!el) return;
  e.preventDefault();
  writeDuration(el, e.key);
});
// passé à une autre carte avec Tab : − et + se referment, comme avec ↑ ↓
document.addEventListener('keyup', (e) => {
  if (e.key === 'Tab' && openDur && draft && !P && !writing && document.activeElement?.closest?.('.ex-row')?.dataset.id !== openDur) closeDuration();
});
// Alt (Option sur Mac) + ↑ ↓ : déplacer la carte où l'on est, comme avec sa poignée dans Modifier
document.addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || P || gestureActive || (layers() && !selecting)) return;
  const by = e.key === 'ArrowUp' ? -1 : 1, was = document.activeElement, pick = selecting && was?.closest?.('.pick');
  const row = pick ? pick.closest('.w-row, .ex-row') : focusedCard();
  if (!row || row.inert || row.matches('.s-item')) return;
  e.preventDefault();
  if (selecting) {
    movePicked(row, by);
    was.focus({ preventScroll: true });
    return;
  }
  const from = [...row.parentElement.children].indexOf(row), to = from + by, { id } = row.dataset;
  if (to < 0 || to >= row.parentElement.children.length) return;
  closeSwiped();
  if (onHome()) { homeActions.move(from, to); renderHome({ animate: true }); } else { exActions.move(from, to); renderExList(); }
  cardOf(id)?.scrollIntoView({ block: 'nearest' });
});
// Ctrl (ou Cmd) + Entrée : démarrer l'entraînement ouvert, même pendant une saisie (elle est gardée), ou sur l'accueil la carte où l'on est
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing || P || layers() || gestureActive) return;
  const card = onHome() && document.activeElement?.closest?.('.w-row'), btn = card ? $('[data-play]', card) : $('#launch');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat || btn.disabled) return;
  if (card) launchedFrom = card.dataset.id;
  document.activeElement?.blur?.();
  btn.click();
}, true);
// à côté de la page (grand écran), où l'éditeur ne reçoit pas les clics
document.addEventListener('click', (e) => { if (openDur && !app.contains(e.target) && e.target.isConnected) closeDuration(); });
function updateDurations() {
  for (const el of document.querySelectorAll('.ex-time')) {
    const ex = draft.exercises.find((x) => x.id === el.closest('.ex-row').dataset.id);
    if (!ex) continue; // la liste va être redessinée
    const { lo, hi } = durRange(ex);
    const dur = workOf(draft, ex), open = ex.id === openDur;
    const btn = $('.ex-dur', el);
    btn.textContent = fmtSet(dur);
    btn.setAttribute('aria-label', `${isPause(ex) ? t('pauseItem') : `${ex.name}, ${t('work')}`} ${fmtSet(dur)}`);
    btn.setAttribute('aria-expanded', open);
    el.classList.toggle('open', open);
    el.classList.toggle('own', !isPause(ex) && dur !== draft.work);
    $('[data-estep="-1"]', el).disabled = dur <= lo;
    $('[data-estep="1"]', el).disabled = dur >= hi;
  }
}

function updateSummary() {
  if (!$('#sum-total')) return;
  updateDurations();
  const n = exercisesOf(draft).length;
  $('#sum-total').textContent = n ? fmtDur(totalSeconds(draft)) : '—';
  $('#sum-detail').textContent = n ? exMeta(draft) : t('addSomeExercises');
  $('#launch').disabled = !n && !$('#add-input').value.trim();
  const R = roundsOf(draft);
  $('#val-rounds').textContent = R;
  $('#val-rounds').setAttribute('aria-label', `${t('rounds')} ${R}`);
  $('[data-rounds="-1"]').disabled = R <= 1;
  $('[data-rounds="1"]').disabled = R >= ROUNDS_MAX;
  // la ligne « Pause entre les tours » se déplie sous « Tours », qui ne bouge pas
  $('#rr-line').classList.toggle('open', R > 1);
  $('#rr-line').inert = R < 2;
  $('#val-rr').textContent = fmtSet(roundRestOf(draft));
  $('#val-rr').setAttribute('aria-label', `${t('roundRest')} ${fmtSet(roundRestOf(draft))}`);
  $('[data-rr="-1"]').disabled = roundRestOf(draft) <= ROUND_REST.min;
  $('[data-rr="1"]').disabled = roundRestOf(draft) >= ROUND_REST.max;
  // − et + grisés aux limites
  for (const [key, [lo, hi]] of Object.entries(LIMITS)) {
    $(`#val-${key}`).setAttribute('aria-label', `${t(key)} ${fmtSet(draft[key])}`);
    $(`[data-step="${key}"][data-dir="-1"]`).disabled = draft[key] <= lo;
    $(`[data-step="${key}"][data-dir="1"]`).disabled = draft[key] >= hi;
  }
  $('#launch').innerHTML = `${ICON.play} ${t(n && getProgress(draft) ? 'resume' : 'start')}`;
}

// garde le champ d'ajout ET le bouton « Ajouter une pause » visibles,
// au-dessus du clavier (visualViewport) et de la barre du bas quand elle est affichée
function keepAddVisible(smooth = false) {
  requestAnimationFrame(() => {
    const target = $('.add-pause');
    if (!target) return;
    const vv = window.visualViewport;
    let limit = vv ? vv.offsetTop + vv.height : innerHeight;
    const bar = $('.bottom-bar');
    if (bar && !WIDE.matches) limit = Math.min(limit, bar.getBoundingClientRect().top);
    const over = target.getBoundingClientRect().bottom + 12 - limit;
    if (over > 0) window.scrollBy({ top: over, behavior: smooth && !calmMotion() ? 'smooth' : 'auto' });
  });
}
// à l'ouverture du clavier, la zone visible rétrécit : on recale si on est en train de saisir
window.visualViewport?.addEventListener('resize', () => {
  if (document.activeElement?.id === 'add-input') keepAddVisible(true);
});

function renderExList(animate) { keepCard(() => drawExList(animate)); }
function drawExList(animate = true) {
  const list = $('#ex-list');
  swiped = null;
  const before = animate ? rowTops(list) : new Map();

  // une pause avant le premier exercice ou après le dernier n'a pas d'effet : on l'affiche grisée
  const items = draft.exercises;
  const first = items.findIndex((x) => !isPause(x));
  const last = items.length - 1 - [...items].reverse().findIndex((x) => !isPause(x));
  let num = 0;
  list.innerHTML = items.map((ex, i) => {
    const del = `<button class="del hover-trash hover-dup" data-dup-ex aria-label="${t('duplicate')}">${ICON.copy}</button>`
      + `<button class="del hover-trash" data-del-ex aria-label="${t('delete')}">${ICON.trash}</button>`;
    const swipeDel = `<button class="swipe-btn swipe-dup" data-dup-ex tabindex="-1" aria-label="${t('duplicate')}">${ICON.copy}</button>`
      + `<button class="swipe-btn swipe-del" data-del-ex tabindex="-1" aria-label="${t('delete')}">${ICON.trash}</button>`;
    if (!isPause(ex)) {
      return `<li class="ex-row" data-id="${ex.id}">${swipeDel}<div class="ex-item swipe-face"><span class="num">${++num}</span><div class="ex-name" role="button" tabindex="0">${esc(ex.name)}</div>${del}${durHTML(ex)}</div></li>`;
    }
    // une pause avant le premier exercice ou après le dernier ne sert à rien
    const unused = first < 0 || i < first || i > last;
    return `
      <li class="ex-row" data-id="${ex.id}">${swipeDel}
      <div class="ex-item swipe-face pause-item ${unused ? 'unused' : ''}">
        <span class="num"></span>
        <div class="pause-label">${t('pauseItem')}</div>
        ${del}${durHTML(ex)}
      </div></li>`;
  }).join('');
  updateSummary();

  slideRows(list, before);
}

// sans redessiner la liste : une pause avant le premier exercice ou après le dernier se grise
function markUnused() {
  const cards = [...document.querySelectorAll('#ex-list .ex-item')], real = cards.map((c) => !c.matches('.pause-item'));
  const first = real.indexOf(true), last = real.lastIndexOf(true);
  cards.forEach((c, i) => c.classList.toggle('unused', !real[i] && (first < 0 || i < first || i > last)));
}

function editExerciseName(div) {
  const id = div.closest('.ex-row').dataset.id;
  const ex = draft.exercises.find((x) => x.id === id);
  const inp = document.createElement('input');
  inp.className = 'ex-name'; inp.value = ex.name; inp.maxLength = 60; inp.enterKeyHint = 'done';
  div.replaceWith(inp);
  inp.focus(); inp.select();
  let done = false;
  const commit = (save, key = false) => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (save && v) ex.name = v;
    // le nom reprend sa place sans redessiner la liste : le bouton touché pour quitter la saisie agit du premier coup
    div.textContent = ex.name;
    inp.replaceWith(div);
    if (key) div.focus({ preventScroll: true }); // au clavier, on repart de là
    if (save && v) persist();
  };
  inp.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(true, true); }
    if (e.key === 'Escape') commit(false, true);
  });
  inp.addEventListener('blur', () => commit(true));
}

let toastTimer;
// ce que l'on fait dans la liste d'exercices, sur une carte ou sur plusieurs
const exActions = {
  remove(ids) {
    const w = draft;
    if (!w.exercises.some((x) => ids.has(x.id))) return;
    w.exercises = w.exercises.filter((x) => !ids.has(x.id));
    persist();
    leaveRows([...$('#ex-list').children].filter((li) => ids.has(li.dataset.id)), () => { if (draft === w && $('#ex-list')) renderExList(); });
  },
  // les copies ensemble, dans le même ordre, sous le dernier élément choisi (même nom, même durée)
  copy(ids) {
    const list = draft.exercises, chosen = list.filter((x) => ids.has(x.id));
    if (!chosen.length) return;
    exActions.paste(chosen, chosen.at(-1).id);
  },
  take: (ids) => structuredClone(draft.exercises.filter((x) => ids.has(x.id))),
  paste(items, id) {
    const list = draft.exercises, at = list.findIndex((x) => x.id === id), copies = items.map((x) => ({ ...x, id: uid() }));
    list.splice(at < 0 ? list.length : at + 1, 0, ...copies);
    persist();
    renderExList();
    return copies.at(-1).id;
  },
  move: moveExercise,
};
// from, to : rangs à l'écran, comme dans moveWorkout
function moveExercise(from, to) {
  const ids = [...$('#ex-list').children].map((li) => li.dataset.id);
  ids.splice(to, 0, ...ids.splice(from, 1));
  const rank = new Map(ids.map((id, i) => [id, i]));
  draft.exercises = [...draft.exercises].sort((a, b) => (rank.get(a.id) ?? 1e4) - (rank.get(b.id) ?? 1e4));
  persist();
}

// Petite notification en bas de l'écran
function showToast(text, { duration = 1800 } = {}) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(text)}</span>`;
  document.body.appendChild(el);
  toastTimer = setTimeout(() => hideToast(el), duration);
}
// sortie animée : l'inverse de l'apparition (fondu en descendant)
function hideToast(el) {
  if (!el?.isConnected || el.classList.contains('leaving')) return;
  el.classList.add('leaving');
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 400); // au cas où l'animation ne se joue pas
}
window.addEventListener('hashchange', () => hideToast(document.querySelector('.toast')));

/* Réordonner par glisser la poignée ≡ (souris et tactile), avec animation.
   L'élément saisi suit le pointeur ; les autres glissent pour lui laisser la place.
   Le DOM n'est modifié qu'au lâcher, ce qui permet de traverser plusieurs places d'un coup. */
const EASE = 'transform .22s cubic-bezier(.2,.8,.2,1)';
// retours : un peu plus longs, avec un départ plus doux, pour que la carte ne claque pas en revenant
const BACK_CURVE = 'cubic-bezier(.35,.3,.2,1)', DROP_MS = 280;
const OPEN_MOVE = '.22s cubic-bezier(.2,.8,.2,1)', BACK_MOVE = `.32s ${BACK_CURVE}`;
const FLICK_BACK_MOVE = '.26s cubic-bezier(.2,.8,.2,1)'; // après un coup sec : elle garde son élan
// Glisser-déposer vertical d'un élément d'une liste ; onDrop(from, to) est appelé une fois posé.
// startY : là où le doigt ou la souris a attrapé l'élément ; currentY : où il est maintenant.
// Pendant un glisser, la page défile quand on approche des bords de l'écran : de plus en plus vite vers le bord,
// à la même vitesse quel que soit l'écran (60 ou 120 images par seconde). Renvoie de quoi l'arrêter
function edgeScroll(startY, y, onScroll) {
  let raf = 0, at = performance.now(), rest = 0;
  const step = () => {
    const now = performance.now(), dt = Math.min(50, now - at) / 1000, lastY = y();
    at = now;
    const depth = lastY < 90 ? (lastY - 90) / 90 : Math.max(0, (lastY - innerHeight + 150) / 150); // de -1 (haut) à 1 (bas)
    if (depth && Math.abs(lastY - startY) > 8) { // une carte juste soulevée près d'un bord ne fait rien défiler
      const k = Math.min(1, Math.abs(depth) / .75); // pleine vitesse un peu avant le bord, difficile à atteindre
      rest += Math.sign(depth) * (60 + 640 * k * k) * dt;
      const px = Math.trunc(rest);
      rest -= px;
      if (px) { window.scrollBy(0, px); onScroll(); }
    } else rest = 0;
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
function startDragSort(list, item, startY, onDrop, currentY = startY) {
  const items = [...list.children];
  const from = items.indexOf(item);
  const rects = items.map((li) => li.getBoundingClientRect());
  const slot = items.length > 1 ? rects[1].top - rects[0].top : rects[0].height;
  const startScroll = window.scrollY;
  let to = from, lastY = currentY;

  item.classList.add('dragging');
  document.documentElement.classList.add('grabbing'); // curseur « main qui attrape » partout pendant le glisser
  // la carte se soulève en douceur (scale) mais suit le doigt sans retard (translate)
  items.forEach((li) => { li.style.transition = li === item ? 'scale .18s ease-out' : EASE; });
  item.style.scale = '1.03'; // comme .pop-card
  navigator.vibrate?.(15);

  const update = () => {
    const dy = lastY - startY + (window.scrollY - startScroll);
    const d = Math.max(-from * slot, Math.min((items.length - 1 - from) * slot, dy));
    item.style.translate = `0 ${d}px`;
    to = Math.round(from + d / slot);
    items.forEach((li, i) => {
      if (li === item) return;
      let shift = 0;
      if (from < to && i > from && i <= to) shift = -slot;
      else if (from > to && i < from && i >= to) shift = slot;
      li.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  const stopScroll = edgeScroll(startY, () => lastY, update);
  if (currentY !== startY) update();

  const move = (ev) => { lastY = ev.clientY; update(); };
  // pendant le glisser, le doigt ne doit pas faire défiler la page
  const noScroll = (ev) => ev.preventDefault();
  const up = (ev) => {
    // le relâchement peut arriver sans le dernier mouvement : on part de sa position
    if (ev?.type === 'pointerup') { lastY = ev.clientY; update(); }
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    window.removeEventListener('touchmove', noScroll);
    stopScroll();
    document.documentElement.classList.remove('grabbing');
    // l'élément se pose en douceur dans sa nouvelle place
    item.classList.add('dropped');
    item.style.transition = `translate ${DROP_MS}ms ${BACK_CURVE}, scale ${DROP_MS}ms ${BACK_CURVE}`;
    item.style.translate = `0 ${(to - from) * slot}px`;
    item.style.scale = '1';
    setTimeout(() => {
      if (to !== from) navigator.vibrate?.(10);
      onDrop(from, to);
    }, DROP_MS);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('touchmove', noScroll, { passive: false });
}

// Après un glisser, sans redessiner la liste : chaque rangée perd ses décalages, sans mouvement
function restRows(list, place) {
  for (const li of list.children) {
    li.style.transition = 'none';
    li.style.transform = li.style.translate = li.style.scale = '';
    li.classList.remove('dragging', 'dropped');
  }
  place?.();
  list.getBoundingClientRect(); // tout est à sa place avant de rendre les transitions
  for (const li of list.children) li.style.transition = '';
}

// Gestes communs aux listes de cartes (accueil et éditeur) :
// - réordonner : au doigt, appui long (sans bouger) puis glisser ; à la souris, on attrape et on tire directement ;
// - menu (Dupliquer, Supprimer) : au doigt, garder l'appui sans bouger ; à la souris, clic droit ; au clavier, la touche Menu ;
// - supprimer : au doigt, balayer vers la gauche fait apparaître la corbeille, qu'on touche pour confirmer ;
//   balayer plus loin supprime au relâchement (la flèche « annuler » la ramène) ;
//   sur ordinateur, deux doigts sur le trackpad font de même, et une corbeille apparaît au survol de la carte
// Chaque rangée (enfant direct de la liste) contient un bouton .swipe-del (et .swipe-dup sur l'accueil) et une face .swipe-face qui se décale.
let gestureActive = false; // un glisser ou un balayage est en cours : pas de redessin pendant ce temps
let pressing = false; // un doigt (ou la souris) tient une carte, avant de savoir quel geste ce sera
let swiped = null; // rangée dont la corbeille est visible
const DEL_W = 76; // décalage de la carte : la corbeille ronde + un espace qui la sépare de la carte
const SWIPE_FLICK = 16; // un coup sec ouvre la carte s'il a parcouru au moins cette distance, en px
const SWIPE_SPEED = .25; // … à cette vitesse au relâchement, en px par ms
const SWIPE_ENOUGH = 28; // plus lentement : la carte s'ouvre (ou se referme) si elle s'est décalée d'au moins cette distance
const deleteAt = (row) => Math.min(230, row.offsetWidth * .55); // au trackpad, tirée au-delà puis relâchée : supprimée, sans passer par la corbeille
// au doigt : juste après les boutons, ils sont découverts et un petit effort de plus suffit (« annuler » la ramène)
const touchDeleteAt = (row) => Math.max(swipeWidth(row) + 12, Math.min(240, row.offsetWidth * .42));
const DUP_W = 66; // en plus, s'il y a un bouton Dupliquer
const swipeWidth = (row) => DEL_W + (row.querySelector('.swipe-dup') ? DUP_W : 0);
// move : durée et courbe du mouvement ; sans rien, la carte est placée aussitôt (elle suit le doigt)
// far : tirée assez loin pour être supprimée au relâchement ; la corbeille s'étire alors dans toute la place libérée
function setSwipe(row, x, move = '', far = false) {
  if (rowRun?.row === row) rowRun.stop(); // elle avançait encore au trackpad
  paintSwipe(row, x, move, far);
}
let rowRun = null; // la carte qui avance au trackpad, image par image
function paintSwipe(row, x, move, far) {
  const face = row.querySelector('.swipe-face');
  face.style.transition = move ? `transform ${move}` : 'none';
  face.style.transform = x ? `translateX(${x}px)` : '';
  // chaque bouton grossit à mesure qu'il se découvre : la corbeille, puis Dupliquer
  row.querySelectorAll('.swipe-btn').forEach((b) => {
    const hidden = b.classList.contains('swipe-dup') ? DUP_W : 0;
    const k = Math.min(1, Math.max(0, (-x - hidden) / DEL_W));
    b.style.transition = move ? `transform ${move}, opacity ${move}` : 'none';
    b.style.transform = `translateY(-50%) scale(${0.5 + 0.5 * k})`;
    b.style.opacity = k;
    if (b.matches('.swipe-del')) {
      if (!move) b.style.transition = 'width .18s cubic-bezier(.2,.8,.2,1)';
      if (far) row.trashRight ??= parseFloat(getComputedStyle(b).right); // lu une fois, pas à chaque image
      b.style.width = far ? -x - row.trashRight - 10 + 'px' : '';
    } else if (far) b.style.opacity = 0;
    if (!move && !b.matches('.swipe-del')) b.style.transition = 'opacity .15s';
  });
  row.classList.toggle('open', x < 0);
  row.classList.toggle('far', far);
}
// où en est la carte, même en plein mouvement
const swipeX = (row) => new DOMMatrix(getComputedStyle(row.querySelector('.swipe-face')).transform).m41;
// Une carte balayée : toucher ailleurs la referme, sans rien ouvrir (un bouton ou un champ agit quand même)
let swallowClick = false;
document.addEventListener('pointerdown', (e) => {
  swallowClick = false;
  if (!swiped || e.target.closest('.swipe-btn')) return;
  // le doigt sur la carte ouverte peut la tirer pour la refermer (voir enableRowGestures)
  if (e.pointerType !== 'mouse' && swiped.contains(e.target)) return;
  closeSwiped();
  if (e.target.closest('button, input')) return;
  swallowClick = true;
  setTimeout(() => { swallowClick = false; }, 700);
}, true);
// après un geste qui a déjà agi : le clic que le navigateur envoie parfois au relâchement ne compte pas
function muteNextClick() { swallowClick = true; setTimeout(() => { swallowClick = false; }, 50); }
document.addEventListener('click', (e) => {
  if (!swallowClick) return;
  swallowClick = false;
  e.stopPropagation(); e.preventDefault();
}, true);
function closeSwiped() {
  if (!swiped) return false;
  if (swiped.isConnected) setSwipe(swiped, 0, BACK_MOVE);
  swiped = null;
  catchUp();
  return true;
}
// La carte est lâchée, au doigt ou au trackpad : elle s'ouvre, revient, ou est supprimée (remove : elle a été tirée assez loin)
function releaseSwipe(row, { x, v, moved, wasOpen, remove, place }) { // place : va à sa place d'arrivée (sinon, d'un mouvement simple)
  if (remove && v < SWIPE_SPEED) { // pas si le doigt repart vers la droite
    if (swiped === row) swiped = null;
    remove(row.dataset.id);
    catchUp();
    return;
  }
  const openW = swipeWidth(row);
  const open = v < -SWIPE_SPEED && moved < -SWIPE_FLICK ? true
    : v > SWIPE_SPEED ? false
    : x < (wasOpen ? -openW + SWIPE_ENOUGH : -SWIPE_ENOUGH);
  if (place) place(open ? -openW : 0);
  else setSwipe(row, open ? -openW : 0, open ? OPEN_MOVE : v > SWIPE_SPEED ? FLICK_BACK_MOVE : BACK_MOVE);
  if (open) swiped = row; else if (swiped === row) swiped = null;
}
const removers = new WeakMap(); // liste → ce qui supprime une de ses cartes
// Au trackpad, la carte suit deux doigts comme elle suit un doigt sur le téléphone (voir l'écouteur wheel).
// Les distances arrivent par paquets irréguliers : elle avance à chaque image, en lissant, et du geste à sa place d'arrivée
// c'est un seul mouvement, sans que sa vitesse change d'un coup
const ROW_FOLLOW = 9; // lissage pendant le geste : juste assez pour les à-coups, la carte reste sous les doigts
const PUSH = 165; // un geste vif ne supprime que si les doigts eux-mêmes ont parcouru cette distance, en px
const ROW_GLIDE = 38; // un geste vif : elle ralentit d'elle-même jusqu'à sa place 
function dragRow(row) {
  const remove = removers.get(row.parentElement), wasOpen = row === swiped, from = swipeX(row), limit = Math.max(deleteAt(row), 100 - from); // déjà ouverte : encore un vrai geste
  const { style } = row.querySelector('.swipe-face'), run = { row, raf: 0, stop() { cancelAnimationFrame(run.raf); style.willChange = ''; rowRun = null; } };
  const openW = swipeWidth(row);
  // boutons découverts : la carte résiste un peu, on sent qu'elle a trouvé sa place ; plus loin, prête à être supprimée, elle rejoint les doigts
  const eased = (to) => (to < -openW ? -openW + (to + openW) * .55 : to);
  let raw = from, brisk = false, pushed = false, x = from, goal = from, rate = 0, then = 0, far = false, hold = false;
  if (!wasOpen) closeSwiped();
  setSwipe(row, from);
  rowRun?.stop();
  rowRun = run;
  style.willChange = 'transform';
  gestureActive = true;
  // l'élan amène la carte à sa place, pas au-delà ; brisk : si vite que c'est sans doute déjà lui
  const flung = () => !wasOpen && !far && ((brisk && raw < -SWIPE_ENOUGH) || (hold && raw < -openW));
  const target = () => (far ? raw : flung() ? -openW : eased(raw));
  const step = (now) => {
    if (!row.isConnected) { run.stop(); return; }
    const ms = then ? Math.min(50, now - then) : 16, slow = flung() ? ROW_GLIDE : goal < -openW && Math.abs(goal - x) > 30 ? 24 : ROW_FOLLOW; // plus doux s'il faut rattraper les doigts
    if (ms < 1) { run.raf = requestAnimationFrame(step); return; } // deux fois la même image
    const gap = x - goal, pull = (rate + gap / slow) * ms, fade = Math.exp(-ms / slow);
    then = now;
    x = goal + (gap + pull) * fade;
    rate = (rate - pull / slow) * fade;
    if (x > 0) { x = 0; rate = 0; }
    const there = Math.abs(goal - x) < .3 && Math.abs(rate) < .02;
    if (there) { x = goal; rate = 0; then = 0; }
    // la corbeille ne s'étire que si lâcher supprimerait vraiment : ce sont les doigts qui vont au-delà, pas l'élan ;
    // la carte les suit alors sans s'arrêter aux boutons
    far = !!remove && raw < -limit + (far ? 12 : 0) && (far || (!hold && pushed));
    goal = target();
    paintSwipe(row, x, '', far);
    run.raf = there ? 0 : requestAnimationFrame(step);
  };
  const go = (to) => { goal = to; run.raf ||= requestAnimationFrame(step); };
  return {
    width: Infinity, // rien à atteindre : on attend que les doigts se lèvent
    shown: () => x,
    far: () => !!remove && raw < -limit,
    committed: () => far, // elle sera supprimée : inutile d'attendre la fin de l'élan
    // lift : où étaient les doigts, s'ils viennent sans doute de se lever
    follow(dx, lift, v, peak) {
      brisk = v < -1.2;
      pushed = !brisk || peak < -PUSH;
      raw = Math.min(0, from + dx);
      hold = !!lift;
      go(target());
    },
    // lift : où étaient les doigts en se levant ; l'élan qui suit ne supprime jamais rien
    settle(speed, lift) {
      gestureActive = false;
      const at = lift ? Math.min(0, from + lift.x) : raw, gone = remove && at < -limit;
      if (gone) setSwipe(row, x, '', true);
      releaseSwipe(row, { x: at, v: lift ? lift.v : speed, moved: at - from, wasOpen, remove: gone ? remove : null, place: gone ? undefined : (to) => {
        // elle garde sa vitesse, ralentit et se pose franchement, sans dépasser ni ramper jusqu'au dernier pixel
        const left = to - x, ms = Math.round(Math.min(260, 130 + Math.abs(left))), start = Math.max(2, Math.min(3, left ? rate * ms / left : 0)) / 3;
        setSwipe(row, to, calmMotion() ? '' : `${ms}ms cubic-bezier(.333,${start.toFixed(3)},.667,1) -16ms`); // -16 : pas d'image sur place
      } });
      catchUp();
    },
  };
}
function enableRowGestures(list, { onMove, afterDrop, ignore = 'button, input', drag = true, menu, remove }) {
  removers.set(list, remove);
  let suppressClick = false;
  const muteClick = (ms = 50) => { suppressClick = true; setTimeout(() => { suppressClick = false; }, ms); };
  list.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.swipe-face')?.parentElement;
    if (selecting || !row || row.parentElement !== list || e.button > 0 || !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.ctrlKey) return; // clic droit du Mac
    const x0 = e.clientX, y0 = e.clientY;
    const mouse = e.pointerType === 'mouse';
    const wasOpen = row === swiped; // au doigt seulement : la souris l'a déjà refermée
    const onPlay = !mouse && !!e.target.closest('.play-btn'); // au bord de la carte : on peut la balayer de là, mais garder l'appui sur ▶ reste un simple toucher
    if (e.target.closest(ignore) && !wasOpen && !onPlay) return;
    const canDrag = drag && list.children.length > 1;
    let lastX = x0, lastY = y0, swiping = false, x = 0, fromX = 0, grabX = x0, timer = 0, far = false;
    const speed = speedometer();
    speed.add(x0);
    // une autre carte est balayée : ce toucher sert seulement à la refermer

    const begin = () => {
      cancel();
      const holds = menu && !mouse;
      if (!canDrag && !holds) return;
      closeSwiped();
      document.activeElement?.blur?.();
      getSelection()?.removeAllRanges(); // l'iPhone a pu commencer à sélectionner du texte
      gestureActive = true;
      suppressClick = true; // le relâchement ne doit rien ouvrir
      if (holds) holdMenu(row, menu, lastX, lastY, canDrag ? MENU_WAIT - LIFT_WAIT : 0);
      if (!canDrag) {
        const free = () => {
          window.removeEventListener('pointerup', free);
          window.removeEventListener('pointercancel', free);
          gestureActive = false;
          muteClick(300);
          catchUp();
        };
        window.addEventListener('pointerup', free);
        window.addEventListener('pointercancel', free);
        return;
      }
      startDragSort(list, row, y0, (from, to) => {
        gestureActive = false;
        muteClick();
        if (to === from && list.isConnected) { restRows(list); catchUp(); return; } // rien n'a changé : rien à redessiner
        if (to !== from) onMove(from, to);
        afterDrop();
      }, lastY);
    };
    const cancel = () => {
      clearTimeout(timer);
      pressing = false;
      catchUp();
      window.removeEventListener('pointermove', watch);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    const end = (ev) => {
      cancel();
      if (!swiping) {
        // simple toucher sur la carte ouverte : elle se referme, sans rien ouvrir
        if (wasOpen) { closeSwiped(); muteClick(300); }
        return;
      }
      gestureActive = false;
      muteClick();
      // un coup sec décide du côté ; sinon, la distance : assez tirée, la carte s'ouvre (ou se referme), sinon elle revient
      const up = ev.type === 'pointerup';
      releaseSwipe(row, { x, v: up ? speed.get() : 0, moved: ev.clientX - x0, wasOpen, remove: far && up ? remove : null });
    };
    const watch = (ev) => {
      lastX = ev.clientX; lastY = ev.clientY;
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (swiping) {
        speed.add(ev.clientX);
        x = Math.min(0, fromX + ev.clientX - grabX);
        const was = far;
        far = !!remove && x < -touchDeleteAt(row) + (was ? 12 : 0); // un peu de marge : elle n'hésite pas à la limite
        if (far !== was) navigator.vibrate?.(far ? 15 : 8);
        setSwipe(row, x, '', far);
        return;
      }
      if (Math.hypot(dx, dy) <= (mouse ? 5 : 8)) return;
      if (mouse) { begin(); return; }
      // au doigt : un mouvement plutôt horizontal balaie la carte ; vertical, c'est un défilement
      if (Math.abs(dx) > Math.abs(dy)) {
        clearTimeout(timer);
        swiping = true; gestureActive = true;
        // elle part d'où elle est, à partir d'ici : pas de saut
        x = fromX = swipeX(row); grabX = ev.clientX;
        speed.add(ev.clientX);
        setSwipe(row, x);
      } else { cancel(); if (wasOpen) closeSwiped(); }
    };
    pressing = true;
    if (!wasOpen && !onPlay && (canDrag || menu)) timer = setTimeout(begin, canDrag ? LIFT_WAIT : MENU_WAIT);
    window.addEventListener('pointermove', watch);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
  list.addEventListener('click', (e) => {
    if (suppressClick) { e.stopPropagation(); e.preventDefault(); suppressClick = false; }
  }, true);
  // l'iPhone ne tient compte que d'un écouteur déjà en place au début du toucher : sans lui, il peut prendre
  // le geste pour un défilement et l'interrompre, et la carte revient d'où elle vient
  list.addEventListener('touchmove', (e) => { if (gestureActive && e.cancelable) e.preventDefault(); }, { passive: false });
  // jamais le menu du navigateur ; le nôtre au clic droit et avec la touche Menu (au doigt, voir holdMenu)
  list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const row = e.target.closest('.swipe-face')?.parentElement;
    if (!menu || !row || selecting || pop || pressing || gestureActive || e.pointerType === 'touch' || e.target.closest('input, textarea')) return;
    const r = row.getBoundingClientRect(), { clientX: x, clientY: y } = e;
    closeSwiped();
    openPop(menu(row.dataset.id), x > r.left && x < r.right && y > r.top && y < r.bottom ? { left: x, right: x, top: y, bottom: y } : row, { id: row.dataset.id });
  });
}

/* ---------- Petit menu ----------
   Ouvert par ⋯, sous le bouton, ou en gardant l'appui sur une carte. Fermer : toucher ailleurs, Échap ou le retour du téléphone. */
const LIFT_WAIT = 250, MENU_WAIT = 430; // appui sur une carte : elle se soulève vite, puis son menu s'ouvre si le doigt ne bouge pas
let pop = null; // { el, id (carte concernée), held (le doigt n'a pas encore quitté l'écran), moving (il s'ouvre encore : la page attendra juste après, pour ne pas gêner son mouvement), from (où rendre le focus) }
const moreHTML = (hidden) => `<button class="icon-btn ${hidden ? 'is-hidden' : ''}" data-more aria-haspopup="menu" aria-label="${t('moreOptions')}">${ICON.more}</button>`;
// items : { icon, label, run, danger, split (trait au-dessus) } ; at : un élément, ou un point { left, right, top, bottom }
function openPop(items, at, { id = null, held = false } = {}) {
  closePop();
  hideToast($('.toast'));
  const el = document.createElement('div');
  el.className = 'pop-backdrop' + (at.getBoundingClientRect ? '' : ' quick'); // clic droit : visible dès la première image
  const lift = held ? liftCard(at) : null;
  el.innerHTML = `<div class="pop" role="menu" tabindex="-1">${items.map((i, k) => `<button role="menuitem" class="${i.danger ? 'danger' : ''} ${i.split && k ? 'split' : ''}">${ICON[i.icon]}<span>${esc(i.label)}</span></button>`).join('')}</div>`;
  document.body.appendChild(el);
  const box = el.firstChild, buttons = [...box.children], isPoint = !at.getBoundingClientRect, r = lift?.rect || (isPoint ? at : at.getBoundingClientRect());
  if (lift) {
    el.classList.add('lifted');
    el.prepend(lift.el);
    el.insertAdjacentHTML('afterbegin', '<div class="pop-dim"></div>');
  }
  const gap = isPoint ? 2 : 8, w = box.offsetWidth, h = box.offsetHeight;
  const low = r.bottom + gap + h > innerHeight - 12; // pas la place en dessous : au-dessus
  const x = isPoint && r.left + w < innerWidth - 12 ? r.left : r.right - w;
  box.style.left = Math.max(12, Math.min(x, innerWidth - w - 12)) + 'px';
  box.style.top = Math.max(12, low ? r.top - gap - h : r.bottom + gap) + 'px';
  box.style.transformOrigin = `${x === r.left ? 'left' : 'right'} ${low ? 'bottom' : 'top'}`;
  let down = false; // le clic qui suit l'appui long ne compte pas : il faut un nouveau toucher
  el.addEventListener('pointerdown', () => { down = true; });
  el.addEventListener('click', (e) => {
    if (e.detail && !down) return;
    const item = items[buttons.indexOf(e.target.closest('button'))];
    if (!item && box.contains(e.target)) return;
    if (item) el.classList.add('done');
    closePop();
    item?.run();
  });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', () => closePop(), { passive: true }); // la page défile dessous
  el.addEventListener('keydown', (e) => {
    const k = buttons.indexOf(document.activeElement), n = buttons.length;
    const to = { ArrowDown: (k + 1) % n, ArrowUp: (Math.max(k, 0) - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    buttons[to].focus();
  });
  pop = { el, id, held, from: keyedOn() };
  markPop();
  // la page est mise en attente juste après, pour ne pas retarder le menu (le fond arrête déjà les touchers)
  if (!held) { buttons[0].focus({ preventScroll: true }); settlePop(); }
}
const cardOf = (id) => $(`.w-row[data-id="${id}"], .ex-row[data-id="${id}"], .s-item[data-id="${id}"]`);
function markPop() { if (pop?.id && pop.el.matches('.lifted')) cardOf(pop.id)?.classList.add('is-lifted'); } // au clic droit, la carte ne change pas
// Appui long : une copie de la carte reste soulevée au-dessus de la page assombrie, d'où qu'elle en soit de son mouvement ; la vraie est cachée dessous
function liftCard(row) {
  const b = row.getBoundingClientRect(), w = row.offsetWidth, h = row.offsetHeight, left = b.left + (b.width - w) / 2, top = b.top + (b.height - h) / 2;
  const el = document.createElement('div'), copy = row.cloneNode(true);
  copy.removeAttribute('style'); // elle garde l'aspect d'une carte soulevée
  el.className = 'pop-card';
  el.inert = true;
  Object.assign(el.style, { left: left + 'px', top: top + 'px', width: w + 'px' });
  el.style.setProperty('--from', b.width / w);
  el.append(copy);
  return { el, rect: { left, top, right: left + w, bottom: top + h } };
}
function closePop({ now = false } = {}) { // now : la carte repart avec le doigt, rien ne doit la retenir
  if (!pop) return;
  const { el, id, from } = pop;
  pop = null;
  if (id) cardOf(id)?.classList.remove('is-lifted');
  if (now) el.remove(); else fadeAway(el, el.matches('.lifted') ? 260 : 140);
  syncLayers();
  if (from?.isConnected) from.focus({ preventScroll: true }); else if (el.contains(document.activeElement)) document.activeElement.blur();
  catchUp();
}
// écran tourné ou fenêtre élargie : la carte n'est plus là où le menu s'est ouvert (la hauteur seule change quand le clavier du téléphone se ferme)
let popWidth = innerWidth;
window.addEventListener('resize', () => { if (innerWidth !== popWidth) closePop(); popWidth = innerWidth; });
function settlePop() {
  const p = pop;
  p.moving = true;
  syncLayers();
  setTimeout(() => {
    if (pop !== p) return;
    p.moving = false;
    if (!p.el.contains(document.activeElement)) $('.pop', p.el).focus({ preventScroll: true }); // au doigt : pas de cadre autour du premier choix
    syncLayers();
  }, 300);
}
// La carte est déjà soulevée : le doigt immobile ouvre son menu, qui reste une fois le doigt levé. S'il bouge, le menu se ferme et la carte le suit.
function holdMenu(row, menu, x, y, wait) {
  const timer = setTimeout(() => { if (row.isConnected) openPop(menu(row.dataset.id), row, { id: row.dataset.id, held: true }); }, wait);
  const move = (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) { stop(); closePop({ now: true }); } };
  const up = () => {
    stop();
    if (!pop) return;
    pop.held = false;
    settlePop();
  };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
// actions : { remove(ids), copy(ids), move(from, to), play(id) }, les trois dernières facultatives
const cardMenu = (id, { copy, remove, play: start }) => [
  ...(start?.(id) || []),
  ...(copy ? [{ icon: 'copy', label: t('duplicate'), run: () => copy(new Set([id])), split: true }] : []),
  { icon: 'trash', label: t('delete'), run: () => remove(new Set([id])), danger: true },
];

/* ---------- Modifier une liste ----------
   Accueil et exercices de l'éditeur. Un toucher coche une carte, les boutons du bas agissent sur toutes celles cochées ;
   la poignée ≡ déplace la carte tout de suite (au clavier : ↑ et ↓). Pour en cocher plusieurs à la suite : glisser sur les ronds,
   ou Maj + clic (au clavier : Maj + Espace). Le reste de la page attend.
   Fermer : la croix, un toucher dans le vide, le retour du téléphone, ou Échap (qui décoche d'abord, s'il y a de quoi). */
let selecting = null; // { list, ids, from (la dernière carte cochée ou décochée, d'où part une suite), end (où la suite s'arrête), actions, behind (ce qui attend), ui (barre du haut et boutons du bas), quick (sélection au clavier hors de Modifier, voir selectFrom) }
function editPage() {
  if (onHome()) startSelect($('.list'), homeActions);
  else if (draft?.exercises.length) startSelect($('#ex-list'), exActions);
}
// Au clavier (Maj + ↑ ↓, Ctrl + A), on sélectionne depuis la carte où l'on est sans ouvrir Modifier : la page reste comme elle est,
// les cartes choisies ressortent. Sans carte encadrée, on part de la première visible. Rend cette carte, s'il y en a une
function selectFrom() {
  if (layers()) return null;
  const at = document.activeElement?.closest?.('.w-row, .ex-row'), all = [...($('.list, #ex-list', app)?.children || [])];
  const row = at || all.find((li) => li.getBoundingClientRect().top > 60) || all.at(-1);
  if (!row || row.inert) return null;
  if (openDur) closeDuration();
  closeSwiped();
  if (!at) ($('.info, .ex-name', row) || $('.ex-dur', row)).focus({ preventScroll: true });
  selecting = { list: row.parentElement, ids: new Set(), from: null, quick: true, actions: onHome() ? homeActions : exActions, behind: [], ui: [] };
  return row;
}
// Tout autre geste ou touche enlève cette sélection, puis agit comme d'habitude
window.addEventListener('pointerdown', () => { if (selecting?.quick) endSelect(); }, true);
window.addEventListener('keydown', (e) => {
  if (!selecting?.quick) return;
  const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown', cmd = e.ctrlKey || e.metaKey;
  if (['Shift', 'Alt', 'Control', 'Meta', 'Escape', 'Delete', 'Backspace'].includes(e.key)) return;
  if (vertical ? e.shiftKey !== e.altKey && !cmd : cmd && !e.altKey && !e.shiftKey && 'acxv'.includes(e.key.toLowerCase())) return;
  endSelect();
}, true);
function startSelect(list, actions) {
  if (selecting || !list?.isConnected) return;
  const framed = keyedOn()?.closest('.w-row, .ex-row'); // la carte où l'on était au clavier
  closeSwiped();
  const behind = [...app.children, ...pageParts()].filter((el) => !el.inert && !el.matches('.screen, .list, .ex-list'));
  behind.forEach((el) => { el.inert = true; });
  const settle = slideTexts(list);
  for (const face of list.querySelectorAll('.swipe-face')) {
    for (const el of face.children) el.inert = true;
    const name = esc($('h2, .ex-name, .pause-label', face).textContent);
    face.insertAdjacentHTML('afterbegin', `<div class="pick" role="checkbox" tabindex="0" aria-checked="false" aria-label="${name}">${ICON.check}</div>`);
    bindPick(face.firstElementChild, list);
    if (list.children.length > 1) {
      face.insertAdjacentHTML('beforeend', `<button class="grip" aria-label="${t('move')} : ${name}">${ICON.grip}</button>`);
      bindGrip(face.lastElementChild, list, actions.move);
    }
  }
  app.insertAdjacentHTML('beforeend', `
    <div class="select-head"><div class="bar">
      <button class="icon-btn" data-select-end aria-label="${t('close')}">${ICON.close}</button>
      <div class="title-sm" aria-live="polite"></div>
      <button class="select-all" data-select-all></button>
    </div></div>`);
  const bar = `
    <div class="bottom-bar select-bar"><div class="inner"><button class="btn" data-select-copy>${ICON.copy} ${t('duplicate')}</button><button class="btn danger" data-select-delete>${ICON.trash} ${t('delete')}</button></div></div>`;
  // en deux colonnes, les boutons suivent la liste
  const below = WIDE.matches && list.closest('.col');
  if (below) list.insertAdjacentHTML('afterend', bar); else app.insertAdjacentHTML('beforeend', bar);
  selecting = { list, ids: new Set(), from: null, actions, behind, ui: ['.select-head', '.select-bar'].map((x) => app.querySelector(x + ':not([inert])')) };
  app.classList.add('selecting');
  settle();
  for (const el of selecting.ui) play(el, [{ opacity: 0, transform: el.matches('.select-bar') ? 'translateY(24px)' : 'none' }, {}], 220, 'cubic-bezier(.2,.8,.2,1)');
  updateSelect();
  const first = $('.pick', list);
  Object.assign(selecting, { start: first, came: framed?.dataset.id });
  first.focus({ preventScroll: true });
  const now = selecting;
  list.addEventListener('focusin', () => { now.start = null; }, { once: true }); // on est allé sur une autre carte
  // des exercices cachés plus bas : la liste monte sous la barre
  if (list.getBoundingClientRect().bottom > innerHeight - 100) $('.section-title')?.scrollIntoView({ block: 'start', behavior: calmMotion() ? 'auto' : 'smooth' });
  syncLayers();
}
// Les textes et les durées glissent de leur ancienne place à la nouvelle quand les ronds et les poignées arrivent ou partent
const SETTLE = 'cubic-bezier(.2,.8,.2,1)';
const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }; // le reste n'a pas besoin de bouger
function slideTexts(list) {
  const old = [...list.querySelectorAll('.info, .ex-name, .pause-label, .ex-time')].filter(onScreen).map((el) => [el, el.getBoundingClientRect().left]);
  return () => {
    const moved = old.map(([el, x]) => [el, x - el.getBoundingClientRect().left]);
    for (const [el, dx] of moved) if (dx) play(el, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], 260, SETTLE);
  };
}
function updateSelect() {
  const { list, ids, quick, ui: [head, foot] } = selecting;
  for (const row of list.children) {
    const on = ids.has(row.dataset.id);
    row.classList.toggle('picked', on);
    if (!quick) $('.pick', row).setAttribute('aria-checked', on);
  }
  if (quick) return;
  $('.title-sm', head).textContent = ids.size ? t('selected', { n: ids.size }) : t('editWorkout');
  $('[data-select-all]', head).textContent = t(ids.size === list.children.length ? 'selectNone' : 'selectAll');
  for (const b of foot.querySelectorAll('.btn')) b.disabled = !ids.size;
}
function endSelect() {
  if (!selecting) return;
  const { list, behind, ui, quick, start, came } = selecting, focused = app.contains(document.activeElement);
  const at = keyedOn(), framed = at && at !== start ? at.closest('.w-row, .ex-row')?.dataset.id : came; // la carte où l'on est allé au clavier, sinon celle d'où l'on vient
  selecting = null;
  if (quick) {
    for (const row of list.children) row.classList.remove('picked');
    catchUp();
    return;
  }
  const settle = slideTexts(list), all = [...list.querySelectorAll('.pick, .grip')], tools = all.filter(onScreen), plays = [...list.querySelectorAll('.play-btn')];
  // les ronds et les poignées s'effacent sur place, sans plus compter dans la carte
  const spots = tools.map((el) => [el.offsetLeft, el.offsetTop]);
  tools.forEach((el, i) => {
    Object.assign(el.style, { position: 'absolute', margin: 0, left: spots[i][0] + 'px', top: spots[i][1] + 'px', pointerEvents: 'none', animation: 'none' });
    play(el, [{}, { opacity: 0, transform: 'scale(.6)' }], 180, 'ease-out').onfinish = () => el.remove();
  });
  all.filter((el) => !tools.includes(el)).forEach((el) => el.remove());
  app.classList.remove('selecting');
  behind.forEach((el) => { el.inert = false; });
  for (const row of list.children) {
    row.classList.remove('picked');
    for (const el of $('.swipe-face', row).children) el.inert = tools.includes(el);
  }
  settle();
  for (const el of plays.filter(onScreen)) play(el, [{ opacity: 0, transform: 'scale(.6)' }, {}], 260, SETTLE);
  for (const el of ui) {
    el.inert = true;
    play(el, [{}, { opacity: 0, transform: el.matches('.select-bar') ? 'translateY(24px)' : 'none' }], el.matches('.select-bar') ? 200 : 120, 'ease-out').onfinish = () => el.remove();
  }
  // sur la carte où l'on était, sinon rien n'est entouré
  if (framed && cardOf(framed)) focusCard(framed); else if (focused) document.activeElement.blur();
  syncLayers();
  catchUp();
}
// un clic pendant ce temps ; faux si la page est dans son état normal
// Coche (ou décoche) une carte ; ce qui était coché à ce moment-là est gardé : une suite part de là et peut encore changer de longueur
function pickRow(id) {
  const { ids } = selecting;
  if (!ids.delete(id)) ids.add(id);
  selecting.from = { id, on: ids.has(id), base: new Set(ids) };
  selecting.end = id;
  updateSelect();
}
function pickAll(on) {
  const { list, ids } = selecting;
  ids.clear();
  if (on) for (const row of list.children) ids.add(row.dataset.id);
  selecting.from = null;
  updateSelect();
}
// Ctrl + A, ou Cmd + A sur Mac : tout cocher, aussi hors de Modifier, à l'accueil et dans un entraînement. Dans l'historique, et dans un champ, le raccourci garde son rôle habituel
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'a' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || P) return;
  if (e.target.matches?.('input, textarea') && !(e.target.id === 'add-input' && !e.target.value)) return; // le champ d'ajout vide n'a rien à sélectionner
  if (!selecting && (gestureActive || !selectFrom())) return;
  e.preventDefault();
  if (!gestureActive) pickAll(true);
});
// Ctrl (ou Cmd) + C : retenir les cartes cochées, ou hors de Modifier celle où l'on est (↑ ↓) ; + X : pareil, en les retirant ;
// + V : les coller juste après la dernière cochée ou celle où l'on est, sinon à la fin. Des exercices se collent aussi dans un autre entraînement
// Supprime ce qui est coché, au clavier : on continue sur la carte suivante
function removePicked() {
  const { actions, ids, list } = selecting, last = [...list.children].filter((row) => ids.has(row.dataset.id)).at(-1);
  endSelect();
  if (last) focusCard(last.dataset.id);
  stayOnCard(() => actions.remove(ids));
}
let clip = null; // { actions, items, cut, last (la dernière carte collée) }
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ((k !== 'c' && k !== 'x' && k !== 'v') || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.target.matches?.('input, textarea')) return;
  if (P || layers() > (selecting ? 1 : 0) || pop || gestureActive) return;
  const actions = onHome() ? homeActions : draft && $('#ex-list') ? exActions : null;
  const at = !selecting && document.activeElement?.closest?.('.w-row, .ex-row');
  if (k === 'x') {
    const ids = selecting ? selecting.ids : new Set(at ? [at.dataset.id] : []);
    if (!ids.size || !actions || e.repeat || String(getSelection())) return;
    e.preventDefault();
    clip = { actions, items: actions.take(ids), cut: true };
    closeSwiped();
    if (selecting) removePicked(); else { focusCard(at.dataset.id); stayOnCard(() => actions.remove(ids)); }
    return;
  }
  if (k === 'c' && at && actions) {
    if (String(getSelection())) return; // du texte est sélectionné : c'est lui que l'on copie
    e.preventDefault();
    const { id } = at.dataset;
    clip = { actions, items: actions.take(new Set([id])) };
    play($('.swipe-face', at), [{}, { transform: 'scale(.98)' }, {}], 240, 'ease-out'); // elle réagit : c'est copié
    return;
  }
  if (k === 'c') {
    if (!selecting?.ids.size) return;
    e.preventDefault();
    const { actions, ids, list, ui: [head] } = selecting, items = actions.take(ids);
    clip = { actions, items };
    // rien d'autre ne change à l'écran : le titre le dit un instant, et les ronds cochés réagissent
    if (selecting.quick) {
      for (const el of list.querySelectorAll('.picked .swipe-face')) play(el, [{}, { transform: 'scale(.98)' }, {}], 240, 'ease-out');
      return;
    }
    const title = $('.title-sm', head);
    title.textContent = t('copied', { n: items.length });
    play(title, [{ opacity: 0 }, {}], 200, 'ease-out');
    for (const el of list.querySelectorAll('.picked .pick')) play(el, [{}, { transform: 'scale(1.2)' }, {}], 260, 'ease-out');
    const now = selecting;
    setTimeout(() => { if (selecting === now) updateSelect(); }, 1400);
    return;
  }
  if (!clip || clip.actions !== actions || e.repeat) return;
  e.preventDefault();
  // la carte où l'on est, si son cadre se voit (pas après un simple clic), ou celle que l'on vient de coller
  const here = document.activeElement, row0 = here?.closest('.w-row, .ex-row'), framed = row0 && (here.matches(':focus-visible') || row0.dataset.id === clip.last) ? row0 : null;
  const under = (selecting?.ids.size ? [...selecting.list.children].filter((row) => selecting.ids.has(row.dataset.id)).at(-1) : framed)?.dataset?.id;
  endSelect();
  closeSwiped();
  const last = clip.last = actions.paste(clip.items, under, clip.cut);
  if (under) pastedUnder.set(last, under);
  const row = cardOf(last);
  focusCard(last); // on est sur la copie : ↑ ↓ et Ctrl + V repartent d'elle
  row.scrollIntoView({ block: 'nearest', behavior: calmMotion() ? 'auto' : 'smooth' });
});
// De la dernière carte touchée jusqu'à celle-ci : toutes pareilles, les autres comme avant
function pickUpTo(id) {
  const { list, ids, from } = selecting, all = [...list.children].map((row) => row.dataset.id);
  const a = all.indexOf(from?.id), b = all.indexOf(id);
  if (a < 0 || b < 0) { pickRow(id); return; }
  selecting.end = id;
  ids.clear();
  for (const x of from.base) ids.add(x);
  for (const x of all.slice(Math.min(a, b), Math.max(a, b) + 1)) if (from.on) ids.add(x); else ids.delete(x);
  updateSelect();
}
// Glisser sur les ronds : chaque carte traversée fait comme la première ; revenir en arrière la rend comme avant
function bindPick(pick, list) {
  const id = pick.closest('.swipe-face').parentElement.dataset.id;
  pick.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.shiftKey || e.ctrlKey || !e.isPrimary || gestureActive || !selecting) return;
    gestureActive = true;
    const mine = selecting, before = new Set(mine.ids), was = mine.from, startY = e.clientY;
    let y = startY, last = null, stopScroll = null;
    const update = () => {
      if (selecting !== mine) return; // fermé entre-temps
      if (!stopScroll) {
        if (Math.abs(y - startY) <= 8) return;
        pickRow(id);
        last = id;
        stopScroll = edgeScroll(startY, () => y, update);
      }
      const rows = [...list.children], to = (rows.find((row) => y < row.getBoundingClientRect().bottom) || rows.at(-1)).dataset.id;
      if (to !== last) { last = to; pickUpTo(to); }
    };
    const move = (ev) => { if (ev.isPrimary) { y = ev.clientY; update(); } };
    const end = (ev) => {
      if (!ev.isPrimary) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      gestureActive = false;
      if (!stopScroll) { if (!selecting) catchUp(); return; } // un simple toucher : le clic s'en charge
      if (ev.type === 'pointerup') { y = ev.clientY; update(); }
      stopScroll();
      muteNextClick();
      if (selecting !== mine) { catchUp(); return; }
      if (ev.type === 'pointercancel') { // interrompu par le téléphone : comme si de rien n'était
        mine.ids.clear();
        for (const x of before) mine.ids.add(x);
        mine.from = was;
        updateSelect();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}
// Maj + clic ne sélectionne pas le texte de la page
document.addEventListener('mousedown', (e) => { if (selecting && e.shiftKey) e.preventDefault(); });
function selectClick(tgt, shift = false) { // shift : jusqu'à cette carte
  if (!selecting) return false;
  const { list, ids, actions } = selecting;
  const act = tgt.closest('[data-select-delete]') ? actions.remove : tgt.closest('[data-select-copy]') ? actions.copy : null;
  if (tgt.closest('[data-select-end]')) endSelect();
  else if (tgt.closest('.grip')) return true;
  else if (act) { endSelect(); act(ids); }
  else if (tgt.closest('[data-select-all]')) {
    pickAll(ids.size < list.children.length);
  } else {
    const id = tgt.closest('.w-row, .ex-row')?.dataset.id;
    if (id) { if (shift) pickUpTo(id); else pickRow(id); }
    else if (![tgt, downTarget].some((el) => el?.closest('.list, .ex-list, .select-head, .select-bar'))) endSelect(); // dans le vide ; entre deux cartes, on visait une carte
  }
  return true;
}
// à côté ou en dessous de la page, où elle ne reçoit pas les clics
document.addEventListener('click', (e) => { if (selecting && (e.target === document.body || e.target === document.documentElement)) selectClick(e.target); });
// la rangée change de place sans redessiner la liste
function placeRow(list, onMove, from, to) {
  onMove(from, to);
  list.insertBefore(list.children[from], list.children[to > from ? to + 1 : to] || null);
  [...list.querySelectorAll('.num')].filter((n) => n.textContent).forEach((n, i) => { n.textContent = i + 1; });
  markUnused();
}
// Alt + ↑ ↓ : cette carte d'un rang ; cochée, toutes celles cochées avec elle. Au bout, les autres viennent se ranger contre elle
function movePicked(row, by) {
  const { list, ids, actions } = selecting, before = rowTops(list);
  const all = ids.has(row.dataset.id) ? [...list.children].filter((li) => ids.has(li.dataset.id)) : [row];
  if (by > 0) all.reverse();
  let edge = by < 0 ? 0 : list.children.length - 1;
  asOneStep(() => {
    for (const li of all) {
      const from = [...list.children].indexOf(li);
      if (from === edge) { edge -= by; continue; } // déjà au bout
      placeRow(list, actions.move, from, from + by);
    }
  });
  row.scrollIntoView({ block: 'nearest' }); // avant de glisser : c'est sa place d'arrivée qui doit se voir
  slideRows(list, before);
}
function bindGrip(grip, list, onMove) {
  const row = grip.closest('.swipe-face').parentElement;
  const place = (from, to) => placeRow(list, onMove, from, to);
  grip.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || !e.isPrimary || gestureActive) return;
    gestureActive = true;
    startDragSort(list, row, e.clientY, (from, to) => {
      gestureActive = false;
      if (!list.isConnected) { catchUp(); return; } // on est parti ailleurs entre-temps
      restRows(list, () => { if (to !== from) place(from, to); });
      if (!selecting) catchUp();
    });
  });
  grip.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const from = [...list.children].indexOf(row), to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (gestureActive || to < 0 || to >= list.children.length) return;
    const before = rowTops(list);
    place(from, to);
    row.scrollIntoView({ block: 'nearest' });
    slideRows(list, before);
    grip.focus({ preventScroll: true });
  });
}

// Déplace un entraînement : seule sa position change (entre ses deux nouveaux voisins)
// from, to : rangs à l'écran ; la liste a pu changer pendant le geste (synchronisation), on se repère donc aux voisins affichés
function moveWorkout(from, to) {
  const ids = [...$('.list').children].map((li) => li.dataset.id);
  const [id] = ids.splice(from, 1);
  const w = workouts.find((x) => x.id === id);
  if (!w) return; // supprimé ailleurs entre-temps
  workouts.splice(workouts.indexOf(w), 1);
  const above = workouts.findIndex((x) => x.id === ids[to - 1]), below = workouts.findIndex((x) => x.id === ids[to]);
  to = above >= 0 ? above + 1 : below >= 0 ? below : Math.min(to, workouts.length);
  workouts.splice(to, 0, w);
  const before = workouts[to - 1], after = workouts[to + 1], was = w.position;
  w.position = before && after ? (before.position + after.position) / 2
    : before ? before.position + 1000
    : after ? after.position - 1000 : 0;
  w.updatedAt = Date.now();
  w.dirty = true;
  saveWorkouts();
  scheduleSync();
  addStep(moveStep(w.id, was, w.position));
}

/* =========================================================
   Historique
   Chaque séance terminée est gardée sur cet appareil : { id, at (heure de fin), w (entraînement), name, secs, user }.
   Une séance passée en sautant plus de la moitié du temps prévu ne compte pas.
   user : le compte à qui elle appartient. Après une déconnexion, ses séances ne sont plus affichées, et reviennent à la
   reconnexion ; celles faites sans compte rejoignent le compte qui se connecte, comme les entraînements.
   ========================================================= */
const KEY_HISTORY = 'chrono.history.v1', KEY_OWNER = 'chrono.owner.v1';
const loadHistory = () => { try { return JSON.parse(localStorage.getItem(KEY_HISTORY)) || []; } catch { return []; } };
const saveHistory = (list) => { try { localStorage.setItem(KEY_HISTORY, JSON.stringify(list)); } catch { /* plus de place */ } };
// suppressions à envoyer au compte
const KEY_HISTORY_DELETES = 'chrono.history.deleted.v1';
const loadHistoryDeletes = () => { try { return JSON.parse(localStorage.getItem(KEY_HISTORY_DELETES)) || []; } catch { return []; } };
const saveHistoryDeletes = (ids) => localStorage.setItem(KEY_HISTORY_DELETES, JSON.stringify(ids));
// gardé à part de « user », inconnu hors ligne ou quand la session a expiré
const owner = () => localStorage.getItem(KEY_OWNER);
const mySessions = () => loadHistory().filter((s) => (s.user ?? null) === owner()).sort((a, b) => b.at - a.at);
function ownHistory() {
  localStorage.setItem(KEY_OWNER, user.id);
  const list = loadHistory();
  if (list.some((s) => !s.user)) saveHistory(list.map((s) => (s.user ? s : { ...s, user: user.id })));
}
function addSession(w, secs, at) {
  const id = uid();
  saveHistory([...loadHistory(), { id, at: Math.round(at), w: w.id, name: w.name || t('untitled'), secs: Math.round(secs), user: owner() }]);
  scheduleSync();
  return id;
}

// Périodes : début (compris) et fin (non comprise) de la semaine, du mois ou de l'année qui contient ce jour
const UNITS = ['week', 'month', 'year'];
function period(unit, ts) {
  const d = new Date(ts), y = d.getFullYear(), m = d.getMonth();
  if (unit === 'year') return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
  if (unit === 'month') return [new Date(y, m, 1), new Date(y, m + 1, 1)];
  const monday = d.getDate() - (d.getDay() + 6) % 7;
  return [new Date(y, m, monday), new Date(y, m, monday + 7)];
}
const within = (list, [from, to]) => list.filter((s) => s.at >= from && s.at < to);
const monthCount = () => within(mySessions(), period('month', Date.now())).length;

const capital = (s) => s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);
// créer un format de date est lent : chacun ne l'est qu'une fois
const dateFormats = new Map();
function dateFormat(o) {
  const key = lang + JSON.stringify(o);
  if (!dateFormats.has(key)) dateFormats.set(key, new Intl.DateTimeFormat(lang, o));
  return dateFormats.get(key);
}
const fmtDate = (d, o) => capital(dateFormat(o).format(d));
function periodTitle(unit, [from, to]) {
  if (unit === 'year') return String(from.getFullYear());
  if (unit === 'month') return fmtDate(from, { month: 'long', year: 'numeric' });
  const last = new Date(to - 1), now = new Date().getFullYear();
  const o = { day: 'numeric', month: from.getMonth() === last.getMonth() ? 'long' : 'short' };
  if (from.getFullYear() !== now || last.getFullYear() !== now) o.year = 'numeric';
  return dateFormat(o).formatRange(from, last);
}
function dayLabel(ts) {
  const day = (x) => { const d = new Date(x); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const ago = day(Date.now()) - day(ts);
  if (ago === 0 || ago === 1) return capital(new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-ago, 'day'));
  return fmtDate(ts, { weekday: 'long', day: 'numeric', month: 'long' });
}
// temps passé, à la minute : « 22 min », « 1 h 5 min » ; short : « 1 h 05 », dans les graphiques, où une colonne est très étroite
function fmtTotal(secs, short = false) {
  const m = secs ? Math.max(1, Math.round(secs / 60)) : 0;
  if (m < 60) return `${m}\u00a0min`;
  return short ? `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}` : fmtHours(m);
}
const sumSecs = (list) => list.reduce((n, s) => n + s.secs, 0);

// Jours d'entraînement de la semaine (avec leur durée) ou du mois, ou temps de chaque mois de l'année.
// Un jour ou un mois où l'on s'est entraîné est un bouton.
function sessionsViz(unit, list, from, to) {
  const letter = (d, o) => dateFormat(o).format(d);
  if (unit === 'year') {
    const months = Array.from({ length: 12 }, (_, i) => new Date(from.getFullYear(), i, 1))
      .map((d) => { const l = within(list, period('month', d)); return { d, n: l.length, secs: sumSecs(l) }; });
    const max = Math.max(...months.map((m) => m.secs)), top = months.findIndex((m) => m.secs === max);
    if (!max) return '';
    return `<div class="s-viz s-year">${months.map(({ d, n, secs }, i) => {
      const inner = `<span class="s-bar">${n ? `<i style="height:${Math.max(3, secs / max * 100)}%">${i === top ? `<em>${fmtTotal(secs, true)}</em>` : ''}</i>` : ''}</span><small>${letter(d, { month: 'narrow' })}</small>`;
      return n ? `<button data-month="${+d}" title="${fmtTotal(secs)}" aria-label="${fmtDate(d, { month: 'long' })}, ${t('sessions', { n })}, ${fmtTotal(secs)}">${inner}</button>`
        : `<span aria-hidden="true">${inner}</span>`;
    }).join('')}</div>`;
  }
  const y = from.getFullYear(), m = from.getMonth(), today = new Date().toDateString();
  const days = [];
  for (let i = 0, d = from; d < to; d = new Date(y, m, from.getDate() + ++i)) days.push(d);
  const heads = days.slice(0, 7).map((_, i) => letter(new Date(2024, 0, 1 + i), { weekday: 'narrow' })); // le 1er janvier 2024 est un lundi
  const blanks = '<span></span>'.repeat((from.getDay() + 6) % 7);
  return `<div class="s-viz s-days s-${unit}">${heads.map((h) => `<small aria-hidden="true">${h}</small>`).join('')}${blanks}${days.map((d) => {
    const l = list.filter((s) => new Date(s.at).toDateString() === d.toDateString());
    const cls = d.toDateString() === today ? 'today' : d > Date.now() ? 'later' : '';
    const inner = `<b>${d.getDate()}</b>${unit === 'week' ? `<em>${l.length ? fmtTotal(sumSecs(l), true) : ''}</em>` : ''}`;
    return l.length ? `<button class="on ${cls}" data-day="${d.toDateString()}" aria-label="${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${t('sessions', { n: l.length })}, ${fmtTotal(sumSecs(l))}">${inner}</button>`
      : `<span class="${cls}">${inner}</span>`;
  }).join('')}</div>`;
}
// toucher un jour amène à ses séances dans la liste, un instant colorées
function showDay(day) {
  const ids = mySessions().filter((s) => new Date(s.at).toDateString() === day).map((s) => s.id);
  const rows = [...document.querySelectorAll('.s-item')].filter((r) => ids.includes(r.dataset.id));
  rows[0]?.scrollIntoView({ block: 'center', behavior: calmMotion() ? 'auto' : 'smooth' });
  const tint = 'color-mix(in srgb, var(--work) 28%, var(--bg))';
  for (const r of rows) $('.s-row', r).animate([{ backgroundColor: tint }, { backgroundColor: tint, offset: .5 }, {}], { duration: 1400, easing: 'ease-out' });
}
// tout ce qui appartient à la période, et bouge donc ensemble ; les flèches et le choix semaine/mois/année restent en place
const periodParts = (root = app) => [...root.querySelectorAll('.s-nav h2 span, .s-sum, .s-viz, .s-list, .s-none')];
// autre période : elle arrive d'un bloc, du côté où l'on va, pendant que l'ancienne sort de l'autre. Même moment vu de plus près ou de plus loin :
// le titre, les totaux et le graphique apparaissent, et la suite glisse à sa nouvelle place
let drawn = null; // { unit, from } à l'écran
const PERIOD_TIME = 320, PERIOD_EASE = 'cubic-bezier(.22,1,.36,1)';
let handover = null; // la période lâchée par les doigts : { view, page } de la voisine, déjà prête, et { path } le chemin qui lui reste (trackpad), ou { thrown } l'animation en cours (doigt)
let arriving = null; // termine le changement une fois la période à sa place, ou plus tôt s'il le faut
const arrive = (e) => { while (arriving) arriving(e); };
// la fin du mouvement, de « from » jusqu'à 0 : elle part exactement à la vitesse des doigts et se pose sans traîner
// (une arrivée trop lente avance pixel par pixel, et se voit). Rend ses positions, une toutes les 1/60 s.
function landing(from, speed) {
  const far = Math.abs(from);
  if (far < 1) return [from, 0]; // déjà arrivée : la vitesse qui reste ne la fait pas repartir
  let toward = -speed * Math.sign(from); // vitesse vers l'arrivée
  if (toward < 0) { toward = Math.max(toward, -far / 200); speed = -toward * Math.sign(from); } // elle s'éloignait : à peine un peu plus loin, puis elle revient
  const longest = Math.min(500, 250 + far * .6), ms = toward > 0 ? Math.min(longest, 1.85 * far / toward) : longest;
  const soft = ms >= 200, path = [from], n = Math.max(1, Math.round((soft ? ms : Math.max(200, 2.2 * far / toward)) * .06)), time = n / .06;
  for (let i = 1; i < n; i++) {
    const u = i / n;
    path.push(soft
      ? from * (1 - 10 * u ** 3 + 15 * u ** 4 - 6 * u ** 5) + speed * time * (u - 6 * u ** 3 + 8 * u ** 4 - 3 * u ** 5) // départ et arrivée en douceur
      : from * (1 - u) ** (toward * time / far)); // vite et presque arrivée : elle ne fait que freiner, sans dépasser
  }
  return [...path, 0];
}
// au doigt, la fin du mouvement est une animation du navigateur : elle part à la vitesse du doigt, au moins vivement, puis
// ralentit. Sur téléphone, elle est plus vive et plus fluide que le même mouvement avancé image par image.
function throwCurve(left, speed) {
  const v = Math.max(speed, .01), ms = Math.max(220, Math.min(420, 3 * left / v));
  const slope = Math.max(1.2, Math.min(3.5, v * ms / Math.max(left, 1)));
  return { ms, ease: `cubic-bezier(.25,${(.25 * slope).toFixed(3)},.3,1)` };
}
const pathTime = (path) => (path.length - 1) * 1000 / 60;
// au trackpad, la suite d'un geste, le long de « path » : avancée image par image, comme sous les doigts. Confiée à une animation du
// navigateur, elle se figeait puis sautait dans Safari, qui met une ou deux images à la démarrer
const PARTS_MOVE = 'transform, translate'; // dessinées à part : les déplacer ne redessine rien
const gliding = new WeakMap(); // élément → le mouvement en cours
// start : l'heure de l'image en cours ; sans elle, le mouvement avance dès la prochaine image
function glide(els, path, done, start) {
  const run = { at: 0 }; // at : où elle en est le long de « path »
  for (const el of els) {
    el.getAnimations().forEach((a) => a.cancel());
    gliding.set(el, run);
    el.style.willChange = PARTS_MOVE;
  }
  const show = (at) => {
    run.at = calmMotion() ? Infinity : at;
    const i = Math.floor(run.at), over = run.at >= path.length - 1;
    for (const el of els) {
      if (gliding.get(el) !== run) continue; // un autre mouvement l'a repris
      el.style.transform = over ? (done ? `translateX(${path.at(-1)}px)` : '') : `translateX(${path[i] + (path[i + 1] - path[i]) * (run.at - i)}px)`;
      if (over && !done) { el.style.willChange = ''; gliding.delete(el); }
    }
    if (over) done?.();
    if (!over && els[0]?.isConnected) requestAnimationFrame(step);
  };
  const step = (now) => {
    start ??= now - 1000 / 60;
    show(Math.max(0, now - start) * .06);
  };
  show(0);
  return run;
}
// deux périodes côte à côte, comme deux pages d'un calendrier ; elles ne dépassent pas de la colonne (.sessions dans style.css)
const at = (x) => ({ transform: `translateX(${x}px)` });
// une page d'historique posée par-dessus l'autre, dont on ne voit que la période
// colTop : où est la colonne de gauche à l'écran ; elle y reste quand la page défile, ce que la copie ne sait pas faire
function ghostPage(page, box, colTop) {
  const ghost = document.createElement('div');
  ghost.className = 's-ghost';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(page.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px' });
  ghost.append(page);
  document.body.append(ghost);
  const col = $('.col-l', ghost);
  if (col) {
    col.style.position = 'relative';
    col.style.top = 0; // mesurée sans le décalage qu'elle a quand elle est collée
    col.style.top = colTop - col.getBoundingClientRect().top + 'px';
  }
  return ghost;
}
const colTop = () => $('.col-l', app)?.getBoundingClientRect().top;
const clearGhosts = () => document.querySelectorAll('.s-ghost').forEach((g) => g.remove());
// l'ancienne page, prise telle qu'elle est à l'écran (sous le doigt, ou en plein mouvement) avant d'être remplacée
function keepOldPeriod() {
  const page = $('.sessions', app), box = page.getBoundingClientRect(), { transform, translate, opacity } = getComputedStyle($('.s-sum', page));
  return { page, box, opacity: +opacity, top: colTop(), x: new DOMMatrix(transform).m41 + (parseFloat(translate) || 0) };
}
function leavePeriod({ page, box, top }, dx, { ms, ease, path, glided, frames, at: elapsed = 0 }) {
  clearGhosts();
  if (calmMotion() || path?.length === 1) return; // déjà arrivée
  const ghost = ghostPage(page, box, top);
  if (glided) {
    const parts = periodParts(page);
    for (const el of parts) el.style.translate = '';
    glide(parts, path.map((x) => x - dx), () => ghost.remove()); // retirée dès qu'elle est sortie : remise à sa place, elle couvrirait la nouvelle
  } else for (const el of periodParts(page)) {
    if (!dx && !WIDE.matches && el.matches('.s-list, .s-none')) { el.style.visibility = 'hidden'; continue; } // la nouvelle liste glisse à sa place
    el.style.translate = '';
    el.animate(frames || (dx ? path.map((x) => at(x - dx)) : [{ opacity: 1 }, { opacity: 0 }]), { duration: ms, easing: ease, fill: 'forwards' }).currentTime = elapsed;
  }
  setTimeout(() => ghost.remove(), ms - elapsed);
}
// sur deux colonnes, quel que soit le geste : la page est large, elle ne la traverse pas. Elle change en un fondu, d'un bloc,
// en avançant à peine dans le sens de la flèche (side 1 : période d'après)
const NUDGE = 28; // en px
function fadePeriod(gone, side) {
  leavePeriod(gone, 0, { ms: 130, ease: 'ease-out', frames: [{ ...at(gone.x), opacity: gone.opacity }, { ...at(gone.x - side * NUDGE), opacity: 0 }] });
  for (const el of [...periodParts(), ...app.querySelectorAll('.s-note')]) {
    // elle attend que l'ancienne soit presque partie : leurs textes ne se mélangent pas
    el.animate([{ ...at(side * NUDGE), opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: calmMotion() ? 0 : 330, delay: calmMotion() ? 0 : 90, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
  }
}
function slideViz(old, bottom, gone) {
  const viz = $('.s-viz', app), end = $('.s-list, .s-none', app);
  const { x, box: { width } } = gone, dx = old.unit === drawn.unit ? Math.sign(drawn.from - old.from) * width : 0;
  if (WIDE.matches && !handover) { fadePeriod(gone, Math.sign(dx)); return; }
  // path : le chemin de la nouvelle période ; l'ancienne fait le même, une largeur plus loin
  const motion = !dx ? { ms: 110, ease: 'ease-out' } : { ms: PERIOD_TIME, ease: PERIOD_EASE, path: [x + dx, 0] };
  if (dx && handover?.thrown) Object.assign(motion, handover.thrown); // la même animation, reprise où elle en est
  else if (dx && handover) { motion.path = handover.path; motion.ms = pathTime(motion.path) + 50; motion.glided = true; }
  leavePeriod(gone, dx, motion);
  if (motion.glided) glide(periodParts(), motion.path);
  else for (const el of periodParts()) {
    if (dx) play(el, motion.path.map(at), motion.ms, motion.ease).currentTime = motion.at || 0;
    else if (el !== end) play(el, [{ opacity: 0 }, { opacity: 0, offset: .2 }, { opacity: 1 }], 320, 'ease-out');
  }
  if (!handover) for (const bar of viz?.querySelectorAll('i') || []) play(bar, [{ transform: 'scaleY(0)' }, { transform: 'none' }], 380, 'cubic-bezier(.2,.8,.2,1)');
  if (dx) return;
  const delta = bottom - end.getBoundingClientRect().top;
  if (delta) play(end, [{ transform: `translateY(${delta}px)` }, { transform: 'none' }], 360, PERIOD_EASE);
}

let shown = null; // période affichée : { unit, at }
// redessin demandé par une synchronisation : comme sur l'accueil, jamais sous le doigt ni quand une séance est balayée
let sessionsStale = false;
function refreshSessions() {
  if (P || location.hash !== '#/sessions') return;
  if (onCard()) { sessionsStale = true; return; }
  const y = window.scrollY;
  renderSessions({ keep: true });
  window.scrollTo(0, y);
}
// la page d'une période, celle à l'écran ou sa voisine
function sessionsPage({ unit, at }) {
  const all = mySessions();
  const range = period(unit, at), [from, to] = range;
  const list = within(all, range);
  const card = (tag, attrs, title, sub, value, icon = '', tools = '') =>
    `<${tag} class="s-row ${tools && 'swipe-face'}" ${attrs}><span class="s-info"><b>${title}</b><small>${sub}</small></span>${tools}<span class="s-val">${value}</span>${icon}</${tag}>`;
  let rows;
  if (unit === 'year') {
    // une ligne par mois où l'on s'est entraîné ; la toucher ouvre ce mois
    rows = Array.from({ length: 12 }, (_, i) => new Date(from.getFullYear(), 11 - i, 1))
      .map((d) => [d, within(list, period('month', d))]).filter(([, l]) => l.length)
      .map(([d, l]) => card('button', `data-month="${+d}"`, fmtDate(d, { month: 'long' }), t('sessions', { n: l.length }), fmtTotal(sumSecs(l)), ICON.forward)).join('');
  } else {
    // comme les autres cartes : balayée au doigt, ou survolée à la souris, elle montre sa corbeille
    const trash = (cls, more = '') => `<button class="${cls}" data-del-session ${more} aria-label="${t('deleteSession')}">${ICON.trash}</button>`;
    rows = list.map((s) => `<div class="s-item" data-id="${s.id}">${trash('swipe-btn swipe-del', 'tabindex="-1"')}${
      card('div', 'tabindex="0"', esc(s.name), dayLabel(s.at), fmtTotal(s.secs), '', trash('hover-trash'))}</div>`).join('');
  }
  const html = `
    <div class="screen wide sessions">
      ${navHTML(backHTML())}${!all.length ? `${titleHTML('history')}<div class="empty">${ICON.history}<p>${t('noSessions')}</p></div>` : `
      <div class="cols"><div class="col col-l">${titleHTML('history')}
      <div class="seg-ctl" role="group">${UNITS.map((u) => `<button data-unit="${u}" aria-pressed="${u === unit}">${t(u)}</button>`).join('')}</div>
      <div class="s-nav">
        <button class="icon-btn" data-go="-1" aria-label="${t('earlier')}" ${all.at(-1).at < from ? '' : 'disabled'}>${ICON.back}</button>
        <h2 aria-live="polite"><span>${periodTitle(unit, range)}</span></h2>
        <button class="icon-btn" data-go="1" aria-label="${t('later')}" ${to <= Date.now() ? '' : 'disabled'}>${ICON.forward}</button>
      </div>
      <div class="s-sum">
        <div><b>${list.length}</b><span>${t('sessionsWord', { n: list.length })}</span></div>
        <div><b>${fmtTotal(sumSecs(list))}</b><span>${t('trainingTime')}</span></div>
      </div>
      ${sessionsViz(unit, list, from, to)}
      </div><div class="col col-r">
      ${rows ? `<div class="s-list">${rows}</div>` : `<p class="s-none">${t('noneInPeriod')}</p>`}
      ${owner() ? '' : `<p class="s-note">${t('sessionsLocal')}</p>`}
      </div></div>`}
    </div>`;

  return { html, from, to, rows };
}
function renderSessions(o) { keepStepFocus(() => keepCard(() => drawSessions(o))); }
function drawSessions({ keep = false } = {}) {
  arrive();
  sessionsStale = false;
  draft = null;
  swiped = null;
  if (!keep || !shown) shown = { unit: 'month', at: Date.now() };
  const { unit } = shown, { html, from, to, rows } = handover?.view || sessionsPage(shown);
  const old = keep ? drawn : null, bottom = $('.s-list, .s-none', app)?.getBoundingClientRect().top;
  const changed = old && bottom !== undefined && (old.unit !== unit || old.from !== +from), gone = changed && keepOldPeriod();
  drawn = { unit, from: +from };
  if (handover) { // la voisine, déjà dessinée sous les doigts
    handover.page.removeAttribute('style');
    $('.col-l', handover.page).removeAttribute('style');
    for (const el of periodParts(handover.page)) el.removeAttribute('style');
    if (handover.touched) { // la page touchée reste là, cachée, tant que le doigt est posé : sans elle, le téléphone perdrait le geste
      const { page } = gone, { clientX: x, clientY: y, timeStamp } = handover.touched;
      gone.page = page.cloneNode(true);
      page.style.display = 'none';
      app.prepend(handover.page);
      const drop = () => { window.removeEventListener('pointerup', drop); window.removeEventListener('pointercancel', drop); setTimeout(() => page.remove(), 400); };
      window.addEventListener('pointerup', drop);
      window.addEventListener('pointercancel', drop);
      // un simple toucher : le navigateur n'envoie pas toujours de clic à une page cachée. On le fait nous-mêmes, là où est le doigt, et une seule fois
      page.addEventListener('touchend', (e) => {
        const p = e.changedTouches[0];
        if (!e.cancelable || e.timeStamp - timeStamp > 500 || Math.hypot(p.clientX - x, p.clientY - y) >= 10) return;
        e.preventDefault();
        document.elementFromPoint(p.clientX, p.clientY)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.clientX, clientY: p.clientY }));
      }, { passive: false });
    } else app.replaceChildren(handover.page);
  } else app.innerHTML = html;

  if (changed) slideViz(old, bottom, gone);
  if (rows && unit !== 'year') enableRowGestures($('.s-list'), { drag: false, menu: (id) => cardMenu(id, { remove: () => deleteSession(cardOf(id)) }), remove: (id) => deleteSession(cardOf(id)) });
  app.onclick = (e) => {
    if (navClick(e.target)) return;
    const del = e.target.closest('[data-del-session]');
    if (del) { deleteSession(del.closest('.s-item')); return; }
    const show = (u, at) => { shown = { unit: u, at }; renderSessions({ keep: true }); };
    if (e.target.closest('[data-back]')) { leaveSessions(); return; }
    const u = e.target.closest('[data-unit]')?.dataset.unit;
    if (u) { show(u, Math.min(to - 1, Date.now())); $(`[data-unit="${u}"]`).focus({ preventScroll: true }); return; } // le même moment, vu de plus près ou de plus loin
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (go) { show(unit, go > 0 ? +to : from - 1); $(`[data-go="${go}"]`).focus({ preventScroll: true }); return; }
    const day = e.target.closest('[data-day]')?.dataset.day;
    if (day) { showDay(day); return; }
    const month = e.target.closest('[data-month]')?.dataset.month;
    if (month) { show('month', +month); window.scrollTo(0, 0); }
  };
}

/* Historique : balayer le calendrier (ou le titre, ou les totaux) change de période. Toute la période suit
   exactement le doigt, et sa voisine arrive à côté d'elle ; sans rien de ce côté, elle résiste et revient.
   Même chose à deux doigts sur le trackpad : dragPeriod sert aux deux. */
const FOLLOW = 18; // lissage du trackpad : la période suit les doigts avec deux fois ce retard, en ms
const FAR = 60; // distance qui change de période en lâchant, en px (ou un coup sec, d'au moins 25 px)
// dans le dernier quart, la période ralentit de plus en plus vers sa place, au lieu de buter contre elle
function slowEnd(far, width) {
  const free = width * .75, rest = width - free;
  return far <= free ? far : width - rest * Math.exp(-(far - free) / rest);
}
// la période voisine (side 1 : celle d'avant), prête à côté de celle à l'écran ; rien s'il n'y en a pas
function neighbour(side, box) {
  if ($(`[data-go="${-side}"]`, app)?.disabled !== false) return null;
  const [from, to] = period(shown.unit, shown.at), holder = document.createElement('div');
  const view = sessionsPage({ unit: shown.unit, at: side > 0 ? from - 1 : +to });
  holder.innerHTML = view.html;
  const ghost = ghostPage(holder.firstElementChild, box, colTop()), parts = periodParts(ghost);
  for (const el of parts) { el.style.willChange = PARTS_MOVE; el.style.translate = `${-side * box.width}px`; }
  return { ghost, view, page: ghost.firstElementChild, parts };
}
// au doigt, les voisines sont préparées dès qu'il se pose, une par image : le premier mouvement n'attend rien
let ahead = null; // { page, raf, [1], [-1] }
function prepareNeighbours() {
  dropNeighbours();
  const mine = ahead = { page: $('.sessions', app) }, sides = [1, -1];
  const next = () => {
    if (ahead !== mine || !mine.page.isConnected) return;
    const side = sides.shift();
    mine[side] = neighbour(side, mine.page.getBoundingClientRect());
    if (sides.length) mine.raf = requestAnimationFrame(next);
  };
  mine.raf = requestAnimationFrame(next);
}
function dropNeighbours() {
  if (!ahead) return;
  cancelAnimationFrame(ahead.raf);
  for (const side of [1, -1]) ahead[side]?.ghost.remove();
  ahead = null;
}
function dragPeriod() {
  arrive();
  const page = $('.sessions', app), box = page.getBoundingClientRect(), { width } = box, parts = periodParts();
  let x = 0, side = 0, next = null; // next : la voisine { ghost, parts }
  const ready = ahead?.page === page ? ahead : {}; // préparées quand le doigt s'est posé
  cancelAnimationFrame(ready.raf);
  ahead = null;
  gestureActive = true;
  for (const g of document.querySelectorAll('.s-ghost')) if (g !== ready[1]?.ghost && g !== ready[-1]?.ghost) g.remove();
  // « translate » s'ajoute à l'animation d'un changement encore en cours, sans la couper
  const place = (els, to) => { for (const el of els) el.style.translate = `${to}px`; };
  const back = (els, speed, offset, native) => {
    if (!els.length) return 0;
    if (native) { // au doigt
      for (const el of els) {
        const from = el.style.translate;
        el.style.translate = offset ? `${offset}px` : '';
        el.style.willChange = '';
        play(el, [{ translate: from }, { translate: `${offset}px` }], 300, PERIOD_EASE);
      }
      return 300;
    }
    const now = getComputedStyle(els[0]), from = new DOMMatrix(now.transform).m41 + (parseFloat(now.translate) || 0) - offset;
    for (const el of els) el.style.translate = offset ? `${offset}px` : '';
    const path = landing(from, speed);
    glide(els, path);
    return pathTime(path) + 50;
  };
  for (const el of parts) el.style.willChange = PARTS_MOVE;
  // pour follow : où vont les doigts, la position lissée et sa vitesse, la vitesse à l'écran (px par ms)
  let raf = 0, goal = 0, soft = 0, rate = 0, pace = 0, then = 0, settled = null;
  const step = (now) => {
    const ms = then ? Math.min(50, now - then) : 16, was = x;
    if (ms < 1) { raf = requestAnimationFrame(step); return; } // deux fois la même image
    const gap = soft - goal, pull = (rate + gap / FOLLOW) * ms, fade = Math.exp(-ms / FOLLOW);
    then = now;
    soft = goal + (gap + pull) * fade;
    rate = (rate - pull / FOLLOW) * fade;
    if (Math.abs(goal - soft) < .3 && Math.abs(rate) < .02) { soft = goal; rate = 0; }
    drag.move(soft);
    pace = (x - was) / ms;
    raf = soft === goal && !settled ? 0 : requestAnimationFrame(step);
    if (!raf) then = 0;
    settled?.(now);
  };
  const drag = {
    width,
    shown: () => x,
    // exact : sous le doigt, sans ralentir près du bord
    move(dx, exact = false) {
      if (!page.isConnected) return;
      if (Math.sign(dx) !== side) {
        side = Math.sign(dx);
        next?.ghost.remove();
        next = null;
        ready[-side]?.ghost.remove();
        if (side) next = ready[side]?.ghost.isConnected ? ready[side] : neighbour(side, box); // vers la droite : la période d'avant
        if (next) next.page.style.top = box.top + 'px'; // la page a pu défiler depuis
      }
      // rien de ce côté : cela résiste de plus en plus, même avec un grand élan
      x = next ? side * (exact ? Math.min(width, Math.abs(dx)) : slowEnd(Math.abs(dx), width)) : side * 24 * (1 - Math.exp(-Math.abs(dx) / 200));
      place(parts, x);
      if (next) place(next.parts, x - side * width);
    },
    // suit en lissant : le trackpad envoie ses distances par paquets irréguliers, l'écran avance à chaque image,
    // sans que sa vitesse change d'un coup
    follow(dx) {
      goal = dx;
      raf ||= requestAnimationFrame(step);
    },
    // lâché au trackpad : à la prochaine image, une fois la période avancée, pour qu'aucune image ne reste sur place ;
    // elle continue à la vitesse vue à l'écran. v : celle des doigts, qui décide
    settle(v, lift) {
      const end = settled = arriving = (now) => {
        if (arriving === end) arriving = null;
        drag.end(pace, { lift: lift || { x, v }, later: true, now });
      };
      raf ||= requestAnimationFrame(step);
    },
    // lâché, à cette vitesse (positive vers la droite) ; lift : où et à quelle vitesse les doigts se sont levés, si l'élan a continué
    // La page n'est remplacée qu'une fois la période arrivée : le faire en plein mouvement perd une image.
    // later : au trackpad, image par image ; sinon, au doigt, par une animation du navigateur.
    end(speed, { cancel = false, lift = { x, v: speed }, later = false, now } = {}) {
      cancelAnimationFrame(raf);
      if (raf && !side) drag.move(Math.sign(goal) * .1); // geste fini avant la première image : la voisine n'est pas encore là
      gestureActive = false;
      const v = lift.v * side, far = lift.x * side;
      if (page.isConnected && next && !cancel && v > -FLICK && (far > FAR || (far > 25 && v > FLICK))) {
        const { view, page: to, parts: theirs } = next, base = new DOMMatrix(getComputedStyle(parts[0]).transform).m41; // un changement encore en cours
        const change = (how) => {
          handover = { ...how, view, page: to };
          app.onclick({ target: $(`[data-go="${-side}"]`, app) }); // pas un vrai clic : ceux qui suivent un geste sont ignorés
          handover = null;
          document.activeElement?.blur?.();
        };
        if (calmMotion()) change({ path: [0] });
        else if (!later) {
          const from = x + base, { ms, ease } = throwCurve(Math.abs(side * width - from), Math.max(0, speed * side));
          const send = (els, path) => els.map((el) => { el.style.translate = ''; return el.animate(path.map(at), { duration: ms, easing: ease, fill: 'forwards' }); });
          const [run] = send(theirs, [from - side * width, 0]);
          send(parts, [from, side * width]);
          page.style.touchAction = 'pan-y'; // un doigt posé entre les deux périodes peut déjà en balayer une autre
          const finish = (e) => {
            clearTimeout(timer);
            arriving = null;
            const elapsed = run.currentTime ?? ms;
            if (!page.isConnected) { clearGhosts(); return; } // on a quitté l'historique
            change(elapsed >= ms ? { path: [0] } : { thrown: { path: [from - side * width, 0], ms, ease, at: elapsed }, touched: e?.type === 'pointerdown' && e.pointerType !== 'mouse' && e });
          };
          const timer = setTimeout(() => finish(), ms + 200); // au cas où l'animation ne finit pas (onglet caché)
          arriving = finish;
          run.onfinish = () => { if (arriving === finish) finish(); };
        } else {
          const path = landing(x + base - side * width, Math.max(0, speed * side) * side);
          for (const el of [...parts, ...theirs]) el.style.translate = '';
          const finish = () => {
            clearTimeout(timer);
            arriving = null;
            for (const el of [...parts, ...theirs]) gliding.delete(el);
            const { at } = run, i = Math.floor(at);
            if (page.isConnected) change({ path: at >= path.length - 1 ? [0] : [path[i] + (path[i + 1] - path[i]) * (at - i), ...path.slice(i + 1)] });
            else clearGhosts(); // on a quitté l'historique
          };
          const timer = setTimeout(finish, pathTime(path) + 200); // au cas où les images s'arrêtent (onglet caché)
          arriving = finish;
          const run = glide(theirs, path, () => {}, now);
          glide(parts, path.map((v) => v + side * width), () => { if (arriving === finish) finish(); }, now); // dans l'image même de l'arrivée
        }
      } else {
        if (page.isConnected) back(parts, speed, 0, !later);
        if (next) {
          const { ghost } = next;
          const ms = back(next.parts, speed, -side * width, !later);
          setTimeout(() => ghost.remove(), calmMotion() ? 0 : ms);
        }
      }
      catchUp();
    },
  };
  return drag;
}
// au doigt et au trackpad, sur deux colonnes : la page suit un peu en pâlissant, puis change en fondu (fadePeriod) ; au doigt, quand il se
// lève ; au trackpad, qui ne le dit pas, dès que le geste est assez long. Trop court, elle revient ; sans rien de ce côté, elle résiste et reste nette.
function nudgePeriod() {
  arrive();
  const page = $('.sessions', app), parts = periodParts();
  let goal = 0, soft = 0, then = 0, raf = 0, x = 0;
  const arrow = (dx) => $(`[data-go="${dx > 0 ? -1 : 1}"]`, app), open = (dx) => arrow(dx)?.disabled === false;
  gestureActive = true;
  for (const el of parts) Object.assign(el.style, { willChange: `${PARTS_MOVE}, opacity`, transition: 'none' }); // sans le fondu des colonnes, qui aurait du retard
  const place = () => {
    const far = Math.abs(soft), can = open(soft);
    x = Math.sign(soft) * (can ? NUDGE * (1 - Math.exp(-far / FAR)) : 24 * (1 - Math.exp(-far / 200)));
    for (const el of parts) { el.style.translate = `${x}px`; el.style.opacity = can ? 1 - .5 * Math.min(1, far / FAR) : ''; }
  };
  const step = (now) => {
    soft += (goal - soft) * (1 - Math.exp(-(then ? Math.min(50, now - then) : 16) / FOLLOW));
    then = now;
    if (Math.abs(goal - soft) < .3) soft = goal;
    place();
    raf = soft === goal ? 0 : requestAnimationFrame(step);
    if (!raf) then = 0;
  };
  const drag = {
    move(dx) { goal = soft = dx; place(); }, // au doigt : exactement avec lui
    end(v, { cancel = false } = {}) { drag.settle(v, cancel && { x: 0, v: 0 }); },
    width: Infinity, // elle ne va nulle part : rien à freiner
    shown: () => x,
    follow(dx) { goal = dx; raf ||= requestAnimationFrame(step); },
    ready: () => Math.abs(goal) >= FAR && open(goal),
    settle(v, lift) {
      cancelAnimationFrame(raf);
      gestureActive = false;
      const from = lift || { x: goal, v }, side = Math.sign(from.x), far = Math.abs(from.x), speed = from.v * side;
      if (page.isConnected && far && open(from.x) && speed > -FLICK && (far >= FAR || (far > 25 && speed > FLICK))) {
        app.onclick({ target: arrow(from.x) }); // pas un vrai clic : ceux qui suivent un geste sont ignorés
        document.activeElement?.blur?.();
      } else for (const el of parts) {
        const { translate, opacity } = getComputedStyle(el);
        el.style.translate = el.style.opacity = el.style.willChange = el.style.transition = '';
        play(el, [{ translate, opacity }, { translate: '0px', opacity: 1 }], 240, PERIOD_EASE);
      }
      catchUp();
    },
  };
  return drag;
}
// toucher à autre chose pendant que la période arrive : la page est remplacée d'abord
for (const type of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'hashchange']) window.addEventListener(type, arrive, { capture: true, passive: true });
const EDGE = 24; // bord de l'écran : réservé au geste de retour de l'iPhone
app.addEventListener('pointerdown', (e) => {
  if (location.hash !== '#/sessions' || e.pointerType === 'mouse' || !e.isPrimary || gestureActive) return;
  const zone = '.s-viz, .s-nav, .s-sum';
  // posé pendant que la période arrive : la page vient d'être remplacée, seule la hauteur du doigt compte
  const inside = e.target.getClientRects().length ? e.target.closest(zone)
    : [...$('.sessions', app).querySelectorAll(zone)].some((el) => { const { top, bottom } = el.getBoundingClientRect(); return e.clientY >= top && e.clientY <= bottom; });
  if (!inside || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
  if (!WIDE.matches) prepareNeighbours();
  const x0 = e.clientX, y0 = e.clientY, speed = speedometer();
  let drag = null, grabbed = 0;
  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    speed.add(ev.clientX);
    if (!drag) {
      const dx = ev.clientX - x0, dy = Math.abs(ev.clientY - y0);
      if (Math.max(Math.abs(dx), dy) < 10) return;
      if (dy >= Math.abs(dx)) { stop(); return; }
      drag = WIDE.matches ? nudgePeriod() : dragPeriod();
      grabbed = x0 + Math.sign(dx) * 10; // elle part de sa place, sans sauter jusqu'au doigt
    }
    drag.move(ev.clientX - grabbed, true);
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!drag) dropNeighbours();
  };
  const end = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    stop();
    if (!drag) return;
    drag.end(speed.get(), { cancel: ev.type !== 'pointerup' });
    muteNextClick(); // le jour sous le doigt ne s'ouvre pas
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
});

/* Le trackpad, au plus près du doigt : la période de l'historique, ou une carte (voir dragRow), le suit, attend s'il s'arrête, peut revenir, et les mêmes règles
   décident quand on lâche. Mais le navigateur n'envoie que du défilement (wheel), sans dire quand les doigts se lèvent.
   On le reconnaît à l'élan, qui ralentit régulièrement (des doigts qui freinent le font plus vite, ou par à-coups), sinon
   à un silence. La décision se prend sur l'instant où l'élan a commencé, et ce qu'il en reste est ignoré. */
const PAN_HOLD = 220;  // sans élan : silence après lequel les doigts sont considérés comme levés, en ms
const PAN_ROW = 70;   // une carte : elle se place plus vite, et peut toujours être reprise
const PAN_FAR = 120;   // … et avant de supprimer une carte : le temps d'hésiter sans lever les doigts
const PAN_QUIET = 140; // silence qui termine l'élan
const COAST = [.6, .98]; // d'une mesure à l'autre, l'élan garde cette part de sa vitesse
let coastEnd = -1e4; // fin du dernier élan
let rowEnd = -1e4; // dernière carte lâchée sur un silence : les restes d'élan ne la reprennent pas en chemin
let pan = null; // geste en cours : { axis, dx, dy, drag, x, lift, … }, puis { doneAt, low, rising } une fois lâché
// vitesse des deux derniers événements ensemble (un seul est trop irrégulier) ; rien entre deux mesures
function panSpeed(dx, now) {
  pan.sum += dx;
  if (++pan.count % 2) return null;
  const v = pan.sum / Math.max(4, now - pan.t);
  pan.sum = 0; pan.t = now;
  return v;
}
function dropPan(speed, coasting, now) {
  pan.drag.settle(speed, coasting && pan.lift);
  Object.assign(pan, { drag: null, doneAt: now, low: pan.v, rising: !coasting });
}
function endPan() {
  clearTimeout(pan.timer);
  if (pan.doneAt) coastEnd = performance.now();
  else if (pan.row && pan.drag) rowEnd = performance.now();
  if (pan.drag) dropPan(0, pan.coast >= 3, 0); // un élan trop court pour être reconnu avant
  pan = null;
}
// l'élan se devine dès qu'il ralentit, plus tôt si le geste est vif ; lent, il n'emmène plus la carte bien loin
function followRow() {
  const { v, coast, lift, x, drag, peak } = pan;
  drag.follow(x, coast >= (v < -1.2 ? 1 : 2) && Math.abs(v) > .3 ? lift : null, v, peak);
}
app.addEventListener('wheel', (e) => {
  // pincer, ou se déplacer dans la page agrandie : au navigateur ; Maj + molette aussi
  if (e.ctrlKey || e.shiftKey || window.visualViewport?.scale > 1.01) return;
  if (gestureActive && !pan) return; // un doigt ou la souris tient déjà quelque chose
  const unit = e.deltaMode ? 16 : 1, dx = -e.deltaX * unit, dy = e.deltaY * unit; // dx > 0 : les doigts vont vers la droite
  const now = e.timeStamp;
  if (pan?.doneAt) {
    // l'élan ne fait que ralentir : s'il repart nettement, ou dans l'autre sens, c'est un nouveau geste
    const v = panSpeed(dx, now);
    if (v !== null) {
      const same = v * Math.sign(pan.low);
      if (pan.rising && same >= Math.abs(pan.low) * .8) pan.low = Math.abs(v) > Math.abs(pan.low) ? v : pan.low; // les doigts poussent encore
      else if (now - pan.doneAt > (pan.turned ? 250 : 60) && Math.abs(v) > .3 && (same < 0 || same > Math.abs(pan.low) * 1.8)) endPan(); // turned : les doigts sont peut-être encore posés
      else if (same >= 0 && same < Math.abs(pan.low)) { pan.low = v || Math.sign(pan.low) * .01; pan.rising = false; }
    }
  }
  if (!pan) {
    const row = e.target.closest('.swipe-face')?.parentElement;
    if (row ? selecting || row.inert || !removers.get(row.parentElement) || row.querySelector('input:focus') : !e.target.closest('.s-viz, .s-nav, .s-sum')) return;
    // les derniers soubresauts d'un élan ne sont pas un geste
    if ((now - coastEnd < 600 || (row && now - rowEnd < 300)) && Math.abs(dx) < 4 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); return; }
    pan = { row, top: 0, peak: 0, axis: '', dx: 0, dy: 0, drag: null, x: 0, start: 0, v: 0, coast: 0, lift: { x: 0, v: 0 }, sum: 0, count: 0, t: now - 16, timer: 0, doneAt: 0, low: 0 };
  }
  clearTimeout(pan.timer);
  pan.timer = setTimeout(endPan, pan.doneAt ? PAN_QUIET : pan.row ? PAN_ROW : PAN_HOLD);
  if (pan.axis === 'y') return;
  // une carte fermée n'a rien à droite : au navigateur, qui revient peut-être à la page d'avant
  if (pan.row && !pan.axis && pan.row !== swiped && pan.dx + dx > 0 && Math.abs(dx) > Math.abs(dy)) { pan.axis = 'y'; return; }
  if (pan.axis === 'x' || Math.abs(dx) > Math.abs(dy)) e.preventDefault(); // pas de retour à la page d'avant
  if (pan.doneAt) return;
  pan.dx += dx; pan.dy += dy;
  const v = panSpeed(dx, now);
  if (!pan.axis) {
    if (Math.max(Math.abs(pan.dx), Math.abs(pan.dy)) < 6) return;
    pan.axis = Math.abs(pan.dx) > Math.abs(pan.dy) ? 'x' : 'y';
    if (pan.axis === 'y') { if (pan.row) closeSwiped(); return; }
    pan.drag = pan.row ? dragRow(pan.row) : WIDE.matches ? nudgePeriod() : dragPeriod();
    pan.start = Math.sign(pan.dx) * 6; // comme au doigt : elle part de sa place, sans sauter
  }
  pan.x = pan.dx - pan.start;
  // là où le geste allait encore le plus vite : jusque-là, ce sont forcément les doigts, l'élan ne fait que ralentir
  if (Math.abs(dx) >= pan.top * .97) { pan.top = Math.max(pan.top, Math.abs(dx)); pan.peak = pan.x; }
  if (!pan.row) pan.drag.follow(pan.x);
  if (pan.drag.ready?.()) { // elle change aussitôt ; la suite du geste ne compte plus
    pan.v = v ?? pan.v;
    pan.turned = true;
    dropPan(pan.v, false, now);
    clearTimeout(pan.timer);
    pan.timer = setTimeout(endPan, PAN_QUIET);
    return;
  }
  if (pan.drag.far?.()) { clearTimeout(pan.timer); pan.timer = setTimeout(endPan, PAN_FAR); }
  if (v === null) { if (pan.row) followRow(); return; }
  const kept = pan.v ? v / pan.v : 0;
  pan.v = v;
  // une carte : l'élan envoie des distances plus courtes que le geste ; sinon, ce n'est que l'horloge qui varie, les doigts avancent encore
  const steady = pan.row && Math.abs(dx) > pan.top * .9;
  if (kept >= COAST[0] && kept <= COAST[1] && !steady) pan.coast++;
  else { pan.coast = 0; pan.lift = { x: pan.x, v }; }
  if (pan.row) followRow();
  // lancée vite, et assez loin pour devoir déjà freiner : on n'attend pas qu'elle arrive au bout
  const shown = pan.drag.shown(), left = pan.drag.width - Math.abs(shown);
  const braking = v * shown > 0 && Math.abs(v) > 1.2 && Math.abs(shown) > FAR && 2.2 * left / Math.abs(v) < 260;
  if (pan.coast < (pan.drag.committed?.() ? 2 : 4) && !braking) return;
  dropPan(v, pan.coast >= 4, now);
  clearTimeout(pan.timer);
  pan.timer = setTimeout(endPan, PAN_QUIET);
}, { passive: false });

// retire une séance passée, ici et du compte, et la rend
function dropSession(id) {
  const all = loadHistory(), gone = all.find((s) => s.id === id);
  if (!gone) return null;
  saveHistory(all.filter((s) => s !== gone));
  if (gone.user) { saveHistoryDeletes([...loadHistoryDeletes(), id]); scheduleSync(); }
  return gone;
}
function deleteSession(row) {
  const { id } = row.dataset;
  let gone = row.inert ? null : dropSession(id);
  if (!gone) return;
  const redraw = () => { if (!P && location.hash === '#/sessions') renderSessions({ keep: true }); };
  const day = new Date(gone.at), place = () => cardOf(id) || $(`[data-month="${+new Date(day.getFullYear(), day.getMonth(), 1)}"]`, app); // en vue de l'année, son mois
  // on regarde une autre période : on y revient
  const turnTo = () => {
    const [from, to] = period(shown.unit, shown.at);
    if (gone.at >= from && gone.at < to) return false;
    shown = { unit: shown.unit, at: gone.at };
    return true;
  };
  addStep({
    undo() {
      saveHistoryDeletes(loadHistoryDeletes().filter((x) => x !== id)); // pas encore envoyée : on l'oublie
      if (!loadHistory().some((s) => s.id === id)) saveHistory([...loadHistory(), { ...gone, synced: false }]); // déjà envoyée : la séance repart dans le compte
      turnTo();
      redraw();
      showChanged([place()]);
      scheduleSync();
    },
    redo() {
      if (turnTo()) redraw();
      const card = cardOf(id);
      gone = dropSession(id) || gone;
      if (card) { card.inert = true; showChanged([card], (rows) => leaveRows(rows, redraw)); } else { redraw(); showChanged([place()]); }
    },
  });
  leaveRow(row, redraw);
}

/* =========================================================
   Son, vibration, écran allumé
   ========================================================= */
let actx = null;
// Bips par-dessus la musique d'une autre app (Spotify…) au lieu de l'arrêter : « transient » demande
// à l'appareil de mélanger des sons courts, quitte à baisser un peu la musique (Safari 16.4 et plus ; ailleurs, sans effet)
try { if (navigator.audioSession) navigator.audioSession.type = 'transient'; } catch { /* non supporté */ }

let clock = null; // dernier relevé de l'horloge audio, pour voir si elle avance encore

// À appeler dans un geste de l'utilisateur. Chaque séance part d'un contexte audio neuf : sur iPhone, un ancien
// contexte peut rester muet après un appel, un passage en arrière-plan ou un changement d'écouteurs
function unlockAudio() {
  try {
    if (actx && actx.state !== 'closed') actx.close().catch(() => {});
    actx = new (window.AudioContext || window.webkitAudioContext)();
    clock = null;
    resumeAudio();
    // son silencieux pour débloquer l'audio sur iOS
    const o = actx.createOscillator(), g = actx.createGain();
    g.gain.value = 0; o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.01);
  } catch { /* pas d'audio */ }
}
// iOS a aussi un état « interrupted » (appel, Siri, autre app…) en plus de « suspended »
function resumeAudio() {
  if (!actx || actx.state === 'running' || actx.state === 'closed') return Promise.resolve();
  return actx.resume().catch(() => {});
}
// Chaque seconde de la séance : relance le son s'il est interrompu, ou si le contexte se dit actif
// alors que son horloge est figée (bug connu sur iPhone)
function checkAudio() {
  if (!actx) return;
  if (actx.state !== 'running') { clock = null; resumeAudio(); return; }
  const now = performance.now();
  if (!clock || clock.t !== actx.currentTime) clock = { t: actx.currentTime, at: now };
  else if (now - clock.at > 1500) { clock = null; actx.suspend().then(resumeAudio).catch(() => {}); }
}
function tone(freq, dur, delay = 0, vol = 0.9) {
  if (!actx) return;
  if (actx.state !== 'running') {
    // son interrompu : on le relance, et le bip n'est joué que s'il n'arrive pas trop tard
    const asked = performance.now();
    resumeAudio().then(() => {
      if (actx.state === 'running' && performance.now() - asked < 400) tone(freq, dur, delay, vol);
    });
    return;
  }
  const at = actx.currentTime + delay;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(actx.destination);
  o.start(at); o.stop(at + dur + 0.05);
}
const vibrate = (p) => navigator.vibrate?.(p);
const cue = {
  tick: () => { tone(880, 0.12); vibrate(40); },
  toWork: () => { tone(1320, 0.55); vibrate(250); },
  toRest: () => { tone(1320, 0.55); vibrate([120, 60, 120]); }, // même bip que l'exercice ; seule la vibration diffère
  finish: () => { tone(880, 0.18); tone(1100, 0.18, 0.2); tone(1320, 0.6, 0.4); vibrate([150, 80, 150, 80, 300]); },
};

// restes de l'ancien réglage des annonces vocales, retirées
localStorage.removeItem('chrono.voice.v1');

let wakeLock = null;
async function requestWakeLock() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* non supporté */ }
}
function releaseWakeLock() { wakeLock?.release?.().catch(() => {}); wakeLock = null; }
document.addEventListener('visibilitychange', () => {
  // de retour au premier plan : sur téléphone, la connexion temps réel a pu être coupée en arrière-plan
  // sans que la page le sache ; on la rouvre (une resynchronisation suit l'abonnement)
  if (document.visibilityState === 'visible') { startRealtime(); scheduleSync(0); }
  else saveProgress();
  if (P && document.visibilityState === 'visible') { requestWakeLock(); resumeAudio(); }
});

/* =========================================================
   Chrono plein écran
   ========================================================= */
let P = null;
const R = 96, C = 2 * Math.PI * R;

function buildSegments(w) {
  return [{ type: 'prep', dur: PREP }, ...plan(w)];
}

/* ---------- Séance en cours : reprendre ou recommencer ----------
   Play sur un entraînement interrompu ouvre un panneau qui monte du bas de l'écran :
   où l'on en était, puis « Reprendre » ou « Recommencer ». Toucher à côté le ferme sans rien lancer.
   Play sur un entraînement alors qu'un autre est interrompu : un avertissement, car sa progression serait perdue. */
let resumeSheet = null;
const started = (w) => { const pr = getProgress(w); return !!pr && pr.idx > 0 && pr.idx < buildSegments(w).length; };
function launch(w) {
  if (P || !w || !exercisesOf(w).length) return;
  if (started(w)) { askResume(w); return; }
  const other = workouts.find((x) => x.id !== w.id && started(x));
  if (other) askReplace(w, other); else startWorkout(w);
}
function askResume(w) {
  const pr = getProgress(w), segs = buildSegments(w);
  // l'exercice où l'on reprend (pendant un repos, celui qui suit)
  const at = segs.slice(pr.idx).find((x) => x.type === 'work');
  const left = segs.slice(pr.idx).reduce((s, x) => s + x.dur, 0) - pr.el;
  openResumeSheet(w, `
      <button class="icon-btn sheet-close" data-close-sheet aria-label="${t('close')}">${ICON.close}</button>
      <h2>${esc(w.name || t('untitled'))}</h2>
      <p class="muted">${t('youWereAt', { name: `<b>${esc(at.item.name)}</b>` })}<br>${t('timeLeft', { t: fmtDur(left) })}</p>
      <button class="btn go" data-sheet-resume>${ICON.play} ${t('resume')}</button>
      <button class="btn" data-sheet-restart>${t('restart')}</button>`);
}
// comme la suppression du compte : le choix sans retour en rouge, puis « Annuler »
function askReplace(w, other) {
  openResumeSheet(w, `
      <button class="icon-btn sheet-close" data-close-sheet aria-label="${t('close')}">${ICON.close}</button>
      <h2>${t('replaceTitle')}</h2>
      <p class="muted">${t('replaceWarn', { name: `<b>${esc(other.name || t('untitled'))}</b>` })}</p>
      <button class="btn danger" data-sheet-replace>${t('replaceConfirm')}</button>
      <button class="btn sheet-cancel" data-close-sheet>${t('cancel')}</button>`);
}
function openResumeSheet(w, body) {
  closeResumeSheet();
  const byKey = !!keyedOn() || launchedFrom === w.id;
  const el = document.createElement('div');
  el.className = 'sheet-backdrop';
  el.innerHTML = `
    <div class="sheet enter resume-sheet" role="dialog" aria-modal="true">${body}
    </div>`;
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-close-sheet]')) { closeResumeSheet(); return; }
    // l'autre séance n'est oubliée qu'une fois la préparation passée (voir saveProgress)
    if (e.target.closest('[data-sheet-resume], [data-sheet-replace]')) { closeResumeSheet(); startWorkout(w); return; }
    if (e.target.closest('[data-sheet-restart]')) { closeResumeSheet(); clearProgress(w); startWorkout(w); }
  });
  document.body.appendChild(el);
  resumeSheet = el;
  resumeSheet.opener = byKey ? w.id : null;
  bindSheetDrag(el, () => $('.sheet', el), closeResumeSheet);
  syncLayers();
  // Entrée active le premier bouton ; restée enfoncée depuis le bouton Play, elle ne valide rien
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); });
  $('.btn', el).focus({ preventScroll: true });
}
function closeResumeSheet() {
  if (!resumeSheet) return;
  const { opener } = resumeSheet;
  fadeAway(resumeSheet, SHEET_OUT_MS);
  resumeSheet = null;
  syncLayers();
  if (opener) focusLaunch(opener); else document.activeElement?.blur?.();
}
// le bouton qui lance cet entraînement, sur l'accueil ou dans l'éditeur, retrouve le focus
let launchedFrom = null; // la carte entourée d'où l'on a démarré au clavier : on y revient, plutôt que sur son bouton ▶
document.addEventListener('pointerdown', () => { launchedFrom = null; }, true);
function focusLaunch(id) {
  if (launchedFrom === id && onHome() && cardOf(id)) focusCard(id);
  else $(`[data-play="${id}"], #launch`)?.focus({ preventScroll: true });
}

function startWorkout(w, { enter = true } = {}) {
  if (P || !w || !exercisesOf(w).length) return; // une seule séance à la fois
  unlockAudio();
  // chaque phase garde son rang dans la séance d'origine (orig), pour mémoriser la position
  const segs = buildSegments(w).map((x, k) => ({ ...x, orig: k }));
  // durée de chaque tour, sans la pause qui le suit, pour la barre de progression
  const rounds = [], between = segs.find((x) => x.roundBreak)?.dur || 0;
  for (const x of segs) if (!x.roundBreak) rounds[x.round - 1] = (rounds[x.round - 1] || 0) + x.dur;
  // reprise : une préparation de 10 s est insérée juste avant l'endroit où l'on s'était arrêté
  const pr = getProgress(w);
  const resume = pr && pr.idx > 0 && pr.idx < segs.length;
  if (resume) segs.splice(pr.idx, 0, { type: 'prep', dur: PREP, resume: true });
  const el = document.createElement('div');
  const side = SIDE.matches && sideWanted(); // la vue choisie la dernière fois, sans mouvement au départ
  el.className = 'player phase-prep' + (enter ? ' enter' : '') + (side ? ' side' : '');
  el.innerHTML = `
    <div class="p-top">
      <button class="icon-btn" data-close aria-label="${t('stop')}">${ICON.close}</button>
      <button class="icon-btn" data-overview aria-expanded="false" aria-label="${t('overview')}">${ICON.list}</button>
    </div>
    <div class="p-main">
      <div class="p-head">
        <div class="p-name" id="p-name"></div>
        <div class="p-next" id="p-next"></div>
      </div>
      <div class="p-size" aria-hidden="true">${[t('getReady'), t('rest')].map((x) => `<b>${x}</b>`).join('')}${[...new Set(segs.filter((x) => x.type === 'work').map((x) => esc(x.item.name)))].map((x) => `<b>${x}</b><i>${t('nextUp', { name: x })}</i>`).join('')}</div>
      <div class="ring-wrap">
        <svg viewBox="0 0 200 200">
          <circle class="track" cx="100" cy="100" r="${R}" fill="none" stroke-width="6"/>
          <circle class="prog" id="p-ring" cx="100" cy="100" r="${R}" fill="none" stroke-width="6" stroke-linecap="round"
            stroke-dasharray="${C}" stroke-dashoffset="0"/>
        </svg>
        <div class="p-time" id="p-time"></div>
      </div>
      <div class="p-under"><button class="p-back" data-back-to inert></button></div>
    </div>
    <div class="p-progress">
      <div class="p-bars" style="--gap: ${rounds.length > 10 ? 3 : 6}px">${rounds.map(() => `<div>${barSVG('p-bar', 0)}</div>`).join('')}</div>
      <div class="p-times" id="p-remaining"></div>
    </div>
    <div class="p-ctrl">
      <button class="icon-btn" data-prev aria-label="${t('previous')}">${ICON.prev}</button>
      <button class="icon-btn pp" data-pp aria-label="${t('pause')}">${ICON.pause}</button>
      <button class="icon-btn" data-next aria-label="${t('next')}">${ICON.next}</button>
    </div>
    <div class="p-end">
      <div class="trophy">${ICON.check}</div>
      <h2>${t('wellDone')}</h2>
      <p class="stats" id="p-stats"></p>
      <button class="p-count" data-sessions hidden></button>
      <div class="actions">
        <button class="btn primary" data-close>${t('done')}</button>
        <button class="btn" data-unfinish hidden>${t('resume')}</button>
        <button class="btn" data-restart>${t('restart')}</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';

  const now = performance.now();
  P = {
    w, segs, el, rounds, between,
    total: totalSeconds(w), // durée de la séance, sans les préparations (comme sur la carte)
    lastPos: null,
    idx: 0, segStart: now,
    paused: false, pausedAt: 0,
    startTs: now, pausedTotal: 0,
    lastSec: null, raf: 0, done: false,
    down: null, calmUntil: now + DOUBLE_MS, // toucher le cercle : voir onPlayerClick
    mark: null, ended: null, // de quoi rattraper un appui involontaire (skip, unfinish)
    ui: {
      name: $('#p-name', el),
      ring: $('#p-ring', el), time: $('#p-time', el), next: $('#p-next', el),
      bars: [...el.querySelectorAll('.p-bar .bar-fill')], remaining: $('#p-remaining', el), pp: $('[data-pp]', el),
    },
  };

  document.activeElement?.blur?.(); // le bouton « Démarrer » ne doit plus réagir à Entrée
  syncLayers();
  el.addEventListener('click', onPlayerClick);
  el.addEventListener('pointerdown', (e) => { if (P && e.isPrimary) P.down = { x: e.clientX, y: e.clientY }; }, { passive: true });
  bindTaps(el);
  bindSwipeUp(el);
  document.addEventListener('keydown', onPlayerKey);
  requestWakeLock();
  // en plein écran, le navigateur garde Échap pour en sortir ; là où il le permet (Chrome, Edge), l'app la reçoit : elle ferme d'abord l'aperçu
  navigator.keyboard?.lock?.(['Escape']).then(() => { escapeKept = true; }, () => {});
  document.documentElement.requestFullscreen?.().catch(() => {});

  if (resume) {
    // après la préparation, la phase interrompue repart à la seconde où elle s'était arrêtée
    P.startTs = now - pr.active * 1000;
    P.resumeAt = { idx: pr.idx + 1, el: pr.el };
    goSeg(pr.idx, now);
  } else {
    goSeg(0, now);
  }
  if (side) openOverview({ still: true });
  // cet appareil prend la séance : les autres appareils où elle tourne se mettent en pause
  saveProgress({ claim: true });
  loop();
}

// La séance a été reprise sur un autre appareil, ou un autre entraînement y a commencé (other) :
// pause ici, sans plus rien enregistrer
function handOff(other) {
  P.handedOff = true;
  if (!P.paused) togglePause();
  P.el.classList.add('handed-off');
  showToast(t(other ? 'otherStartedElsewhere' : 'resumedElsewhere'), { duration: 5000 });
}

// mémorise la position (appelé chaque seconde, à la pause, en sautant une phase et en fermant)
// now : envoi en ligne immédiat (sinon au plus toutes les 15 s) ; closing : la séance s'arrête ici ;
// claim : cet appareil (re)prend la séance
function saveProgress({ now = true, closing = false, claim = false } = {}) {
  if (!P || P.done || P.handedOff) return; // relayé par un autre appareil : la position est la sienne
  const ref = P.paused ? P.pausedAt : performance.now();
  const seg = P.segs[P.idx];
  const run = !P.paused && !closing;
  if (seg.resume && !claim) return; // préparation avant une reprise : la position mémorisée reste valable
  if (seg.resume) {
    const { pending, claim: c, ...pos } = loadProgress()[P.w.id] || {};
    setProgress(P.w.id, { ...pos, run }, { claim });
  } else if (seg.orig === 0) { // encore dans la préparation : rien à reprendre
    const cur = loadProgress()[P.w.id];
    if (claim || !cur?.cleared || cur.run !== run) setProgress(P.w.id, { cleared: true, run }, { claim });
  } else {
    setProgress(P.w.id, {
      sig: planSig(P.w), idx: seg.orig, run,
      el: Math.max(0, (ref - P.segStart) / 1000),
      active: Math.max(0, (ref - P.startTs - P.pausedTotal) / 1000),
    }, { claim });
    // la préparation est passée : c'est maintenant la seule séance en cours (fermer pendant la préparation ne supprime rien)
    if (!P.alone) { P.alone = true; dropOtherSessions(P.w.id); }
  }
  const sent = pushProgress(P.w.id, now || claim);
  // la prise de séance est confirmée en ligne : à partir de là, une prise par un autre appareil met en pause ici
  if (claim) sent.then((b) => { if (b && P) P.claimed = true; });
}

function restartWorkout() {
  const w = P.w;
  clearProgress(w);
  // on reste en plein écran : seules la croix et « Terminer » le quittent
  closePlayer({ keepProgress: false, restarting: true });
  startWorkout(w, { enter: false });
}

// Un appui du doigt sur un bouton du chrono (ou le cercle) agit dès qu'on le lève, même si le doigt a un peu glissé ou si le bouton
// bougeait encore (l'aperçu qui monte) : le navigateur, lui, annule alors le clic, et en plein effort on n'appuie pas avec précision
const TAP_SLOP = 24; // en px ; au-delà, c'est un geste
const TAPPED = 'button, .ring-wrap';
function bindTaps(el) {
  let tap = null, at = -1e9; // { on, x, y } ; at : le dernier appui dont le navigateur peut encore envoyer le clic
  el.addEventListener('touchstart', (e) => {
    const p = e.touches[0], on = e.touches.length === 1 && e.target.closest(TAPPED);
    tap = on ? { on, x: p.clientX, y: p.clientY } : null;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const p = e.touches[0];
    if (tap && Math.hypot(p.clientX - tap.x, p.clientY - tap.y) > TAP_SLOP) tap = null;
  }, { passive: true });
  el.addEventListener('touchcancel', () => { tap = null; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    const done = tap;
    tap = null;
    if (!done || !done.on.isConnected || done.on.closest('[inert]')) return;
    // le navigateur ne clique pas une seconde fois. Sinon seulement, on écarte son clic : Safari peut n'envoyer que lui
    // pour un second appui rapide, sans les événements du doigt, et il doit alors compter
    if (e.cancelable) e.preventDefault(); else at = performance.now();
    done.on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: done.x, clientY: done.y }));
  });
  // l'appui a déjà servi
  el.addEventListener('click', (e) => { if (e.isTrusted && performance.now() - at < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
}

const DOUBLE_MS = 400; // un double-clic
function onPlayerClick(e) {
  const tgt = e.target;
  if (tgt.closest('[data-restart]')) { restartWorkout(); return; }
  if (tgt.closest('[data-unfinish]')) { unfinish(); return; }
  if (tgt.closest('[data-sessions]')) { closePlayer(); goTo('#/sessions'); return; }
  if (tgt.closest('[data-close]')) {
    closePlayer();
    return;
  }
  if (P.done) return;
  if (tgt.closest('[data-overview]')) { chooseOverview(!P.overview); return; }
  if (tgt.closest('[data-back-to]')) { if (P.mark) returnToMark(); return; }
  if (tgt.closest('[data-next]')) { skip(1); return; }
  if (tgt.closest('[data-prev]')) { skip(-1); return; }
  if (tgt.closest('[data-pp]')) { togglePause(); return; }
  if (!tgt.closest('.ring-wrap')) return;
  // le cercle aussi, sauf en glissant, ou si c'est le second appui d'un double-clic sur un bouton qui vient de disparaître
  const { down } = P, moved = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP;
  if (!moved && performance.now() > P.calmUntil) togglePause();
}

function onPlayerKey(e) {
  if (!P) return;
  // Ctrl (ou Cmd) + Z annule ici un ⏮ ou un ⏭ involontaire
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.repeat) return;
    if (P.done) { if (P.ended) unfinish(); } else if (P.mark) returnToMark();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey) return; // raccourcis du navigateur
  if (e.key.toLowerCase() === 'f') { if (!e.repeat) toggleFullscreen(); return; } // F : plein écran ou non, aussi à la fin
  if (P.done) {
    if (e.key === 'Escape') leaveStep(e);
    // Entrée : « Terminer », sauf sur un autre bouton
    else if (e.key === 'Enter' && !e.repeat && !document.activeElement?.closest?.('button')) { e.preventDefault(); closePlayer(); }
    return;
  }
  if (e.key === ' ') { e.preventDefault(); togglePause(); }
  else if (e.key === 'ArrowRight') skip(1);
  else if (e.key === 'ArrowLeft') skip(-1);
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { // ↑ ouvre la liste, ↓ la ferme ; elles ne la font pas défiler
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === 'ArrowDown') chooseOverview(false); else if (!P.overview) $('[data-overview]', P.el).click();
  } else if (e.key.toLowerCase() === 'l' && !e.repeat) $('[data-overview]', P.el).click(); // L : la liste
  else if (e.key === 'Escape' && sheetOpen()) closeOverview();
  else if (e.key === 'Escape') leaveStep(e);
}
function toggleFullscreen() {
  if (document.fullscreenElement) byF = true;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
// Échap : le chrono et le plein écran, ensemble
function leaveStep(e) { if (!e.repeat) closePlayer(); }
// Safari et Firefox gardent Échap pour sortir du plein écran, sans la donner à l'app : en sortir autrement que par F vaut Échap.
// Sur un ordinateur seulement : un téléphone peut le quitter de lui-même (appel, notification), et la séance doit continuer
let escapeKept = false, byF = false, leftFull = -1e9;
document.addEventListener('fullscreenchange', () => {
  const f = byF;
  byF = false;
  if (document.fullscreenElement || !P || f || escapeKept || !document.hasFocus() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  leftFull = performance.now();
  if (sheetOpen()) closeOverview(); else closePlayer();
});
// si le navigateur envoie quand même la touche juste après, elle a déjà servi
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && performance.now() - leftFull < 300) e.stopImmediatePropagation(); }, true);

function goSeg(i, ts) {
  // le temps passé en préparation (au début ou à la reprise) ne compte pas dans la durée de la séance
  if (P.segs[P.idx].type === 'prep') P.startTs += (P.paused ? P.pausedAt : ts) - P.segStart;
  if (P.paused) { P.pausedTotal += ts - P.pausedAt; P.pausedAt = ts; } // étape changée en pause : la pause continue d'ici
  // la préparation d'une reprise ne sert qu'une fois : en la quittant, on la retire de la séance,
  // pour que ⏮ ramène ensuite à la vraie phase précédente (et pas à cette préparation cachée)
  const cur = P.segs[P.idx];
  if (cur?.resume && i !== P.idx) {
    const r = P.idx;
    P.segs.splice(r, 1);
    if (i > r) i--;
    // en reculant avant la phase interrompue, elle repartira de zéro ; sinon elle reprend où elle s'était arrêtée
    if (P.resumeAt) { if (i < r) P.resumeAt = null; else P.resumeAt.idx--; }
    P.idx = Math.min(i, r);
  }
  if (P.resumeAt?.idx === i) { ts -= P.resumeAt.el * 1000; P.resumeAt = null; }
  P.idx = i;
  P.segStart = ts;
  P.lastSec = null;
  const seg = P.segs[i], u = P.ui;
  // prochain exercice après la phase k (null s'il n'y en a plus)
  const nextWork = (k) => P.segs.slice(k + 1).find((x) => x.type === 'work');
  const exName = (sg) => esc(sg?.item.name ?? '');
  // une pause libre juste après cette phase s'annonce comme « Ensuite : Pause » (pas le repos classique)
  const pauseNext = P.segs[i + 1]?.pause;
  const pauseLabel = () => t('nextUp', { name: `<b>${esc(t('pauseItem'))}</b>` });

  // « Recommencer » est proposé pendant la préparation d'une reprise

  P.el.classList.remove('phase-prep', 'phase-work', 'phase-rest', 'warn');
  P.el.classList.add('phase-' + seg.type);

  if (seg.type === 'prep') {
    // même logique que les autres phases : titre = phase en cours, sous-titre = ce qui suit
    u.name.textContent = t('getReady'); // même titre au début et à la reprise : le bouton touché dit déjà lequel
    const nx = P.segs[i + 1]; // l'exercice, le repos ou la pause qui suit
    const label = nx.type === 'work' ? exName(nx) : esc(t(nx.pause ? 'pauseItem' : 'rest'));
    u.next.innerHTML = t(seg.resume ? 'resumeAt' : nx.type === 'work' ? 'sayFirst' : 'nextUp', { name: `<b>${label}</b>` });
  } else if (seg.type === 'work') {
    u.name.innerHTML = exName(seg);
    u.next.textContent = ''; // rien d'autre que le nom pendant l'effort
  } else {
    u.name.textContent = t(seg.pause ? 'pauseItem' : 'rest');
    u.next.innerHTML = pauseNext ? pauseLabel() : t('nextUp', { name: `<b>${exName(nextWork(i))}</b>` });
  }
  updateOverview();
}

/* ---------- Aperçu de la séance ----------
   Un panneau avec la liste des exercices : passés, en cours et à venir. Il informe seulement :
   la séance continue derrière, et toucher une ligne ne change rien.
   Les repos habituels n'y figurent pas, seulement les pauses ajoutées et celles entre les tours.
   Le surlignage, la ligne « Repos » et le défilement avancent ensemble, image par image (stepOverview). */
const OV_MS = 450;     // durée d'un changement d'étape, ou d'un retour à l'étape en cours
const OV_IDLE = 8000;  // sans défilement pendant ce temps, la liste revient à l'étape en cours
const OV_REST_H = 48;  // hauteur de la ligne « Repos » dépliée, comme les autres lignes (.ov-row)
const OV_GAP = 10;     // l'étape en cours est tout en haut de la liste, à cette distance du bord ; les étapes passées sont au-dessus, hors de l'écran
                       // s'il y a des tours, elle est juste sous le titre du tour, qui reste fixé en haut

// Sur un grand écran, la liste n'est pas un panneau : elle s'ouvre à droite du chrono, qui se décale, et elle y reste.
// Le choix est gardé sur cet appareil : la séance suivante commence dans la même vue. (Assez haut aussi : pas un téléphone à l'horizontale.)
const SIDE = matchMedia('(min-width: 1000px) and (min-height: 501px)'); // comme dans style.css
const sideWanted = () => { try { return localStorage.getItem(KEY_SIDE) === '1'; } catch { return false; } };
const sheetOpen = () => !!P?.overview && !P.overview.side; // un panneau par-dessus le chrono : Échap et le retour le ferment d'abord
// ouvrir ou fermer, à la demande de l'utilisateur
function chooseOverview(open) {
  if (SIDE.matches) try { localStorage.setItem(KEY_SIDE, open ? '1' : '0'); } catch { /* stockage indisponible */ }
  if (open) openOverview(); else closeOverview();
}
// fenêtre agrandie ou rétrécie (plein écran…) : la liste change de forme, ou attend de retrouver sa place
SIDE.addEventListener('change', () => {
  if (!P || P.done) return;
  const open = !!P.overview;
  closeOverview();
  if (SIDE.matches && (open || sideWanted())) openOverview();
});

function openOverview({ dragged = false, still = false } = {}) {
  if (!P || P.done || P.overview) return;
  const rows = P.segs.filter((s) => s.type === 'work' || s.pause);
  const many = roundsOf(P.w) > 1;
  let round = 0;
  const items = rows.map((s) => {
    const title = many && s.round !== round ? `<li class="ov-round">${t('sayRound', { n: s.round })}</li>` : '';
    round = s.round;
    return title + (s.type === 'work'
      ? `<li class="ov-row"><span class="ov-num"><i>${s.rank}</i>${ICON.check}</span><span class="ov-name">${esc(s.item.name)}</span><span class="ov-dur">${fmtSet(s.dur)}</span></li>`
      : `<li class="ov-row ov-pause"><span class="ov-num">${ICON.check}</span><span class="ov-name">${t('pauseItem')}</span><span class="ov-dur">${fmtSet(s.dur)}</span></li>`);
  }).join('');
  const side = SIDE.matches;
  const el = document.createElement('div');
  el.className = side ? `overview ov-side ${still ? '' : 'enter'}` : 'sheet-backdrop';
  if (side) {
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', t('overview'));
  }
  // à droite, l'en-tête dit de quel entraînement il s'agit : l'étape et son temps sont déjà en grand à gauche
  el.innerHTML = side ? `
      <div class="ov-head"><div class="ov-now"><strong>${esc(P.w.name || t('workout'))}</strong><span>${exMeta(P.w)}</span></div></div>
      <ol class="ov-list ${many ? 'rounds' : ''}" tabindex="-1">${items}</ol>
      <button class="ov-back" data-ov-back>${ICON.up} ${t('currentStep')}</button>` : `
    <div class="sheet ${dragged ? '' : 'enter'} overview" role="dialog" aria-modal="true" tabindex="-1" aria-label="${t('overview')}">
      <button class="icon-btn sheet-close" data-close-sheet aria-label="${t('close')}">${ICON.close}</button>
      <div class="ov-head">
        <div class="ov-time"></div>
        <div class="ov-now"><strong></strong></div>
      </div>
      <ol class="ov-list ${many ? 'rounds' : ''}" tabindex="-1">${items}</ol>
      <button class="ov-back" data-ov-back>${ICON.up} ${t('currentStep')}</button>
    </div>`;
  const list = $('.ov-list', el);
  const o = {
    el, side, list, back: $('.ov-back', el),
    rows: [...list.querySelectorAll('.ov-row')].map((li, k) => ({ li, seg: rows[k] })),
    at: null,        // ligne de l'étape en cours
    extras: [],      // lignes « Repos » qui se déplient ou se replient : { li, h, from, to }
    anim: null,
    exploring: false, // l'utilisateur fait défiler : la liste ne bouge plus toute seule
    holding: false, lastUser: 0, lastSet: 0,
    opener: keyedOn(), // retrouvera le focus à la fermeture
  };
  el.addEventListener('click', (e) => {
    e.stopPropagation(); // rien de ce qui est touché ici n'agit sur le chrono
    if ((e.target === el && !side) || e.target.closest('[data-close-sheet]')) closeOverview();
    else if (e.target.closest('[data-ov-back]')) returnToStep();
  });
  const explore = () => {
    if (P?.overview !== o) return;
    o.exploring = true;
    o.lastUser = performance.now();
    showBack();
  };
  for (const type of ['touchmove', 'wheel']) list.addEventListener(type, explore, { passive: true });
  // un défilement qui ne vient pas de l'app (élan du doigt, barre de défilement, clavier)
  list.addEventListener('scroll', () => { if (Math.abs(list.scrollTop - o.lastSet) > 2) explore(); }, { passive: true });
  list.addEventListener('touchstart', () => { o.holding = true; }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    list.addEventListener(type, () => { o.holding = false; o.lastUser = performance.now(); }, { passive: true });
  }
  if (side) list.addEventListener('scroll', trimOverview, { passive: true });
  else bindSheetDrag($('.ov-head', el), () => $('.sheet', el), closeOverview, { mouse: true });
  P.el.appendChild(el);
  P.overview = o;
  P.el.classList.toggle('side', side);
  $('[data-overview]', P.el).setAttribute('aria-expanded', 'true');
  syncLayers();
  o.pad = parseFloat(getComputedStyle(list).paddingBottom);
  o.title = $('.ov-round', list)?.offsetHeight || 0; // hauteur cachée par le titre du tour
  if (!side) $('.ov-time', el).textContent = P.ui.time.textContent;
  updateOverview(true);
  // écran tourné ou fenêtre redimensionnée : tout se remet en place
  new ResizeObserver(() => { if (P?.overview === o) glideOverview(0); }).observe(list, { box: 'border-box' });
  // le panneau lui-même, pas la croix : ouvert au doigt, elle serait entourée comme au clavier
  if (!side) $('.sheet', el).focus({ preventScroll: true });
}

/* Panneau tiré au doigt : il suit le mouvement, et le fond s'assombrit à mesure qu'il monte. */
const wideScreen = () => matchMedia('(min-width: 600px)').matches; // le panneau est alors au centre : il ne se tire pas
const PULL = 110;       // distance qui suffit pour ouvrir ou fermer, en px…
const FLICK = .4;       // … ou un coup sec : vitesse au relâchement, en px par ms (et au moins 30 px)
function placeSheet(sheet, y) {
  const h = sheet.offsetHeight;
  y = Math.min(h, Math.max(0, y));
  sheet.style.transition = sheet.parentElement.style.transition = 'none';
  sheet.style.transform = `translateY(${y}px)`;
  sheet.parentElement.style.backgroundColor = `rgba(0,0,0,${(.45 * (1 - y / h)).toFixed(3)})`;
}
// relâché : le panneau finit de monter (sans animation si l'appareil le demande, voir style.css)
function raiseSheet(sheet) {
  sheet.style.transition = 'transform .3s cubic-bezier(.2,.8,.2,1)';
  sheet.parentElement.style.transition = 'background-color .3s';
  sheet.style.transform = sheet.parentElement.style.backgroundColor = '';
}
// vitesse verticale du doigt sur les derniers instants (positive vers le bas)
function speedometer() {
  let pts = [];
  return {
    add(y) { const now = performance.now(); pts = pts.filter((p) => now - p.t < 100); pts.push({ t: now, y }); },
    get() {
      const last = pts.at(-1), first = pts[0];
      if (!last || performance.now() - last.t > 100) return 0; // le doigt s'était arrêté
      return (last.y - first.y) / Math.max(1, last.t - first.t);
    },
  };
}

// glisser un doigt vers le haut, n'importe où sur le chrono, tire l'aperçu depuis le bas de l'écran
const SWIPE_START = 10; // au-delà, le doigt tire le panneau
const HOME_EDGE = 40;   // bas de l'écran : réservé au geste de l'iPhone pour quitter l'app
function bindSwipeUp(el) {
  let from = null, pull = null; // pull : le panneau suit le doigt { o, sheet, y0, up, speed }
  const passive = { passive: true };
  el.addEventListener('touchstart', (e) => {
    if (pull) return; // un second doigt ne change rien
    const p = e.touches[0];
    from = e.touches.length === 1 && P && !P.done && !(P.overview && (sheetOpen() || P.overview.el.contains(e.target))) && p.clientY < innerHeight - HOME_EDGE ? { x: p.clientX, y: p.clientY, min: e.target.closest(TAPPED) ? TAP_SLOP : SWIPE_START } : null; // parti d'un bouton : d'abord un appui
  }, passive);
  el.addEventListener('touchmove', (e) => {
    const { clientX: x, clientY: y } = e.touches[0];
    if (pull) {
      if (P?.overview !== pull.o) { pull = null; return; } // fermé entre-temps (fin de la séance)
      pull.up = pull.y0 - y;
      pull.speed.add(y);
      placeSheet(pull.sheet, pull.sheet.offsetHeight - pull.up);
      return;
    }
    if (!from) return;
    const up = (from.y - y) * (P.overview ? -1 : 1), side = Math.abs(x - from.x); // ouverte à droite : vers le bas, pour la fermer
    if (side > from.min && side > up) { from = null; return; } // plutôt horizontal : ce n'est pas ce geste
    if (up <= from.min || up < side * 1.5) return;
    if (wideScreen()) { if (up >= 50) { from = null; chooseOverview(!P.overview); } return; }
    from = null;
    openOverview({ dragged: true });
    const sheet = $('.sheet', P.overview.el);
    pull = { o: P.overview, sheet, y0: y, up: 0, speed: speedometer() };
    pull.speed.add(y);
    placeSheet(sheet, sheet.offsetHeight);
  }, passive);
  const end = (e) => {
    from = null;
    if (!pull) return;
    const { o, sheet, up, speed } = pull, v = -speed.get();
    pull = null;
    if (P?.overview !== o) return;
    const open = e.type === 'touchend' && v > -FLICK && (up > PULL || (up > 30 && v > FLICK));
    if (open) raiseSheet(sheet); else { closeOverview(); keepMomentum(o.el, up, -v); }
  };
  el.addEventListener('touchend', end, passive);
  el.addEventListener('touchcancel', end, passive);
}

function closeOverview() {
  if (!P?.overview) return;
  const { el, opener, side } = P.overview;
  P.overview = null;
  P.el.classList.remove('side');
  $('[data-overview]', P.el).setAttribute('aria-expanded', 'false');
  if (side) {
    // le chrono n'était pas couvert : le focus y reste. Fermée pendant qu'elle arrive, la liste repart de là où elle est
    if (el.contains(document.activeElement)) document.activeElement.blur();
    const { opacity, transform } = getComputedStyle(el);
    el.classList.remove('enter');
    Object.assign(el.style, { opacity, transform });
    fadeAway(el, SHEET_OUT_MS);
    return;
  }
  P.calmUntil = performance.now() + DOUBLE_MS;
  syncLayers();
  if (opener && P.el.contains(opener)) opener.focus({ preventScroll: true }); else document.activeElement?.blur?.();
  // le panneau redescend, sans bloquer le chrono
  fadeAway(el, SHEET_OUT_MS);
}

// lâché par le doigt, un panneau repart à la vitesse du doigt, puis finit de descendre en douceur
// (left : ce qu'il lui reste à descendre, en px ; v : sa vitesse vers le bas, en px par ms ; max : durée la plus longue)
function keepMomentum(el, left, v, max = SHEET_OUT_MS) {
  const speed = Math.max(v, 0), ms = Math.max(120, Math.min(max, 1.5 * left / Math.max(speed, .01)));
  const slope = Math.min(1.5, speed * ms / Math.max(left, 1)); // pente de départ de la courbe : 1 = vitesse moyenne
  el.style.setProperty('--out', ms + 'ms');
  el.style.setProperty('--out-curve', `cubic-bezier(.3,${(.3 * slope).toFixed(3)},.65,.8)`);
}

// tirer un panneau vers le bas (l'aperçu : par son en-tête) le ferme ; relâché trop tôt, il remonte
function bindSheetDrag(head, getSheet, close, { mouse = false } = {}) {
  let from = null, sheet = null, dy = 0, speed; // sheet : le panneau suit le doigt
  head.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || wideScreen() || (e.pointerType === 'mouse' && !mouse)) return;
    const s = getSheet();
    // jamais pendant une saisie, ni si le panneau défile lui-même
    if (!s?.contains(e.target) || s.querySelector('input:focus') || (!mouse && s.scrollHeight > s.clientHeight + 1)) return;
    from = { x: e.clientX, y: e.clientY };
    dy = 0;
    speed = speedometer();
    speed.add(from.y);
  });
  head.addEventListener('pointermove', (e) => {
    if (!from || !e.isPrimary) return;
    dy = Math.max(0, e.clientY - from.y);
    speed.add(e.clientY);
    if (!sheet) {
      const side = Math.abs(e.clientX - from.x);
      if (side > 8 && side > dy) { from = null; return; }
      if (dy < 8) return; // un simple toucher : le bouton sous le doigt agit
      sheet = getSheet();
      try { head.setPointerCapture(e.pointerId); } catch { /* déjà relâché */ }
    }
    sheet.classList.remove('enter');
    placeSheet(sheet, dy);
  });
  const end = (e) => {
    if (!e.isPrimary) return;
    const s = sheet;
    from = sheet = null;
    if (!s) return;
    muteNextClick();
    if (!s.isConnected) return; // redessiné entre-temps
    const v = speed.get();
    if (e.type === 'pointerup' && v > -FLICK && (dy > PULL || (dy > 30 && v > FLICK))) {
      const left = s.offsetHeight - dy;
      close();
      keepMomentum(s.parentElement, left, v);
    } else raiseSheet(s);
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}

// à chaque changement de phase : l'en-tête, les coches et la ligne en cours
function updateOverview(opening = false) {
  const o = P.overview;
  if (!o) return;
  if (!o.side) $('.ov-now strong', o.el).innerHTML = P.ui.name.innerHTML;
  for (const x of o.extras) { x.to = 0; x.li.classList.remove('now'); x.li.removeAttribute('aria-current'); }
  o.at = null;
  let next = null;
  for (const r of o.rows) {
    const k = P.segs.indexOf(r.seg), now = k === P.idx;
    if (now) o.at = r.li;
    if (k > P.idx) next ??= r.li;
    r.li.classList.toggle('past', k < P.idx);
    r.li.classList.toggle('now', now);
    if (now) r.li.setAttribute('aria-current', 'step'); else r.li.removeAttribute('aria-current');
  }
  if (!o.at && next) {
    // repos habituel ou préparation : absents de la liste, ils y ont une ligne le temps qu'ils durent
    const li = document.createElement('li');
    li.className = 'ov-row ov-pause ov-extra now';
    li.setAttribute('aria-current', 'step');
    li.innerHTML = `<span class="ov-num"></span><span class="ov-name">${P.ui.name.innerHTML}</span>`;
    next.before(li);
    o.extras.push({ li, h: 0, to: OV_REST_H });
    o.at = li;
  }
  glideOverview(opening || P.jump ? 0 : OV_MS);
}

function returnToStep() {
  P.overview.exploring = false;
  glideOverview(OV_MS);
}

// lance le mouvement vers l'étape en cours, à partir de ce qui est affiché (même au milieu d'un autre mouvement)
function glideOverview(ms) {
  const o = P.overview;
  for (const x of o.extras) x.from = x.h;
  o.anim = { t0: performance.now(), ms: calmMotion() ? 0 : ms, scroll: o.list.scrollTop };
  stepOverview(o.anim.t0);
}

function stepOverview(now) {
  const o = P.overview, a = o.anim, { list } = o;
  if (!a) {
    if (o.exploring && !o.holding && now - o.lastUser > OV_IDLE) returnToStep();
    return;
  }
  const p = a.ms ? Math.min(1, Math.max(0, (now - a.t0) / a.ms)) : 1;
  // départ doux : on a le temps de voir la coche avant que l'exercice terminé sorte par le haut
  const ease = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
  const mix = (from, to) => from + (to - from) * ease;
  const scroll = list.scrollTop;
  let shift = 0; // ce que les lignes au-dessus de l'écran gagnent ou perdent en hauteur
  for (const x of o.extras) {
    const h = mix(x.from, x.to);
    if (x.li.offsetTop < scroll + o.title) shift += h - x.h;
    x.h = h;
    x.li.style.height = h + 'px';
    x.li.style.opacity = h / OV_REST_H;
  }
  const top = o.at.offsetTop;
  const goal = Math.max(0, top - (o.title || OV_GAP));
  // vers la fin, juste assez de vide sous la liste pour que l'étape en cours puisse rester en haut
  const last = o.rows.at(-1).li;
  list.style.paddingBottom = Math.max(o.pad, Math.ceil(goal + list.clientHeight - last.offsetTop - last.offsetHeight)) + 'px';
  if (!o.exploring) {
    list.scrollTop = mix(a.scroll, goal);
    o.lastSet = list.scrollTop;
  } else if (shift && !o.holding && now - o.lastUser > 200) {
    // ce que l'utilisateur regarde ne bouge pas (sauf en plein élan : corriger l'arrêterait net)
    list.scrollTop = scroll + shift;
    o.lastSet = list.scrollTop;
  }
  if (p === 1) {
    o.anim = null;
    o.extras = o.extras.filter((x) => x.to || x.li.remove());
  }
  showBack();
  trimOverview();
}

// À droite, la liste n'a pas de fond (le halo passe derrière) : ce qui défile sous le titre du tour est coupé à son bord,
// et le titre du tour suivant chasse le précédent
function trimOverview() {
  const o = P?.overview;
  if (!o?.side || !o.title) return;
  const y0 = o.list.scrollTop, lines = [...o.list.children].map((li) => ({ li, title: li.matches('.ov-round'), y: li.offsetTop - y0, h: li.offsetHeight }));
  let next = Infinity; // où commence le titre suivant
  for (let k = lines.length - 1; k >= 0; k--) {
    const { li, title, y, h } = lines[k];
    let cut = '';
    if (title) {
      const own = lines[k + 1].y - h; // sa vraie place : fixé en haut, offsetTop donne celle où il est retenu
      if (next < o.title) cut = `inset(0 0 ${Math.min(h, o.title - next)}px)`;
      next = own;
    } else if (y < o.title) cut = `inset(${Math.min(h, o.title - y)}px 0 0)`;
    if (li.style.clipPath !== cut) li.style.clipPath = cut;
  }
}

// bouton « En cours » : seulement si l'étape en cours est sortie de l'écran ; sa flèche indique de quel côté elle est
function showBack() {
  const { at, list, back, exploring, title } = P.overview;
  const above = at.offsetTop + at.offsetHeight <= list.scrollTop + title;
  const below = at.offsetTop >= list.scrollTop + list.clientHeight;
  back.classList.toggle('on', exploring && (above || below));
  if (above || below) back.classList.toggle('down', below);
}

/* ---------- Barre de progression et temps restant ----------
   Un morceau par tour, tous de la même taille : on voit où l'on en est sans rien lire. La pause entre deux tours n'en fait pas
   partie : le tour fini reste plein, et le suivant commence avec son premier exercice.
   Elle suit le programme (pas l'horloge) et ignore les préparations :
   pendant celles-ci, elle reste à 0 au début, ou figée là où la séance reprendra. */
function fmtClock(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
function drawProgress(pos) {
  const u = P.ui;
  pos = Math.min(P.total, Math.max(0, pos));
  let from = 0;
  P.rounds.forEach((d, k) => {
    u.bars[k].setAttribute('x2', (Math.min(1, Math.max(0, (pos - from) / d)) * 100).toFixed(2) + '%');
    from += d + P.between;
  });
  const whole = Math.floor(pos + 1e-6);
  if (whole === P.lastPos) return;
  P.lastPos = whole;
  u.remaining.textContent = '\u2212' + fmtClock(P.total - whole);
}
function progressPos(el) {
  let pos = 0;
  for (let k = 0; k < P.idx; k++) if (P.segs[k].type !== 'prep') pos += P.segs[k].dur;
  const seg = P.segs[P.idx];
  if (seg.type !== 'prep') return pos + el;
  return pos + (seg.resume && P.resumeAt ? P.resumeAt.el : 0);
}

function loop() {
  if (!P) return;
  P.raf = requestAnimationFrame(loop);
  const now = performance.now();
  P.jump = now - (P.frame ?? now) > 1000; // retour d'arrière-plan : l'aperçu va droit au bon endroit
  P.frame = now;
  tick(now);
  if (P.overview) stepOverview(now);
}

function tick(now) {
  if (!P.paused && !P.done) {
    // avance d'une ou plusieurs phases si besoin (ex. retour d'arrière-plan)
    let seg = P.segs[P.idx];
    while ((now - P.segStart) / 1000 >= seg.dur) {
      if (P.idx >= P.segs.length - 1) { finish(P.segStart + seg.dur * 1000); return; } // l'heure de la vraie fin, même revenu bien plus tard
      goSeg(P.idx + 1, P.segStart + seg.dur * 1000);
      seg = P.segs[P.idx];
      if ((now - P.segStart) / 1000 < seg.dur) {
        if (seg.type === 'work') cue.toWork(); else cue.toRest();
      }
    }
  }
  if (P.mark && playClock(now) > P.mark.until) { P.mark = null; showMark(); }
  draw(now);
}

function draw(now) {
  const seg = P.segs[P.idx], u = P.ui;
  const ref = P.paused ? P.pausedAt : now;
  const el = Math.min(seg.dur, Math.max(0, (ref - P.segStart) / 1000));
  const rem = seg.dur - el;
  const sec = Math.max(1, Math.ceil(rem - 1e-6));

  if (sec !== P.lastSec) {
    const first = P.lastSec === null;
    P.lastSec = sec;
    if (!P.paused) checkAudio();
    saveProgress({ now: false }); // chaque seconde ici ; en ligne, au plus toutes les 15 s
    // au-delà d'une minute : « 1:30 » plutôt que « 90 », en plus petit pour tenir dans l'anneau
    const txt = sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : String(sec);
    u.time.textContent = txt;
    u.time.dataset.len = txt.length;
    if (sheetOpen()) $('.ov-time', P.overview.el).textContent = txt;
    const warn = sec <= 3;
    P.el.classList.toggle('warn', warn);
    if (warn && !first && !P.paused) {
      u.time.classList.remove('pulse'); void u.time.offsetWidth; u.time.classList.add('pulse');
      cue.tick();
    }
  }
  u.ring.style.strokeDashoffset = (C * (el / seg.dur)).toFixed(2);
  drawProgress(progressPos(el));
}

function togglePause() {
  const now = performance.now();
  // relancée ici après avoir été reprise ailleurs : cet appareil reprend la main
  const takeBack = P.paused && P.handedOff;
  if (takeBack) { P.handedOff = false; P.el.classList.remove('handed-off'); }
  if (P.paused) {
    const d = now - P.pausedAt;
    P.segStart += d;
    P.pausedTotal += d;
    P.paused = false;
    P.mark = null; // on repart d'ici : plus besoin de revenir ailleurs
    showMark();
    if (actx?.state !== 'running') unlockAudio(); // dans le geste : on repart d'un contexte neuf
  } else {
    P.paused = true;
    P.pausedAt = now;
  }
  P.el.classList.toggle('paused', P.paused);
  P.ui.pp.innerHTML = P.paused ? ICON.play : ICON.pause;
  P.ui.pp.setAttribute('aria-label', t(P.paused ? 'resume' : 'pause'));
  if (takeBack) { P.claimed = false; P.alone = false; saveProgress({ claim: true }); } else saveProgress();
}

// Après ⏮ ou ⏭, un bouton ramène à la seconde où l'on était, si l'appui était involontaire. Il reste quelques secondes,
// et toute la pause si l'on est en pause, jusqu'à la reprise. Plusieurs appuis de suite : il ramène à l'endroit d'avant le premier.
const BACK_TIME = 8; // en s
const playNow = (now) => (P.paused ? P.pausedAt : now);
const playClock = (now) => (playNow(now) - P.pausedTotal) / 1000; // n'avance pas en pause
function skip(dir) {
  const now = performance.now(), cur = P.segs[P.idx];
  const elapsed = (playNow(now) - P.segStart) / 1000;
  // en préparant une reprise, l'endroit à retrouver est celui où elle mène ; avant le premier exercice, il n'y en a pas
  if (!P.mark) {
    if (cur.resume) P.mark = P.resumeAt && { seg: P.segs[P.resumeAt.idx], el: P.resumeAt.el };
    else if (cur.type !== 'prep') P.mark = { seg: cur, el: elapsed };
  }
  if (P.mark) P.mark.until = playClock(now) + BACK_TIME;
  if (dir > 0) {
    if (P.idx >= P.segs.length - 1) { finish(now, elapsed); return; }
    goSeg(P.idx + 1, now);
  } else if (cur.resume || P.idx === 1) {
    // on ne revient jamais à une préparation : le premier exercice repart de zéro,
    // et depuis la préparation d'une reprise, c'est la phase interrompue qui repart de zéro
    P.resumeAt = null;
    goSeg(cur.resume ? P.idx + 1 : P.idx, now);
  } else {
    // ⏮ : redémarre la phase en cours, ou revient à la précédente si on vient de la commencer
    goSeg(elapsed > 2 || P.idx === 0 ? P.idx : P.idx - 1, now);
  }
  dropMarkHere(now);
  showMark();
  draw(now);
  saveProgress();
}
// déjà au même endroit : rien à proposer
function dropMarkHere(now) {
  if (P.mark?.seg === P.segs[P.idx] && Math.abs(P.mark.el - (playNow(now) - P.segStart) / 1000) < 1) P.mark = null;
}
function returnToMark() {
  const { seg, el } = P.mark, now = performance.now();
  P.mark = null;
  P.calmUntil = now + DOUBLE_MS;
  goSeg(P.segs.indexOf(seg), now);
  P.segStart = playNow(now) - el * 1000;
  showMark();
  draw(now);
  saveProgress();
}
// en partant, le bouton garde son texte le temps de s'effacer
function showMark() {
  const m = P.mark, back = $('.p-back', P.el);
  P.el.classList.toggle('can-back', !!m);
  back.inert = !m;
  if (!m) return;
  const label = m.seg.type === 'work' ? t('backTo', { name: esc(m.seg.item.name) }) : t(m.seg.pause ? 'backToBreak' : 'backToRest');
  back.innerHTML = `${ICON.undo}<b>${label}</b><i>${fmtClock(Math.max(1, Math.ceil(m.seg.dur - m.el - 1e-6)))}</i>`;
}
// « Reprendre » sur l'écran de fin, quand c'est ⏭ sur la dernière étape qui a terminé la séance
function unfinish() {
  const now = performance.now(), { at, el, session, mark } = P.ended;
  if (session) dropSession(session);
  P.ended = null;
  P.done = false;
  P.el.classList.remove('done');
  P.el.classList.toggle('paused', P.paused);
  $('.p-count', P.el).hidden = $('[data-unfinish]', P.el).hidden = true;
  P.mark = mark; // toujours en pause : « Revenir à… » est encore là
  dropMarkHere(now);
  showMark();
  for (const x of P.el.querySelectorAll('.p-top, .p-ctrl')) x.inert = false;
  if (SIDE.matches && sideWanted()) openOverview({ still: true });
  // le temps passé sur l'écran de fin ne compte pas
  if (!P.paused) { P.segStart = now - el * 1000; P.pausedTotal += now - at; }
  document.activeElement?.blur?.();
  P.lastSec = null;
  requestWakeLock();
  draw(now);
  saveProgress();
}

function finish(now, skipped = null) { // skipped : les secondes déjà faites de la dernière étape, passée avec ⏭
  if (!P.handedOff) clearProgress(P.w); // relayé : la séance appartient à l'autre appareil
  closeOverview();
  P.done = true;
  const mark = P.paused ? P.mark : null;
  P.mark = null;
  showMark();
  P.el.classList.remove('warn', 'paused');
  drawProgress(P.total);
  // terminée en pause (en passant la dernière étape) : cette pause ne compte pas
  const active = ((P.paused ? P.pausedAt : now) - P.startTs - P.pausedTotal) / 1000;
  let session = null;
  if (!P.handedOff && active >= P.total / 2) {
    session = addSession(P.w, active, Date.now() - (performance.now() - now));
    const line = $('.p-count', P.el);
    line.textContent = t('sessionCount', { n: monthCount() });
    line.hidden = false;
  }
  $('#p-stats', P.el).innerHTML =
    `${esc(P.w.name || t('workout'))}<br>${exMeta(P.w)} · ${fmtDur(active)}`;
  if (skipped !== null && !P.handedOff) {
    P.ended = { at: now, el: skipped, session, mark };
    $('[data-unfinish]', P.el).hidden = false;
  }
  P.el.classList.add('done');
  // les boutons du chrono sont derrière : le clavier ne s'y arrête plus
  if (document.activeElement?.closest?.('.p-top, .p-ctrl')) document.activeElement.blur();
  for (const el of P.el.querySelectorAll('.p-top, .p-ctrl')) el.inert = true;
  cue.finish();
  releaseWakeLock();
}

// restarting : une nouvelle séance suit aussitôt ; on reste en plein écran, et sans fondu (l'accueil apparaîtrait un instant)
function closePlayer({ keepProgress = true, restarting = false } = {}) {
  if (!P) return;
  if (keepProgress) saveProgress({ closing: true });
  cancelAnimationFrame(P.raf);
  if (restarting) P.el.remove(); else fadeAway(P.el, PLAYER_OUT_MS);
  document.removeEventListener('keydown', onPlayerKey);
  document.body.style.overflow = '';
  releaseWakeLock();
  if (!restarting) navigator.keyboard?.unlock?.();
  if (!restarting && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  P = null;
  syncLayers();
  route();
}

/* =========================================================
   Compte et synchronisation (Supabase)
   La clé ci-dessous est la clé « publishable » de Supabase : elle est faite pour être publique.
   Les données sont protégées par les règles de la table (chaque utilisateur ne voit que ses entraînements).
   ========================================================= */
const SUPABASE_URL = 'https://yskhgdskpqllcvpiwkhf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_q23wRmCJeYqZVh3alN1ICw_8za-_BWY';
const SUPABASE_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
const KEY_DELETES = 'chrono.deleted.v1';
const KEY_LANG_PENDING = 'chrono.lang.pending'; // langue changée ici, pas encore enregistrée dans le compte

let sb = null;          // client Supabase (null tant qu'il n'est pas chargé, ou hors ligne)
let user = null;        // utilisateur connecté
let syncState = 'idle'; // idle | syncing | ok | error
let syncing = false, syncAgain = false, syncTimer = 0;

const loadDeletes = () => { try { return JSON.parse(localStorage.getItem(KEY_DELETES)) || []; } catch { return []; } };
const saveDeletes = (ids) => localStorage.setItem(KEY_DELETES, JSON.stringify(ids));
function markDeleted(w) { if (w?.synced) saveDeletes([...new Set([...loadDeletes(), w.id])]); }

const toRow = (w) => ({
  id: w.id, name: w.name, work: w.work, rest: w.rest, exercises: w.exercises,
  created_at: new Date(w.createdAt || Date.now()).toISOString(),
  updated_at: new Date(w.updatedAt || Date.now()).toISOString(),
  position: w.position,
  rounds: roundsOf(w),
  round_rest: roundRestOf(w),
});
const fromRow = (r) => ({
  id: r.id, name: r.name, work: r.work, rest: r.rest, exercises: r.exercises || [],
  createdAt: Date.parse(r.created_at), updatedAt: Date.parse(r.updated_at),
  position: r.position ?? -Date.parse(r.created_at),
  rounds: r.rounds || 1,
  roundRest: r.round_rest,
  synced: true, dirty: false,
});
// une ligne venue d'un appareil qui n'avait pas encore le réglage : on la convertit (puis on la renvoie)
const fromRowMigrated = (r) => { const w = fromRow(r); if (migrateRoundRest(w)) { w.dirty = true; roundRestMigrated = true; } return w; };
let roundRestMigrated = false;

async function initAuth() {
  try {
    const { createClient } = await import(SUPABASE_LIB);
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    const { data } = await sb.auth.getSession();
    user = data.session?.user ?? null;
    sb.auth.onAuthStateChange((_event, session) => {
      const before = user?.id;
      user = session?.user ?? null;
      if (!user) localStorage.removeItem(KEY_LANG_PENDING); else ownHistory();
      refreshAccountUI();
      if (user?.id !== before) startRealtime();
      if (user && user.id !== before) setTimeout(sync, 0);
    });
    refreshAccountUI();
    if (user) { ownHistory(); sync(); startRealtime(); }
  } catch (e) {
    console.warn('Supabase unavailable', e); // hors ligne : l'app fonctionne en local
  }
}

/* Mise à jour en direct : un changement fait sur un autre appareil (création, modification,
   suppression) déclenche une synchronisation ici, en une seconde environ.
   Les insertions et modifications ne parviennent qu'au propriétaire (règles RLS) ; le filtre
   sur user_id (avec « replica identity full » côté base) limite aussi les suppressions aux siennes. */
let rtChannel = null, rtSessions = null;
function startRealtime() {
  for (const c of [rtChannel, rtSessions]) if (c) sb.removeChannel(c);
  rtChannel = rtSessions = null;
  if (!sb || !user) return;
  rtChannel = sb.channel('workouts-' + user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'workouts', filter: `user_id=eq.${user.id}` },
      () => scheduleSync(400))
    // à chaque (re)connexion, on rattrape ce qui a pu changer pendant la coupure
    .subscribe((status) => { if (status === 'SUBSCRIBED') scheduleSync(0); });
  rtSessions = sb.channel('sessions-' + user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions', filter: `user_id=eq.${user.id}` },
      () => scheduleSync(400))
    .subscribe();
}

// filet de sécurité : tant que l'app est à l'écran, une resynchronisation toutes les 30 s,
// et un réabonnement si la connexion temps réel est tombée
setInterval(() => {
  if (!sb || !user || document.visibilityState !== 'visible') return;
  if (rtChannel?.state !== 'joined') startRealtime();
  scheduleSync(0);
}, 30000);

function scheduleSync(delay = 800) {
  if (!sb || !user) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, delay);
}

async function sync() {
  if (!sb || !user || !navigator.onLine) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  setSyncState('syncing');
  await syncLang();
  try {
    // 1. suppressions en attente
    const dels = loadDeletes();
    if (dels.length) {
      const { error } = await sb.from('workouts').delete().in('id', dels);
      if (error) throw error;
      saveDeletes(loadDeletes().filter((id) => !dels.includes(id)));
    }
    // 2. lecture de la version en ligne
    const { data, error } = await sb.from('workouts').select('*');
    if (error) throw error;
    const rows = new Map(data.map((r) => [r.id, r]));
    // 3. envoi des entraînements modifiés ici (et de ceux créés avant la connexion) ;
    //    si un autre appareil a modifié le même entraînement plus récemment, sa version l'emporte
    workouts.forEach((w) => { if (!w.synced) w.dirty = true; });
    for (const w of workouts) {
      const r = rows.get(w.id);
      if (w.dirty && r && Date.parse(r.updated_at) > (w.updatedAt || 0)) w.dirty = false;
    }
    const dirty = workouts.filter((w) => w.dirty);
    if (dirty.length) {
      const stamps = new Map(dirty.map((w) => [w, w.updatedAt]));
      const sent = dirty.map(toRow);
      const { error: upErr } = await sb.from('workouts').upsert(sent);
      if (upErr) throw upErr;
      dirty.forEach((w) => { w.synced = true; if (w.updatedAt === stamps.get(w)) w.dirty = false; });
      for (const r of sent) rows.set(r.id, r); // ce qui vient d'être envoyé est désormais la version en ligne
    }
    // 4. positions des séances en cours : d'abord celles d'ici pas encore envoyées, puis celles d'ailleurs
    for (const [id, e] of Object.entries(loadProgress())) {
      if (!e.pending || !rows.has(id)) continue;
      const sentProgress = await pushProgress(id, true);
      if (sentProgress) rows.get(id).progress = sentProgress;
    }
    for (const r of rows.values()) if ('progress' in r) applyRemoteProgress(r.id, r.progress);
    // 5. fusion
    const before = draft && !draft._new ? JSON.stringify(toRow(draft)) : null;
    mergeRemote([...rows.values()]);
    saveWorkouts();
    if (!location.hash.startsWith('#/edit/')) refreshHome();
    else if (!P && before) refreshEditor(before);
    // 6. historique
    await syncHistory();
    setSyncState('ok');
  } catch (e) {
    console.warn('Sync failed', e);
    setSyncState('error');
  } finally {
    syncing = false;
    if (syncAgain) { syncAgain = false; sync(); }
  }
}

// Historique : une séance ne se modifie pas, elle est seulement ajoutée ou supprimée.
async function syncHistory() {
  const me = user?.id;
  if (!me) return;
  const check = ({ data, error }) => { if (error) throw error; return data; };
  const dels = loadHistoryDeletes();
  if (dels.length) {
    check(await sb.from('sessions').delete().in('id', dels));
    saveHistoryDeletes(loadHistoryDeletes().filter((id) => !dels.includes(id)));
  }
  // Lecture page par page : le serveur limite le nombre de lignes par réponse, et une séance
  // manquante serait prise pour une séance supprimée ailleurs.
  const remote = new Map();
  for (let last = null, more = true; more;) {
    let q = sb.from('sessions').select('id,finished_at,workout_id,name,secs', { count: 'exact' });
    if (last !== null) q = q.gt('id', last);
    const res = await q.order('id');
    const rows = check(res);
    for (const r of rows) remote.set(r.id, { id: r.id, at: Date.parse(r.finished_at), w: r.workout_id, name: r.name, secs: r.secs, user: me, synced: true });
    last = rows.at(-1)?.id;
    more = rows.length > 0 && rows.length < res.count;
  }
  const fresh = loadHistory().filter((s) => s.user === me && !s.synced && !remote.has(s.id));
  if (fresh.length) {
    check(await sb.from('sessions').upsert(
      fresh.map((s) => ({ user_id: me, id: s.id, finished_at: new Date(s.at).toISOString(), workout_id: s.w, name: s.name, secs: s.secs })),
      { onConflict: 'user_id,id', ignoreDuplicates: true }));
    for (const s of fresh) remote.set(s.id, { ...s, synced: true });
  }
  if (user?.id !== me) return; // déconnecté entre-temps
  // fusion avec l'état actuel : une séance a pu être finie ou supprimée ici pendant l'échange
  const gone = new Set(loadHistoryDeletes()), before = loadHistory();
  const others = before.filter((s) => s.user !== me);
  const waiting = before.filter((s) => s.user === me && !s.synced && !remote.has(s.id));
  const mine = [...remote.values()].filter((s) => !gone.has(s.id));
  const ids = (list) => list.filter((s) => s.user === me).map((s) => s.id).sort().join();
  const after = [...others, ...mine, ...waiting];
  saveHistory(after);
  if (ids(before) !== ids(after)) refreshSessions();
}

// L'éditeur est ouvert sur un entraînement modifié depuis un autre appareil : on le redessine,
// sauf pendant une saisie (le nom, un exercice), pour ne pas perdre ce qui est en train d'être tapé.
let editorStale = false; // une mise à jour attend la fin d'une saisie
const typing = () => { const a = document.activeElement; return !!a && ((a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !!a.value || a.matches('[data-suggest]')); };
function refreshEditor(before) {
  if (!location.hash.startsWith('#/edit/')) return;
  if (!workouts.includes(draft)) { goTo('#/'); return; } // supprimé ailleurs
  if (JSON.stringify(toRow(draft)) === before) return;
  const now = snapshot(draft), changed = !sameState(now, edited.now);
  if (now !== edited.now) edited = { now };
  if (changed) dropSteps(location.hash); // changé ailleurs : annuler déferait aussi cela
  editorStale = true;
  redrawEditor();
}
function redrawEditor() {
  if (!editorStale || onCard() || P || !draft || !location.hash.startsWith('#/edit/') || typing()) return;
  editorStale = false;
  const y = window.scrollY, typed = $('#add-input').value;
  renderEdit(draft._new ? 'new' : draft.id);
  $('#add-input').value = typed; // tapé, pas encore ajouté
  updateSummary();
  window.scrollTo(0, y);
}
// la saisie terminée, l'éditeur rattrape ce qui a changé ailleurs entre-temps
document.addEventListener('focusout', () => setTimeout(redrawEditor, 0));

function mergeRemote(rows) {
  const remote = new Map(rows.map((r) => [r.id, r]));
  const pending = new Set(loadDeletes());
  workouts = workouts.filter((w) => {
    const r = remote.get(w.id);
    if (r) {
      if (!w.dirty) Object.assign(w, fromRowMigrated(r)); // on modifie l'objet sur place (l'éditeur peut le tenir)
      remote.delete(w.id);
      return true;
    }
    return w.dirty || !w.synced; // déjà synchronisé mais absent en ligne : supprimé depuis un autre appareil
  });
  for (const r of remote.values()) if (!pending.has(r.id)) workouts.push(fromRowMigrated(r));
  workouts.sort((a, b) => a.position - b.position);
  if (roundRestMigrated) { roundRestMigrated = false; saveWorkouts(); scheduleSync(); }
}

function setSyncState(s) {
  syncState = s;
  document.querySelector('.acct-btn')?.classList.toggle('err', s === 'error');
  const el = document.querySelector('.sync-line');
  if (el) el.innerHTML = syncLabel();
  document.querySelector('.menu-dot')?.classList.toggle('err', s === 'error');
  document.querySelector('.signed-in .dot')?.classList.toggle('err', s === 'error');
}
// Rien n'est affiché quand tout va bien : seul un échec de synchronisation est signalé.
function syncLabel() {
  return syncState === 'error' ? t('syncError') : '';
}

/* ---------- Menu ----------
   Un panneau qui monte du bas : la liste (Compte, Historique, Thème, Langue). « Historique » a son propre écran ; pour le reste, la page de la ligne touchée s'ouvre dans le même panneau. */
let acct = null; // { page: 'menu' | 'account' | 'theme' | 'lang', el, mode: 'signin' | 'signup', email, error, busy }

function openMenu() {
  acct = { el: document.createElement('div'), page: 'menu', mode: 'signin', email: '', error: '', info: '', busy: false, from: keyedOn() };
  acct.el.className = 'sheet-backdrop';
  acct.el.addEventListener('click', onAccountClick);
  acct.el.addEventListener('submit', onAccountSubmit);
  const { el } = acct;
  bindSheetDrag(el, () => $('.sheet', el), closeAccount);
  document.body.appendChild(el);
  renderAccount();
}
function closeAccount() {
  if (!acct) return;
  const { from } = acct;
  fadeAway(acct.el, SHEET_OUT_MS);
  acct = null;
  syncLayers();
  // là où l'on était au clavier ; la page redessinée entre-temps (langue, compte) : sur le bouton du menu
  if (from) (from.isConnected ? from : $('[data-account]'))?.focus({ preventScroll: true }); else document.activeElement?.blur?.();
}

// La liste du menu. Un point signale sur « Compte » la même chose que sur l'icône : rouge si la synchronisation échoue, orange si déconnecté.
function menuHTML() {
  const lost = sessionLost();
  const row = (page, icon, key, value, dot = '') => `
      <button class="menu-row" data-page="${page}">${icon}<span>${t(key)}</span>${dot}<em>${value}</em>${ICON.forward}</button>`;
  return `
      <h2>${t('menu')}</h2>
      <div class="menu-list">
        ${row('account', ICON.user, 'account', user ? esc(user.email) : sb ? t('signIn') : '',
          `<i class="dot menu-dot ${lost ? 'lost' : user && syncState === 'error' ? 'err' : ''}"></i>`)}
        ${row('sessions', ICON.history, 'history', '')}
        ${row('theme', ICON.contrast, 'theme', themeName())}
        ${row('lang', ICON.globe, 'language', LANGS[lang])}
      </div>`;
}

function renderAccount() {
  if (!acct) return;
  const { mode, busy } = acct;
  // une erreur s'affiche juste sous le bouton de l'action qui a échoué
  const err = acct.error ? `<p class="form-error" role="alert">${esc(acct.error)}</p>` : '';
  const head = (key) => `<div class="sheet-head"><button class="icon-btn" data-back aria-label="${t('back')}" ${busy ? 'disabled' : ''}>${ICON.back}</button><h2>${t(key)}</h2></div>`;
  let body;
  if (acct.page === 'menu') {
    body = menuHTML();
  } else if (acct.page === 'theme') {
    body = head('theme') + choicesHTML('theme', 'data-theme-pick', Object.entries(THEMES).map(([id, key]) => [id, t(key)]), THEMES[theme] ? theme : 'system');
  } else if (acct.page === 'lang') {
    body = head('language') + langListHTML();
  } else if (!sb) {
    body = `${head('account')}<p class="muted">${t('offlineAccount')}</p>`;
  } else if (user && !acct.finishing && acct.confirmDelete) {
    body = `
      <h2>${t('deleteAccountTitle')}</h2>
      <p class="muted">${t('deleteAccountWarn')}</p>
      <button class="btn danger" data-delete-confirm ${busy ? 'disabled' : ''}>${t(busy ? 'pleaseWait' : 'deleteAccountConfirm')}</button>
      ${err}
      <button class="btn sheet-cancel" data-delete-cancel ${busy ? 'disabled' : ''}>${t('cancel')}</button>`;
  } else if (user && !acct.finishing) {
    body = `
      ${head('yourAccount')}
      <p class="muted signed-in"><i class="dot ${syncState === 'error' ? 'err' : ''}"></i><span>${t('signedInAs', { email: esc(user.email) })}</span></p>
      <p class="sync-line">${syncLabel()}</p>
      <button class="btn" data-signout ${busy ? 'disabled' : ''}>${t('signOut')}</button>
      ${err}
      <button class="link-btn danger-link" data-delete-account ${busy ? 'disabled' : ''}>${t('deleteAccount')}</button>`;
  } else if (mode === 'forgot') {
    body = `
      ${head('forgotTitle')}
      <p class="muted">${t('forgotText')}</p>
      <form novalidate>
        <label class="field">${t('email')}<input type="email" name="email" autocomplete="email" autocapitalize="off" value="${esc(acct.email)}" required data-autofocus></label>
        <button class="btn primary" ${busy ? 'disabled' : ''}>${t(busy ? 'pleaseWait' : 'sendCode')}</button>
      </form>
      ${err}`;
  } else if (mode === 'reset' || mode === 'verify') {
    // un code à 6 chiffres reçu par e-mail : pour choisir un nouveau mot de passe, ou pour valider l'adresse d'un nouveau compte
    const reset = mode === 'reset';
    body = `
      ${head(reset ? 'resetTitle' : 'verifyTitle')}
      <p class="muted">${t(reset ? 'resetText' : 'verifyText', { email: esc(acct.email) })} ${t('spamHint')}</p>
      <form novalidate>
        <input type="email" name="username" autocomplete="username" value="${esc(acct.email)}" hidden>
        <label class="field">${t('codePlaceholder')}<input type="text" name="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="${CODE_LEN + 2}" required data-autofocus></label>
        ${reset ? `<label class="field">${t('newPassword')}<input type="password" name="password" autocomplete="new-password" required></label>` : ''}
        <button class="btn primary" ${busy ? 'disabled' : ''}>${t(busy ? 'pleaseWait' : reset ? 'changePassword' : 'verifyButton')}</button>
      </form>
      ${err}${acct.info ? `<p class="form-info" role="status">${acct.info}</p>` : ''}
      <div class="link-row">
        <button class="link-btn" data-resend ${acct.resending ? 'disabled' : ''}>${t('resendCode')}</button>
      </div>`;
  } else {
    const up = mode === 'signup';
    body = `
      ${head(up ? 'createAccountTitle' : 'signIn')}
      ${sessionLost() ? `<p class="session-lost"><i class="dot lost"></i><span>${t('sessionLost')}</span></p>` : `<p class="muted">${t('accountPitch')}</p>`}
      <form novalidate>
        <label class="field">${t('email')}<input type="email" name="email" autocomplete="email" autocapitalize="off" value="${esc(acct.email)}" required></label>
        <label class="field">${t(up ? 'passwordMin' : 'password')}<input type="password" name="password" autocomplete="${up ? 'new-password' : 'current-password'}" required></label>
        ${up ? '' : `<button type="button" class="forgot-link" data-forgot>${t('forgotPassword')}</button>`}
        <button class="btn primary" ${busy ? 'disabled' : ''}>${t(busy ? 'pleaseWait' : up ? 'createAccount' : 'signIn')}</button>
      </form>
      ${err}
      <button class="link-btn" data-switch>${t(up ? 'haveAccount' : 'noAccount')}</button>`;
  }
  // ce que montre le panneau (connexion, création, compte, confirmation de suppression…)
  const view = acct.page !== 'account' ? acct.page : !sb ? 'offline' : user && !acct.finishing ? (acct.confirmDelete ? 'delete' : 'account') : mode;
  const swapped = acct.shown && acct.view !== view;
  acct.view = view;
  // plus loin dans le menu ou en arrière ; se connecter ou se déconnecter n'est ni l'un ni l'autre
  const depth = layers(), dir = acct.signed === !!user ? Math.sign(depth - acct.depth) : 0;
  acct.depth = depth; acct.signed = !!user;
  const h0 = acct.shown ? acct.el.querySelector('.sheet')?.offsetHeight : 0;
  // même vue redessinée (erreur, attente…) : ce qui était tapé reste en place
  const typed = swapped ? {} : Object.fromEntries([...acct.el.querySelectorAll('input[name]')].map((i) => [i.name, i.value]));
  if (acct.clearCode) { delete typed.code; acct.clearCode = false; }
  // … et le bouton choisi garde le focus
  const buttons = () => [...acct.el.querySelectorAll('button')];
  const chosen = acct.shown && !swapped ? buttons().indexOf(document.activeElement) : -1;
  const opening = !acct.shown;
  acct.el.innerHTML = `
    <div class="sheet ${acct.shown ? '' : 'enter'}" role="dialog" aria-modal="true" tabindex="-1">
      <button class="icon-btn sheet-close" data-close-sheet aria-label="${t('close')}">${ICON.close}</button>
      <div class="sheet-body">${body}</div>
    </div>`;
  acct.shown = true; // l'animation d'ouverture ne se joue qu'une fois
  for (const i of acct.el.querySelectorAll('input[name]')) if (typed[i.name] && i.type !== 'hidden') i.value = typed[i.name];
  morphSheet(acct.el.querySelector('.sheet'), h0, swapped, dir);
  // nouvelle étape (code, adresse) : le curseur y est déjà
  const field = swapped && matchMedia('(hover: hover)').matches && acct.el.querySelector('[data-autofocus]');
  const target = field || (opening || swapped ? acct.el.querySelector('.sheet') : buttons()[chosen]);
  target?.focus({ preventScroll: true }); // Tab part du panneau, pas de la page derrière
  syncLayers();
}

/* Le contenu d'un panneau ouvert change : le panneau glisse doucement vers sa nouvelle hauteur
   (au lieu de sauter), et un nouveau contenu apparaît en fondu : de la droite en avançant, de la gauche en revenant,
   sinon en remontant à peine. */
function morphSheet(sheet, h0, swapped, dir) {
  if (!sheet || calmMotion()) return;
  if (swapped) play(sheet.querySelector('.sheet-body'), [{ opacity: 0, transform: dir ? `translateX(${dir * 20}px)` : 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 220, 'ease-out');
  const h1 = sheet.offsetHeight;
  if (!h0 || Math.abs(h1 - h0) < 2) return;
  sheet.style.overflow = 'hidden';
  play(sheet, [{ height: h0 + 'px' }, { height: h1 + 'px' }], 280, 'cubic-bezier(.2,.8,.2,1)')
    .onfinish = () => { sheet.style.overflow = ''; };
}

function onAccountClick(e) {
  // pendant une saisie, toucher à côté la termine seulement : ce qui est tapé n'est pas perdu
  const field = fieldAtDown;
  fieldAtDown = null;
  if (field && !e.target.closest('input, button')) { field.blur(); return; }
  if (e.target === acct.el && downTarget !== acct.el) return; // texte sélectionné à la souris, relâchée hors du panneau
  if (e.target === acct.el || e.target.closest('[data-close-sheet]')) { closeAccount(); return; }
  if (e.target.closest('[data-switch]')) {
    acct.email = acct.el.querySelector('input[name=email]')?.value || acct.email;
    acct.mode = acct.mode === 'signup' ? 'signin' : 'signup';
    acct.error = '';
    renderAccount();
    return;
  }
  const go = e.target.closest('[data-page]');
  if (go?.dataset.page === 'sessions') { closeAccount(); goTo('#/sessions'); return; }
  if (go) { showPage(go.dataset.page); return; }
  // un thème ou une langue choisis : on reste sur la page, la coche se déplace
  const look = e.target.closest('[data-theme-pick]');
  if (look) { chooseTheme(look.dataset.themePick); renderAccount(); return; }
  const pick = e.target.closest('[data-lang]');
  if (pick) {
    chooseLang(pick.dataset.lang);
    return;
  }
  if (e.target.closest('[data-forgot]')) { goToStep('forgot'); return; }
  if (e.target.closest('[data-back]')) { goBack(); return; }
  if (e.target.closest('[data-resend]')) { resendCode(); return; }
  if (e.target.closest('[data-signout]')) signOut();
  if (e.target.closest('[data-delete-account]')) { acct.confirmDelete = true; acct.error = ''; renderAccount(); }
  if (e.target.closest('[data-delete-cancel]')) { acct.confirmDelete = false; acct.error = ''; renderAccount(); }
  if (e.target.closest('[data-delete-confirm]')) deleteAccount();
}

const CODE_LEN = 6; // longueur des codes envoyés par e-mail (réglage « Email OTP length » de Supabase)
const validEmail = (s) => /^\S+@\S+\.\S+$/.test(s);

function showPage(page) {
  acct.page = page; acct.error = ''; acct.info = '';
  renderAccount();
}
// flèche de retour : une étape du compte revient à celle d'avant, le reste revient au menu
function goBack() {
  if (acct.page === 'account' && ['forgot', 'reset', 'verify'].includes(acct.mode) && !user) goToStep('signin');
  else {
    acct.email = acct.el.querySelector('input[name=email]')?.value.trim() ?? acct.email;
    showPage('menu');
  }
}

// passe à une autre étape du panneau (mot de passe oublié, code…), sans message de l'étape précédente
function goToStep(mode) {
  const typed = acct.el.querySelector('input[name=email]')?.value.trim();
  if (typed) acct.email = typed;
  acct.mode = mode; acct.error = ''; acct.info = '';
  renderAccount();
}

// envoie une requête au compte en affichant l'attente ; rend l'erreur (déjà affichée) ou null
async function accountRequest(run) {
  acct.busy = true; acct.error = ''; acct.info = ''; renderAccount();
  const { data, error } = await run();
  if (!acct) return { data, error: error || {} };
  acct.busy = false;
  if (error) { acct.error = authErrorMessage(error); renderAccount(); }
  return { data, error };
}

async function onAccountSubmit(e) {
  e.preventDefault();
  const f = e.target, mode = acct.mode;
  const fail = (key) => { acct.error = t(key); acct.info = ''; renderAccount(); };
  if (mode === 'forgot') {
    const email = f.email.value.trim();
    acct.email = email;
    if (!validEmail(email)) return fail('invalidEmail');
    const { error } = await accountRequest(() => sb.auth.resetPasswordForEmail(email));
    if (!error) goToStep('reset');
    return;
  }
  if (mode === 'reset' || mode === 'verify') {
    const code = f.code.value.replace(/\D/g, ''), password = f.password?.value;
    if (code.length !== CODE_LEN) return fail('invalidCode');
    if (mode === 'reset' && password.length < 6) return fail('shortPassword');
    // le code ouvre une session : le panneau reste sur cette étape jusqu'au bout (pas de bascule sur « Ton compte »)
    acct.finishing = true;
    const { error } = await accountRequest(() => sb.auth.verifyOtp({ email: acct.email, token: code, type: mode === 'reset' ? 'recovery' : 'signup' }));
    if (error) { if (acct) { acct.finishing = false; acct.clearCode = true; renderAccount(); } return; }
    if (mode === 'reset') {
      // le code a ouvert une session : on y enregistre le nouveau mot de passe
      const { error: upErr } = await accountRequest(() => sb.auth.updateUser({ password }));
      if (upErr && upErr.code !== 'same_password') { if (acct) acct.finishing = false; return; }
    }
    closeAccount();
    showToast(t(mode === 'reset' ? 'passwordChanged' : 'accountCreated'));
    return;
  }
  const email = f.email.value.trim(), password = f.password.value;
  acct.email = email;
  if (!validEmail(email)) return fail('invalidEmail');
  if (password.length < 6) return fail('shortPassword');
  const signup = mode === 'signup';
  // la langue est enregistrée dans le compte dès sa création
  acct.busy = true; acct.error = ''; renderAccount();
  const { data, error } = signup
    ? await sb.auth.signUp({ email, password, options: { data: { lang } } })
    : await sb.auth.signInWithPassword({ email, password });
  if (!acct) return;
  acct.busy = false;
  if (error?.code === 'email_not_confirmed') {
    // compte créé mais adresse jamais validée : on renvoie un code et on le demande
    await sb.auth.resend({ type: 'signup', email });
    if (acct) { goToStep('verify'); acct.info = t('codeResent'); renderAccount(); }
    return;
  }
  if (error) { acct.error = authErrorMessage(error); renderAccount(); return; }
  if (signup && !data.session) {
    // adresse déjà utilisée : Supabase ne le dit pas (pas d'identité créée), et n'envoie pas de code
    if (data.user && !data.user.identities?.length) return fail('errAccountExists');
    goToStep('verify'); // un code vient d'être envoyé pour valider l'adresse
    return;
  }
  closeAccount();
  showToast(t(signup ? 'accountCreated' : 'signedIn'));
}

async function resendCode() {
  if (acct.resending || acct.busy) return;
  acct.resending = true; acct.error = ''; acct.info = ''; renderAccount();
  const { error } = acct.mode === 'reset'
    ? await sb.auth.resetPasswordForEmail(acct.email)
    : await sb.auth.resend({ type: 'signup', email: acct.email });
  if (!acct) return;
  acct.resending = false;
  if (error) acct.error = authErrorMessage(error); else acct.info = t('codeResent');
  renderAccount();
}

function authErrorMessage(error) {
  const m = (error.message || '').toLowerCase();
  if (error.code === 'otp_expired' || m.includes('token has expired or is invalid')) return t('errCode');
  if (error.code === 'weak_password') return t('shortPassword');
  if (m.includes('invalid login')) return t('errWrongLogin');
  if (m.includes('already registered') || m.includes('already exists')) return t('errAccountExists');
  if (m.includes('rate limit') || m.includes('security purposes')) return t('errRateLimit');
  if (!navigator.onLine) return t('errOffline');
  // le message brut de Supabase est en anglais : on ne l'affiche qu'en anglais
  return (lang === 'en' && error.message) || t('errGeneric');
}

// synchronise, en attendant aussi celle qui serait déjà en cours (10 s au plus, si le réseau ne répond pas)
async function syncFully() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await Promise.race([wait(10000), (async () => { await sync(); while (syncing) await wait(50); })()]);
}

async function signOut() {
  acct.busy = true; acct.error = ''; renderAccount();
  // tout doit être dans le compte avant de vider cet appareil : sinon, on reste connecté
  await syncFully();
  const unsaved = loadDeletes().length || workouts.some((w) => w.dirty || !w.synced)
    || loadHistoryDeletes().length || mySessions().some((s) => !s.synced);
  // seulement cet appareil : par défaut, Supabase fermerait aussi la session de tous les autres appareils
  const { error } = unsaved ? {} : await sb.auth.signOut({ scope: 'local' });
  if (unsaved || error) {
    const msg = unsaved ? t('errUnsaved') : authErrorMessage(error);
    if (acct) { acct.busy = false; acct.error = msg; renderAccount(); } else showToast(msg, { duration: 5000 });
    return;
  }
  // les entraînements restent dans le compte : on les retire de cet appareil
  clearDevice();
  showToast(t('signedOut'));
}

// Après une déconnexion ou la suppression du compte : plus rien du compte ne reste sur l'appareil
function clearDevice() {
  localStorage.removeItem(KEY_LANG_PENDING);
  workouts = [];
  saveWorkouts();
  localStorage.removeItem(KEY_PROGRESS);
  // ses séances aussi ; une qui n'aurait pas pu être envoyée reste gardée, cachée jusqu'à sa reconnexion
  saveHistory(loadHistory().filter((s) => !s.synced || s.user !== owner()));
  saveHistoryDeletes([]);
  localStorage.removeItem(KEY_OWNER);
  saveDeletes([]);
  closeAccount();
  steps = { past: [], next: [] };
  emptied.clear();
  route();
}

/* Suppression du compte : la fonction delete_account (côté Supabase) supprime le compte de
   l'utilisateur connecté, et seulement le sien ; ses entraînements suivent (ON DELETE CASCADE).
   Les autres appareils les voient disparaître à leur prochaine synchronisation. */
async function deleteAccount() {
  acct.busy = true; acct.error = ''; renderAccount();
  const { error } = navigator.onLine ? await sb.rpc('delete_account') : { error: {} };
  if (error) {
    const msg = authErrorMessage(error);
    if (acct) { acct.busy = false; acct.error = msg; renderAccount(); } else showToast(msg, { duration: 5000 });
    return;
  }
  saveHistory(loadHistory().filter((s) => s.user !== owner()));
  await sb.auth.signOut({ scope: 'local' }); // le compte n'existe plus : on oublie sa session ici
  clearDevice();
  showToast(t('accountDeleted'));
}

// Déconnecté sans l'avoir demandé ici (session fermée depuis un autre appareil, ou expirée) :
// les entraînements venus du compte sont restés sur l'appareil, mais ne se synchronisent plus.
// (« Se déconnecter » sur cet appareil les retire, donc ce cas ne se confond pas avec une vraie déconnexion.)
const sessionLost = () => !!sb && !user && (workouts.some((w) => w.synced) || loadDeletes().length > 0);

function refreshAccountUI() {
  const btn = document.querySelector('.acct-btn');
  btn?.classList.toggle('on', !!user);
  btn?.classList.toggle('lost', sessionLost());
  if (acct && !acct.busy) renderAccount();
}

window.addEventListener('online', () => scheduleSync(0));
// sur ordinateur, revenir sur la fenêtre (sans qu'elle ait été cachée) resynchronise aussi
window.addEventListener('focus', () => scheduleSync(0));

// Page du menu où l'on choisit une valeur : une ligne par choix, une coche sur l'actuel
function choicesHTML(title, attr, choices, current) {
  return `<div class="menu-list" role="group" aria-label="${t(title)}">${choices.map(([id, name]) =>
    `<button class="menu-row" ${attr}="${id}" ${attr === 'data-lang' ? `lang="${id}"` : ''} aria-pressed="${id === current}"><span>${name}</span>${id === current ? ICON.check : ''}</button>`).join('')}</div>`;
}

/* ---------- Thème ----------
   Propre à cet appareil (non synchronisé). theme, KEY_THEME et applyTheme sont dans index.html,
   qui applique le thème avant le premier affichage. */
const THEMES = { light: 'themeLight', dark: 'themeDark', system: 'themeSystem' };
const themeName = () => t(THEMES[theme] || THEMES.system);
function chooseTheme(id) {
  theme = id;
  try { localStorage.setItem(KEY_THEME, id); } catch { /* stockage indisponible : valable jusqu'à la fermeture */ }
  applyTheme();
}

/* ---------- Langue ----------
   Gardée dans localStorage (affichage immédiat, hors ligne) et, si l'utilisateur est connecté,
   dans les métadonnées de son compte Supabase (user_metadata.lang) pour la retrouver sur tous ses appareils. */
const langListHTML = () => choicesHTML('language', 'data-lang', Object.entries(LANGS), lang);

// Choix fait par l'utilisateur sur cet appareil
function chooseLang(l) {
  if (l === lang || !applyLang(l)) return;
  if (user) {
    localStorage.setItem(KEY_LANG_PENDING, '1');
    syncLang();
  }
  rerenderForLang();
}

// Langue reçue du compte (choisie sur un autre appareil)
function setLangFromAccount(l) {
  if (l === lang || !applyLang(l)) return;
  rerenderForLang();
}

function rerenderForLang() {
  // le chrono garde sa langue jusqu'au prochain affichage, et l'éditeur attend la fin d'une saisie, pour ne pas interrompre l'utilisateur
  if (!P && onHome()) renderHome();
  else if (!P && location.hash === '#/sessions') renderSessions();
  else { editorStale = true; redrawEditor(); }
  if (acct) renderAccount();
}

let langSyncing = false;
async function syncLang() {
  if (!sb || !user || !navigator.onLine || langSyncing) return;
  langSyncing = true;
  try {
    if (localStorage.getItem(KEY_LANG_PENDING)) {
      // changée ici (éventuellement hors ligne) : ce choix est le plus récent, on l'envoie
      await pushLang();
    } else {
      // sinon on relit le compte : la langue a pu être changée sur un autre appareil
      const { data, error } = await sb.auth.getUser();
      if (error) throw error;
      const meta = data.user?.user_metadata || {};
      const remote = meta.lang;
      if (localStorage.getItem(KEY_LANG_PENDING)) await pushLang(); // choisie pendant la lecture
      else if (isLang(remote)) setLangFromAccount(remote);
      else await pushLang(); // compte sans langue : on y enregistre celle de cet appareil
    }
  } catch (e) {
    console.warn('Language sync failed', e);
  } finally {
    langSyncing = false;
  }
}

async function pushLang() {
  const sent = lang;
  const { error } = await sb.auth.updateUser({ data: { lang: sent } });
  if (error) throw error;
  if (lang === sent) localStorage.removeItem(KEY_LANG_PENDING);
  else await pushLang(); // la langue a encore changé pendant l'envoi
}

/* =========================================================
   Ce qui est ouvert par-dessus la page : chrono, aperçu, menu et ses pages, panneau de reprise
   Le retour du téléphone le ferme, une couche à la fois, avant de changer de page : chaque couche ouverte ajoute
   une entrée à l'historique du navigateur (state.over = son rang), retirée quand on la ferme autrement.
   ========================================================= */
const acctStep = () => acct.page === 'account' && !user && ['forgot', 'reset', 'verify'].includes(acct.mode);
function layers() {
  if (P) return sheetOpen() ? 2 : 1;
  if (acct) return 1 + (acct.page !== 'menu') + (acctStep() || !!acct.confirmDelete);
  return resumeSheet || (selecting && !selecting.quick) || (pop && !pop.held) ? 1 : 0; // le doigt encore posé tient peut-être la carte pour la déplacer
}
let layerTimer = 0, unwinding = 0; // unwinding : l'app retire elle-même des entrées, ce n'est pas un retour de l'utilisateur
function syncLayers() {
  app.inert = layers() > 0 && !selecting && !pop?.moving; // la page derrière ne répond plus, au clavier non plus
  clearTimeout(layerTimer);
  // un instant plus tard : fermer puis rouvrir, ou fermer puis changer de page, ne compte que pour le résultat
  layerTimer = setTimeout(() => {
    if (unwinding) return;
    const want = layers();
    let n = history.state?.over || 0;
    keepScroll();
    while (n < want) history.pushState({ over: ++n }, '');
    if (n > want) {
      unwinding = setTimeout(() => { unwinding = 0; }, 500); // au cas où le navigateur ne répondrait pas
      history.go(want - n);
    }
  }, 0);
}
function closeTopLayer() {
  if (pop) closePop();
  else if (sheetOpen()) closeOverview();
  else if (P) closePlayer();
  else if (acct?.confirmDelete) { acct.confirmDelete = false; acct.error = ''; renderAccount(); }
  else if (acct && acct.page !== 'menu') goBack();
  else if (acct) closeAccount();
  else if (resumeSheet) closeResumeSheet();
  else endSelect();
}
window.addEventListener('popstate', () => {
  if (unwinding) { clearTimeout(unwinding); unwinding = 0; }
  else for (let k = layers() - (history.state?.over || 0); k > 0 && layers(); k--) closeTopLayer();
  syncLayers();
});

/* =========================================================
   Démarrage
   ========================================================= */
route();
syncLayers(); // page rechargée pendant une séance : son entrée est retirée
initAuth();

// diagnostic provisoire des appuis perdus : intervals-app.com/?touches
if (new URLSearchParams(location.search).has('touches')) document.body.append(Object.assign(document.createElement('script'), { src: 'touches.js' }));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Quand une nouvelle version est publiée, le nouveau service worker prend la main :
  // on recharge alors la page une fois pour afficher la nouvelle version (jamais pendant une séance).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading || P) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => reg.update())
    .catch(() => {});
}
