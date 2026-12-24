# Consignes du projet

## Clavier et gestes, à chaque changement

Pour chaque chose ajoutée, modifiée ou retirée, penser tout de suite aux raccourcis clavier et aux mouvements naturels du doigt : l'interface doit être agréable et intuitive sur tout appareil (téléphone, tablette, ordinateur).

- **Clavier :** tout est accessible au clavier et le focus reste au bon endroit. Échap ferme ce qui est ouvert, sinon revient en arrière. Un raccourci ne gêne jamais une saisie.
- **Doigt :** ce que l'on tire suit le doigt, avec tout ce qui en fait partie. S'il n'y a rien de ce côté, cela résiste et revient. Un geste ne gêne ni le défilement, ni les autres gestes, ni ceux du téléphone (bords de l'écran, retour).
- **Toujours un autre moyen :** un geste ou un raccourci double un bouton visible ou une action simple, il ne la remplace pas.
- **En retirant quelque chose :** retirer aussi ses raccourcis, ses gestes et leurs tests.
- **Cohérence :** la même touche ou le même geste fait la même chose partout. Ne pas en ajouter un sans utilité réelle.
- **Tests :** couvrir la souris, le tactile et le clavier dans `tests/tests.js`.

### Ce qui existe déjà

| Où | Clavier | Doigt | Trackpad |
| --- | --- | --- | --- |
| Partout | Ctrl (ou Cmd) + Z : annuler, avec Maj (ou Ctrl + Y) : rétablir ; Échap : fermer, sinon accueil ; Entrée ou Espace : ouvrir une carte ; Entrée : premier bouton du panneau (sauf pour supprimer le compte) | retour du téléphone : fermer ce qui est ouvert ; tirer un panneau vers le bas : le fermer | |
| Menu ⋯ ou d'une carte | ↑ ↓ : choisir ; Entrée : valider ; Échap : fermer | toucher ailleurs : fermer | |
| Accueil, éditeur | touche Menu (ou clic droit) sur une carte : son menu | balayer une carte vers la gauche : copier, supprimer ; appui long : son menu, ou la déplacer si le doigt bouge | |
| Modifier les entraînements, les exercices | ↑ ↓ sur la poignée : déplacer ; Entrée ou Espace : cocher ; Maj + clic, Entrée ou Espace : cocher jusqu'ici ; Ctrl (ou Cmd) + A : tout cocher ; Échap : tout décocher, sinon fermer | tirer la poignée ≡ : déplacer ; toucher une carte : cocher ; glisser sur les ronds : cocher à la suite ; toucher le vide : fermer | |
| Historique | ← → : période d'avant, d'après | balayer la période : période d'avant, d'après ; balayer une séance vers la gauche : supprimer ; appui long (ou clic droit) : son menu | deux doigts à gauche ou à droite sur la période : période d'avant, d'après |
| Chrono | Espace : pause ; ← → : étape d'avant, d'après ; Échap : fermer | glisser vers le haut : aperçu de la séance | |

Tenir ce tableau à jour.

## Écriture des textes

Chaque texte existe dans toutes les langues de `i18n.js` (anglais, français, allemand, espagnol). Les e-mails du compte aussi : modèles dans `supabase/emails`, à coller dans Supabase. Mêmes règles partout :

- Une position sur un total s'écrit avec les chiffres collés à la barre : « Tour 2/3 · Exercice 4/7 ».
- Le point qui sépare deux informations (« · ») et le signe « × » (« 6 exercices × 3 ») gardent leurs espaces.
