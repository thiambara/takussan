---
id: TCK-3924
title: "Un dialogue de la console se ferme dès la réponse, et la ligne retirée part avec lui"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3916]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  adr:
    - "docs/adr/0155-le-succes-se-dit-des-la-reponse-la-relecture-suit.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

Un geste accepté ne garde plus l'opérateur devant un dialogue figé, et la liste montre tout de suite qu'il est fait.

## Contexte

Réf : **P336.06** du fichier de pistes. Ces écrans relisent eux-mêmes, sans `useApiMutation` : TCK-3916 ne les changeait pas. Ils attendaient la relecture avant de dire le succès et de se fermer, et refusaient Échap pendant ce temps.

## Décision du porteur

> selon l'ADR-0155, avec P336.04 ou après : les dialogues cités disent le succès et se ferment dès la réponse, puis relisent sans attendre ; la ligne archivée ou retirée quitte la liste aussitôt ; `AgencyOnboardingDialog` reste ouvert et ne fait que dire son succès plus tôt ; « Vérification de l'agence » rend son bouton dès l'envoi accepté ; le focus suit P306.02 ; une garde refuse une relecture attendue avant un avis de succès ou une fermeture, hors option nommée ; tests : relecture retenue → dialogue fermé, ligne absente ; écriture refusée → dialogue ouvert, erreur dite, ligne présente ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- `AgencyOnboardingDialog` reste ouvert : il dit seulement son succès plus tôt.
- Une écriture refusée garde le dialogue ouvert, l'erreur dite et la ligne en place.
- Aucun texte neuf.

## Delta à produire

- [x] Succès, fermeture, puis relecture sans attente : fiche d'une personne (dépannage, export, session), nomination d'un administrateur, archivage, retrait du site, création d'agence.
- [x] Même ordre pour les autres écrans que la garde a nommés : cycle de vie d'un compte, modération d'une agence, demande de droits, règle d'alerte, étiquettes, clôture de période.
- [x] Bien archivé ou retiré, session fermée, règle supprimée : la ligne quitte la liste à la réponse (`retirerDuCache`).
- [x] « Vérification de l'agence » rend son bouton dès la pièce acceptée.
- [x] Focus à la ligne voisine (`useFocusFinal`) dans le catalogue des biens et la liste des sessions.
- [x] `attendreLaRelecture` (`src/lib/attendre-la-relecture.ts`), l'attente nommée des écrans hors `useApiMutation`, et la garde `src/test/__tests__/relecture-attendue-avant-le-succes.test.ts`.

## Critères d'acceptation

- [x] AC1 — Relecture retenue : le dialogue d'archivage, de retrait et de fermeture de session est fermé, la ligne absente, le focus à la voisine (archivage, session).
- [x] AC2 — Archivage et fermeture de session refusés : dialogue ouvert, erreur dite, ligne présente.
- [x] AC3 — Pièce acceptée, dossier retenu : le bouton d'envoi n'est plus occupé.
- [x] AC4 — La garde refuse, sous `src/components`, une relecture attendue avant un avis de succès, une fermeture ou un départ.

## Hors périmètre

- Les attentes placées en dernier, après l'avis et la fermeture : elles ne retiennent rien de visible, sauf un bouton occupé.
- `useApiMutation` : TCK-3916.

## Écrans qui gardent l'attente nommée

- `kyc-queue`, `RouvrirLeDossier` : la page choisit le dossier suivant dans la file relue ; l'ancienne lui rendrait celui qui vient d'être décidé.
- `AdminAgencySubscriptionPanel` (dérogations) : le formulaire se remplit de la lecture.
- `DepositRefundModal` : le montant proposé vient de la lecture ; rouvert, le dialogue proposerait de rendre deux fois la caution.
- `ParcoursDeTerrain` (« Terminer ») : le récapitulatif mène à la signature et montre les pièces enregistrées.
- `PropertyDraftChatView` : un second clic reposerait le brouillon par-dessus le fil né.
- `VerificationDeLAgence` (soumission) : le bouton suit le statut lu et renverrait le dossier.
- `TextesDuLieu` (enregistrement refusé, texte changé ailleurs) : le geste suivant nomme la version relue.

## Notes d'implémentation

- Ablation (attente remise, retrait de la ligne ôté) : 5 rouges, la garde, l'archivage, le retrait, la session et le bouton de la pièce.
- Dans le catalogue sans filtre de statut, un bien archivé ou masqué part à la réponse puis revient, avec son nouvel état, quand la liste est relue : ADR-0155 § 2 demande qu'il parte.
- Le repère de focus du catalogue suit la largeur : table et cartes sont montées ensemble, et une cible cachée ne prend pas le focus.
- Non joués par un test à relecture retenue : les autres dialogues cités, que seule la garde couvre.
