# Consignes du projet

## Clavier, doigt et trackpad, à chaque changement

Pour chaque chose ajoutée, modifiée ou retirée, penser tout de suite aux raccourcis clavier et aux mouvements naturels du doigt et du trackpad, sans en abuser (seulement ce qui est naturel et pratique) : l'interface doit être agréable et intuitive sur tout appareil (téléphone, tablette, ordinateur).

- **Clavier :** tout est accessible au clavier et le focus reste au bon endroit. Échap ferme ce qui est ouvert, sinon revient en arrière. Un raccourci ne gêne jamais une saisie.
- **Doigt :** ce que l'on tire suit le doigt, avec tout ce qui en fait partie. S'il n'y a rien de ce côté, cela résiste et revient. Un geste ne gêne ni le défilement, ni les autres gestes, ni ceux du téléphone (bords de l'écran, retour).
- **Trackpad :** à deux doigts, le même mouvement qu'au doigt, aussi fluide et sans pause. L'élan qui suit le geste ne supprime jamais rien.
- **Toujours un autre moyen :** un geste ou un raccourci double un bouton visible ou une action simple, il ne la remplace pas.
- **En retirant quelque chose :** retirer aussi ses raccourcis, ses gestes et leurs tests.
- **Cohérence :** la même touche ou le même geste fait la même chose partout. Ne pas en ajouter un sans utilité réelle.
- **Tests :** couvrir la souris, le tactile, le trackpad et le clavier dans `tests/tests.js`.

### Ce qui existe déjà

| Où | Clavier | Doigt | Trackpad |
| --- | --- | --- | --- |
| Partout | Ctrl (ou Cmd) + Z : annuler, avec Maj (ou Ctrl + Y) : rétablir (comme les flèches du haut : tout ce que l'on a modifié dans l'app, une modification à la fois, sans compter les pages ouvertes sans rien y changer ; on va sur la page puis là où cela change, qui s'éclaire un instant) ; Échap : fermer, sinon enlever le cadre, sinon revenir (à l'accueil ; de l'historique, à l'entraînement d'où on l'a ouvert) ; H : ouvrir l'historique, et en revenir (sauf dans le chrono) ; Entrée ou Espace : ouvrir une carte ; Entrée : premier bouton du panneau (sauf pour supprimer le compte) | retour du téléphone : fermer ce qui est ouvert ; tirer un panneau vers le bas : le fermer | |
| Menu ⋯ ou d'une carte | ↑ ↓ : choisir ; Entrée : valider ; Échap : fermer | toucher ailleurs : fermer | |
| Accueil, éditeur | ↑ ↓ : d'une carte à l'autre, ↑ sur la première : enlever le cadre et remonter tout en haut, aussi dans l'historique (dans un entraînement, d'abord son nom, puis effort, repos, tours et pause entre les tours, et à la fin le champ d'ajout puis « Ajouter une pause », dont Entrée ramène au champ, et « Démarrer » ; sur un grand écran, en deux colonnes, « Démarrer » vient juste après les réglages, comme à l'écran) ; Alt (Option) + ↑ ↓ : déplacer cette carte ; Maj + ↑ ↓ : la sélectionner avec sa voisine, puis les suivantes ; Ctrl (ou Cmd) + A : tout sélectionner (les deux aussi sans carte encadrée, Maj + ↓ prend alors la première visible ; sans ouvrir Modifier ; copier, couper, coller, déplacer, supprimer agissent alors sur toutes ; Échap ou une flèche seule : enlever la sélection) ; + et −, ou → et ← : changer la durée ou le nombre de tours où l'on est, aussi depuis la carte d'un exercice ou d'une pause (− et + s'affichent, et se referment en la quittant) ; un chiffre ou Entrée : l'écrire (pour un exercice ou une pause, une fois − et + affichés avec Entrée) ; Ctrl (ou Cmd) + C ou X, puis V : copier ou couper cette carte, la coller juste après celle où l'on est, sinon à la fin (un exercice, aussi dans un autre entraînement) ; Suppr (ou retour arrière) : supprimer cette carte ; Tab : du champ d'ajout aux noms suggérés, puis ← → : de l'un à l'autre ; E : Modifier ; N : nouvel entraînement (accueil), le curseur déjà dans son nom ; Ctrl (ou Cmd) + Entrée : démarrer (l'entraînement ouvert, ou la carte où l'on est) ; touche Menu (ou clic droit) sur une carte : son menu | balayer une carte vers la gauche : copier, supprimer ; plus loin : supprimer aussitôt ; appui long : son menu, ou la déplacer si le doigt bouge ; glisser les noms suggérés : voir les suivants | deux doigts vers la gauche sur une carte : copier, supprimer ; plus loin : supprimer aussitôt ; à gauche ou à droite sur les noms suggérés : les faire défiler |
| Modifier les entraînements, les exercices | ↑ ↓ : d'une carte à l'autre, avec Maj : cocher en chemin (revenir décoche), sur la poignée : déplacer ; Entrée ou Espace : cocher ; Maj + clic, Entrée ou Espace : cocher jusqu'ici ; Ctrl (ou Cmd) + A : tout cocher ; Ctrl (ou Cmd) + C ou X : copier ou couper ce qui est coché ; + V : coller (aussi hors de ce mode, et dans un autre entraînement) ; Suppr (ou retour arrière) : supprimer ce qui est coché ; Alt (Option) + ↑ ↓ : déplacer cette carte, avec toutes celles cochées si elle l'est ; Échap : tout décocher, sinon fermer ; E : fermer | tirer la poignée ≡ : déplacer ; toucher une carte : cocher ; glisser sur les ronds : cocher à la suite ; toucher le vide : fermer | |
| Historique | ← → : période d'avant, d'après (sans effet sur une séance entourée) ; 1, 2, 3 : semaine, mois, année ; Maj + ← → : de l'une à l'autre (sans effet non plus sur une séance entourée) ; ↑ ↓ : d'une séance (ou d'un mois) à l'autre ; Suppr (ou retour arrière) : supprimer la séance ; Entrée : ouvrir le mois | balayer la période : période d'avant, d'après ; balayer une séance vers la gauche : supprimer (plus loin : aussitôt) ; appui long (ou clic droit) : son menu | deux doigts à gauche ou à droite sur la période : période d'avant, d'après ; vers la gauche sur une séance : supprimer (plus loin : aussitôt) |
| Chrono | Espace : pause ; ← → : étape d'avant, d'après (jamais jusqu'à la préparation) ; Ctrl (ou Cmd) + Z aussitôt après (8 s, ou toute la pause) : revenir à la seconde où l'on était, aussi depuis l'écran de fin ; L : ouvrir ou fermer l'aperçu de la séance (↑ ↓ : le faire défiler) ; F : activer ou quitter le plein écran ; Échap : fermer l'aperçu, sinon quitter le plein écran, sinon fermer ; à la fin, Entrée : terminer | glisser vers le haut : aperçu de la séance | |

Tenir ce tableau à jour.

## Écriture des textes

Chaque texte existe dans toutes les langues de `i18n.js` (anglais, français, allemand, espagnol). Les e-mails du compte aussi : modèles dans `supabase/emails`, à coller dans Supabase. Mêmes règles partout :

- Une position sur un total s'écrit avec les chiffres collés à la barre : « Tour 2/3 · Exercice 4/7 ».
- Le point qui sépare deux informations (« · ») et le signe « × » (« 6 exercices × 3 ») gardent leurs espaces.
