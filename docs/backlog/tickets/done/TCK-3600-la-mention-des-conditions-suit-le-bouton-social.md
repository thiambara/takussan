---
id: TCK-3600
title: "La mention des conditions se lit dans chaque état de la porte où le bouton Google ou Facebook paraît"
status: done
phase: P2
family: parity
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [auth, oauth, legal, pistes]
---

## Objectif utilisateur

Un visiteur qui entre par Google ou Facebook ouvre peut-être un compte : il lit avant le clic ce qu'il accepte, quel que soit l'onglet.

## Contexte

Réf : **P296.09** du fichier de pistes. Numéro fermé, le bouton social est sous le formulaire e-mail. L'onglet « J'ai un compte », ouvert par défaut, ne montrait ni mention ni lien vers les conditions, alors que ce bouton crée un compte.

## Décision du porteur

> la mention « En continuant, vous acceptez… » paraît sous le bouton social dans chaque état de la porte où il s'affiche ; aucune preuve n'est écrite sans case cochée (ADR-0044 inchangé), et le compte né par téléphone suit la même règle ; test : mention présente sur chaque onglet et chaque écran qui montre le bouton

## Contrat de données

Rien de neuf : la clé `auth.phoneLogin.termsNotice` existe dans les trois langues.

## Contraintes strictes (métier)

- Aucune preuve n'est écrite sans case cochée (ADR-0044 inchangé), pour Google comme pour le téléphone.
- La mention ne paraît qu'une fois par écran, et pas du tout quand aucun fournisseur n'est proposé sur la voie e-mail.

## Delta à produire

- [x] `MentionDesConditions`, tirée de `ConnexionParTelephone`, qui l'emploie.
- [x] `AutresVoies` : `conditions` pose la mention sous le fournisseur ; `VoieEmail` la demande.

## Critères d'acceptation

- [x] AC1 — Numéro fermé : mention et ses deux liens sous le bouton, sur les deux onglets.
- [x] AC2 — Numéro ouvert : mention présente une fois sur l'écran du numéro.
- [x] AC3 — Sans fournisseur : aucune mention sur la voie e-mail.
- [x] AC4 — Compte né de Google, compte né par téléphone : aucune ligne dans `consent_proofs`.

## Hors périmètre

- La feuille de `/publish` : elle montre déjà la mention sur l'écran du numéro, le seul où son bouton paraît.

## Notes d'implémentation

- Sur l'écran du numéro, au bureau, la mention reste au-dessus du bouton social (ordre de la maquette) : même écran, place inchangée.
- Le test d'API est une garde : il était vert avant, puisque la règle ne change pas.
- Ablation : retirer `conditions` de `VoieEmail` rend le cas des deux onglets rouge.
