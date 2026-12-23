# E-mails du compte

Ces modèles ne sont pas envoyés par le site : ils sont à coller dans Supabase, **Authentication → Emails → Templates**.

| Modèle dans Supabase | Fichier |
| --- | --- |
| Confirm signup | `confirm-signup.html` |
| Reset password | `reset-password.html` |

Objet, le même pour les deux :

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "fr" }}Ton code Intervals : {{ .Token }}{{ else if eq $l "de" }}Dein Intervals-Code: {{ .Token }}{{ else if eq $l "es" }}Tu código de Intervals: {{ .Token }}{{ else }}Your Intervals code: {{ .Token }}{{ end }}
```

La langue est celle choisie dans l'app (`user_metadata.lang`) ; l'anglais sert pour toutes les autres. `printf` évite une erreur quand un compte n'a pas de langue enregistrée.

En haut, l'icône de l'app : `email-icon.png`, à la racine du site (affichée en 52 px, enregistrée en 208 px). Son fin contour blanc translucide la détache d'un fond sombre. Ne pas la renommer ni la supprimer : les e-mails déjà envoyés la chargent aussi.
