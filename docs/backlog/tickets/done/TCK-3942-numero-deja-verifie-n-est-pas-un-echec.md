---
id: TCK-3942
title: "Un numéro déjà vérifié n'est plus un échec sur les écrans du profil et de la publication"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3938]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, onboarding, profil, publication, phone, otp, pistes]
---

## Objectif utilisateur

Une personne dont le numéro est déjà vérifié avance, au lieu de lire « Ce numéro est déjà vérifié. » en erreur.

## Contexte

Réf : **P340.04** du fichier de pistes. L'API rend 422 `phone.already_verified` quand une première réponse s'est perdue, ou quand le numéro a été vérifié dans un autre onglet. Cinq écrans restaient sur la saisie du code ; la feuille de publication ne publiait pas.

## Contraintes strictes

- L'API reste seule juge et ne change pas.
- Aucun texte neuf, et aucun « code envoyé » quand aucun code n'est parti.

## Delta à produire

- `EtapePro`, `FeuilleDePublication`, `CoordonneesPublication`, `ProfileContactSection`, `PhoneVerificationSection` : le refus, à l'envoi comme à la vérification, relit le compte et suit le chemin d'une vérification réussie.
- `actions/security.ts` : ce refus rafraîchit aussi le cadre du profil (« À régler »).

## Tests

- `numero-deja-verifie.tck-3942.test.tsx` : cinq écrans, deux moments, compte illisible, et une garde : tout écran qui demande ou vérifie un code lit ce refus.
- `security.numero-deja-verifie.tck-3942.test.ts`.

## Notes d'implémentation

- 11 cas sur 12 rouges avant ; le douzième (compte illisible) est un témoin.
- Profil et Sécurité lisent le compte relu, sans se dire vérifiés d'eux-mêmes : le numéro a pu changer ailleurs. Compte illisible : le refus reste affiché.
- Coordonnées de publication, à l'envoi : la case WhatsApp laissée vide n'est pas enregistrée, elle effacerait un « oui » donné dans l'autre onglet.
