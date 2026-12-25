---
id: TCK-3793
title: "Les écrans ouverts par un lien disent quand revenir : délai du limiteur, fin de la maintenance"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [front, liens, maintenance, erreurs, pistes]
---

## Objectif utilisateur

Qui ouvre un lien reçu (alerte, résumé, document, action, invitation) et se voit refuser pour un temps lit combien de temps, au lieu de « Réessayez » ou « Vérifiez votre connexion ».

## Contexte

Réf : **P329.07** du fichier de pistes. L’API rend déjà le délai (`retry_after`) ou la fin de la fenêtre de maintenance dans le corps. Ces écrans le jetaient et montraient leur phrase fixe. Suite de P294.09.

## Contrat de données

Aucun changement d’API. Lus : `retry_after` d’un 429, et `maintenance.window.ends_at` d’un 503 `maintenance.in_progress`.

## Contraintes strictes (métier)

- La phrase de l’écran reste celle de tout autre échec.
- Le 429 du lien d’action garde son écran (TCK-2983).
- Les désabonnements ne s’ouvrent pas pendant la lecture seule (P294.10, laissé au porteur).
- Aucun texte neuf.

## Delta à produire

- [x] Hook `usePhraseOuDelai`, lu par la désinscription d’une alerte, le désabonnement du résumé, le document partagé (lecture et téléchargement), le lien d’action et la demande d’une nouvelle invitation.
- [x] `lireInvitation` rend le refus avec l’état « indisponible » quand il dit quand revenir ; la page en tire la phrase.

## Critères d'acceptation

- [x] AC1 — Sur chacune de ces surfaces, un 429 avec `retry_after` affiche son délai (lien d’action excepté).
- [x] AC2 — Sur chacune, un refus de maintenance affiche la fin de la fenêtre.
- [x] AC3 — Tout autre échec garde la phrase de l’écran.

## Hors périmètre

- L’ouverture des désabonnements en lecture seule (P294.10).

## Notes d'implémentation

- `mockTraductionsServeur` ne rend ni valeurs ni pluriels ICU : le test de la page d’invitation prend le vrai traducteur, et double `OnboardingShell`, composant serveur asynchrone que jsdom ne rend pas.
- Ces deux défauts du test rougissaient aussi les deux cas de l’aperçu d’invitation avant le correctif : c’est leur ablation, et non ce premier rouge, qui prouve le défaut.
- Ablations : le hook rend toujours la phrase de l’écran → 11 rouges ; `lireInvitation` jette le refus → 2 rouges.
