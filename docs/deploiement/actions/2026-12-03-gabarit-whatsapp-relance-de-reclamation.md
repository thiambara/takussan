---
titre: "Faire approuver par Meta le gabarit WhatsApp de la relance de réclamation du Radar"
type: externe
tickets: [TCK-3063]
cles: []
creee: 2026-12-03
preview: a-faire
production: a-faire
---

## Quoi faire

« Relancer la réclamation » ([ADR-0143](../../adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md))
part par « Ouvrir WhatsApp » puis « J'ai envoyé » sans rien poser. Par l'API du numéro du Radar, il exige un gabarit
**approuvé par Meta** : tant que `config/radar_whatsapp.php` → `templates['reclamation.v1']` est vide, l'API le refuse
(`radar.whatsapp.template_missing`) et la console ne propose pas ce canal (`api_channel_available: false`).

1. Imprimer le corps à soumettre, pour chaque langue :
   `php artisan radar:whatsapp-template fr --clauses=reclamation.v1` (puis `en`). Deux variables : `{{1}}` le lien,
   `{{2}}` l'échéance.
2. Le soumettre tel quel sur le compte WhatsApp Business **du Radar** (jamais celui des notifications, ADR-0077 § 5),
   catégorie « Utility », sous un nom comme `takussan_radar_reclamation_v1`, en `fr` et `en`.
3. Une fois approuvé : une PR qui pose ce nom dans `templates['reclamation.v1']`.

Si le porteur garde le seul canal manuel : `sans-objet` sur les deux environnements, avec ce motif.

## Comment vérifier

Sur un annonceur de la file « Accord reçu », pris en charge, `GET /api/admin/radar/advertisers/{id}/claim-reminder`
rend `api_channel_available: true`, et un envoi par l'API arrive sur le téléphone de test avec le lien du message
d'accord et son échéance.

## Historique
