---
id: TCK-3067
title: "Radar · Collecte au pixel : trois onglets (Sites · Cibles · Révisions de l'IA), tête d'état du mécanisme, sites en lignes dépliables, synthèse des 7 jours, « Lancer un passage » sur un site allumé, entonnoir par cible"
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

Le `super_admin` règle **un seul mécanisme sur une seule page** — quels sites sont lus, ce que la collecte cherche, ce que l'IA a changé — et voit d'un coup d'œil **si la collecte tourne et ce qu'elle rapporte** ; le `support` lit d'un coup ce qui est cherché et où ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **E**, décision **2a** ; ADR-0142 § 4 amendé).

## Contrat de données

**Lit** : `GET crawl/sources` (avec `last_run`, `new_last_7_days`, `active_targets_reading`), `GET crawl/summary?days=7`, `GET crawl/runs` (TCK-3064) ; `GET demand`, `GET targets` (avec `funnel`), `GET targets/{id}`, `GET targets/{id}/listings`, `GET targets/revisions`. **Produit** (inchangé, `platform.radar.publish`) : `PATCH crawl/sources/{site}`, `POST crawl/sources/{site}/run`, `PATCH demand`, `POST demand/refresh`, `POST/PATCH/DELETE targets`, `POST targets/revisions/{revision}/revert`.

**Ce qui nourrit quoi** : tête d'état — sites allumés / total de `crawl/sources` (`enabled`), cibles et cibles actives par `GET targets?filter[status]=active&per_page=1` (`total`) et le total sans filtre, état de la demande par `GET demand` ; colonne « Sites » d'une cible — son critère `sites` (`criteria.sites`, vide = tous) croisé avec les sites **allumés** de `crawl/sources`, la même règle que `active_targets_reading` (TCK-3064) lue de l'autre côté.

**Routes** : les adresses restent (`/super-admin/radar/collecte`, `/radar/targets`, `/radar/targets/[id]`, `/radar/targets/revisions`) et deviennent les trois onglets de `SousNavigation` (TCK-3037), déjà rangés sous « Collecte » par l'inventaire (TCK-3035) ; la fiche d'une cible allume « Collecte » et l'onglet « Cibles ».

