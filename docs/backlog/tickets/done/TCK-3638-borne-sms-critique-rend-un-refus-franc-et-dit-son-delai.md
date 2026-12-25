---
id: TCK-3638
title: "Un SMS de signature refusé par tous les fournisseurs ne compte pas dans la borne horaire, et la borne atteinte dit son délai"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#23-notifications"
  models:
    - "docs/models-spec.md#69-notificationdeliveryattempt-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-308--codes-et-compteurs-consommés-avant-un-geste-qui-échoue"
tags: [back, front, sms, signature, pistes]
---

## Objectif utilisateur

Une panne du fournisseur ne prive plus le signataire de code pendant une heure, et quand la borne est vraiment atteinte, l'écran dit dans combien de minutes redemander.

## Contexte

Réf : **P308.05** du fichier de pistes. Le canal comptait l'envoi avant d'appeler le fournisseur, et ne rendait rien sur un refus. ADR-0042, amendement du 2026-12-25, points 2 et 3.

## Décision du porteur

> un envoi que tous les fournisseurs refusent franchement ne compte pas dans la borne de cinq SMS critiques par heure ; un échec ambigu (délai dépassé, réponse illisible) compte toujours ; la borne atteinte rend un refus codé avec son délai réel (`retry_after`), que l'écran affiche au lieu de « réessayez dans une minute » ; la borne elle-même ne change pas ; tests : cinq refus francs → le sixième part ; cinq échecs ambigus → le sixième est refusé avec son délai ; bail et état des lieux sur place ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0042, amendée par la session

## Contrat de données

429 `lease_signature.sms_limit_reached` et `inventory_signature.sms_limit_reached`, avec `params.minutes`, `retry_after` (secondes) et l'en-tête `Retry-After`. Les 503 `sms_not_sent` restent.

## Contraintes strictes (métier)

- La borne ne change pas (`sms.rate_limit.per_user_per_hour`).
- Seul le seau des SMS critiques rend un essai.
- Un échec ambigu compte, même quand le fournisseur suivant refuse franchement ensuite.

## Delta à produire

- [x] `SmsChannel` : essai rendu sur un refus franc de tous, `secondsBeforeCriticalSms()`.
- [x] `SmsResult::$ambiguousEarlier`, posé par le routeur : le repli d'un code écrasait l'échec ambigu.
- [x] Bail et état des lieux sur place jugent la borne avant d'émettre un code, et après un envoi qu'elle a arrêté.
- [x] Textes `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Cinq refus francs → le sixième part, au bail et sur place.
- [x] AC2 — Cinq échecs ambigus → le sixième est refusé avec son délai réel, sans appel au fournisseur, sans délai de renvoi posé.
- [x] AC3 — L'écran du bail et celui de l'état des lieux affichent le délai.

## Hors périmètre

- Le code d'un lien d'action (`ActionLinkController`) garde son 503 à la borne : il profite de l'essai rendu, pas du refus codé, que la décision ne nomme pas.
- Un numéro au plafond Orange du jour, sans autre fournisseur, compte toujours : ce n'est pas un refus du fournisseur.
- Un code dont le premier fournisseur est ambigu et le second refuse reste dit « non parti » (503), comme avant.

## Notes d'implémentation

- Ablations : essai jamais rendu → 3 rouges ; trace ambiguë perdue → 1 ; borne non jugée → 2.
- Les tests avancent l'horloge entre deux envois : la route a son propre limiteur, 3 par minute et 10 par heure.
- `RateLimiter::decrement` reçoit la fenêtre d'une heure : son défaut, 60 s, écourterait la borne.
