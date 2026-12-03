---
id: TCK-3079
title: "Rapports › Vitesse du site : un verdict en phrase (« au téléphone, 2 types de pages sont lents »), table groupée par mesure, téléphone d'abord, cases indicatives sous 50 mesures, sigles expliqués, erreur avec « Réessayer »"
status: todo
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3047]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models: []
tags: [front, console, super-admin, rapports, vitesse-du-site, web-vitals, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `viewer` (associé, investisseur), le `support` et le `super_admin` savent **sans lire 42 cases** quels types de pages sont lents pour les vrais visiteurs, au téléphone d'abord, et ne prennent pas un « Mauvais » mesuré deux fois pour un verdict ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 12, chantier G, décision 1a : la vitesse du site est un onglet de Rapports, ADR-0142 § 4).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture). **Aucun endpoint neuf.**

- Lit `GET admin/web-vitals` (`AdminWebVitalController`, groupe `platform.reports.view` : **les trois niveaux**), par `lib/queries/super-admin-web-vitals.ts` : par gabarit, LCP / INP / CLS × téléphone / bureau, 75ᵉ centile, note, nombre de mesures ; fenêtre 7 ou 28 jours (28 par défaut). Page serveur `web-vitals/page.tsx` + `components/admin/super/SignauxWebDesVisiteurs.tsx` (159 lignes).
- **Route** : `/super-admin/web-vitals` (inventaire, TCK-3035 ; `SousNavigation` « Activité · Vitesse du site » de TCK-3037, rangée posée sur Rapports par TCK-3047). La maquette nomme la route `/super-admin/reports/web-vitals` : **Tranché à la rédaction**, l'adresse existante reste — un onglet est une route, pas nécessairement un sous-chemin, et changer l'adresse casserait les liens déjà donnés.
- **Verdict** : calculé côté front sur les cases « Mauvais » (LCP d'abord), par appareil : « Au téléphone, 2 types de pages sont lents : Page de lieu (5,5 s), Guide (4,9 s, indicatif). » / « Au bureau, tout est bon. » ; aucune case « Mauvais » → « Tout est bon, au téléphone comme au bureau. ».
- **Seuil indicatif** : une case de **moins de 50 mesures** est « indicative » (exposant ⁱ, ton atténué, nombre de mesures en infobulle) et **n'entre dans le verdict qu'en tant qu'indicative** (« (indicatif) »). **Tranché à la rédaction** : 50, la valeur proposée par l'audit, en constante nommée et testée.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-vitesse&a=a`, écrans « Vitesse du site (super-admin) », « Niveau Lecture (Khady Sy) : la même page », « Chargement », « Lecture en échec, avec « Réessayer » », « Pas encore de mesures » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Dans la page Rapports (en-tête et `SousNavigation` de TCK-3047), onglet « Vitesse du site » actif ; bascule « 7 jours · 28 jours » à droite du verdict.
- Table : en-têtes **groupés par mesure** — « Affichage (LCP) », « Réactivité (INP) », « Stabilité (CLS) » — chacune « Téléphone · Bureau », **téléphone d'abord** ; colonne « Type de page » (jamais « gabarit ») dans l'ordre du parcours ; chaque case : valeur, pastille de note (Bon ✓, À améliorer, Lent ✗), ⁱ si indicative ; « — » sans mesure. Sous la table, une ligne : « ⁱ indicatif : moins de 50 mesures. Trois visiteurs sur quatre ont vécu mieux que la valeur affichée. Seuils de Google : affichage bon jusqu'à 2,5 s, réactivité jusqu'à 200 ms, stabilité jusqu'à 0,10. »
- Sigles expliqués : LCP « Affichage du contenu principal », INP « Réactivité », CLS « Stabilité de la mise en page » (sigle en infobulle et en petit dans l'en-tête).
- **Lecture en échec** : `LectureIndisponible` (TCK-3037) avec « Réessayer », jamais le titre d'erreur dans l'état vide.
- Téléphone : lisible — le verdict en tête, puis une carte par type de page (téléphone d'abord, bureau dessous), sans défilement de côté.
- `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Vitesse du site · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Adresse `/super-admin/reports/web-vitals` | `/super-admin/web-vitals` | contrainte : l'adresse existe (TCK-3025) et figure à l'inventaire ; voir contrat |
| Valeurs et comptes de mesures | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Une lecture en échec n'est jamais un vide** ; un « Mauvais » indicatif n'est jamais présenté comme un verdict solide.
- **Pas de régression** (« à garder », audit § 12) : les trois niveaux lisent la page ; fenêtre 7 / 28 jours, 28 par défaut ; ordre du parcours (Accueil, Liste des biens, Fiche d'un bien, Page de lieu, Guide, Indice des prix, Autres pages ; un gabarit inconnu suit sous sa valeur brute) ; valeurs formatées (« 5,5 s », « 990 ms », « 0,03 ») ; nombre de mesures accessible pour chaque case ; « — » sans mesure ; squelette ; état vide « Pas encore de mesures… » ; lecture serveur amorcée et garde de page serveur (TCK-3037).
- L'entrée « Vitesse du site » n'existe plus seule dans la colonne (elle est un onglet de Rapports, TCK-3035).

## Delta à produire

- [ ] `SignauxWebDesVisiteurs.tsx` refait : verdict, en-têtes groupés, téléphone d'abord, indicatif, sigles, état d'erreur, téléphone en cartes.
- [ ] Constante du seuil indicatif ; fonction pure du verdict.
- [ ] Références gelées de `console-f13-vitesse` a=a et entrée dans `references/retenues.json`.
- [ ] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — Jeu de la maquette (Page de lieu LCP téléphone 5,5 s « lent » sur 318 mesures ; Guide 4,9 s « lent » sur 2) : le verdict nomme « Page de lieu (5,5 s) » et « Guide (4,9 s, indicatif) » pour le téléphone, et « Au bureau, tout est bon. ».
- [ ] AC2 — Seuil : une case à 49 mesures porte ⁱ, à 50 non. Ablation : une règle « indicatif sous 5 » rougit le cas 49.
- [ ] AC3 — L'ordre des colonnes est LCP-téléphone, LCP-bureau, INP-téléphone, INP-bureau, CLS-téléphone, CLS-bureau ; les en-têtes disent « Affichage », « Réactivité », « Stabilité ».
- [ ] AC4 — Lecture en 500 : « Lecture momentanément indisponible » et « Réessayer » ; l'état vide « Pas encore de mesures » absent ; avec `data: []` (200), l'état vide et pas l'erreur.
- [ ] AC5 — `viewer` et `support` : la page entière, sans « Réservé » ; l'onglet « Activité » visible aussi (même geste).
- [ ] AC6 — À 390, aucune case n'est hors de l'écran (`scrollWidth − innerWidth = 0`) et le verdict précède toute valeur.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3079.json` (modèle de TCK-2684) : les cinq écrans de `console-f13-vitesse` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, en-tête de Rapports et `SousNavigation`), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, la table tient sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La page Rapports et son onglet « Activité » (TCK-3047) ; la collecte des mesures (TCK-3025).
- Un point d'alerte de santé sur la vitesse (une tendance de 7 à 28 jours n'est pas un état de la minute, audit § 12).

## Notes d'implémentation

_(à remplir par implementing-specs)_
