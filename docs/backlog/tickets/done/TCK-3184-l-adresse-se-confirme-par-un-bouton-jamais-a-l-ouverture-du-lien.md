---
id: TCK-3184
title: "L'adresse email se confirme par un bouton, jamais à l'ouverture du lien"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-264--routes-get-qui-écrivent"
tags: [auth, securite, pistes]
---

## Objectif utilisateur

Seul le titulaire d'une boîte confirme son adresse ; un robot qui ouvre le lien pour l'inspecter ne le fait plus à sa place.

## Contexte

Réf : **P264.04** du fichier de pistes.

**Décision du porteur** : « la page du lien n'écrit rien à son rendu : un bouton « Confirmer mon adresse » envoie un `POST` signé, et `GET` comme `HEAD` ne vérifient plus rien sur l'API ; les liens déjà envoyés mènent à ce bouton ; test : rendre la page ne fait aucun appel d'écriture »

## Contrat de données

- `POST /api/auth/verify-email/{id}/{hash}`, signé comme avant. `GET` et `HEAD` : 405, sans effet.

## Contraintes strictes (métier)

- Le lien vaut toujours sans session (TCK-624), et un lien déjà envoyé sert encore : la signature ne porte pas la méthode.
- Une fois l'adresse confirmée, une session ouverte relit son compte (TCK-2162).

## Delta à produire

- [x] Route en `POST`.
- [x] La page du lien rend un bouton « Confirmer mon adresse », et n'appelle rien à son rendu.
- [x] Refus (403) : demander un nouveau lien. Autre erreur : le message, et le bouton reste.

## Critères d'acceptation

- [x] AC1 — `GET` et `HEAD` sur le lien signé : rien de vérifié, aucun événement ; le même lien en `POST` vérifie.
- [x] AC2 — Rendre la page ne fait aucun appel, avec ou sans session.
- [x] AC3 — Le bouton envoie le lien signé en `POST` ; connecté, le compte est relu ; sinon, la connexion est proposée.

## Hors périmètre

- Un robot qui exécute les scripts et presse le bouton.

## Notes d'implémentation

- Ablation : un appel remis au rendu de la page, AC2 rougit.
- La confirmation part du navigateur : la borne de débit (6 par minute) compte donc l'adresse de la personne, non plus
  celle du serveur du front.
- Une panne passagère affichait « Vérification impossible, ce lien a expiré » : seul un 403 le dit désormais.
- Déployer l'API avant le front rend un 405 à l'ancienne page, qui affiche « Vérification impossible » : les deux vont ensemble.
- Les cinq textes `confirm*` d'`auth.verifyEmailLink` sont en français dans `wo.json`, à traduire.
