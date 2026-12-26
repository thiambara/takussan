---
id: TCK-3916
title: "Une écriture réussie se dit dès la réponse, sans attendre la relecture"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0155-le-succes-se-dit-des-la-reponse-la-relecture-suit.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

Une personne dont l'écriture a réussi le voit tout de suite, même si la relecture traîne, échoue ou se coupe.

## Contexte

Réf : **P336.04** du fichier de pistes. `useApiMutation` attendait toutes les relectures avant `onSuccess` et avant de libérer le bouton : réseau coupé juste après l'écriture, le bouton tournait encore cinq secondes plus tard. ADR-0155 fixe la règle.

## Décision du porteur

> selon l'ADR-0155 : `useApiMutation` dit le succès dès la réponse de l'API et relit sans attendre ; une option nommée garde l'attente pour les écrans qui ont besoin de données neuves, relevés avant de changer le défaut et cités dans le ticket avec leur raison ; un formulaire rempli depuis la lecture ne remontre jamais l'ancienne valeur ; une ligne supprimée, archivée ou retirée quitte la liste dès la réponse ; tests du crochet : relecture qui ne répond pas, en 500 ou réseau coupé → `onSuccess` a joué ; option posée → il attend ; relecture en échec → le succès reste dit ; tests d'écran pour une suppression et un formulaire ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Un formulaire rempli depuis la lecture ne remontre jamais l'ancienne valeur.
- Une relecture en échec ne défait pas le succès.
- Le focus après une suppression reste celui de P306.02 : la ligne quitte la liste avant qu'il cherche sa voisine.

## Delta à produire

- [x] `useApiMutation` : la relecture part à la réponse sans être attendue ; l'option `attendreLaRelecture` garde l'attente.
- [x] Option `retirer` et `src/lib/retirer-du-cache.ts` : une ligne supprimée quitte listes et défilements gardés dès la réponse, total compris.
- [x] `retirer` posé sur 14 suppressions : rôle d'agence, garant, document, lien de partage, favori, photo de pièce, brouillon de bail, moyen de reversement, indisponibilité, calendrier importé, recherche, tâche, participant, paiement ignoré.

## Critères d'acceptation

- [x] AC1 — Relecture qui ne répond pas : `onSuccess` a joué et le geste est rendu.
- [x] AC2 — Relecture en 500 ou réseau coupé : le succès reste dit.
- [x] AC3 — Option posée : le geste attend la lecture neuve.
- [x] AC4 — Supprimer une recherche, relecture retenue : la ligne a quitté la liste ; refus de l'API : elle reste.
- [x] AC5 — Enregistrer une note de favori, relecture retenue : l'ancienne note ne reparaît pas.

## Hors périmètre

- Les écritures qui n'emploient pas `useApiMutation` : TCK-3924.
- Le départ chez le fournisseur de paiement (P336.03, au porteur) : `useInitiatePayment` garde l'attente.

## Relevé des écrans qui gardent l'attente

Relevé le 2026-12-26 par script (AST) : 213 appels à `useApiMutation`, 198 avec une liste à relire. Gardent `attendreLaRelecture`, raison à côté dans le code :

