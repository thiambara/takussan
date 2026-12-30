---
id: TCK-3765
title: "L'agence renvoie un lien d'action expiré tant que le geste est attendu"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#136-actionlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-325--deux-échéances-sur-le-même-objet-dont-la-plus-courte-défait-la-plus-longue"
tags: [backend, frontend, action-link, pont, pistes]
---

## Objectif utilisateur

Une personne dont le lien a expiré avant de servir en reçoit un neuf quand elle le demande, comme la page le lui promet.

## Contexte

Réf : **P325.06** du fichier de pistes. Le lien vaut 7 jours (ADR-0132 § 5) ; `renvoyable()` n'admettait qu'un envoi en échec ou non parti, alors que le geste restait attendu.

## Décision du porteur

> le personnel actif du fil renvoie à la main un lien expiré, ni utilisé ni révoqué, tant que le geste est encore attendu de ce compte : jeton neuf de sept jours, l'ancien révoqué quand le canal accepte le nouveau, sous les gardes et le limiteur existants ; l'écran dit « expiré » à côté de « Renvoyer le lien » ; pour une visite dont l'heure est passée, suivre P325.05 ; tests : arrivé puis expiré, geste attendu → renvoi accepté ; arrivé et vivant → refus ; expiré et geste fait → refus ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `LiensDAction::renvoyable()` : admet aussi un lien expiré, ni utilisé ni révoqué ; `renvoyer()` garde ses gardes, son limiteur et le jugement du geste.
- [x] `action_links[].resendable` : faux pour un lien expiré dont le geste n'est plus attendu (`expireSansObjet()`).
- [x] Trace du lien : « expiré » à côté de « Renvoyer le lien », y compris sous une suite repliée ; textes en `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] Arrivé puis expiré, geste attendu → renvoi accepté, jeton neuf de sept jours, ancien révoqué.
- [x] Arrivé et vivant → refus inchangé.
- [x] Expiré et geste fait, lien utilisé, ou heure de la visite passée → refus, et aucun bouton.

## Hors périmètre

- Aucun renvoi automatique.
- La durée du lien (ADR-0132 § 5) et le texte de la page du lien.
- Un envoi en échec garde son bouton comme avant, sans juger le geste.

## Notes d'implémentation

- L'ancien lien rend `revoked` et non plus `expired` une fois le neuf accepté : `mort()` lit la révocation avant l'échéance.
- Le jugement du geste ne se lit que pour un lien expiré : une page de messages sans lien expiré ne fait aucune requête de plus.
- Ablations : l'expiré dans `renvoyable()` → 1 rouge ; `expireSansObjet()` → 2 rouges ; l'heure passée dans `attendEncore()` (TCK-3763) → 1 rouge.
