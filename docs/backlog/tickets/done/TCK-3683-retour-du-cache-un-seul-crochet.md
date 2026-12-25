---
id: TCK-3683
title: "Départs vers un autre site : une page rendue par « Précédent » rend ses boutons et vide la preuve saisie"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-319--écrans-rendus-par-lhistorique-après-un-départ-vers-un-autre-site-ou-une-déconnexion"
tags: [front, auth, bfcache, a5, pistes]
---

## Objectif utilisateur

La personne qui revient par « Précédent » après être partie lier Google ou Facebook, ou changer d'espace, retrouve des boutons actifs, et son mot de passe n'attend pas à l'écran.

## Contexte

Réf : **P319.04** du fichier de pistes. Une page rendue par le cache d'historique (`pageshow`, `persisted`) garde l'attente posée au départ. La règle existe pour la porte d'entrée (TCK-2777, TCK-3592) et le lien de paiement (TCK-3681) ; chaque écran l'écrivait à la main, et deux ne l'avaient pas.

## Contrat de données

Rien de neuf.

## Contraintes strictes (métier)

- La preuve exigée pour lier un compte ne change pas : au retour, elle se redonne.
- Un `pageshow` ordinaire ne change rien.

## Delta à produire

- [x] Crochet partagé `useRetourDuCache`, employé par « Comptes connectés », l'espace perdu et les trois écrans qui avaient leur propre écoute.
- [x] Garde : tout fichier qui part par `window.location` emploie le crochet, ou figure dans une liste fermée avec sa raison.

## Critères d'acceptation

- [x] AC1 — « Comptes connectés », départ puis page restaurée → mot de passe, code et second facteur vidés, boutons actifs ; le code se redemande.
- [x] AC2 — « Choisir un autre espace », départ puis page restaurée → bouton actif.
- [x] AC3 — La porte d'entrée, la feuille de `/publish` et le lien de paiement se comportent comme avant.
- [x] AC4 — Un départ neuf sans le crochet ni raison écrite fait rougir la garde.

## Hors périmètre

- La déconnexion (P319.03).
- `IndicateurDeNavigation` et `useVerrouDeDefilement` : ils écoutent aussi `pageshow`, mais ne sont pas des départs.

## Notes d'implémentation

- L'API consomme le code reçu dès le départ (`LinkedAccountController::redirect`) : au retour, il ne vaut plus. D'où « Recevoir un code » rendu, et non « Renvoyer ».
- `AutreEspaceDeLIntrouvable` garde aussi son attente, mais recharge la même adresse : d'après la norme HTML, l'entrée d'historique est remplacée, et « Précédent » ne la rend pas. Rendre l'attente y effacerait la carte. Exception nommée dans la garde ; non jouée dans un navigateur.
- La garde lit le fichier, pas le composant : un second départ ajouté dans un fichier qui emploie déjà le crochet lui échappe.
- Avant correctif : 5 rouges. Ablations, toutes rouges : filtre `persisted`, retrait de l'écoute, crochet absent de l'espace perdu (test et garde), et chacune des cinq remises à zéro de « Comptes connectés ».
- Le retour réel dans un navigateur n'a pas été rejoué : l'événement est simulé sous jsdom.
