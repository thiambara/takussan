---
id: TCK-3063
title: "Radar : « Relancer la réclamation » d'un accord confirmé — amendement d'ADR d'abord, message à texte fixe qui renvoie le même lien, geste du support sur la file « Accord reçu » et la fiche"
status: todo
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3060, TCK-3061, TCK-3062]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#110-radaroutreach-"
tags: [front, back, console, super-admin, radar, conformite, adr, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un accord confirmé est l'actif le plus cher du Radar : si l'annonceur ne réclame pas ses annonces par son lien (30 jours), le `support` le lui rappelle d'un geste, **avant** que le lien expire — sans engager le nom de la personne, ce que seul le `super_admin` fait en publiant pour lui ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), décision **3a** « sans toucher ADR-0047 »).

## Contrat de données

**Re-mesuré à la rédaction (2026-12-03)** : aucun geste de ce genre n'existe. Les seuls messages vers un annonceur après l'accord sont le second message (`publie.v2`, `mandat.v2`, après publication, `published-message` sous `platform.radar.publish`) et la relance d'activation (`activation-reminder`, après publication). Le lien de réclamation est porté par `accord.v2`/`accord.v3` (`{lien_reclamation}`, `ClaimLinks`) et vaut 30 jours depuis l'émission du message d'accord. **Envoyer un nouveau message à un annonceur est une décision structurelle** (ADR-0077 § 3, clauses fixes ; ADR-0081, envoi par l'API) : ce ticket commence donc par l'écrire.

**1. ADR d'abord** (CLAUDE.md, « Toute nouvelle décision structurelle s'écrit en ADR AVANT l'implémentation ») : amendement d'ADR-0077 (et d'ADR-0081 pour le canal API), **accepté par le porteur avant toute ligne de code**. **Tranché à la rédaction**, comme base de l'amendement (la plus prudente) :
- texte **fixe** versionné `reclamation.v1` (fr, en), composé par `ConsentMessageComposer`, qui rappelle l'accord, **renvoie le même lien** et dit son échéance ; **le lien n'est pas renouvelé** et l'échéance ne bouge pas (un accord n'en prolonge pas un autre) ;
- n'est permis que si : accord valide, au moins une annonce `consented` non publiée, lien non expiré, annonceur ni STOP ni révoqué, **aucune réponse API non tranchée** (verrou d'ADR-0081), prise en charge par l'opérateur ;
- **au plus 2 relances de réclamation par accord, à 7 jours d'écart au moins** (`radar.claim.reminder_max`, `radar.claim.reminder_after_days`) ;
- mêmes canaux et mêmes verrous que le message d'accord : « Ouvrir WhatsApp » puis « J'ai envoyé » ; par l'API seulement si le gabarit est approuvé par Meta ; un envoi ambigu vaut envoyé ;
- journalisé comme un message (`RadarOutreach` d'un type distinct, ou table voisine : à trancher dans l'ADR), texte exact conservé, visible dans l'historique de la fiche.

**2. API** (après acceptation) : `GET|POST /api/admin/radar/advertisers/{advertiser}/claim-reminder` (aperçu du texte et `next_possible_at` ; « J'ai envoyé » / envoi par l'API), groupe `platform.radar.operate` ; dans la liste de `consented` (TCK-3060) : `claim_reminders: { sent, next_possible_at|null }`. Codes de refus : `radar.claim_reminder.expired`, `.limit_reached`, `.too_soon`, `.reply_pending`, `.not_claimed_by_you`.

**3. Front** : « Relancer la réclamation » sur la ligne de la file « Accord reçu » (TCK-3061) et comme prochain geste de la fiche au `support` (TCK-3062) ; la phrase de la maquette : « « Relancer la réclamation » renvoie le lien par WhatsApp, avec un rappel de l'échéance. Aucun message à préparer. »

**Gestes** : `platform.radar.operate` (le `support` et le `super_admin`) ; `publish` inchangé.

## Direction UX / Artistique

- Maquettes : `?p=console-f12-annonceurs&a=a`, écran « Accord reçu (support, sans « Publier ») » ; `?p=console-f12-fiche-annonceur&a=a`, écran « Accord confirmé, vu par le support » — **référence de fidélité, non versionnée**. Ce ticket lève les exceptions « Relancer la réclamation » de TCK-3061 et TCK-3062 et vérifie ces deux écrans contre **leurs** références gelées (il n'en gèle pas de nouvelles).
- Après l'envoi : « Réclamation relancée le … · prochaine possible le … » ; à la limite : « Les relances de réclamation sont épuisées : un super-administrateur peut publier pour lui. »
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

## Contraintes strictes (métier)

- **Aucune ligne de code avant l'acceptation de l'amendement** ; si le porteur refuse, le ticket passe `obsolete` et les exceptions de TCK-3061/3062 deviennent définitives.
- Rien ne part vers un annonceur STOP, révoqué, ou dont une réponse API n'est pas tranchée (ADR-0081) ; jamais sur le numéro des notifications (ADR-0077).
- ADR-0047 inchangé : le `support` relance, il ne publie pas.

## Delta à produire

- [x] Amendement d'ADR (0077 § 4, 0081) et ligne de l'index `docs/adr/README.md` : [ADR-0143](../../../adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md), accepté le 2026-12-03 par délégation du porteur.
- [ ] Gabarit `reclamation.v1` (fr, en) ; route, service, verrous, journal ; config des deux bornes.
- [ ] Geste sur la file et la fiche ; historique de la fiche.
- [ ] Tests : `RadarClaimReminderTest` (chaque refus, limite, échéance, lien inchangé), front (bouton, phrases).

## Critères d'acceptation

- [ ] AC1 — Accord confirmé il y a 10 jours, pris en charge : « Relancer la réclamation » → le texte envoyé contient **le même jeton de lien** que le message d'accord et la date d'échéance ; `ClaimLinks::expiresAt()` rend la même date avant et après.
- [ ] AC2 — Refus : lien expiré (410 → `radar.claim_reminder.expired`), 3ᵉ relance (`limit_reached`), relance 3 jours après la précédente (`too_soon`), réponse API non tranchée (`reply_pending`), STOP (refus), non pris en charge (`not_claimed_by_you`). Ablation : retirer le verrou de la réponse non tranchée → rouge.
- [ ] AC3 — `viewer` : 403 ; `support` et `super_admin` : permis.
- [ ] AC4 — Le message apparaît dans l'historique de la fiche avec son texte exact et sa version `reclamation.v1`.
- [ ] AC5 — Fidélité : les écrans « Accord reçu (support, …) » et « Accord confirmé, vu par le support » n'ont plus l'exception « Relancer la réclamation » ; zéro écart non expliqué à 390 × 844 et 1440 × 900 contre les références gelées de TCK-3061 et TCK-3062.

## Hors périmètre

- Renouveler le lien de réclamation (un nouvel accord le fait).
- La ligne « lien proche de son échéance » de l'« À traiter » du super-admin : TCK-3060 (`radar_claims_expiring`).

## Notes d'implémentation

_(à remplir par implementing-specs)_
