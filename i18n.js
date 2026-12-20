'use strict';

/* =========================================================
   Traductions
   Chaque texte de l'interface a une clé. {nom} est remplacé par la valeur passée à t().
   Une valeur objet { one, other } donne les formes du pluriel (choisies avec Intl.PluralRules).
   Les textes qui contiennent du HTML (<b>, <br>) sont insérés avec innerHTML :
   les valeurs passées pour ces textes doivent donc être échappées par l'appelant.
   ========================================================= */
const LANGS = { en: 'English', fr: 'Français', de: 'Deutsch' };
const KEY_LANG = 'chrono.lang.v1';

const STRINGS = {
  en: {
    workouts: 'Workouts',
    untitled: 'Untitled',
    exercises: { one: '{n} exercise', other: '{n} exercises' },
    start: 'Start',
    account: 'Account',
    noWorkouts: 'No workouts yet.<br>Create one to get started.',
    createWorkout: 'Create a workout',
    newWorkout: 'New workout',
    editWorkout: 'Edit workout',
    back: 'Back',
    workoutName: 'Workout name',
    work: 'Work',
    rest: 'Rest',
    exercisesTitle: 'Exercises',
    addExercise: 'Add an exercise…',
    add: 'Add',
    deleteWorkout: 'Delete workout',
    confirmDelete: 'Delete “{name}”?',
    decrease: 'Decrease',
    increase: 'Increase',
    addSomeExercises: 'Add some exercises',
    workoutN: 'Workout {n}',
    reorder: 'Reorder',
    delete: 'Delete',
    exerciseDeleted: '“{name}” deleted',
    undo: 'Undo',
    stop: 'Stop',
    previous: 'Previous',
    pause: 'Pause',
    resume: 'Resume',
    next: 'Next',
    paused: 'PAUSED',
    wellDone: 'Well done!',
    restart: 'Restart',
    done: 'Done',
    getReady: 'Get ready',
    firstUp: 'First up: <b>{name}</b>',
    nextUp: 'Next: {name}',
    lastExercise: 'Last exercise 💪',
    workout: 'Workout',
    syncing: 'Syncing…',
    syncError: 'Couldn’t sync, will retry',
    syncOk: 'All workouts saved to your account',
    offlineAccount: 'You’re offline. Connect to the internet to sign in.',
    yourAccount: 'Your account',
    signedInAs: 'Signed in as <b>{email}</b>',
    signOut: 'Sign out',
    createAccountTitle: 'Create an account',
    signIn: 'Sign in',
    accountPitch: 'Save your workouts and find them on all your devices.',
    email: 'Email',
    password: 'Password',
    passwordMin: 'Password (6 characters min.)',
    pleaseWait: 'Please wait…',
    createAccount: 'Create account',
    haveAccount: 'Already have an account? <b>Sign in</b>',
    noAccount: 'No account yet? <b>Create one</b>',
    invalidEmail: 'Enter a valid email address.',
    shortPassword: 'Your password needs at least 6 characters.',
    signedIn: 'Signed in. Your workouts are synced.',
    errWrongLogin: 'Wrong email or password.',
    errAccountExists: 'An account already exists with this email. Sign in instead.',
    errRateLimit: 'Too many attempts. Please wait a moment and try again.',
    errOffline: 'You’re offline. Connect to the internet and try again.',
    errGeneric: 'Something went wrong. Please try again.',
    close: 'Close',
    language: 'Language',
  },

  fr: {
    workouts: 'Entraînements',
    untitled: 'Sans titre',
    exercises: { one: '{n} exercice', other: '{n} exercices' },
    start: 'Démarrer',
    account: 'Compte',
    noWorkouts: 'Aucun entraînement pour l’instant.<br>Crée le premier pour commencer.',
    createWorkout: 'Créer un entraînement',
    newWorkout: 'Nouvel entraînement',
    editWorkout: 'Modifier l’entraînement',
    back: 'Retour',
    workoutName: 'Nom de l’entraînement',
    work: 'Effort',
    rest: 'Repos',
    exercisesTitle: 'Exercices',
    addExercise: 'Ajouter un exercice…',
    add: 'Ajouter',
    deleteWorkout: 'Supprimer l’entraînement',
    confirmDelete: 'Supprimer «\u00a0{name}\u00a0»\u00a0?',
    decrease: 'Diminuer',
    increase: 'Augmenter',
    addSomeExercises: 'Ajoute des exercices',
    workoutN: 'Entraînement {n}',
    reorder: 'Déplacer',
    delete: 'Supprimer',
    exerciseDeleted: '«\u00a0{name}\u00a0» supprimé',
    undo: 'Annuler',
    stop: 'Arrêter',
    previous: 'Précédent',
    pause: 'Pause',
    resume: 'Reprendre',
    next: 'Suivant',
    paused: 'EN PAUSE',
    wellDone: 'Bravo\u00a0!',
    restart: 'Recommencer',
    done: 'Terminer',
    getReady: 'Prépare-toi',
    firstUp: 'Pour commencer\u00a0: <b>{name}</b>',
    nextUp: 'Ensuite\u00a0: {name}',
    lastExercise: 'Dernier exercice 💪',
    workout: 'Entraînement',
    syncing: 'Synchronisation…',
    syncError: 'Synchronisation impossible, nouvel essai bientôt',
    syncOk: 'Tous tes entraînements sont enregistrés dans ton compte',
    offlineAccount: 'Tu es hors ligne. Connecte-toi à Internet pour accéder à ton compte.',
    yourAccount: 'Ton compte',
    signedInAs: 'Connecté avec <b>{email}</b>',
    signOut: 'Se déconnecter',
    createAccountTitle: 'Créer un compte',
    signIn: 'Se connecter',
    accountPitch: 'Enregistre tes entraînements et retrouve-les sur tous tes appareils.',
    email: 'E-mail',
    password: 'Mot de passe',
    passwordMin: 'Mot de passe (6 caractères min.)',
    pleaseWait: 'Un instant…',
    createAccount: 'Créer le compte',
    haveAccount: 'Déjà un compte\u00a0? <b>Se connecter</b>',
    noAccount: 'Pas encore de compte\u00a0? <b>En créer un</b>',
    invalidEmail: 'Saisis une adresse e-mail valide.',
    shortPassword: 'Ton mot de passe doit contenir au moins 6 caractères.',
    signedIn: 'Connecté. Tes entraînements sont synchronisés.',
    errWrongLogin: 'E-mail ou mot de passe incorrect.',
    errAccountExists: 'Un compte existe déjà avec cet e-mail. Connecte-toi plutôt.',
    errRateLimit: 'Trop de tentatives. Attends un moment et réessaie.',
    errOffline: 'Tu es hors ligne. Connecte-toi à Internet et réessaie.',
    errGeneric: 'Une erreur est survenue. Réessaie.',
    close: 'Fermer',
    language: 'Langue',
  },

  de: {
    workouts: 'Trainings',
    untitled: 'Ohne Titel',
    exercises: { one: '{n} Übung', other: '{n} Übungen' },
    start: 'Starten',
    account: 'Konto',
    noWorkouts: 'Noch keine Trainings.<br>Erstelle eins, um loszulegen.',
    createWorkout: 'Training erstellen',
    newWorkout: 'Neues Training',
    editWorkout: 'Training bearbeiten',
    back: 'Zurück',
    workoutName: 'Name des Trainings',
    work: 'Belastung',
    rest: 'Pause',
    exercisesTitle: 'Übungen',
    addExercise: 'Übung hinzufügen…',
    add: 'Hinzufügen',
    deleteWorkout: 'Training löschen',
    confirmDelete: '„{name}“ löschen?',
    decrease: 'Verringern',
    increase: 'Erhöhen',
    addSomeExercises: 'Füge Übungen hinzu',
    workoutN: 'Training {n}',
    reorder: 'Verschieben',
    delete: 'Löschen',
    exerciseDeleted: '„{name}“ gelöscht',
    undo: 'Rückgängig',
    stop: 'Beenden',
    previous: 'Zurück',
    pause: 'Pause',
    resume: 'Fortsetzen',
    next: 'Weiter',
    paused: 'PAUSIERT',
    wellDone: 'Gut gemacht!',
    restart: 'Neu starten',
    done: 'Fertig',
    getReady: 'Mach dich bereit',
    firstUp: 'Zuerst: <b>{name}</b>',
    nextUp: 'Als Nächstes: {name}',
    lastExercise: 'Letzte Übung 💪',
    workout: 'Training',
    syncing: 'Wird synchronisiert…',
    syncError: 'Synchronisierung fehlgeschlagen, neuer Versuch folgt',
    syncOk: 'Alle Trainings sind in deinem Konto gespeichert',
    offlineAccount: 'Du bist offline. Verbinde dich mit dem Internet, um dich anzumelden.',
    yourAccount: 'Dein Konto',
    signedInAs: 'Angemeldet als <b>{email}</b>',
    signOut: 'Abmelden',
    createAccountTitle: 'Konto erstellen',
    signIn: 'Anmelden',
    accountPitch: 'Speichere deine Trainings und nutze sie auf all deinen Geräten.',
    email: 'E-Mail',
    password: 'Passwort',
    passwordMin: 'Passwort (mind. 6 Zeichen)',
    pleaseWait: 'Bitte warten…',
    createAccount: 'Konto erstellen',
    haveAccount: 'Schon ein Konto? <b>Anmelden</b>',
    noAccount: 'Noch kein Konto? <b>Jetzt erstellen</b>',
    invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
    shortPassword: 'Dein Passwort muss mindestens 6 Zeichen haben.',
    signedIn: 'Angemeldet. Deine Trainings sind synchronisiert.',
    errWrongLogin: 'E-Mail oder Passwort falsch.',
    errAccountExists: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich stattdessen an.',
    errRateLimit: 'Zu viele Versuche. Warte kurz und versuch es noch einmal.',
    errOffline: 'Du bist offline. Verbinde dich mit dem Internet und versuch es noch einmal.',
    errGeneric: 'Etwas ist schiefgelaufen. Bitte versuch es noch einmal.',
    close: 'Schließen',
    language: 'Sprache',
  },
};

const isLang = (l) => Object.prototype.hasOwnProperty.call(LANGS, l);

// Langue au démarrage : celle choisie sur cet appareil, sinon celle du téléphone si elle est proposée, sinon l'anglais.
function detectLang() {
  const saved = localStorage.getItem(KEY_LANG);
  if (isLang(saved)) return saved;
  for (const l of navigator.languages || [navigator.language]) {
    const base = String(l || '').slice(0, 2).toLowerCase();
    if (isLang(base)) return base;
  }
  return 'en';
}

let lang = detectLang();
let pluralRules = new Intl.PluralRules(lang);
document.documentElement.lang = lang;

function t(key, params = {}) {
  let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (typeof s === 'object') s = s[pluralRules.select(params.n)] ?? s.other;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m));
}

// Change la langue sur cet appareil (l'enregistrement dans le compte est géré par app.js).
function applyLang(l) {
  if (!isLang(l)) return false;
  lang = l;
  pluralRules = new Intl.PluralRules(l);
  document.documentElement.lang = l;
  localStorage.setItem(KEY_LANG, l);
  return true;
}
