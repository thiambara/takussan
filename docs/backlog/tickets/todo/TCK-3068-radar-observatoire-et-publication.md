---
id: TCK-3068
title: "Radar · Observatoire et publication au pixel : onglet et filtres dans l'adresse, « Voir le compte », Marché ouvert sur quatre chiffres-clés, sources disparues renvoyées aux Annonces ; liste de contrôle par annonce avant de publier"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3064, TCK-3065]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Que **chaque piste mène à un geste** — un compte à voir, une fiche à ouvrir, un bien à vérifier — et qu'avant un geste irréversible au nom d'une personne, le `super_admin` voie ce qui manque **avec son remède**, en tâches et non en erreurs ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **F**, décision **6a** ; ADR-0077 § 6, ADR-0079).

## Contrat de données

**Observatoire — lit** (inchangé, sauf `summary.median_days_online`, TCK-3064) : `GET observatory/advertisers` (dont `user_id`), `GET observatory?sections[]=…` (dont `summary`, `gone_sources` pour le compte du renvoi) ; le compte des sources disparues d'un bien public vient de `source_gone_online` (TCK-3064). **Adresse** : `?tab=advertisers|market&q=…&nature=…&since=…&type=…&contract=…&site=…&page=…`.

**Publication — lit et produit** (inchangé, `platform.radar.publish`) : `GET advertisers/{id}/publication-preview`, `POST …/publish` (idempotent), `GET …/published-message`, `POST …/publish-mandate` (drapeau `radar_mandate`, éteint), photos (`POST listings/{listing}/photos/fetch`, `POST/DELETE …/photos`).

**Gestes** : observatoire sous `platform.radar.operate` ; « Voir le compte › » vers `/super-admin/users/{user_id}`. Publication : la page est sous `platform.radar.publish` dans l'inventaire (TCK-3035) — la garde de TCK-3037 rend « Réservé » au `support` et au `viewer` **sans requête**.

## Direction UX / Artistique

