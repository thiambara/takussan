---
id: TCK-3389
title: "Une garde refuse une relecture ou un brouillon dont l'échec n'est pas lu"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3381, TCK-3383, TCK-3387]
blocks: []
spec_refs:
  features: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, tests, garde, resilience, pistes]
---

## Objectif utilisateur

Une écriture ne repart pas d'une donnée que l'écran n'a pas pu relire.

## Contexte

Réf : **P285.06**. `lectures-chemin-d-erreur.test.ts` juge l'affichage d'un état vide. Il ne voit ni
`(await x.refetch()).data`, qui rend l'ancienne donnée en cas d'échec, ni `useWizardDraft` appelé sans lire l'échec :
les deux formes corrigées par TCK-3381, TCK-3383 et TCK-3387.

## Contrat de données

Aucun.

## Contraintes strictes (métier)

- Garde neuve : aucune liste ni aucun seuil existant n'est resserré.

## Delta à produire

- [x] `takussan-web/src/lib/__tests__/ecritures-apres-une-lecture-en-echec.test.ts`.

## Critères d'acceptation

- [x] AC1 — Un `refetch()` attendu, ou suivi d'un `.then`, dont le résultat est lu sans `isSuccess`, `isError`, `error`
  ou `status`, fait échouer le test ; `throwOnError: true` est accepté.
- [x] AC2 — Un fichier qui appelle `useWizardDraft` sans lire `lectureEnEchec` fait échouer le test.
- [x] AC3 — Une exception est motivée, et échoue quand elle ne sert plus.

## Hors périmètre

- Juger que l'échec lu retient bien l'écriture : ce sont les tests de chaque écran.

## Reste à faire

- La garde de `useAgencyInvoiceDefaults`, après P285.02, qui attend le porteur.

## Notes d'implémentation

- Ablation : l'ancienne forme remise dans `EtMaintenant`, puis dans `ToutTelechargerLesQuittances`, puis `lectureEnEchec`
  retiré de `WizardReprenable` : 1 rouge à chaque fois.
- Une exception : `VosVisites` ne lit que le `slug` du bien et n'écrit rien.
- Angles morts : un `refetch()` rendu à un autre appelant, un `Promise.all`, un résultat passé entier à une fonction.
