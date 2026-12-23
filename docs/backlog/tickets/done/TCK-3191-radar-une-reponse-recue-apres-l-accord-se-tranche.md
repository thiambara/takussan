---
id: TCK-3191
title: "Radar : une réponse reçue après l'accord se lit, retient tout envoi et se tranche"
status: done
phase: P2
family: full-stack
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md"
    - "docs/adr/0081-le-radar-prospecte-par-l-api-whatsapp-sur-son-propre-numero.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, web, radar, pistes, adr-0143, adr-0081]
---

## Objectif utilisateur

Un annonceur qui écrit « Non merci » après son accord est lu par un opérateur, et ne reçoit plus rien avant qu'il ait tranché.

## Contexte

Réf : **P255.02** du fichier de pistes.

Le verrou d'envoi et la file « Réponses à lire » jugeaient une réponse sur l'issue de son message. Après un accord, elle
n'apparaissait donc nulle part et la relance suivante partait. Après un accord envoyé à la main, elle n'était même pas
enregistrée.

## Décision du porteur

> une réponse reçue après l'accord entre dans « Réponses à lire » et bloque tout envoi à cet annonceur tant qu'elle n'est pas tranchée ; elle se juge sur elle-même, par deux colonnes ajoutées à `radar_consents` (tranchée le, par qui) ; une réponse qui cite une relance, ou un accord envoyé à la main, se rattache au message d'accord ; le `support` a deux issues, « Lue, sans suite », qui rouvre les envois, et « STOP », qui applique `AdvertiserRevocation` ; un refus clair se tranche en STOP ; tests : les deux parcours mesurés, file et verrou compris (ADR-0143, amendement du 2026-12-23)

## Contraintes strictes (métier)

- L'issue finale d'un message ne bouge pas ; un message ouvert se tranche toujours par son issue.
- Trancher exige la prise en charge de l'annonceur ; `platform.radar.operate`, donc le `support`.
- Le texte de la réponse n'entre jamais au journal.

## Delta à produire

- [x] Migration `radar_consents.settled_at` et `settled_by_id`, avec reprise de l'existant ; `RadarConsent::scopeUnsettled()`.
- [x] `RadarFollowUps::pendingReplies()` et `RadarOutreachWorkflow::replyPending()` lisent cette seule définition.
- [x] `RadarWhatsappInbox::target()` : la relance citée, puis l'accord envoyé à la main.
- [x] `POST /api/admin/radar/consents/{consent}/settle` (`decision` : `read` ou `stop`, `reason`).
- [x] Verrou aussi sur la relance d'activation et sur le message « vos annonces sont en ligne ».
- [x] Front : la réponse et ses deux gestes dans « À faire » de la fiche.

## Critères d'acceptation

- [x] AC1 — Accord puis relance par l'API : la réponse entre dans la file, la seconde relance est refusée (409).
- [x] AC2 — Accord envoyé à la main : la réponse se rattache à lui, même effet.
- [x] AC3 — « Lue, sans suite » vide la file et rouvre les envois.
- [x] AC4 — « STOP » révoque l'annonceur, ferme ses annonces et retire ses accords.
- [x] AC5 — Une réponse que l'IA a classée en refus ne se lit « sans suite » qu'avec un motif écrit, journalisé.
- [x] AC6 — Sans prise en charge ou sans la capacité, rien ne se tranche.
- [x] AC7 — À la migration, les réponses qu'une issue avait vues sont tranchées ; celles arrivées après restent à lire.

## Hors périmètre

- La publication par le `super_admin` reste ouverte pendant qu'une réponse attend : ce n'est pas un envoi.
- La file « Accord reçu » garde l'annonceur qui a aussi une réponse à lire, comme elle le documente ; seule sa relance
  est fermée.
- Le texte wolof : il reprend le français, à traduire par une personne.

## Notes d'implémentation

- **Hypothèse** : « un refus clair se tranche en STOP » n'est pas un refus sec de « Lue, sans suite ». Le verdict de l'IA
  n'ouvre ni ne ferme rien (ADR-0077 § 3) et STOP est définitif : contre un verdict de refus, l'opérateur écrit son motif,
  comme pour confirmer un accord discordant.
- Le verrou vaut désormais aussi pour une réponse arrivée après une issue `question` ou `no_answer` : même règle.
- « Lue, sans suite » rejette la suggestion de l'IA encore en attente, y compris si la vérification finit après le geste.
- Deux tests existants décrivaient l'ancienne règle et ont changé : `RadarAdvertiserQueuesTest` (AC2) et
  `RadarEnvoiApi.tck-2426` posent maintenant une réponse tranchée, plus une issue nue.
- Vingt ablations : quinze côté API, cinq côté front, au moins 1 rouge chacune. La recherche par identifiant de relance
  survivait d'abord : le repli trouvait le même accord. D'où le test où un autre message est parti par l'API entre-temps.
