---
id: TCK-3994
title: "Réserver avec un compte à double authentification se fait dans le tunnel, et le message à l'hôte survit à une connexion"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2510, TCK-2601, TCK-3951]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, bookings, auth, pistes]
---

## Objectif utilisateur

Un visiteur dont le compte demande un second code, ou des conditions à accepter, finit sa demande sans quitter la page. S'il doit tout de même passer par la connexion, il retrouve son message.

## Contexte

Réf : **P340.06** du fichier de pistes. TCK-2510 renvoyait ces cas à la connexion plutôt que d'en recopier les écrans. Depuis TCK-2601, `useEntreeParTelephone` les porte.

## Décision du porteur

le tunnel de réservation prend `useEntreeParTelephone`, comme la feuille de publication : second facteur et conditions se font sur place, avec les mêmes preuves ; pour une session expirée et quand la connexion par numéro est éteinte, le message à l'hôte est gardé dans `sessionStorage` pour ce bien, et effacé à la reprise ; la case des conditions se recoche ; tests : `requires_2fa` → second code dans le tunnel, puis un seul envoi, message compris ; 401 → connexion, retour, message rendu, case décochée ; autre bien → message absent ; les envois attendent toujours la place du compte (TCK-3951) ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] Le tunnel prend `useEntreeParTelephone` ; `useIdentiteParTelephone` disparaît.
- [x] Étapes des conditions du compte et du second facteur dans le tunnel, code de récupération compris.
- [x] Le message à l'hôte est gardé pour ce bien pendant tout détour par la connexion, puis oublié à la reprise.
- [x] Les refus de numéro et de code sont ceux de la connexion : indicatif non servi, délai avant un nouvel essai.

## Critères d'acceptation

- [x] AC1 — `requires_2fa` → second code dans le tunnel, un seul envoi, message compris.
- [x] AC2 — conditions du compte → acceptées sur place avec leur version, un seul envoi.
- [x] AC3 — 401 à l'envoi → connexion ; au retour, message rendu et case décochée.
- [x] AC4 — autre bien → message absent.
- [x] AC5 — l'envoi attend toujours de savoir qui est le compte (TCK-3951).

## Hypothèses

- Le texte de la connexion pour un indicatif non servi dit « Utilisez plutôt un e-mail ». Le tunnel n'a pas cette voie : il ajoute sous ce refus le lien existant « Utiliser un e-mail et un mot de passe », qui mène à la connexion.
- La case des conditions de la demande et celles du compte restent deux gestes : la seconde porte une version que l'API enregistre.

## Hors périmètre

- L'API et la connexion ne changent pas.

## Notes d'implémentation

- L'envoi se déclenche sur un compteur de connexions, pas sur l'arrivée du compte : `openSession` change le compte avant que l'automate ne rende la main.
- La page des réservations reçoit l'espace de textes `auth` (environ 4,6 Ko compressés), sous son plafond.
- Ablations : message non gardé → 3 rouges ; bien ignoré → 1 ; second facteur non joint → 1 ; envoi non armé → 2.
