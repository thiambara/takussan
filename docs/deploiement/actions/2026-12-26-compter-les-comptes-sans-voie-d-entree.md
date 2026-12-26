---
titre: "Compter les comptes nés sans voie d'entrée"
type: verification
tickets: [TCK-3859]
cles: []
creee: 2026-12-26
preview: a-faire
production: a-faire
---

## Quoi faire

Avant TCK-3859, une invitation par SMS vers un indicatif que les codes ne servent pas pouvait créer un compte sans
adresse e-mail : son titulaire ne pouvait plus se connecter. Rien ne corrige ces comptes d'office. Les compter, dans le
conteneur de l'API de l'environnement :

```bash
php artisan account:count-without-login
```

La commande lit la base, n'écrit rien et n'affiche que des comptes : `sans_voie` (tous) et `dont_invitation_acceptee`.

## Comment vérifier

- Les deux nombres sont écrits ci-dessous avec leur date, et la suite décidée s'ils ne sont pas nuls.

## Historique
