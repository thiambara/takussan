---
id: TCK-3049
title: "Crédits : liste chiffrée et triable (en circulation, prochaine expiration, dernier mouvement) et portefeuille à deux colonnes — lots actifs, historique replié (consommé ou expiré), journal avec solde, ajustement qui montre le solde après"
status: todo
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3041]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#crédits-despace-et-boost--tck-633-adr-0061"
tags: [front, back, console, super-admin, argent, credits, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin voit d'un coup combien de crédits circulent et quand ils expirent, ouvre le portefeuille d'une agence et y distingue les lots vivants de l'historique (dépensés ou perdus à l'expiration), et voit **le solde après** avant d'écrire un ajustement — un « -200 » tapé pour « -20 » se voit avant de partir. Chantier G de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#4-crédits--super-admincredits-et-creditsagencyid), décision **3a** retenue (Crédits et Mise en avant, deux entrées liées).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). `admin-credits.php` (`super_admin` seul) : `GET credit-wallets` (recherche `search`, tri par nom, `credit_balance`, prochaine expiration ; 25 par page), `GET credit-wallets/{agency}` (`agency {id, name, status}`, `balance`, `lots`, `movements` paginés), `POST credit-wallets/{agency}/adjustments` (second facteur ; un débit au-delà du solde → **422 `credits.insufficient`** avec `missing` et `balance` — la règle « solde négatif refusé » existe côté serveur). Les crédits ne sont pas des montants (ADR-0061).

**API (prescriptif, additif) :**

1. `credit-wallets` index : `meta.totals: {in_circulation, agencies_with_balance, next_expiry: {date, credits} | null}` (sur tout l'ensemble, pas la page) ; par ligne `last_movement: {at, kind, credits} | null` ; `sort` en liste blanche `name` (défaut), `-balance`, `next_expiry`.
2. `credit-wallets/{agency}` : chaque lot gagne `state: active | consumed | expired` et `expired_credits` (crédits perdus à l'expiration) ; chaque mouvement gagne `balance_after` (solde de l'agence après le mouvement, calculé en SQL par fenêtre, pas en PHP).
3. Tests : la classe du module (ADR-0140) — un lot expiré à moitié consommé rend `expired` et `expired_credits` = le reste ; `balance_after` du dernier mouvement = `balance` ; tri.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-credits&a=a` — écrans « Liste des portefeuilles », « Portefeuille de Dakar Immo (+20 en saisie) », « Historique des lots déplié », « Débit qui rendrait le solde négatif », « Ajustement réussi », « Aucune agence n'a de crédits », « Chargement », « Erreur de lecture », « Niveau Lecture : réservé » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Crédits », sous-titre « Crédits offerts aux agences pour la mise en avant. », lien « Mise en avant › ».
- **Liste** : chiffres En circulation · Expirent le <date> · Agences avec un solde ; recherche libellée ; table **triable** Agence · Solde · Prochaine expiration · Dernier mouvement · chevron.
- **Portefeuille** (`/credits/[agencyId]`) : fil « Crédits › Dakar Immo » (plus le bouton « Tous les portefeuilles » ni la répétition du titre de la liste), lien vers la fiche de l'agence et « Sa mise en avant › » ; colonne gauche : lots **actifs** (Origine · Motif · Restant · État · Fin), puis « Historique des lots » **replié** (pastilles Consommé / Expiré, crédits perdus dits), puis le journal paginé (Date · Opération · Détail · Crédits · Solde) ; colonne droite : panneau « Ajuster le solde » (« Montant en crédits », « Motif (obligatoire) », « Solde après » qui suit la saisie, bouton qui nomme l'agence) → second facteur.
- **Débit trop grand** : refusé **avant l'envoi** (« Solde après » négatif, message de la maquette) ; si l'API rend quand même `credits.insufficient`, le même message, jamais le `message` brut.
- « Agence » partout (plus « espace », y compris `superAdmin.boosts.colAgency`) ; crédits jamais en F.
- **Téléphone** : liste et formulaire lisibles ; la table des lots en lignes (plus de « Mot… » coupé) ; **ajustement non proposé** au téléphone.
- `<title>` « Crédits · Console Takussan » et « Dakar Immo · Crédits · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms, soldes, dates | ceux de l'API | donnée |
| « règle à confirmer côté API » (débit négatif) | confirmée : 422 `credits.insufficient` existe ; le front l'anticipe et la traduit | donnée, relevé du 2026-12-03 |
| Ajustement au téléphone (si la maquette le montre) | non rendu | Tranché à la rédaction : aucun geste d'argent au téléphone (audit 10, § Navigation) |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `/credits` et `/credits/[agencyId]` sont `'super_admin'` ; « Réservé » de TCK-3037 pour `viewer` et `support` (côté serveur pour le portefeuille, page serveur) — il remplace « Votre profil actif ne permet pas d'ouvrir ce contenu. » ; le panneau d'ajustement passe par `<Geste>` ; `AdminCreditWallets` et `AdminCreditWalletDetail` quittent la liste d'exceptions de la garde à cliquet.
- **Pas de régression** (inventaire de l'audit) : recherche (libellé visible, envoi par bouton) ; 25 par page ; état vide « Aucune agence n'a encore de crédits. » ; refus, introuvable et panne distingués (`DataState` + `erreurBrute`) ; montant entier non nul, motif ≥ 5 caractères, exemples utiles (« Ex. : crédits offerts après un double prélèvement »), retour « Ajustement enregistré. » ; lots Origine (« Crédits offerts par Takussan », « Offre de bienvenue ») · Restant / initial · Expiration · Motif ; journal Date · Opération · Crédits · Motif, paginé.

## Delta à produire

- [ ] API : totaux, tri et dernier mouvement de la liste ; état des lots et solde après chaque mouvement ; tests.
- [ ] Front : liste et portefeuille refaits dans `PageDeConsole` ; panneau d'ajustement ; `<Geste>` ; `generateMetadata`.
- [ ] Références gelées de `console-f10-credits` a=a et entrée dans `references/retenues.json`.
- [ ] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — `viewer` sur `/super-admin/credits/4` : « Réservé » (dans les mots de la console, avec le niveau), zéro lecture du portefeuille côté serveur et navigateur ; « profil actif » absent du DOM. Ablation : retirer la garde serveur → rouge.
- [ ] AC2 — Solde 50, saisie « -200 » : « Solde après : -150 » signalé, bouton désactivé, **aucun** `POST` ; saisie « +20 » : « Solde après : 70 crédits » et un bouton qui nomme « Dakar Immo ».
- [ ] AC3 — Un lot « 0 / 60 » expiré s'affiche « Expiré · 12 crédits perdus » dans l'historique replié, un lot « 0 / 60 » consommé « Consommé » ; les lots actifs sont seuls visibles à l'ouverture.
- [ ] AC4 — La liste triée par « Solde » décroissant envoie `sort=-balance` (filtre serveur, jamais un tri local d'une page) ; les trois chiffres de tête valent `meta.totals`.
- [ ] AC5 — Aucune occurrence d'« Espace » / « espace » comme désignation d'agence dans le DOM des deux pages (fr).
- [ ] AC6 — Au téléphone (390), le panneau d'ajustement n'est pas rendu ; la table des lots ne coupe aucune colonne.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3049.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, le portefeuille garde ses deux colonnes (panneau ≥ 320 px) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La vente de crédits, les packs et l'équivalent en F CFA (phase 2 d'ADR-0061).
- Le portefeuille dans la fiche d'agence (approche B ; famille 09).

## Notes d'implémentation

_(à remplir par implementing-specs)_
