---
id: TCK-3186
title: "HEAD sans effet, « Ouvert le … » sur le lien de paiement, et déconnexion sur un 401 seulement"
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
  features:
    - "docs/features.md#110-documents--contrats"
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#29-documentsharelink-"
    - "docs/models-spec.md#84-leasepaymentlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-264--routes-get-qui-écrivent"
tags: [partage, export, paiement, auth, pistes]
---

## Objectif utilisateur

Sonder un fichier ne le consomme pas ; l'agence sait si son lien de paiement a été ouvert ; une adresse piégée ne déconnecte personne.

## Contexte

Réf : **P264.06** du fichier de pistes.

**Décision du porteur** : « (1) une requête `HEAD` sur le téléchargement d'un lien de partage ne prend pas de place, et sur un export elle ne garde aucun fichier et n'écrit rien au journal, avec les mêmes contrôles et codes qu'en `GET` ; (2) la ligne de `docs/models-spec.md` est corrigée par la session, rien à y faire ; (3) l'agence lit « Ouvert le … » sur le lien de paiement, d'après `last_accessed_at` ; (4) `session-expired` relit la session et n'efface les cookies que si l'API rend 401 ; tests : `HEAD` puis `GET` sur un lien à une place → 200, session valide → cookies gardés »

## Contrat de données

- `GET /api/leases/{lease}/payments` : `payment_link_opened_at` (instant ou `null`), pour qui peut relancer l'échéance
  (`LeasePaymentPolicy::remind`) seulement ; absente pour le locataire et le bailleur.
- `GET /api/auth/session-expired` (route du front) : 401 de l'API → cookies effacés ; sinon, retour à `/app`.

## Contraintes strictes (métier)

- `HEAD` garde les contrôles et les codes du `GET` (403, 404, 410).
- Le lien de paiement ne sort pas plus qu'avant : ni jeton, ni nombre d'ouvertures.

## Delta à produire

- [x] `HEAD` sur un téléchargement partagé, un export, et le retéléchargement d'un export gardé : rien d'écrit.
- [x] « Ouvert le … » sous « Copier le lien de paiement », dans l'échéancier du bail.
- [x] `session-expired` relit la session avant d'effacer.

## Critères d'acceptation

- [x] AC1 — Lien à une place : `HEAD`, puis `GET` → 200 ; ensuite `HEAD` → 410.
- [x] AC2 — `HEAD` sur un export : aucun fichier gardé, aucune ligne au journal ; 403 et 404 inchangés.
- [x] AC3 — L'agence lit la dernière ouverture du lien en cours ; un lien régénéré repart à vide ; une requête par page.
- [x] AC4 — Session valide, ou API en panne : les cookies restent. 401 : ils tombent.

## Hors périmètre

- Point (2) de la décision : la ligne de `docs/models-spec.md`, corrigée par la session.
- Un aperçu de lien par une messagerie, qui compte comme une ouverture s'il lit la page de paiement.

## Notes d'implémentation

- Ablation : la condition `remind` retirée, le locataire reçoit la clé et AC3 rougit. Les autres tests étaient rouges
  avant le correctif, qui n'est que la condition qu'ils jugent.
- Si la session de l'opérateur est morte, celle d'impersonation tombe avec elle : son témoin laissé seul ferait passer
  la connexion par le relais en lecture seule.
- `lienOuvertLe` est en français dans `wo.json`, à traduire.
