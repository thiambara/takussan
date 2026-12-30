---
id: TCK-3510
title: "Cinq écrans rendus au serveur ne changent plus une lecture en échec en affirmation"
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
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, erreurs, navigation, onboarding, abonnement, pistes]
---

## Objectif utilisateur

Pendant une panne, l'écran ne dit rien de faux : ni « Passer en agence » à qui a déjà demandé, ni « 0 sur 5 » à qui a
rempli son profil, ni la connexion à qui est connecté.

## Contexte

Réf : **P286.12** du fichier de pistes. TCK-3400 (P286.11) avait posé la garde et rangé ces écrans dans sa dette.

## Décision du porteur

> vérification de l'e-mail : renvoi vers la connexion sur un 401 ou sans jeton seulement, la panne va à la page d'erreur ; barre latérale : `undefined` et aucune ligne de passage en agence tant que la demande est inconnue ; agence illisible : la coque ne la dit ni active ni suspendue, et les modules masqués ne réapparaissent pas ; abonnement : `'illisible'`, comme l'écran « Offre » ; prestataire : pas de compte quand les réglages sont illisibles ; administrateur d'agence : ne pas écrire « — » comme un nom ; tests : un cas 500 par écran, et le 401 de l'e-mail

## Contrat de données

Aucun changement d'API. Lus : `/api/auth/me`, `/api/agencies/{id}`, les demandes de passage, `/api/me/subscription`.

## Contraintes strictes (métier)

- « Illisible » n'est ni « vide » ni « non ».
- Une adresse reste ouverte même quand son entrée de menu ne s'affiche pas (ADR-0089 : les modules masqués ne touchent
  que l'affichage).

## Delta à produire

- [x] Vérification de l'e-mail : la connexion sur un 401 ou sans jeton, la page d'erreur sinon.
- [x] Barre latérale : `hasPendingUpgrade` à `undefined` quand la liste est illisible, et aucune ligne de passage.
- [x] Coque : `agencySuspended` à `undefined` et tous les modules masquables cachés quand l'agence est illisible.
- [x] Abonnement : `'illisible'`, dit par le bloc de l'écran « Offre » (`AbonnementIllisible`, désormais partagé).
- [x] Prestataire : pas de compte sans réglages lus.
- [x] Administrateur d'agence : une phrase d'accueil sans nom.

## Critères d'acceptation

- [x] AC1 — `/me` en 500 ou en panne réseau : aucune redirection ; en 401 : la connexion, intention gardée.
- [x] AC2 — Demandes de passage en 500 : aucune ligne de passage en agence dans la barre.
- [x] AC3 — Agence en 500 : ni bandeau de suspension ni `false`, et aucun module masquable au menu.
- [x] AC4 — Abonnement en 500 : une alerte ; sans abonnement (`null`) : ni bloc ni alerte.
- [x] AC5 — Réglages illisibles : les cinq lignes, aucun « n sur 5 ».
- [x] AC6 — Agence illisible à l'entrée de l'administrateur : « Votre espace est prêt », jamais « — ».

## Reste à faire

les pièces illisibles du prestataire, où l'assurance envoyée se lit encore « Facultative » et compte comme à faire

## Hors périmètre

- La barre d'onglets des Rapports (`lib/rapports/contexte-serveur.ts`), qui relit l'agence elle-même et rend encore les
  onglets d'un module masqué quand elle est illisible.
- Les autres entrées de la dette de `pages-serveur-chemin-d-erreur.test.ts`.

## Notes d'implémentation

- Hypothèse : quand l'agence est illisible, on ne sait pas quels modules elle retire. Pour qu'aucun ne réapparaisse, la
  coque les masque tous les six, le temps de la panne.
- La phrase sans nom est une clé neuve, `agency.onboarding.welcome.bodyNoName`, sur le modèle de `titleNoName`. Le
  wolof porte le texte français.
- Avant correctif, 12 tests rouges sur 99 ; après, 99 verts. Ablation des sources : les 12 mêmes rouges.
- La dette de la garde passe de 11 à 7.