**Gestes** : page sous `platform.radar.operate` ; tout réglage, « Allumer » / « Éteindre », « Lancer un passage », « Nouvelle cible », gestes de la fiche d'une cible, gestes de la demande et « Défaire » sous `<Geste geste="platform.radar.publish">` (ce qui ne déclare aucun geste aujourd'hui, `PanneauCible.tsx` compris, passe par `usePeutAgir`).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-collecte&a=a`, écrans « Sites (super-admin), Expat-Dakar déplié », « Sites (support, lecture) », « Cibles (super-admin) », « Fiche d'une cible », « Panneau « Nouvelle cible » », « Révisions de l'IA », « Site ciblé sans cible active (CoinAfrique) », « Cibles : la demande dépliée (super-admin) », « Téléphone (lisible) » ; fichiers `…/pages/console/f12-collecte.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Tête d'état commune** aux trois onglets : « 1 site allumé sur 2 · 3 cibles dont 2 actives · demande éteinte ».
- **Sites** : synthèse des 7 derniers jours (passages, cartes lues, neuves, publiées depuis les neuves) ; une ligne par site (état, « au nom de … », portée, fréquence, dernier passage et son issue, neuves sur 7 jours) qui **se déplie sur ses réglages au `super_admin`** ; « Allumer » seul bouton plein ; **« Lancer un passage » dans le menu du site, seulement sur un site allumé**, libellé « en votre nom, sur le budget d'IA » ; avertissement « Portée ciblée sans cible active : ce site n'apportera aucune annonce neuve · Poser une cible » quand `active_targets_reading = 0` ; table des passages avec « Nouvelles : 6 › » vers `/super-admin/radar?stage=all&run=<id>` (TCK-3065) et une aide sur « Cartes », « Instantanés », « Hors cible ».
- **Cibles** : la demande **repliée en une ligne** (« Cibles tirées de la demande : éteinte · dernier passage … · Historique ») qui se déplie, au `super_admin`, sur son détail et ses gestes ; table avec **entonnoir** Trouvées · Relues · Contactées · Publiées et colonne « Sites » ; origine « Posée par l'équipe » / « Tirée de la demande » (jamais « Opérateur ») ; « Nouvelle cible » au `super_admin`.
- **Révisions de l'IA** : la page d'aujourd'hui dans l'onglet.
- **`support`** : le sous-titre de la page **reste** (« Les sites lus d'office, et chacun de leurs passages. »), la phrase de lecture seule vient **à côté** ; aucun dépli de réglage.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Sites, chiffres de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **ADR-0080 et ADR-0087 inchangés** : allumer fait de l'opérateur celui au nom duquel l'IA est appelée, et l'écran le dit **avant** le geste ; « Allumée sans opérateur : aucun passage ne part… » gardé.
- **Tranché à la rédaction** : « Lancer un passage » n'est plus **offert** sur un site éteint (le front) ; l'API n'est pas modifiée (`RadarCrawlScheduler::startManually` accepte encore un site éteint : un essai avant allumage reste possible par l'API, et la décision de le refuser revient au porteur).
- **Le geste avant le lien**, trois niveaux : `super_admin` voit dépli, « Allumer », menu, « Nouvelle cible », « Défaire », gestes de la demande ; `support` ne voit **aucun** d'eux ; `viewer` lit « Réservé » sans requête.
- **Pas de régression** (inventaire « à garder » des §§ 6-7) : réglages d'un site (portée et son explication, découverte et « Ce site ne propose pas de sitemap… », fréquence 60 à 10 080, pages 1 à 20, URL de départ 10 au plus sur les hôtes permis, valeur par défaut rappelée) ; 11 motifs d'arrêt traduits ; états des passages ; encart de la demande (états bloquants, 8 issues traduites, « Reprendre en mon nom », « Rafraîchir maintenant », avertissement de coût) ; filtres des cibles (état, origine) ; panneau de cible (critères du référentiel, aperçu en phrase, « … l'épinglera », refus d'un doublon de cible avec lien) ; fiche d'une cible (résumé en une phrase, Régler, Pause/Reprendre, Épingler, Retirer avec confirmation, chiffres, annonces trouvées paginées) ; révisions (opérations, motifs, écartées, « Défaire » et le 409 `revision_superseded` expliqué).

## Delta à produire

