---
id: TCK-3785
title: "Signer par lien : le code se renvoie, et le verrou dit quand en redemander un"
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
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [back, front, etat-des-lieux, signature, pistes]
---

## Objectif utilisateur

Le locataire ou le bailleur qui signe un état des lieux depuis son lien obtient un autre code quand le sien est faux, expiré ou jamais arrivé, sans recharger la page.

## Contexte

Réf : **P329.03** du fichier de pistes. La page dit « Ce code n’est pas le bon. Vérifiez-le » pour un code expiré, et « Recevoir mon code » disparaît au premier envoi. Suivre la consigne mène au verrou, que la page n’explique pas.

## Décision du porteur (déléguée)

> sous le champ du code, « Renvoyer le code », inactif jusqu'à la fin du délai de 60 s, que l'API rend en secondes (`retry_after`) à l'envoi du code et au 429 `action_link.resend_too_soon` ; pour un code faux ou expiré, une seule phrase, « Ce code est incorrect ou a expiré. Demandez-en un autre. », et la réponse de l'API ne distingue pas les deux ; l'essai faux qui pose le verrou rend 423 `action_link.code_locked` tout de suite, comme pour le bail et la signature sur place ; ce 423 porte `retry_after`, l'écran dit dans combien de minutes redemander un code, vide le champ et revient à « Recevoir mon code », inactif jusque-là ; aucune borne ne change (10 min, 60 s, cinq essais, 15 min) ; tests : après un envoi, le renvoi est offert au bout du délai ; cinquième code faux → 423 avec son délai ; après un 423, l'écran ramène à la demande d'un code ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/a/{token}/code` : `data.retry_after` (secondes) ; 429 `action_link.resend_too_soon` et 423 `action_link.code_locked` portent `retry_after` et l’en-tête `Retry-After`.
- `POST /api/a/{token}` : le cinquième code faux rend 423 `action_link.code_locked` avec `retry_after`, au lieu de 422.

## Contraintes strictes (métier)

- Aucune borne ne change (ADR-0098 § 4) : 10 min, 60 s, cinq essais, 15 min.
- La réponse ne distingue pas un code expiré d’un code faux.

## Delta à produire

- [x] `SignatureOtpService::lockedFor()` et `resendableIn()` ; la valeur en cache d’un délai devient l’instant de sa fin.
- [x] `GestesParLien::refuserSousVerrou()`, à la signature et à la demande d’un code.
- [x] Écran : « Renvoyer le code » avec son rebours, phrase unique du code refusé, retour à la demande après un verrou.
- [x] Textes `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Après un envoi, « Renvoyer le code » est inactif, puis s’offre au bout du délai rendu par l’API.
- [x] AC2 — Le cinquième code faux rend 423 avec 900 s ; cinq minutes plus tard, 600 s, à la signature comme à la demande.
- [x] AC3 — Après un 423, le champ se vide et l’écran ramène à « Recevoir mon code », inactif jusqu’à la levée, avec les minutes restantes.
- [x] AC4 — Un code juste mais expiré rend le même corps qu’un code faux.

## Hors périmètre

- P329.01 et P329.02 (invités à l’étranger), réservées au porteur.
- `retry_after` aux mêmes refus du bail et de la signature sur place.

## Notes d'implémentation

- Le rebours relit l’horloge à chaque battement au lieu de compter les battements : la personne quitte la page pour lire son SMS, et un onglet gelé aurait affiché un verrou déjà levé. `useCompteARebours` compte les battements ; il n’est pas modifié ici.
- Un délai posé avant le déploiement vaut `true` en cache : il compte pour sa durée entière, jamais pour zéro.
- Ablations : sans le 423 immédiat → `test_le_cinquieme_code_faux…` rouge ; sans l’instant de fin → les deux tests de délai rouges ; sans l’effacement du refus au nouveau code → 1 test d’écran rouge ; avec un rebours par battements → 4 rouges.
