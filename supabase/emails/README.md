# E-mails du compte

Ces modèles ne sont pas envoyés par le site : ils sont à coller dans Supabase, **Authentication → Emails → Templates**.

| Modèle dans Supabase | Fichier |
| --- | --- |
| Confirm signup | `confirm-signup.html` |
| Reset password | `reset-password.html` |

Objet, le même pour les deux :

```
{{ $l := printf "%v" .Data.lang }}{{ if eq $l "fr" }}Ton code : {{ .Token }}{{ else if eq $l "de" }}Dein Code: {{ .Token }}{{ else if eq $l "es" }}Tu código: {{ .Token }}{{ else }}Your code: {{ .Token }}{{ end }}
```

La langue est celle choisie dans l'app (`user_metadata.lang`) ; l'anglais sert pour toutes les autres. `printf` évite une erreur quand un compte n'a pas de langue enregistrée.

Le nom de l'app n'est ni dans l'objet ni dans le texte : l'expéditeur s'appelle déjà « Intervals ». Pas d'image non plus : avec le logo, Apple Mail gardait un fond blanc en mode sombre.
