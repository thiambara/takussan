---
id: TCK-3460
title: "Un arrêt complet recouvre la page ouverte au lieu de la quitter : la saisie est gardée"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [front, maintenance, a11y, pistes]
---

## Objectif utilisateur

Une personne en train de saisir quand un arrêt complet commence retrouve sa page et sa saisie à la réouverture.

## Contexte

Réf : **P294.04** du fichier de pistes (angle 294). Le bandeau appelait `router.replace('/maintenance')` dès qu'il lisait `down` : la page en cours partait sans avertissement.

## Décision du porteur (déléguée)

> une page déjà ouverte n'est plus quittée quand la maintenance `down` commence : le contenu de l'écran de maintenance la recouvre, la page restant montée dessous et inerte (ni clavier, ni lecteur d'écran) ; à la fin, l'avis se retire et les données se relisent (`router.refresh()` et requêtes), la saisie étant gardée ; vaut pour toute page, sauf pour le super-admin, qui reste libre de lever la fenêtre ; `/maintenance` reste pour l'accès direct et le premier chargement ; ceci remplace la redirection écrite par TCK-218 ; aucune règle de ce que la fenêtre refuse ne change ; tests : formulaire modifié, passage en `down` puis retour → aucune navigation, saisie intacte ; super-admin → pas recouvert ; essai au navigateur exigé avant livraison, à 390 et 1440 px, montrant que la saisie survit aux 503 reçus sous l'avis : s'il échoue, la piste revient à la session

## Contrat de données

`GET /api/maintenance/status` (existant). Aucun changement d'API.

## Direction UX / Artistique

Le contenu de `/maintenance`, plein écran, sans aucun lien : la marque n'y mène pas à l'accueil.

## Contraintes strictes (métier)

- Le super-admin n'est ni recouvert, ni renvoyé.
- Un statut illisible (502 du relais) ne vaut pas une réouverture.

## Delta à produire

- [x] L'avis, monté par le layout racine, et le texte partagé avec `/maintenance`.
- [x] Le bandeau ne navigue plus.
- [x] Tests de l'avis ; essai au navigateur à 390 et 1440 px.

## Critères d'acceptation

- [x] AC1 — Formulaire modifié, passage en `down` puis retour : aucune navigation, le même champ, la même valeur ; la page et ses requêtes se relisent une fois l'avis retiré.
- [x] AC2 — Sous l'avis, la page n'est ni cliquable, ni au clavier, ni dans l'arbre d'accessibilité, panneaux ouverts compris.
- [x] AC3 — Super-admin : ni avis ni renvoi.
- [x] AC4 — Page chargée pendant l'arrêt : `/maintenance`, comme avant. Fenêtre `read_only` ou seulement annoncée : rien.
- [x] AC5 — Essai au navigateur, 390 et 1440 px : la saisie survit aux 503.

## Hors périmètre

- Ce que la fenêtre refuse, et le délai (une minute au plus avec une session, cinq sans) avant que la page apprenne l'arrêt.
- L'écriture d'un brouillon refusée pendant l'arrêt : la saisie reste à l'écran, elle repart à la frappe suivante.

## Notes d'implémentation

- **`<dialog>` natif et modal, pas un `inert` sur `{children}`** : les panneaux et dialogues de Base UI sont portés dans `<body>`, hors de la page ; c'est là que vivent bien des formulaires. La couche supérieure du navigateur rend inerte le document entier.
- **Les gestes sont arrêtés au `window`, en capture** : un appui sur l'avis est, pour un panneau ouvert dessous, un appui « hors de moi », qui le ferme avec sa saisie.
- **Les lectures React Query attendent (`onlineManager`)** : une fiche qui rend une erreur sur `isError` démonterait son formulaire au premier 503. La lecture du statut passe en `networkMode: 'always'`, sinon l'avis ne se retirerait jamais.
- « Premier chargement » = premier statut lu du document ; un premier statut en échec compte comme une page ouverte.
- Essai au navigateur (Chrome sans tête, `next dev`, fausse API locale qui rend 503 `maintenance.in_progress` hors `auth/me` et statut), `/app/customers/new`, une largeur à la fois : prénom et téléphone saisis, avis paru 32 à 33 s après le début. Clics aux coins et au centre, quatre `Échap`, `Tab`, frappe, évènement `online` : même champ, même valeur, 0 champ, bouton ou lien dans l'arbre d'accessibilité. À la fin, focus rendu au champ, la frappe continue. Les 503 des lectures de la page sont tombés avant l'avis ou à l'instant où il paraissait ; sous l'avis, un seul, provoqué par l'essai : les lectures y sont suspendues. Super-admin : non recouvert après 75 s d'arrêt.
- Ablation : 16 retraits, un par condition ; chacun rougit le test qui le garde. La relecture des requêtes restait verte au premier passage : la donnée du test, sans `staleTime`, se relisait par le retour du réseau. Elle a maintenant la fraîcheur du produit.
- Piège de l'essai : le relais garde 60 s une copie « sans fenêtre » et la sert encore une fois périmée ; une fenêtre posée à l'instant n'est vue qu'au deuxième passage. Programmée d'avance, elle l'est à l'heure.
