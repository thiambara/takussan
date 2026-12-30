---
id: TCK-3326
title: "Le second numéro ne paraît sur les annonces que si la personne le choisit"
status: done
phase: P1
family: applicatif
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [back, front, i18n, contact, rgpd, pistes]
---

## Objectif utilisateur

Une personne sait ce que publie la vérification de chacun de ses numéros, et choisit si le second paraît sur ses annonces.

## Contexte

Réf : **P278.05** du fichier de pistes. Critère accordé : V3 (et V7 pour le choix neuf).

## Décision du porteur

> l'aide de chaque numéro du profil dit ce que sa vérification publie ; le second numéro gagne un choix « Afficher sur mes annonces » (`en` : « Show on my listings », texte français en `wo`), éteint pour un numéro neuf, et allumé par la migration pour les seconds numéros déjà vérifiés ; `numeroSecondairePublic()` le lit ; tests : second numéro vérifié → absent de `…/contact` tant que le choix est éteint, présent une fois allumé, numéro déjà affiché avant la migration → toujours servi

## Contrat de données

- `users.secondary_phone_on_listings`, booléen, faux par défaut (migration neuve).
- `PUT /api/auth/profile` l'accepte ; `UserResource` le rend au titulaire seul.

## Contraintes strictes (métier)

- `User::numeroSecondairePublic()` reste le seul point de la règle : vérifié **et** choisi.
- Le choix suit le numéro : un autre second numéro repart éteint.

## Delta à produire

- [x] Migration, avec reprise des seconds numéros déjà vérifiés et son `down()`.
- [x] La règle, l'écriture par le profil, la remise à faux (retrait, remplacement, passage en principal, effacement du compte).
- [x] Profil : la case, et l'aide des deux numéros, en `fr` et en `en` ; `wo` porte le texte français (wolof en pause).
- [x] Avant de publier, la liste « Vos numéros vérifiés » suit la même règle.

## Critères d'acceptation

- [x] AC1 — Second numéro vérifié, choix éteint → absent de `…/contact`, `has_phone` et `has_whatsapp` faux.
- [x] AC2 — Choix allumé → servi ; éteint de nouveau → absent.
- [x] AC3 — Second numéro vérifié avant la migration → toujours servi.
- [x] AC4 — Les deux aides disent ce que la vérification publie.

## Hors périmètre

- `docs/models-spec.md` et `docs/features.md` : à compléter par `/sync-specs`.

## Notes d'implémentation

- La règle étant unique, le contact d'une visite confirmée (`PropertyVisitResource`) la suit : l'agent au principal non
  vérifié n'y est joint par son second numéro que s'il a choisi de l'afficher.
- L'aide ajoutée est une clé à part (`phonePublie`, `secondary.publie`) : la phrase wolof existante n'est pas réécrite.
- Ablations, chacune remise : la règle ne lit plus le choix → 1 rouge ; la migration n'allume rien → 1 ; le choix passe
  à un autre numéro → 1.
