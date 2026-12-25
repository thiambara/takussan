---
id: TCK-3592
title: "Un identifiant Google ou Facebook ne désigne qu'un compte, et « Précédent » rend le bouton"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [back, front, auth, oauth, migration, pistes]
---

## Objectif utilisateur

Une personne qui revient deux fois de Google n'a qu'un compte, et peut réessayer après « Précédent ».

## Contexte

Réf : **P296.10** du fichier de pistes. `google_id` et `facebook_id` n'avaient aucun index : deux retours croisés créaient deux comptes, ou rendaient 500.

## Décision du porteur

> un index unique partiel sur `google_id` et un sur `facebook_id` (`WHERE … IS NOT NULL`), après le relevé des doublons en préproduction ; la migration s'arrête en le disant si elle en trouve, sans rien effacer ; deux retours simultanés → un seul compte ; `pageshow` rend le bouton dans `AutresVoies` ; tests : doublon refusé, course, `pageshow` ; spec : action de déploiement, écrite ou amendée par la session

## Contrat de données

Aucun champ de plus. Deux index : `users_google_id_unique` et `users_facebook_id_unique`, partiels (`WHERE … IS NOT NULL`).

## Contraintes strictes (métier)

- La migration s'arrête sur un doublon, le dit (colonne et compte, jamais l'identifiant), et n'efface rien.
- Le relevé en préproduction se fait avant le déploiement : action `2026-12-25-doublons-google-et-facebook`.

## Delta à produire

- [x] La migration, avec son `down()`.
- [x] `OAuthProvisioningService` : création en transaction ; le perdant de la course entre dans le compte du gagnant.
- [x] `AutresVoies` : `pageshow` rend le bouton, comme `ContinuerAvecGoogle`.
- [x] Une réponse du fournisseur sans identifiant rend 502.

## Critères d'acceptation

- [x] AC1 — Un doublon est refusé par la base, pour chaque colonne ; plusieurs comptes sans identifiant restent permis.
- [x] AC2 — Deux retours croisés, avec ou sans adresse → un seul compte, sans erreur 500.
- [x] AC3 — La migration s'arrête sur un doublon, rien n'est effacé ; elle va et revient.
- [x] AC4 — `pageshow` avec `persisted` rend le bouton ; sans, il reste en attente.

## Hors périmètre

- Le relevé des doublons en préproduction : une personne le fait (action de déploiement).

## Notes d'implémentation

- La course est jouée dans un seul processus : la violation vient du vrai index, mais l'annulation du premier emporte aussi le second, que le test remet. Deux requêtes réelles n'ont pas été jouées.
- Deux fenêtres distinctes, deux ablations : sans le `catch` → 3 rouges ; sans la relecture de l'identifiant sur l'adresse trouvée → 1 rouge.
- Vu en chemin : `where('google_id', null)` cherche `IS NULL`, donc un profil sans identifiant aurait ouvert le premier compte sans Google. Jamais observé chez un fournisseur ; refusé en 502.
