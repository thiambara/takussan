---
id: TCK-3940
title: "Devenir hôte : un code ne vaut que pour le numéro qui l'a reçu"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3938]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, onboarding, phone, otp, pistes]
---

## Objectif utilisateur

Une personne qui corrige son numéro après l'envoi du code peut toujours finir « Devenir hôte ».

## Contexte

Réf : **P340.03** du fichier de pistes. Le champ du code restait après un changement de numéro : le code du premier numéro « vérifiait » le second à l'écran, puis l'API refusait la création (422 sur `phone_otp.phone`, TCK-1345), avec le champ et l'envoi désactivés.

## Contraintes strictes

- L'API ne change pas et reste seule juge.
- Aucun texte neuf.

## Delta à produire

- Le champ du code n'est montré que pour le numéro qui l'a reçu ; changer le numéro vide le code saisi.
- Un refus sur `phone_otp.phone` relit le compte ; le récapitulatif reprend son numéro et son état (vérifié ou non).

## Tests

`HostIndividualWizard.test.tsx`, bloc « P340.03 » : changement après l'envoi, changement pendant l'envoi, refus avec un compte vérifié et non vérifié.

## Hors périmètre

`WizardReprenable` efface le brouillon du serveur après `onComplete`, même quand la création est refusée : défaut antérieur, commun aux quatre assistants, signalé dans la PR.

## Notes d'implémentation

Rouvrir l'étape ne suffisait pas : si le numéro du compte est vérifié, demander un code pour un autre rend 403 `phone.change_requires_proof`. D'où la reprise du numéro du compte. Ablation : 4 cas rouges.
