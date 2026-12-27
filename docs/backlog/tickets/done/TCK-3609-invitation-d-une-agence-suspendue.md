---
id: TCK-3609
title: "L'invitation d'une agence suspendue attend la levée"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3607]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, invitations, suspension, pistes]
---

## Objectif utilisateur

L'invité n'est pas relancé pour rejoindre une agence suspendue, et n'y entre pas ; son lien remarche si la suspension est levée à temps.

## Contexte

Réf : **P295.08** du fichier de pistes. ADR-0048, amendement du 2026-12-25, point 7. La règle prolonge celle d'un émetteur bloqué (TCK-3225, TCK-3339) : même code, rien d'écrit sur la ligne.

## Décision du porteur

> invitation d'une agence `suspended` : aucun rappel ; ouvrir, accepter ou demander un nouveau lien → 410 `invitation.token_suspended`, sans consommer la borne de 24 h ; aucune révocation ; l'échéance de sept jours continue de courir, et un lien encore valable remarche après la levée ; tests : suspendue → aucun rappel et acceptation refusée, levée avant l'échéance → le même lien passe, après → expiré ; spec : ADR-0048, écrite ou amendée par la session

## Contraintes strictes (métier)

- L'invitation n'est ni révoquée, ni prolongée.

## Delta à produire

- [x] `Invitation::scopeSuspendue` compte l'agence suspendue ; un lien échu d'une agence suspendue rend `token_suspended`, pas `token_expired`.
- [x] Registre des écritures publiques mis à jour.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Suspendue : aucun rappel ; ouvrir, accepter, demander un code ou un nouveau lien → 410 `invitation.token_suspended`, borne de 24 h intacte.
- [x] AC2 — Levée avant l'échéance → le même lien passe et le rappel part ; après → `invitation.token_expired`, et la demande de nouveau lien prévient l'agence.

## Hors périmètre

- La relance par l'agence, déjà refusée par le verrou (423).

## Notes d'implémentation

- La règle s'ajoute à `Invitation::scopeSuspendue`, que lisent déjà le rappel, l'aperçu, l'acceptation (compte neuf, compte existant, code SMS) et l'envoi de nuit d'un SMS.
- Le jugement passe avant l'échéance dans `lookupActiveInvitation` : sans cela, un lien échu proposait un nouveau lien, dont la demande consommait la borne de 24 h pour une agence qui ne peut pas répondre.
- L'aperçu d'une agence suspendue rendait 200 sans téléphone (`PublicInvitationPreviewTest`) ; il rend le 410, toujours sans téléphone. La page affiche déjà ce cas (« suspendue », TCK-3225).
- Ablation : sans le correctif, 2 rouges sur 3 ; avec, les huit classes jouées sont vertes.

