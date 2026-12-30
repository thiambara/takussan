---
id: TCK-3747
title: "L'agence apprend le congé donné, repris ou confirmé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  adr:
    - "docs/adr/0128-le-fil-est-l-interface-des-objets.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, leases, notifications, messaging, pistes]
---

## Objectif utilisateur

L'agent qui suit un bail sait que le locataire part, ou qu'il reste finalement.

## Contexte

Réf : **P321.04** du fichier de pistes. L'avis de résiliation anticipée n'allait qu'au locataire et au bailleur, et le fil gardait « Un préavis a été donné » après son retrait.

## Décision du porteur

> l'agent du bail, à défaut les administrateurs actifs de l'agence, reçoit l'avis aux trois étapes (donné, repris, confirmé), jamais l'auteur du geste ; `lease.notice_withdrawn` dans le fil quand le préavis est repris (« Le préavis a été retiré : le bail continue. »), sans geste attendu ; `LeaseEarlyTerminationDeliveryTest` adapté dans le même ticket ; tests : congé donné, repris et confirmé, par le locataire et par l'agence ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Avis existant `lease_early_termination` (cloche et e-mail, son interrupteur), élargi à l'agence.
- Code du fil neuf `lease.notice_withdrawn`, sans donnée.

## Contraintes strictes (métier)

- L'agent du bail s'il est joignable et encore du personnel, sinon les administrateurs actifs ; jamais l'auteur du geste.
- Les avis du locataire et du bailleur ne changent pas, y compris pour leur propre geste.
- Aucun geste attendu dans le fil.

## Delta à produire

- [x] `NotifyOnEarlyTermination` : l'agence, aux trois étapes.
- [x] `LeaseEarlyTerminationConfirmed` porte l'auteur du geste.
- [x] `EcritLePreavisDansLeFil` écrit le retrait.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `LeaseEarlyTerminationDeliveryTest` (adapté et étendu), `EvenementsDesObjetsTest`.

## Critères d'acceptation

- [x] AC1 — donné puis repris par le locataire : l'agent du bail a un avis à chaque étape, l'administrateur aucun.
- [x] AC2 — donné, repris et confirmé par l'agent du bail : lui n'en a aucun, les parties oui.
- [x] AC3 — confirmé par un collègue : l'agent du bail ; parti de l'agence : ses administrateurs actifs.
- [x] AC4 — préavis repris : `lease.notice_withdrawn` suit `lease.notice_given` dans le fil.

## Hors périmètre

- La pénalité et la file « À traiter » des baux.

## Notes d'implémentation

- L'écouteur est en file : un événement sérialisé avant ce ticket n'a pas d'auteur, il se lit `?? null`.
- Ablation : sans le retrait de l'auteur, `test_l_agent_auteur_du_geste_n_en_recoit_pas_l_avis` rougit.
