---
id: TCK-3540
title: "Les visites à venir du bien se montrent avant la signature du bail"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2734, TCK-3479]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, lease, visits, pistes]
---

## Objectif utilisateur

L'agent qui fait signer un bail voit les visites encore prévues sur le bien, et annule celles qu'il choisit avant que le visiteur ne se déplace pour rien.

## Contexte

Réf : **P300.07** du fichier de pistes. L'envoi en signature clôt les autres candidatures, mais ne disait rien des visites à venir : elles restaient à l'agenda d'un logement loué. Critère accordé : V7.

## Décision du porteur

> `leases/defaults` rend les visites à venir du bien à côté des candidatures ouvertes ; l'écran les montre avant l'envoi en signature et avant la signature sur papier, et propose de les annuler une par une, aucune cochée d'avance, par `GestesDeLaVisite::annuler()` et son avis existant ; aucune annulation automatique ; rien pour un renouvellement ni une vente ; seules les visites que l'agent peut lire et annuler sont rendues ; tests : visite à venir → rendue ; visite cochée → annulée et visiteur prévenu une fois ; non cochée → inchangée ; renouvellement → liste vide

## Hypothèses (mode sans humain)

- L'annulation est un geste séparé de la signature (« Annuler les visites cochées ») : la signature part sans y toucher.
- « À venir » : visite `scheduled` ou `confirmed`, dont l'heure n'est pas passée.
- Seules les visites que `GestesDeLaVisite::peutAnnuler()` ouvre au lecteur sont rendues : le bailleur d'un bien d'agence reçoit une liste vide.
- « Relancer la signature », depuis la liste des baux, ne montre pas les visites : la signature est déjà partie.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] API : `GET /api/leases/defaults` rend `upcoming_visits`, et accepte `lease_id` (le brouillon à faire signer) ; liste vide pour une vente ou un renouvellement.
- [x] API : `App\Services\Property\DemandesOuvertes::visites()`.
- [x] Front : la liste à cocher dans le formulaire du bail et dans le panneau de signature ; une requête d'annulation par visite cochée ; un refus se dit sous sa ligne.

## Critères d'acceptation

- [x] Visite à venir → rendue ; passée, annulée ou d'un autre bien → absente.
- [x] Visite cochée → annulée, visiteur prévenu une fois ; non cochée → inchangée.
- [x] Renouvellement, vente → liste vide.
- [x] Aucune case cochée d'avance.

## Hors périmètre

- Aucune annulation automatique.
- Le statut du bien au moment de « Loué » ou « Vendu » : TCK-3542.

## Notes d'implémentation

- Ablation : la condition du renouvellement, le filtre `peutAnnuler()`, la boucle sur les seules cochées ou le bloc du formulaire, retirés → rouge chaque fois ; remis, vert.
- Un `lease_id` d'un autre bien est ignoré, jamais lu : il ne dit rien de celui-ci.
