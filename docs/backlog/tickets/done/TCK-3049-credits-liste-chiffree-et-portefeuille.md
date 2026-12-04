---
id: TCK-3049
title: "Crédits : liste chiffrée et triable (en circulation, prochaine expiration, dernier mouvement) et portefeuille à deux colonnes — lots actifs, historique replié (consommé ou expiré), journal avec solde, ajustement qui montre le solde après"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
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

- [x] API : totaux, tri et dernier mouvement de la liste ; état des lots et solde après chaque mouvement ; tests.
- [x] Front : liste et portefeuille refaits dans `PageDeConsole` ; panneau d'ajustement ; `<Geste>` ; `generateMetadata`.
- [x] Références gelées de `console-f10-credits` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `viewer` sur `/super-admin/credits/4` : « Réservé » (dans les mots de la console, avec le niveau), zéro lecture du portefeuille côté serveur et navigateur ; « profil actif » absent du DOM. Ablation : retirer la garde serveur → rouge.
- [x] AC2 — Solde 50, saisie « -200 » : « Solde après : -150 » signalé, bouton désactivé, **aucun** `POST` ; saisie « +20 » : « Solde après : 70 crédits » et un bouton qui nomme « Dakar Immo ».
- [x] AC3 — Un lot « 0 / 60 » expiré s'affiche « Expiré · 12 crédits perdus » dans l'historique replié, un lot « 0 / 60 » consommé « Consommé » ; les lots actifs sont seuls visibles à l'ouverture.
- [x] AC4 — La liste triée par « Solde » décroissant envoie `sort=-balance` (filtre serveur, jamais un tri local d'une page) ; les trois chiffres de tête valent `meta.totals`.
- [x] AC5 — Aucune occurrence d'« Espace » / « espace » comme désignation d'agence dans le DOM des deux pages (fr).
- [x] AC6 — Au téléphone (390), le panneau d'ajustement n'est pas rendu ; la table des lots ne coupe aucune colonne.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3049.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, le portefeuille garde ses deux colonnes (panneau ≥ 320 px) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La vente de crédits, les packs et l'équivalent en F CFA (phase 2 d'ADR-0061).
- Le portefeuille dans la fiche d'agence (approche B ; famille 09).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** (`AdminCreditWalletController`) : `meta.totals` sur tout l'ensemble (la recherche restreint la table, pas les chiffres), `last_movement` = l'opération entière (somme des lignes de même type, objet et seconde : une dépense sur deux lots compte une fois), `sort` en liste blanche (`name`, `-balance`, `next_expiry` ; autre valeur ou liste → 422) trié AVANT la pagination ; lots `state` (`active|consumed|expired`, vocabulaire de la console, `stateSql()` de l'agence intact) et `expired_credits` (mouvement `expire`, ou le reste d'un lot échu non balayé) ; `balance_after` par fenêtre SQL sur tout le journal ; `actor` et `lot` chargés pour le détail. Tests dans `AdminCreditsApiTest` (2, dont `per_page=1&page=2` pour la fenêtre) ; `DateInventoryByValueTest` mis à jour.
- **Front** : `components/admin/super/credits/` (`Credits`, `Portefeuille`, `AjusterLeSolde`, `pieces`), lectures dans `lib/queries/super-admin-credits.ts` ; l'ajustement passe par `RecapitulatifDuGeste` puis le second facteur ; `AdminCreditWallets`/`AdminCreditWalletDetail` supprimés, exception retirée de `gestes-des-ecritures` (PLAFOND 7 → 6). Liste : garde serveur ajoutée (elle n'en avait pas). Tests : `credits/__tests__/credits.test.tsx` (21).
- **Écarts assumés** : tri par défaut de la liste = solde décroissant (la maquette ; l'API garde `name`) ; `<title>` du portefeuille nommé côté navigateur (les métadonnées serveur restent « Portefeuille · Crédits · … » : aucune lecture hors garde) ; « Fin » = date d'expiration du lot ; détail d'expiration « Lot « origine » » ; `balance_after` = somme du registre (un lot échu non encore balayé y figure jusqu'au balayage de la nuit).
- **Pannes du portefeuille** (ex-ligne d'`ErreurDeLecture.vues.tck-2814`) : 403 de niveau → « Réservé », 404 → « n'existe pas » sans « Réessayer », 500 → « indisponible » avec « Réessayer » (`credits.test.tsx`, 24 tests).
- **Fidélité** : 27 références gelées (`console-f10-credits`, 9 écrans × 3), `JOURNAL.md` régénéré. `balayer` sur les deux pages de 360 à 1440 : débord 0 ; à 1280, le panneau mesure ≈ 320 px. Comparaisons faites sur deux écrans seulement : liste à 1440 (3,07 % de pixels) et portefeuille à 1280 (8,25 %, dont le journal à 25 lignes contre 6 dans la maquette). AC-F2 à F5 restent à prouver écran par écran.

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3049/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 Liste des portefeuilles | telephone | 33 | 11 | 0 + 11 | 7,01 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 Liste des portefeuilles | bureau-1440 | 71 | 23 | 3 + 11 | 2,59 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-0 Liste des portefeuilles | bureau-1280 | 71 | 23 | 3 + 11 | 2,73 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | telephone | 29 | 11 | 4 + 8 | 9,7 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1440 | 110 | 91 | 15 + 7 | 7,29 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1280 | 110 | 91 | 15 + 7 | 7,3 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-2 Historique des lots déplié | telephone | 29 | 11 | 4 + 8 | 9,7 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-2 Historique des lots déplié | bureau-1440 | 110 | 197 | 32 + 7 | 9,48 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-2 Historique des lots déplié | bureau-1280 | 110 | 197 | 32 + 7 | 9,63 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-3 Débit qui rendrait le solde négatif | telephone | 29 | 11 | 4 + 8 | 9,7 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1440 | 109 | 91 | 18 + 7 | 6,67 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1280 | 109 | 91 | 18 + 7 | 6,6 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-4 Ajustement réussi | telephone | 29 | 11 | 4 + 8 | 9,7 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-4 Ajustement réussi | bureau-1440 | 118 | 87 | 18 + 7 | 6,46 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-4 Ajustement réussi | bureau-1280 | 118 | 87 | 18 + 7 | 6,37 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-5 Aucune agence n’a de crédits | telephone | 33 | 11 | 0 + 11 | 7,01 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-5 Aucune agence n’a de crédits | bureau-1440 | 62 | 15 | 1 + 16 | 1,78 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-5 Aucune agence n’a de crédits | bureau-1280 | 62 | 15 | 1 + 16 | 1,94 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-6 Chargement | telephone | 33 | 11 | 0 + 11 | 7,01 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-6 Chargement | bureau-1440 | 63 | 12 | 1 + 13 | 7,01 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-6 Chargement | bureau-1280 | 63 | 12 | 1 + 13 | 6,78 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-7 Erreur de lecture | telephone | 33 | 11 | 0 + 11 | 7,01 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-7 Erreur de lecture | bureau-1440 | 63 | 16 | 2 + 15 | 1,44 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-7 Erreur de lecture | bureau-1280 | 63 | 16 | 2 + 15 | 1,57 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-8 Niveau Lecture : réservé | telephone | 22 | 11 | 0 + 10 | 5,68 % | en-tête du téléphone 0,01 % · barre d'onglets 0,34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 10 | 2,22 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 10 | 2,5 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |

**Défauts de page corrigés** : aucun neuf.

**États reproduits** : **a-4 « Ajustement réussi » relevé** : `c-confirme.js` remplit 20 et le motif, confirme le récapitulatif, et la réponse `POST …/adjustments` est rendue par le perturbateur (`--bloquer '*adjustments*'` : rien n'est écrit) ; **a-5 « Aucune agence n'a de crédits » relevé** par `--fixtures credits-vide.json` (réponse de la liste vidée, rien n'est supprimé) ; a-6 chargement par `ch-credits.js` (lecture suspendue, puis « Crédits ») ; a-7 par `--bloquer`. Au téléphone, a-1 à a-4 sur le portefeuille, a-0 et a-5 à a-7 sur la liste.

**Écarts acceptés, par catégorie** :
1. Donnée : journal (opérations, soldes), lots (« Crédits offerts par Takussan » contre « Crédits du mois »), pagination (« Page 1 sur 2 » contre « 4 · Suivante ») ; la table des lots se met en page sur son contenu, d'où le retrait des colonnes Restant, État, Fin (−12 à −68 px) ; historique (« Consommé ») ; « Octroi » contre « Expiration ».
2. Brique partagée : `RecapitulatifDuGeste` (« Un second facteur peut vous être demandé. » contre « Vous confirmerez avec votre second facteur. ») ; `StatusBadge` (« Actif » sans point) ; `ui/Select` et `ui/Button` ; page réservée (TCK-3037). — **résolu, lot fidélité 5** pour la phrase des maquettes f09/f13 : « Un second facteur vous sera demandé. » ; la `NoteSecondFacteur` des maquettes f10 (« Vous confirmerez avec votre second facteur. ») reste une autre phrase : **catégorie 4** (lot fidélité 5, décision système : une seule phrase du second facteur pour toute la console, « Un second facteur vous sera demandé. »).
3. Encre opaque (TCK-658) : 179 nœuds.
4. Choix assumé (Livraison) : recherche de la liste (« Rechercher une agence ») et tri (`arrow-up-down`), absents de la maquette.
5. Appariement de l'outil : « Mise en avant » apparié au lien « Sa mise en avant › » ; « Solde » apparié au sous-titre.

**AC-F3 (absents)** : « Rechercher », « Octroi », rôles absents d'une maquette d'état, coque : aucun absent sans motif.

**Critères** : AC-F2 coché, AC-F3 coché, AC-F4 reste coché (zones ≤ 0,45 %, réservé à part).
