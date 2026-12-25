---
id: TCK-3678
title: "Quitter un formulaire pendant son envoi ne ramène plus de force à la fiche créée : un avis le dit, avec un lien"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-domaines-métier"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-316--navigations-que-lapplication-décide-seule-pendant-une-saisie"
tags: [front, formulaires, navigation, pistes]
---

## Objectif utilisateur

La personne qui envoie un formulaire et passe à autre chose sans attendre la réponse reste où elle est. Elle apprend que l'envoi a abouti, et peut ouvrir ce qu'elle a créé.

## Contexte

Réf : **P316.03** du fichier de pistes. Huit écrans naviguent après la réponse de l'API sans regarder s'ils sont encore montés : la réponse arrachait la personne à l'écran où elle était passée, et à la saisie qu'elle y avait commencée.

## Décision du porteur (déléguée)

> validé (délégué) — un seul hook de fin d'envoi, employé par les huit écrans cités : la navigation (`router.push`, et le `router.refresh` qui la suit) ne part que si l'écran est encore monté ; sinon la personne reste où elle est, et un toast de succès dit « C'est enregistré » avec un lien « Ouvrir » vers la page où l'écran l'aurait menée, 10 secondes ; clés neuves en `fr` et `en`, le `wo` portant le texte français ; l'assistant d'un bien qui lève déjà son toast n'en lève pas un second ; le nettoyage des brouillons et les avertissements déjà en place (photos non envoyées) ne changent pas ; tests : démontage pendant l'envoi → aucun `push`, l'avis et son lien se lisent, et sans démontage → `push` comme aujourd'hui, sans avis ; reste : les autres écrans qui naviguent après une attente, la garde sur tout le code, et l'échec d'un envoi ou d'une demande de signature appris après le départ

## Delta à produire

- [x] `useFinDEnvoi` : la navigation de fin d'envoi, ou l'avis « C'est enregistré » et son lien.
- [x] Les huit écrans l'emploient : `CustomerForm`, `CreationDuClient`, `MaintenanceForm`, `SignalementDuLocataire`, `CreateLeaseForm`, `Demarrer`, `PanneauDuBailRepris`, `PropertyWizard`.
- [x] `/app/properties/new` : l'assistant reste monté quand la publication en cours vient d'atteindre la limite d'annonces.

## Critères d'acceptation

- [x] AC1 — Écran quitté pendant l'envoi : aucune navigation ; l'avis et son lien « Ouvrir » se lisent, 10 secondes.
- [x] AC2 — Écran encore là : la navigation d'avant, sans avis.
- [x] AC3 — L'assistant d'un bien qui a levé son propre toast n'en lève pas un second.
- [x] AC4 — Publier la dernière annonce permise mène toujours à la fiche.

## Reste à faire

> les autres écrans qui naviguent après une attente, la garde sur tout le code, et l'échec d'un envoi ou d'une demande de signature appris après le départ

## Hors périmètre

- L'avis après un départ vers une surface qui a son propre `ToastProvider` (de `/app` au site public) : il vit dans la coque quittée.

## Notes d'implémentation

- **Un démontage n'est pas toujours un départ.** Publier la dernière annonce permise fait relire `/app/properties/new` par le serveur (`revalidatePath`), qui rendait alors le refus de quota à la place de l'assistant. Avec la règle « seulement si l'écran est monté », la fiche ne se serait plus ouverte. `AssistantOuRefus` juge la limite à l'entrée. Établi par lecture (`QuotaResolver::ACTIVE_LISTING_STATUSES`, actions) et par un test de la page ; non joué au navigateur.
- Le panneau « bail repris » fermé pendant l'envoi, la réservation restant ouverte, vaut un écran quitté : l'avis, pas la navigation.
- Le libellé du lien est traduit par le hook : le `<Toaster />` est sous un autre dictionnaire.
- `withIntl` monte un fournisseur de toasts : `useToast` lève sans lui, et une trentaine de fichiers de tests rendent ces écrans.
- Ablations : départ ignoré par le hook, 13 rouges sur 23 ; refus de quota rendu dès qu'il arrive, 1 rouge.
