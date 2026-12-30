---
id: TCK-3938
title: "Devenir hôte : le compte, et non le brouillon, dit si le numéro est vérifié"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: [TCK-3940, TCK-3942]
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, onboarding, phone, otp, pistes]
---

## Objectif utilisateur

Une personne qui reprend « Devenir hôte » n'est jamais arrêtée par un brouillon qui se trompe sur son numéro.

## Contexte

Réf : **P340.02** du fichier de pistes, même défaut que P305.04 (TCK-3589), resté dans le quatrième assistant. Compte vérifié et brouillon « non vérifié » : « Suivant » fermé, « Envoyer le code » refusé. Compte non vérifié et brouillon « vérifié » : champ et envoi désactivés, création refusée.

## Contraintes strictes

- L'indicatif géolocalisé reste appliqué à un numéro saisi sans lui.
- L'API ne change pas.
- Le code vérifié ne reste pas dans le brouillon (TCK-1362).

## Delta à produire

- `HostIndividualWizard` relit le brouillon par `reprendreLeNumero`, qui reçoit l'indicatif.
- `phone.already_verified`, à l'envoi comme à la vérification, vaut une vérification faite ; la règle vit dans `lib/numero-deja-verifie.ts`, lue aussi par `EtapeDuNumero`.
- Le compte est relu après toute vérification : le brouillon ne fait plus foi au retour.

## Tests

`HostIndividualWizard.test.tsx`, bloc « P340.02 » : les deux brouillons, l'indicatif, et le refus « déjà vérifié » aux deux moments. Les trois autres assistants ont déjà les deux brouillons (TCK-3589).

## Notes d'implémentation

Ablation (vérification reprise du brouillon, refus « déjà vérifié » non lu) : 5 cas rouges. Le test « ancienne étape 3 » attendait le numéro du brouillon ; il attend désormais celui du compte, vérifié.
