---
id: TCK-3975
title: "Le prestataire voit ses agences dans « Mes espaces » et peut en quitter une"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3906]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#39-serviceprovideragencycollaboration-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, profil, prestataire, pistes]
---

## Objectif utilisateur

Le prestataire sait avec quelles agences il travaille, laquelle l'a mis en pause, et peut en quitter une.

## Contexte

Réf : **P335.05** du fichier de pistes. « Mes espaces » n'affiche que « Prestataire » ; les routes de lecture et de fin n'ont pas d'écran dans `/app`.

## Décision du porteur (déléguée)

> « Mes espaces » liste, sous « Prestataire », les agences avec lesquelles la personne travaille et leur statut en clair, lus sur `GET /api/me/service-provider/agencies` ; « Quitter » demande une confirmation qui nomme l'agence et dit que ses interventions non terminées lui seront retirées et qu'elle ne reviendra que sur invitation, puis appelle la route existante ; une pause posée par l'agence se lit et ne se lève pas ; livré après P334.03 ; tests : active, en pause, terminée ; quitter → l'agence passe à « terminée » ; annuler → rien ne part ; échec → dit à l'écran ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/me/service-provider/agencies` et `PATCH /api/me/service-provider/collaborations/{id}` (`{status: ended}`), existants, inchangés.

## Contraintes strictes (métier)

- Aucun geste de pause ni de reprise : ils sont à l'agence (TCK-592).
- Une collaboration terminée n'offre plus « Quitter ».

## Delta à produire

- [x] La liste des agences et leur statut sur la carte « Prestataire ».
- [x] « Quitter », sous confirmation qui nomme l'agence et les conséquences.
- [x] Textes `fr` et `en`, français en `wo`.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Active, en pause, terminée : chaque statut se lit en clair ; « Quitter » absent d'une collaboration terminée ; une pause n'offre aucune reprise.
- [x] AC2 — Confirmer → un `PATCH` `ended`, et l'agence passe à « Terminée ».
- [x] AC3 — Annuler → rien ne part.
- [x] AC4 — Un refus se dit dans la confirmation, et l'agence reste ; une lecture en échec se dit, jamais « aucune agence ».

## Hors périmètre

- L'API, et la pause sans avis (TCK-3906).

## Notes d'implémentation

- Hypothèse : un profil de prestataire en brouillon n'affiche pas la liste. `paused` y veut dire « invitation en attente » (`paused` sans `paused_by`, TCK-592), et la route ne rend pas la différence : « En pause » serait faux.
- Focus après le départ : au titre de la liste, pas à la ligne. À la fermeture, la ligne porte encore « Quitter » (React Query prévient ses lecteurs au tour suivant), base-ui y poserait le focus, puis le bouton disparaît et le tri déplace la ligne.
- La réponse du `PATCH` écrit le cache avant la relecture : « Quitter » ne se remontre pas.
- Ablation : sans la liste, 7 rouges sur 9 ; sans la confirmation, 3 ; sans l'exclusion du brouillon, sans l'échec de lecture ou sans le focus, 1 chacun.
- `MyProfilesSection.vocabulaire.tck-2635.test.tsx` passe au harnais (`rendre`, `doublerLApi`) : la section lit désormais deux routes.
- Réparation de CI (2026-12-26) : deux gardes transverses ont relevé la section. Le bouton qui confirme portait `disabled` pendant l'envoi et perdait le focus (`enAttente`, P306.01) ; une relecture des espaces en panne remplaçait la section, donc fermait la confirmation ouverte (`erreurRemplaceLEcran`, P284.11). Un cas pour chaque défaut dans `AgencesDuPrestataire.test.tsx`, chacun rouge sans son correctif.