- Maquettes de référence : `/fr/playground/maquettes?p=console-f12-observatoire&a=a`, écrans « Annonceurs (super-admin) », « Marché », « Marché vide », « Téléphone (lisible) », « Annonceurs (support : piste sans lien) » ; `?p=console-f12-publication&a=a`, écrans « Aperçu : une prête, une à compléter », « Confirmation », « Récapitulatif », « Réservé (support) » ; fichiers `…/pages/console/f12-observatoire.tsx`, `f12-publication.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Observatoire** : onglets Annonceurs · Marché (seul l'onglet actif interroge l'API, gardé) ; classement : nom en lien vers la fiche de l'annonceur ; « À proposer : passage en agence » suivi de **« Voir le compte › »** au `super_admin`, de « Piste relevée pour l'équipe commerciale » (sans lien) au `support`. **Tranché à la rédaction** : on suit la maquette — le lien au `super_admin` seul — bien que le `support` porte `platform.users.view` (ADR-0047) ; l'élargir au `support` est une décision du porteur.
- **Marché** : quatre chiffres-clés en tête (où il manque le plus, médiane au m², durée médiane en ligne, sources disparues), puis les tableaux ; « Sources disparues de biens publiés » **quitte** le Marché : le chiffre-clé et un renvoi « 2 biens à vérifier › » mènent à `/super-admin/radar?stage=source_gone` (TCK-3065).
- **Publication** : aperçu du compte inchangé ; **une liste de contrôle par annonce**, en ambre (`warning`), jamais en rouge : ✓ champs complets · ✓ quartier rattaché · ⚠ photos 0/1 minimum, chaque point non tenu avec son remède (« Récupérer les photos de la source », « Déposer des photos », « Corriger sur la fiche › » vers `/super-admin/radar/{id}`) ; confirmation qui compte ce qui sera créé ; récapitulatif « Ce qui existe désormais » et « Reste à faire ». La même liste, résumée, est sur la fiche de l'annonceur (TCK-3062).
- **« Réservé (support) »** : l'encart réservé neutre de TCK-3037, avec le retour à la fiche de l'annonceur.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Chiffres, annonceurs, biens de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Publication** (ADR-0077 § 6, ADR-0079) : rien n'est écrit avant la confirmation ; prise en charge exigée (« Prenez-le en charge pour déposer des photos et publier ») ; compte sans mot de passe, activation par code SMS ; « Elle ne se défait pas d'un clic » ; publication sous mandat derrière `radar_mandate` (éteint) avec sa propre confirmation ; idempotence gardée.
- **Le geste avant le lien**, trois niveaux : observatoire — `super_admin` voit « Voir le compte › », `support` la mention sans lien, `viewer` « Réservé » sans requête ; publication — `support` et `viewer` « Réservé » **sans** appel à `publication-preview` (ablation : monter la page avant la garde → le double reçoit l'appel → rouge).
- **Pas de régression** (inventaire « à garder » des §§ 5 et 8) : rang, nature, annonces (dont publiées), quartiers (« et 3 autres »), prix affichés par contrat, sites, piste commerciale ; recherche et filtre de nature ; filtres du Marché (vues depuis, type, contrat, site) ; cinq tableaux et leurs vides (« Les chiffres se remplissent avec la collecte automatique. ») ; « Titre construit » et son explication ; « Ressemble déjà à : le bien n° … » ; réserve de photos (0/20, ordre, retrait, progression) ; « déjà en ligne » et le second message.

## Delta à produire

- [x] `RadarObservatoire`, `ClassementAnnonceurs`, `MarcheRadar` : état dans l'adresse, lien de compte, chiffres-clés, renvoi des sources disparues.
- [x] `RadarPublication`, `CartePublication` : liste de contrôle et remèdes ; récapitulatif.
- [x] Références gelées de `console-f12-observatoire` et `console-f12-publication` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `?tab=market&type=apartment` ouvert dans un nouvel onglet rend l'onglet Marché filtré ; changer de filtre met l'adresse à jour.
- [x] AC2 — Un annonceur du classement avec `user_id = 42` et piste « compte » : au `super_admin`, un lien `/super-admin/users/42` « Voir le compte › » ; au `support`, aucun lien vers `/super-admin/users` dans la ligne (ablation : retirer le `<Geste>` → rouge).
- [x] AC3 — Marché : le tableau « Sources disparues de biens publiés » n'est plus rendu ; le renvoi a pour `href` `/super-admin/radar?stage=source_gone` et pour compte `source_gone_online`.
- [x] AC4 — Publication, une annonce sans photo et une complète : la première porte « ⚠ photos 0/1 » en `warning` (aucune classe `destructive`) avec « Récupérer les photos de la source » et « Déposer des photos » ; la seconde « ✓ » partout ; « Publier 1 annonce » ne coche que la prête.
- [x] AC5 — « Corriger sur la fiche › » mène à `/super-admin/radar/{id}` de l'annonce.
- [x] AC6 — `support` sur `/radar/advertisers/4/publish` : « Réservé » avec le retour à la fiche ; aucune requête `publication-preview`.
- [x] AC7 — Non-régression : `publication/__tests__/RadarPublication.test.tsx`, `RadarPublication.mandat.test.tsx`, `PhotosReserve.test.tsx`, `observatoire/__tests__/RadarObservatoire.test.tsx` gardés sans être affaiblis ; ce qu'ils ne couvrent pas parmi confirmation, récapitulatif, « déjà en ligne », mandat derrière le drapeau, prise en charge exigée, filtres du Marché, couvert par un test neuf nommé dans la PR.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3068.json` : les neuf écrans cités (cinq de l'observatoire, quatre de la publication), persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, le classement tient sans défilement horizontal (quartiers et prix tronqués) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Une carte de Dakar du marché (approche B, écartée).
- La publication en panneau depuis la fiche (approche B, écartée).
- « Signalée à l'équipe commerciale » comme geste (ambition de l'audit) : la mention seule.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Observatoire** (`PageDeConsole`, garde interne retirée : la garde de page rend « Réservé » avant montage) : `?tab=` et filtres (`q`, `nature`, `page`, `since`, `type`, `contract`, `site`) par `useVueDansLUrl` ; nom → fiche ; « Voir le compte › » gardé par la sentinelle `super_admin` (le `support`, qui porte `platform.users.view`, a la mention) ; `user_id` demandé, le numéro ne l’est plus ; quartiers « premier et N autres » tronqués.
- **Marché** : quatre chiffres-clés (manque, médiane au m² du groupe le plus fourni — pas de médiane de médianes —, `median_days_online`, `source_gone_online` du tableau de bord), renvoi `/super-admin/radar?stage=source_gone` ; `gone_sources` ni demandée ni rendue ; vide « Les chiffres se remplissent… » ; les comptes d’avant en une ligne.
- **Publication** : liste de contrôle par annonce (champs, quartier, photos, tout autre code), ambre, remèdes (gestes de la réserve déplacés dans le point — `ActionsDeLaReserve` —, « Corriger sur la fiche › ») ; « 1 prête sur 2 », barre du bas collante ; récapitulatif « Voir le compte › » et « Reste à faire ». « Réservé » : `PageReservee` reçoit un `retour` ; la garde de la coque le calcule (`ficheDeRetour`) — seule la page « Publier pour lui » en change, au seul `support` (test d’inventaire).
- Tests neufs : `RadarObservatoire.tck-3068.test.tsx` (10), `RadarPublication.tck-3068.test.tsx` (7). Ablations rouges : lien hors geste (AC2), garde de coque ouverte (AC6, la requête part), point en rouge (AC4), retour sans geste (viewer).
- Hérités modifiés au minimum : contrat (`fields`, `gone_sources`), testid `radar-publication-controles-<id>`, deux tests de refus interne remplacés par ceux de la garde.
- Écarts : tableau `ecarts_acceptes` de `fidelite/TCK-3068.json` (filtre « Depuis » du classement sans API, `FilterBar`, tableaux empilés, date d’accord absente de l’aperçu).