- [x] `RadarCollecte` refaite (lignes dépliables, synthèse, menu, avertissement) ; `RadarCibles` et `EncartDemande` (repli, entonnoir, Sites, libellés d'origine) ; `RadarCibleFiche` et `RevisionsDemande` sous la tête commune.
- [x] `SousNavigation` Sites · Cibles · Révisions de l'IA ; « Collecte » allumée sur les quatre adresses.
- [x] Références gelées de `console-f12-collecte` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Site éteint : aucun « Lancer un passage » dans le DOM ; site allumé : présent dans le menu du site avec « en votre nom, sur le budget d'IA » ; ablation : rendre le geste sans tester `enabled` → rouge.
- [x] AC2 — **Geste, trois niveaux** : au `support`, aucun bouton « Allumer », « Éteindre », « Nouvelle cible », « Défaire », ni dépli de réglage (requêtes par rôle) ; ablation : retirer le `<Geste>` de « Nouvelle cible » → le test du `support` rougit ; au `super_admin`, tous ; `viewer` : « Réservé », aucune requête `radar/*` (ablation : monter la page avant la garde → rouge).
- [x] AC3 — `active_targets_reading = 0` sur un site en portée ciblée : l'avertissement est rendu avec « Poser une cible » (au `super_admin` ; au `support`, l'avertissement sans le bouton).
- [x] AC4 — La synthèse rend les sommes de `crawl/summary` ; « Nouvelles : 6 › » a pour `href` `/super-admin/radar?stage=all&run=<id>`.
- [x] AC5 — Table des cibles : colonnes Trouvées · Relues · Contactées · Publiées depuis `funnel` ; le mot « Opérateur » n'apparaît pas comme origine.
- [x] AC6 — `/super-admin/radar/targets/12` allume l'entrée « Collecte » de la colonne et l'onglet « Cibles ».
- [x] AC7 — `support` : le sous-titre de la page est rendu **et** la phrase de lecture seule.
- [x] AC8 — Non-régression : `collecte/__tests__/RadarCollecte.test.tsx`, `RadarCollecte.tck-2438`, `.tck-2467`, `.tck-2469`, `cibles/__tests__/RadarCibles.test.tsx`, `RadarCibleFiche.test.tsx`, `RevisionsDemande.test.tsx`, `EncartDemande.test.tsx` gardés sans être affaiblis ; le panneau de cible (`PanneauCible`, aucun test propre au 2026-12-03 : aperçu en phrase, « … l'épinglera », refus d'une cible en double avec lien) couvert par un test neuf nommé dans la PR.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3067.json` : les neuf écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, tête d'état), alias ; références gelées par ce ticket.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table des passages tient sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le refus côté API d'un passage sur un site éteint (tranché ci-dessus).
- Cibles en panneau latéral (approche C, écartée).

## Notes d'implémentation

_(à remplir par implementing-specs)_

> **Relevé de TCK-3064 (2026-12-03, ajout de la session)** : l'entonnoir des cibles et le rendement par site ne reviennent que sur demande — `include=funnel` (`GET admin/radar/targets`) et `include=yield` (`GET admin/radar/crawl/sources`). Les sources disparues : `filter[source_gone]=1` sur `GET admin/radar/listings`.

## Livraison

- **Collecte à trois onglets** : `collecte/TeteDeLaCollecte.tsx` (état du mécanisme, `SousNavigation` à comptes, sous-titre + lecture seule), `LigneDuSite.tsx` (ligne dépliable, menu « ⋯ » du site allumé, avertissement « Portée ciblée sans cible active »), `SyntheseDeLaCollecte.tsx` (`crawl/summary?days=7`), `PassagesDeLaCollecte.tsx` (« 6 › » → `hrefDesAnnonces({ filtre: 'all', passage })`). Cibles : entonnoir (`include=funnel`), « lue par », origines « Posée par l'équipe / Tirée de la demande », demande repliée en une ligne (dépli au `super_admin`). Fiche et Révisions sous la même tête.
- **Défaut corrigé en chemin** : `fetchRadarCrawlSummary` passait `days` par `buildQueryString`, qui le laissait tomber (le test AC4 l'a vu).
- **Tests** : `Collecte.tck-3067.test.tsx` (17, harnais `rendre`/`doublerLApi`) et `PanneauCible.test.tsx` (4, AC8) ; les 8 fichiers anciens adaptés au dépli/menu, sans retrait d'assertion d'écriture. Le viewer de `RadarCibles.test.tsx` passe par `GardeDePageDeConsole`.
- **Ablations (rouge puis md5 restauré)** : `{source.enabled ? …}` → `true` (AC1) ; `<Geste>` de « Nouvelle cible » retiré (AC2 support) ; page montée avant `garderPageDeConsole` (AC2 viewer).
- **Écart assumé (AC2)** : le support n'a plus de dépli. Portée et découverte se lisent dans la ligne du site ; les URL de départ ne se lisent plus (tck-2438 AC5 réécrit en absence de champ).
- **Fidélité** : références `console-f12-collecte` gelées (27), fiche `fidelite/TCK-3067.json`. AC-F6 mesuré : table des passages 940/940 à 1280, débord 0 à 768/1024/1280. Relevé a-1 (support) : 1440 → 32 conformes · 63 écarts · 27 absents · 6,08 % ; téléphone → 12 · 16 · 19 · 9,51 % (données de dev). AC-F2 à F5 restent à la PR : les autres écrans, sous une charge de 26/8, n'ont pas été relevés.
- **Écarts à la maquette** : sous-titre `crawl.subtitle` (ticket), pas de filtre « Site » des passages, ni montant du budget d'IA, ni « Désépingler », ni lien externe du site ; fréquence en champ 60–10 080.
