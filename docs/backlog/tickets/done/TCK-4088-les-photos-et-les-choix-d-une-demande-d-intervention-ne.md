---
id: TCK-4088
title: "Les photos et les choix d'une demande d'intervention ne se perdent plus sans prévenir"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-388--choix-de-formulaire-que-lavertissement-de-départ-ne-voit-pas"
tags: [front, maintenance, formulaires, pistes]
---

## Objectif utilisateur

Qui a pris des photos ou décrit une panne est prévenu avant de fermer la page, et peut changer de logement sans tout refaire.

## Contexte

Réf : **P388.01**, **P388.02**, **P388.03** du fichier de pistes. Les photos vivent hors du formulaire : l'avertissement de départ ne regardait que l'envoi en cours.

## Décision du porteur (déléguée)

> Un test existant attendait le silence après un refus : il attend maintenant l'avertissement, la saisie étant encore à perdre.

## Contraintes strictes (métier)

- Rien à dire quand rien n'est saisi, ni une fois la demande envoyée.

## Delta à produire

- [x] `MaintenanceForm`, `MaintenanceCompleteForm`, `SignalementDuLocataire` : l'avertissement compte la saisie, les photos et la note vocale.
- [x] `SignalementDuLocataire` : changer de logement garde le formulaire monté, caché.
- [x] `src/test/fermeture.ts` : `fermetureRetenue()` pour les tests.

## Critères d'acceptation

- [x] AC1 — Une photo choisie, ou un titre saisi → fermer la page demande confirmation.
- [x] AC2 — Demande refusée → la confirmation reste ; envoyée → plus rien.
- [x] AC3 — Photos et texte donnés, puis logement changé → tout est là, et la demande part pour le nouveau logement.

## Hors périmètre

- Seule la fermeture ou le rechargement de la page prévient ; un lien interne n'est pas retenu sur ces trois écrans.
- Examinés sans défaut : bail, fiche client, fiche du bien, fiche de l'agence, dépôt de document, invitation, remboursement de séjour, révision, termes et garants.
