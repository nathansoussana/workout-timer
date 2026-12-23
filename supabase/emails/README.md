# E-mails du compte

Ces modèles ne sont pas envoyés par le site : ils sont à coller dans Supabase, **Authentication → Emails → Templates**.

| Modèle dans Supabase | Fichier |
| --- | --- |
| Confirm signup | `confirm-signup.html` |
| Reset password | `reset-password.html` |

Objet, le même pour les deux :

```
{{ if eq .Data.lang "fr" }}Ton code Intervals : {{ .Token }}{{ else if eq .Data.lang "de" }}Dein Intervals-Code: {{ .Token }}{{ else if eq .Data.lang "es" }}Tu código de Intervals: {{ .Token }}{{ else }}Your Intervals code: {{ .Token }}{{ end }}
```

La langue est celle choisie dans l'app (`user_metadata.lang`) ; l'anglais sert pour toutes les autres.