- `AnciensContactsSurPlace` (`AnciensContactsSurPlace.tsx`) : le succès se dit quand la liste relue est vide : les deux gestes resteraient sinon offerts sur des contacts déjà traités.
- `FormulaireAnnuaire` (`ProfileAgentDirectorySection.tsx`) : la saisie se compare à la fiche relue (`useSaisieRelue`) : elle paraîtrait encore à enregistrer.
- `SpSettingsForm` (`ProfileServiceProviderSection.tsx`) : la saisie se compare aux réglages relus (`useSaisieRelue`) : elle paraîtrait encore à enregistrer.
- `SpSettingsForm` (`ProfileServiceProviderSection.tsx`) : la saisie se compare aux réglages relus (`useSaisieRelue`) : elle paraîtrait encore à enregistrer.
- `SearchPreferencesForm` (`SearchPreferencesForm.tsx`) : le formulaire crée tant que la lecture est vide : sans l'attendre, un second envoi créerait une seconde recherche.
- `useInitiatePayment` (`useInitiatePayment.ts`) P336.03, au porteur : partir chez le fournisseur dès la réponse n'est pas tranché ; le départ attend encore.
- `useUpdateAgencyRole` (`agency-roles.ts`) : l'éditeur garde la saisie d'après la lecture (`useSaisieRelue`) : il la dirait encore modifiée.
- `useChangeRoleCapabilities` (`agency-roles.ts`) : les cases cochées se comptent contre la lecture : elles paraîtraient encore à enregistrer.
- `useAssignAgencyRole` (`agency-roles.ts`) : le sélecteur compare son choix à la lecture : « Attribuer » resterait offert.
- `useSetAgentCommissionRate` (`agency-roles.ts`) : le champ se referme sur le taux lu : il remontrerait l'ancien.
- `useCreateBookingPayment` (`bookings.ts`) : « Régler » s'efface quand le paiement ouvert est lu : un second clic en ouvrirait un autre.
- `useUpdateParticipantRole` (`conversations.ts`) : le rôle montré est celui de la lecture : il reviendrait à l'ancien.
- `useRenameConversation` (`conversations.ts`) : le champ du nom se remplit de la lecture : il remontrerait l'ancien.
- `useToggleMute` (`conversations.ts`) : l'interrupteur montre la lecture : il reviendrait à l'ancien réglage.
- `useSetDocumentVisibility` (`documents.ts`) : l'interrupteur montre la lecture : il reviendrait à l'ancien réglage.
- `useUpdateFavoriteNotesMutation` (`favorites.ts`) : la note se referme sur la lecture : elle remontrerait l'ancienne.
- `useSubmitInventory` (`inventory.ts`) : le parcours de signature lit le statut avant chaque geste : encore « brouillon », il soumettrait deux fois.
- `useSignInventory` (`inventory.ts`) : l'écran passe d'une signature à la suivante sur la lecture : il reproposerait celle qui vient d'être faite.
- `useModifierLesTermes` (`leases.ts`) : la feuille se remplit de la lecture : rouverte, elle remontrerait les anciens termes.
- `useGenerateSchedule` (`leases.ts`) : « Générer » s'efface quand les échéances sont lues : il resterait offert.
- `useUpdateGuarantor` (`leases.ts`) : la feuille se remplit de la lecture : rouverte, elle remontrerait l'ancien garant.
- `useUpdateMaintenanceRequest` (`maintenance.ts`) : l'assignation et la priorité montrent la lecture : elles reviendraient aux anciennes.
- `useVerifyPayoutMethod` (`payments.ts`) : le reversement choisit sa destination dans la préparation relue : jamais dans l'ancienne.
- `useUnverifyPayoutMethod` (`payments.ts`) : le reversement choisit sa destination dans la préparation relue : celle-ci n'est plus vérifiée.
- `useSaveCsvMapping` (`reconciliation.ts`) : le formulaire se remplit de la lecture : rouvert, il remontrerait l'ancien format.
- `useEnregistrerReglageDeBail` (`reglages-de-bail.ts`) : un réglage enregistré quitte la saisie et montre la lecture : il remontrerait l'ancienne valeur.
- `useRevenirALaPlateforme` (`reglages-de-bail.ts`) : le réglage montre la lecture : il remontrerait la valeur de l'agence.
- `usePostReview` (`reviews.ts`) : le formulaire s'efface quand l'opportunité notée n'est plus lue : il resterait à envoyer.
- `useReplyReview` (`reviews.ts`) : la réponse se referme sur la lecture : elle remontrerait l'ancienne.
- `useUpdateSavedSearchMutation` (`saved-searches.ts`) : la fréquence et les préférences montrent la lecture : elles reviendraient aux anciennes.
- `useModifierTache` (`taches.ts`) : après une case cochée ou un report, le focus va à la ligne, ou à sa voisine si elle a quitté la liste relue (P306.04).
- `useCompleteVisit` (`visits.ts`) : l'écran passe au compte rendu, qui se lit sur la visite terminée.
- `useUpdateVisit` (`visits.ts`) : « Reprogrammer » se remplit de la lecture : rouvert, il remontrerait l'ancienne heure.
- `useSubmitVisitFeedback` (`visits.ts`) : l'avis s'efface quand la visite relue le porte : il resterait à envoyer.
- `useUpdateVisitReport` (`visits.ts`) : le compte rendu et la suite choisie montrent la lecture : ils reviendraient aux anciens.

Les autres ne montrent rien de la lecture entre la réponse et la relecture que l'ancienne valeur trahirait, ou ferment leur écran.

## Notes d'implémentation

- Ablation : `await relecture` remis et `retirer` ôté → « dit le succès dès la réponse » et « la ligne quitte la liste » rougissent.
- `useRevokeRoleDelegation` ne retire rien : la délégation reste lisible, révoquée.
- `setQueriesData` d'une clé courte touche aussi des lectures d'une autre forme : `retirerDuCache` les laisse telles quelles.
