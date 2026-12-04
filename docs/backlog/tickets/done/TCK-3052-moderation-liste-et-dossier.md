---
id: TCK-3052
title: "Console › Modération, onglets Biens et Avis : liste de 40 px groupée par objet et dossier de 480 px qui montre l'objet jugé, le plus ancien d'abord, clavier, téléphone conçu (dossier plein écran, « une à la fois »), support en lecture seule"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3050]
blocks: [TCK-3059]
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#111-avis--réputation"
    - "docs/features.md#29-administration--configuration"
tags: [front, console, super-admin, confiance, moderation, telephone, gestes, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin vide la file en tranchant chaque objet **en le voyant** — au bureau sans perdre la liste, au téléphone le soir en trois gestes — et le `support` lit la même file pour répondre à une agence, sans qu'on lui tende un bouton qu'il ne peut pas suivre ([audit 11 § 1](../../../qa/audit-ux-2026-11/11-console-confiance.md#1-modération--super-adminmoderation), chantier A ; décision 1a ; chantier F pour la page).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture).

- Lit `GET /api/admin/moderation/dossiers` de [TCK-3050](TCK-3050-moderation-un-dossier-par-objet-api.md) (`filter[type]`, `filter[source]` pour les biens, `filter[status]` pour les avis, `filter[agency_id]`, `sort=oldest|flagged|suspicious|-oldest`, `meta.counts`, `meta.overdue`, `meta.last_decision`) à la place de `admin.moderation.index`.
- Produit `POST …/{id}/claim`, `DELETE …/{id}/claim` (clé de dossier), `POST …/{queue_id}/decide`, `POST …/decide-batch` — **inchangés côté contrat** hors la clé de dossier.
- L'onglet « Conversations », sa route et son compte relèvent de [TCK-3059](TCK-3059-moderation-onglet-conversations.md) : ce ticket ne pose que **deux** onglets.
- Code d'aujourd'hui : `app/(super-admin)/super-admin/moderation/page.tsx`, `components/admin/super/moderation.tsx` (`ModerationFilters`, `ModerationQueueTable`, `ModerationDecisionPanel`, `ModerationBatchBar`, `ModerationStats`), `lib/moderation-reasons.ts`, `super-admin/ReviewActionsModal.tsx`.

**Routes et gestes** (inventaire de TCK-3035, entrée `moderation`) — **tranché à la rédaction** : les onglets sont des routes (`SousNavigation` de TCK-3037, « un onglet = une route ») :

| Onglet | Route | Geste |
|---|---|---|
| Biens | `/super-admin/moderation` (inchangée : la pastille de la colonne et la file de l'accueil y mènent) | `platform.moderation.view` |
| Avis | `/super-admin/moderation/avis` | `platform.moderation.view` |

`/super-admin/moderation?filter[type]=review` (liens existants : accueil, sujet d'un avis) **redirige** vers `/super-admin/moderation/avis` en gardant les autres filtres ; la règle s'écrit dans l'inventaire si sa forme le permet, sinon dans la page, et un test la tient.

Dans la page, **prise en charge, motif, décisions, cases à cocher, lot et raccourcis de décision** passent par `<Geste geste="super_admin">` : absents (ni grisés ni désactivés) pour le `support`. `moderation.tsx` et `ReviewActionsModal.tsx` sont déjà dans le périmètre `<Geste>` de TCK-3037 : **re-mesurer** ce qui y a été fait, ne pas le refaire, et ne garder ici que ce que la refonte déplace.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-moderation&a=a` — écrans **« Biens · dossier d'un doublon (×4) »**, **« Dossier doublon (téléphone plein écran) »**, **« Dossier d'un bien signalé 3 fois »**, **« Dossier d'un bien à valider »**, **« Motif « Autre motif » · feuille du bas au téléphone »**, **« Avis · dossier d'un avis signalé »**, **« Avis · la file au téléphone »**, **« Avis suspect »**, **« Mode « une à la fois » (téléphone) »**, **« Élément pris par un autre »**, **« Lot : 3 cochés, « 2 traités, 1 en échec » »**, **« File vide »**, **« Chargement »**, **« Erreur de lecture »**, **« Niveau Support (lecture seule, deux onglets) »**, **« Support · dossier en lecture »**, **« Niveau Lecture par l'adresse (réservé) »** ; les cinq écrans « Conversations… » relèvent de TCK-3059. Dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- **Bureau** : en-tête « Modération », `SousNavigation` à compte (« Biens 410 · Avis 112 », « Conversations 2 » ajouté par TCK-3059) ; filtres en une rangée — onglet Biens : **Source** (Toutes · Bien à valider · Signalé · Doublon) · Agence · « Signalés d'abord » · tri « Le plus ancien d'abord » ; onglet Avis : **État** (Tous · En attente · Signalé) · Agence · « Suspects d'abord » · tri ; ligne d'avertissement « 14 éléments attendent depuis plus de 7 jours » (`meta.overdue`) ; à gauche la **liste de 40 px** (case, sujet, source — « Bien à valider », « Signalé ×2 », « Doublon ×3 » ; « En attente », « Signalé », « Avis suspect » —, agence, âge ; pastille « Pris par Awa » ; ancien en `warning`), « 1–20 sur 410 » ; à droite le **dossier de 480 px** : surtitre (source · agence · « depuis 18 jours »), titre, prise en charge, puis **l'objet jugé** — pour un bien : photos, prix, adresse, extrait de description, « Voir sur le site ↗ » si public ; pour un doublon : **les deux annonces côte à côte** (photos, prix, adresse, agence), le signal en clair (« Même photo qu'une autre annonce », « Même adresse, surface et prix ») et « 1 sur 4 » pour passer d'une paire à l'autre ; pour un bien signalé : « Signalé par 3 personnes » (qui, quand, motif, précision) ; pour un avis : **note, titre, texte**, cible, « Auteur » (jamais d'e-mail), preuve d'éligibilité, signalements reçus ; puis motif codé + précision (« Autre motif » : obligatoire, 1 000 caractères), décisions propres à la source, rappel du verrou sous « Masquer l'annonce » (« Masquer l'annonce la retire du site et la verrouille : seule la plateforme peut la remettre en ligne. »), et l'aide clavier « ↑ ↓ élément suivant · A approuver · M masquer · C classer ».
- **Clavier** (super-admin seul) : ↑/↓ changent de dossier, `A`, `M`, `C` déclenchent la décision correspondante **si elle existe pour la source** et **si le motif requis est posé** ; le motif reste choisi d'un dossier à l'autre ; aucun raccourci quand le focus est dans un champ.
- **Lot** : barre sombre de 44 px « 3 éléments sélectionnés · Tout désélectionner », source commune, décisions communes, motif commun, résultat par élément (« Masquée · 4 soupçons fermés », « Pris en charge par Awa Sarr : non appliqué »).
- **Téléphone** (geste urgent : onglet « Modération » de la barre du `super_admin` et du `support`, TCK-3036) : onglets à compte qui défilent ; « ⚠ 14 attendent depuis + de 7 j » ; **cartes de 88 px** (objet, source, agence, âge) ; un toucher ouvre le **dossier plein écran** (position « 7 sur 410 »), barre d'action collée en bas (48 px), le motif en **feuille du bas** ; mode **« une à la fois »** (dossier, décision, suivant).
- **États** : chargement (squelette de lignes + dossier) ; vide « Rien à trancher. Dernière décision : Mariama Diallo, il y a 12 min. » ; erreur grise « momentanément indisponible · Réessayer » (`PageDeConsole`, TCK-3037) ; élément pris par un autre (décisions désactivées, « Pris par Awa Sarr · 14:02 ») ; `support` : liste et dossier identiques, **sans** cases, prise en charge, motif ni décisions, avec « Lecture seule — les décisions reviennent aux super-administrateurs. » et « Copier le lien » ; `viewer` par URL : « Réservé ».
- Vocabulaire : plus de « cross-tenant », « items », « Rapporteur » ; « Auteur » pour un avis, « Signalé par », « Détection automatique » pour un doublon ; les codes (`reason_code`, signal, motifs) se traduisent au dictionnaire (`common.moderationReasons` et clés neuves). `<title>` « Modération · Console Takussan » (« Avis · Modération · … » sur l'onglet). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** (ADR-0106 § 2) :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Comptes, noms, biens, âges | ceux de l'API | donnée |
| Onglet « Conversations » | absent jusqu'à TCK-3059 | découpage : l'onglet arrive avec sa page et son compte |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `support` — aucun bouton de décision, de prise en charge ni de lot dans le DOM (pas grisé : absent) ; `viewer` — « Réservé », **aucune** requête vers `admin/moderation` .
- La décision reste refusée par l'API au `support` : le masquage au front est **en plus**, jamais à la place.
- Le nombre d'un onglet est celui qu'on trouve en l'ouvrant (mêmes filtres).
- **Pas de régression** (inventaire « à garder » de l'audit) : filtres dans l'URL et partageables (statut, agence par `AgencyCombobox` au serveur, ancienneté) ; « Réinitialiser » ; compte des résultats ; prise en charge exclusive visible dans la liste ; motif codé + précision, obligatoire pour « Autre motif » ; décisions propres à la source ; rappel du verrou ; erreur de l'API sous les champs ; lot de 50 au plus, décisions communes seulement, résultat par élément ; « Avis suspect » avec « Ce n'est qu'un indice » ; âge du serveur ; pastille de la colonne et file de l'accueil **invalidées** par chaque décision ; pagination de 20.
- Retiré **par la décision 1a** : la table à neuf colonnes, le panneau sous la table au téléphone, la colonne « Rapporteur » ; le lien du sujet vers la file elle-même ; le lien vers `/super-admin/properties?filter[search]=…` comme seul moyen de voir le bien (le dossier le montre ; la fiche du catalogue reste atteignable par « Voir dans le catalogue »).

## Delta à produire

- [x] Inventaire : onglets de l'entrée `moderation` (deux routes, gestes ci-dessus), redirection `?filter[type]=review`.
- [x] Page en `PageDeConsole` + `SousNavigation` ; `ModerationList`, `ModerationDossier` (bien, doublon, signalement, avis), `ModerationBatchBar` refaite, clavier ; version téléphone (cartes, dossier plein écran, feuille du motif, « une à la fois »).
- [x] Dictionnaire : codes de source, signaux de doublon, rôles de colonne, états ; retrait de « cross-tenant » / « items ».
- [x] `<Geste>` sur prise en charge, motif, décisions, cases, lot, raccourcis ; retrait de `moderation.tsx` de la liste d'exceptions de la garde à cliquet (TCK-3037) s'il y figure encore.
- [x] Références gelées de `console-moderation` a=a (écrans de ce ticket) et entrée dans `references/retenues.json`.

## Critères d'acceptation

- [x] AC1 — Un dossier « Doublon ×4 » s'affiche en **une** ligne ; son dossier montre l'original et la copie côte à côte (deux jeux de photos) et « 1 sur 4 » ; « Masquer l'annonce » → la ligne disparaît et le résultat dit « 4 soupçons fermés ».
- [x] AC2 — Avis signalé : le dossier affiche la note (★), le titre **et le texte** (`review.content`), la cible, « Auteur : Khady Ba » **sans e-mail** (assertion : aucun `@` dans le dossier) et la liste des signalements.
- [x] AC3 — **Support** (`level: support`) : liste et dossier rendus ; **aucun** élément de rôle `button` nommé « Prendre en charge », « Approuver… », « Masquer… », « Supprimer… », « Classer… », aucune case à cocher, aucun champ « Motif » ; « Lecture seule — les décisions reviennent aux super-administrateurs. » et « Copier le lien » présents ; les touches `A`/`M`/`C` n'émettent aucune requête. Ablation : retirer le `<Geste>` des décisions → rouge.
- [x] AC4 — Filtres : « Source : Doublon » envoie `filter[source]=duplicate` ; « Signalés d'abord » envoie `sort=flagged` ; sur l'onglet Avis, « Suspects d'abord » envoie `sort=suspicious` ; tous vivent dans l'URL.
- [x] AC5 — **Viewer** par URL (`/super-admin/moderation`, `/super-admin/moderation/avis`) : « Réservé », aucune requête vers `admin/moderation`, **aucun** « Total 0 · Biens 0 · Avis 0 ». Ablation : retirer la garde de page → rouge.
- [x] AC6 — `/super-admin/moderation?filter[type]=review&filter[agency_id]=3` mène à `/super-admin/moderation/avis?filter[agency_id]=3`.
- [x] AC7 — Tri par défaut « Le plus ancien d'abord » (requête `sort=oldest`) ; l'avertissement affiche `meta.overdue` (« 25 éléments attendent… » quand la page n'en montre que 20).
- [x] AC8 — Clavier : ↓ sélectionne le dossier suivant ; `M` sans motif ne décide rien et met le focus sur « Motif » ; `M` avec motif décide ; une source sans « approuver » ignore `A` ; focus dans la précision → aucune décision.
- [x] AC9 — Élément pris par un autre : décisions désactivées et « Pris par … » ; un 409 `moderation.claimed_by_other` à la décision affiche le message traduit, jamais le message brut.
- [x] AC10 — **Téléphone** 390 × 844 : la première carte est visible sans défiler (au-dessus de 400 px) ; toucher une carte ouvre le dossier plein écran ; la barre d'action reste visible au défilement du dossier ; le motif s'ouvre en feuille du bas.
- [x] AC11 — Bureau 1440 : le geste de décision est visible sans défilement horizontal de la liste (aujourd'hui « Traiter » est hors vue, x = 1 098).
- [x] AC12 — Non-régression : filtres dans l'URL, « Réinitialiser », lot (« 2 traités, 1 en échec »), invalidation du compteur de colonne et de la file de l'accueil après une décision (tests existants adaptés, aucun cas retiré).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3052.json` : les dix-sept écrans de l'approche a listés ci-dessus, persona (`super_admin`, `support`, `viewer`) et route, état reproduit, rôles des composants de données (liste, dossier, barre d'action, feuille), zones identiques (coque, barre d'onglets du téléphone), alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, liste et dossier côte à côte, le dossier garde 480 px et la liste au moins 520 px ; sous 1280 (et jusqu'à 768), le dossier s'ouvre en panneau superposé à droite ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Tests attendus

Front (harnais `rendre` / `doublerLApi()`) : `moderation-dossier.test.tsx` (bien, doublon, signalement, avis), `moderation-support.test.tsx` (AC3, AC4), `moderation-reserve.test.tsx` (AC5), `moderation-clavier.test.tsx` (AC8), `moderation-redirection.test.ts` (AC6), tests de lot et d'invalidation existants adaptés ; mesure de l'AC10/AC11 au navigateur (CDP) jointe à la PR.

## Hors périmètre

- L'onglet Conversations (TCK-3059) et l'API (TCK-3050, TCK-3051).
- Le dossier « import d'une agence » et la notification du signalant (ambition de l'audit).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Fait** : il y a deux routes, `/super-admin/moderation` (Biens) et `/super-admin/moderation/avis` (Avis), dans l'inventaire et gardées par `garderPageDeConsole`. `?filter[type]=review` redirige vers Avis en gardant les filtres. `FileDeModeration` affiche la liste de 40 px groupée par objet. Dès `xl`, le dossier de 480 px est collant, sa barre d'action reste visible. De 768 à 1279 px, il s'ouvre en panneau superposé ; au téléphone, en plein écran, avec le motif en feuille du bas et « Une à la fois ». Il y a quatre dossiers (bien, doublon côte à côte, signalement, avis), la prise en charge, le lot avec un résultat par élément et le clavier ↑ ↓ A M C. Changer de dossier passe par `history.replaceState`, sans relire le serveur. `moderation.tsx` et ses trois tests sont supprimés, et `superAdmin.moderation.*` est réécrit (« cross-tenant » et « items » retirés).
- **Tests** : 39 cas de harnais dans `moderation-dossier.test.tsx` et `moderation-niveaux.test.tsx`. Ils reprennent les cas de `ModerationDecisionPanel`, `ModerationFilters` (63ᵉ agence, « Réinitialiser ») et `ModerationStats`. Le cas support de `gestes-des-actions` y est déplacé. `navigation-url.ts` suit désormais l'historique natif, comme Next.
- **Ablations** (md5 restaurés) : décisions sans `usePeutAgir` → AC3 rouge. Porte du clavier retirée → « A, M, C ne font rien » rouge. Garde de page retirée → AC5 rouge.
- **Navigateur** (port 9579) : au téléphone 390, la première carte fait 88 px et apparaît sous 400 px. À 1024 et 768, `scrollWidth − innerWidth = 0`. ↓ change de dossier en moins de 0,8 s.
- **Écart AC-F6** : à 1280 px, la coque (TCK-3036) laisse 942 px utiles. Le dossier garde ses 480 px, la liste n'en a que 460 au lieu de 520, sans débordement.
- **Écarts de données** (`TCK-3052.json`) : l'API (TCK-3050) ne sert ni l'historique du signalement, ni le KYC ou « Ce qui manque », ni les autres avis du compte. Quand le lot échoue, le message dit « un autre modérateur » sans son nom. La pastille de la colonne compte encore les sources (index TCK-3038).
- **Fidélité** : références gelées (`references/console-moderation`). Une seule comparaison a été faite, a-0 à 1440 : 29 conformes, 37 écarts, 40 absents, 15,41 % de pixels différents. Ces écarts viennent surtout de la donnée de dev, de l'onglet Conversations (TCK-3059) et de l'état « pris par vous » de la maquette. AC-F2 à F5 ne sont pas tenus.

### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, avec `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. La table donne le dernier relevé de chaque écran ; les écrans touchés par une correction ont été rejoués après elle. Les rapports sont dans `takussan-web/.fidelite/TCK-3052/`, avec le rideau de chaque écran dans son `cote-a-cote.png`.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-0 | 390 | 29 | 12 | 7 | 11 | 15,24 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 | 1440 | 58 | 46 | 21 | 17 | 15,85 | rail 0,09, colonne 0,44 |
| a-0 | 1280 | 58 | 46 | 20 | 17 | 17,28 | rail 0,09, colonne 0,44 |
| a-1 | 390 | 0 | 7 | 15 | 33 | 26,59 | en-tête du téléphone 5,79 |
| a-1 | 1440 | 58 | 46 | 21 | 17 | 15,85 | rail 0,09, colonne 0,44 |
| a-3 | 390 | 0 | 9 | 12 | 30 | 23,22 | en-tête du téléphone 6,67 |
| a-3 | 1440 | 58 | 36 | 26 | 27 | 13,43 | rail 0,09, colonne 0,44 |
| a-4 | 1440 | 58 | 38 | 30 | 26 | 16,23 | rail 0,09, colonne 0,44 |
| a-6 | 390 | 29 | 34 | 4 | 12 | 13,53 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 | 1440 | 58 | 87 | 22 | 20 | 10,41 | rail 0,09, colonne 0,44 |
| a-7 | 390 | 0 | 12 | 21 | 44 | 17,43 | en-tête du téléphone 6,41 |
| a-7 | 1440 | 58 | 87 | 24 | 20 | 12,12 | rail 0,09, colonne 0,44 |
| a-8 | 390 | 0 | 20 | 5 | 57 | 13,3 | en-tête du téléphone 6,92 |
| a-15 | 390 | 29 | 9 | 1 | 13 | 4,6 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-15 | 1440 | 58 | 28 | 6 | 9 | 1,33 | rail 0,09, colonne 0,44 |
| a-16 | 390 | 29 | 8 | 0 | 15 | 47,86 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-16 | 1440 | 58 | 26 | 6 | 12 | 20,55 | rail 0,09, colonne 0,44 |
| a-17 | 390 | 29 | 11 | 1 | 12 | 17,66 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-17 | 1440 | 58 | 29 | 7 | 9 | 14,46 | rail 0,09, colonne 0,44 |
| a-18 | 1440 | 47 | 23 | 77 | 22 | 14,66 | rail 0,27, colonne 0,49 |
| a-19 | 390 | 0 | 14 | 14 | 36 | 12,69 | en-tête du téléphone 6,55 |
| a-19 | 1440 | 47 | 19 | 35 | 158 | 17,95 | rail 0,27, colonne 0,49 |
| a-21 | 390 | 23 | 7 | 1 | 8 | 4,26 | en-tête du téléphone 0,01, barre d'onglets 0,34 |
| a-21 | 1440 | 32 | 21 | 3 | 8 | 2,13 | rail 4,69, colonne 3,57 |

**Corrections de cette passe**

- `moderation/*.tsx` (`FiltresDeModeration`, `FileDeModeration`, `ListeDeModeration`, `DossierDeModeration`, `LotDeModeration`, `pieces`) :
  - `text-xs` devient `text-[0.75rem]` (12 px de la maquette) ;
  - `text-sm` devient `text-ui` (13 px) ;
  - `stroke-2` sur les icônes Lucide de la page.
- Les écrans a-0, a-1 et a-6 ont été rejoués après ces corrections.

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` au lieu de `bg-foreground/30`, et le liseré transparent de 1 px de `Button`, viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. C'est ce qui met les zones de coque à environ 98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (pastille 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; chevrons des `Select` à 1,5 ; titre de `PanneauDroit` à 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 absent de la maquette, et l'en-tête de détail de la coque (retour) s'en écarte de 5 à 10 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. Les icônes de la page sont forcées en `stroke-2`, selon le précédent ba4468bc6.
- Données : l'essentiel des absents vient de la base de dev (autres lignes, autres volumes que la maquette), non d'un élément manquant dans le code.
- Données de dev : aucun dossier de source « signalement » (a-2) et aucun avis signalé (a-5), si bien que la perturbation ne trouve pas de ligne. Ces écrans ne sont pas relevés.
- a-13 (dossier pris par un autre modérateur) et a-14 (lot « 2 traités, 1 en échec ») ne sont pas atteignables sans écrire en base ; ils sont couverts par les tests.
- a-4 au téléphone (masquer avec « Autre motif ») : la perturbation n'a pas trouvé le bouton dans la feuille. Seul 1440 est relevé.
- a-18 au téléphone (support) : la page charge encore après 45 s, ce qui fait refuser le relevé.
- La pastille de source « Bien à valider » est absente : le produit nomme la source dans le dossier. Le dossier montre en plus « Prendre en charge », « Libre : personne ne l'a pris en charge » et « Voir dans le catalogue », que la maquette n'a pas.
- a-16 et a-17 (états de chargement et d'erreur) : 20 % et 14 % de pixels, à cause du squelette et de la boîte d'erreur.
- a-21 (lecteur) : le rail est à 4,69 % et la colonne à 3,57 %, parce que la coque du lecteur n'est pas celle de la maquette (donnée de rôle).

**AC-F**

- AC-F2 et AC-F3 : non cochés. Des écrans n'ont pas pu être relevés (a-2, a-5, a-13, a-14, a-18 au téléphone), et les écarts ne sont pas à zéro.
- AC-F4 : non coché. Le rail (0,09) et la colonne (0,44) tiennent, sauf pour le lecteur (a-21) et l'en-tête de détail au téléphone (5,8 à 6,9 %).
- AC-F5 : coché, pour les écrans relevés.
- AC-F6 : non coché. `balayer` donne un débord de 0 à 768, 1024 et 1280, mais la liste n'a que 460 px à 1280 au lieu de 520 (écart déjà noté).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 58 conformes · 46 écarts · 15,73 % (avant : 58 · 46 · 15,85 %) ; a-0 téléphone 29 conformes · 12 écarts · 15,22 % (avant : 29 · 12 · 15,24 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé neuf de chaque écran après 3e87781ac, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`). Rapports et rideaux dans `takussan-web/.fidelite/TCK-3052/`. Les états absents de la base ont été semés par AJOUT, sous le verrou, relevés pendant qu'il était tenu, puis annulés (script d'annulation éprouvé avant : compte des tables identique avant et après). Les chargements sont relevés lecture retenue puis « Réessayer » (requête pendante), et non plus sur l'état d'erreur.

| Écran | Appareil | Conformes | Écarts | Absents (produit · maquette) | % px | Zones |
|---|---|---|---|---|---|---|
| a-0 Biens · dossier d’un doublon (×4) | 390 | 30 | 12 | 6 · 12 | 16,12 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 Biens · dossier d’un doublon (×4) | 1440 | 71 | 39 | 15 · 12 | 14,52 | rail 0,09, colonne 0,15 |
| a-0 Biens · dossier d’un doublon (×4) | 1280 | 71 | 38 | 15 · 12 | 16,1 | rail 0,09, colonne 0,15 |
| a-1 Dossier doublon (téléphone plein écran) | 390 | 1 | 17 | 4 · 43 | 26,43 | en-tête du téléphone 6,9 |
| a-1 Dossier doublon (téléphone plein écran) | 1440 | 70 | 40 | 15 · 12 | 14,52 | rail 0,09, colonne 0,15 |
| a-1 Dossier doublon (téléphone plein écran) | 1280 | 71 | 38 | 15 · 12 | 16,1 | rail 0,09, colonne 0,15 |
| a-2 Dossier d’un bien signalé 3 fois | 390 | 1 | 19 | 2 · 41 | 22,5 | en-tête du téléphone 6,83 |
| a-2 Dossier d’un bien signalé 3 fois | 1440 | 68 | 38 | 16 · 15 | 11,13 | rail 0,09, colonne 0,15 |
| a-2 Dossier d’un bien signalé 3 fois | 1280 | 68 | 37 | 16 · 15 | 11,87 | rail 0,09, colonne 0,15 |
| a-3 Dossier d’un bien à valider | 390 | 1 | 17 | 3 · 36 | 19,25 | en-tête du téléphone 7,6 |
| a-3 Dossier d’un bien à valider | 1440 | 64 | 43 | 14 · 10 | 11,46 | rail 0,09, colonne 0,15 |
| a-3 Dossier d’un bien à valider | 1280 | 64 | 42 | 14 · 10 | 12,7 | rail 0,09, colonne 0,15 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 390 | 1 | 24 | 12 · 49 | 46,39 | en-tête du téléphone 6,7 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 1440 | 70 | 30 | 26 · 23 | 14,23 | rail 0,09, colonne 0,15 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 1280 | 70 | 29 | 26 · 23 | 15,91 | rail 0,09, colonne 0,15 |
| a-5 Avis · dossier d’un avis signalé | 390 | 1 | 26 | 2 · 42 | 12,04 | en-tête du téléphone 7,09 |
| a-5 Avis · dossier d’un avis signalé | 1440 | 64 | 57 | 51 · 10 | 6,54 | rail 0,09, colonne 0,15 |
| a-5 Avis · dossier d’un avis signalé | 1280 | 64 | 56 | 51 · 10 | 6,84 | rail 0,09, colonne 0,15 |
| a-6 Avis · la file au téléphone | 390 | 30 | 33 | 4 · 12 | 11,46 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 Avis · la file au téléphone | 1440 | 74 | 80 | 18 · 11 | 8,79 | rail 0,09, colonne 0,15 |
| a-6 Avis · la file au téléphone | 1280 | 74 | 79 | 18 · 11 | 9,43 | rail 0,09, colonne 0,15 |
| a-7 Avis suspect | 390 | 1 | 25 | 7 · 52 | 16,11 | en-tête du téléphone 7,45 |
| a-7 Avis suspect | 1440 | 72 | 81 | 20 · 12 | 10,63 | rail 0,09, colonne 0,15 |
| a-7 Avis suspect | 1280 | 72 | 80 | 20 · 12 | 11,46 | rail 0,09, colonne 0,15 |
| a-8 Mode « une à la fois » (téléphone) | 390 | 0 | 14 | 11 · 44 | 11,08 | en-tête du téléphone 5,87 |
| a-8 Mode « une à la fois » (téléphone) | 1440 | 71 | 71 | 30 · 8 | 7,84 | rail 0,09, colonne 0,15 |
| a-8 Mode « une à la fois » (téléphone) | 1280 | 71 | 71 | 29 · 8 | 8,42 | rail 0,09, colonne 0,15 |
| a-13 Élément pris par un autre | 390 | 1 | 13 | 4 · 47 | 30,61 | en-tête du téléphone 6,85 |
| a-13 Élément pris par un autre | 1440 | 71 | 32 | 15 · 17 | 15,07 | rail 0,09, colonne 0,15 |
| a-13 Élément pris par un autre | 1280 | 71 | 31 | 15 · 17 | 16,73 | rail 0,09, colonne 0,15 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 390 | 30 | 12 | 6 · 18 | 15,11 | en-tête du téléphone 16,98, barre d'onglets 8,42 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 1440 | 63 | 25 | 24 · 16 | 12,54 | rail 0,09, colonne 0,15 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 1280 | 63 | 23 | 25 · 17 | 12,81 | rail 0,09, colonne 0,15 |
| a-15 File vide | 390 | 30 | 8 | 1 · 14 | 4,33 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-15 File vide | 1440 | 70 | 18 | 4 · 8 | 1,1 | rail 0,09, colonne 0,15 |
| a-15 File vide | 1280 | 70 | 18 | 4 · 8 | 1,2 | rail 0,09, colonne 0,15 |
| a-16 Chargement | 390 | 30 | 7 | 0 · 12 | 31,34 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-16 Chargement | 1440 | 70 | 16 | 4 · 7 | 13,29 | rail 0,09, colonne 0,15 |
| a-16 Chargement | 1280 | 70 | 16 | 4 · 7 | 11,17 | rail 0,09, colonne 0,15 |
| a-17 Erreur de lecture | 390 | 30 | 10 | 1 · 13 | 23,55 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-17 Erreur de lecture | 1440 | 70 | 19 | 5 · 8 | 14,51 | rail 0,09, colonne 0,15 |
| a-17 Erreur de lecture | 1280 | 70 | 19 | 5 · 8 | 14,02 | rail 0,09, colonne 0,15 |
| a-18 Niveau Support (lecture seule, deux onglets) | 390 | 27 | 11 | 6 · 11 | 15,76 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-18 Niveau Support (lecture seule, deux onglets) | 1440 | 56 | 66 | 25 · 8 | 8,54 | rail 0,27, colonne 0,23 |
| a-18 Niveau Support (lecture seule, deux onglets) | 1280 | 56 | 66 | 24 · 8 | 9,33 | rail 0,27, colonne 0,23 |
| a-19 Support · dossier en lecture | 390 | 1 | 23 | 4 · 40 | 14,29 | en-tête du téléphone 7,38 |
| a-19 Support · dossier en lecture | 1440 | 56 | 29 | 16 · 9 | 16,85 | rail 0,27, colonne 0,23 |
| a-19 Support · dossier en lecture | 1280 | 56 | 28 | 16 · 9 | 17,27 | rail 0,27, colonne 0,23 |
| a-21 Niveau Lecture par l’adresse (réservé) | 390 | 22 | 8 | 1 · 7 | 5,56 | en-tête du téléphone 0,01, barre d'onglets 0,34 |
| a-21 Niveau Lecture par l’adresse (réservé) | 1440 | 35 | 18 | 3 · 7 | 2,13 | rail 4,69, colonne 3,38 |
| a-21 Niveau Lecture par l’adresse (réservé) | 1280 | 35 | 18 | 3 · 7 | 2,4 | rail 4,69, colonne 3,38 |

**Défauts corrigés**

- Filtres : libellés des listes compactes sans deux-points et en graisse normale ; filtre d'agence en `AgencyCombobox compacte` (même boîte que les autres listes, « Toutes »), aussi dans « Conversations ».
- Liste : lignes, tête et pied à 40 px ; colonnes 7 rem · 7,75 rem · 3,5 rem ; étoiles 11 px et vides à `foreground/20` ; colonne de l'avis « Auteur » (le nom de l'auteur) ; chevrons de pagination 16 px.
- Dossier : étoiles 18 px (16 au bureau) ; libellé du motif en graisse normale ; invite propre à la nature (« Choisir pour refuser… », « Choisir pour masquer ou supprimer… ») ; « + Ajouter une précision » sur toute la ligne ; apostrophes typographiques des verbes (« Masquer l’annonce »).
- Perturbations : le dossier s'ouvre enfin au téléphone (le sélecteur visait le `li` et non son bouton) ; a-14 simule la réponse du lot (aucune écriture) ; a-2, a-3, a-5, a-13, a-18, a-19 relevés sur l'état semé (bien signalé trois fois, bien à valider sans soupçon, avis « Agence injoignable après la signature » signalé, prises par soi et par le support).

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates et photos de la base de dev. C'est l'essentiel du % de pixels des listes ; une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* (signalées, non corrigées) : `StatusBadge` 22/12 (amendement d'ADR-0142) ; tête de `DataTable` 11/600 en capitales contre 12/500 ; `Button` à liseré transparent (marges 12,6 contre 10,8) ; chevrons et trait des `Select` ; squelette générique d'`EtatDeLecture`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce` (rgb 76,70,65).
5. *Appariement de l'outil* : l'entrée « Radar » du rail appariée à « Annonces » ; titres longs appariés au texte de la description.

**Coque, signalée sans correction** (agent de la coque) : largeur du titre et de la description de `PageHeader` (424 px contre 1 102) et description affichée au téléphone ; en-tête de détail du téléphone (5,4 à 7,6 % sur sa zone) ; voile de `ui/Dialog` (zones de coque à 16 à 99 % sous un dialogue) ; colonne du support et du lecteur (3,34 à 3,38 %, rail 4,69 pour le lecteur).

4. *Choix assumés* (contraintes et Livraison) : « Réinitialiser » et les filtres au téléphone (contrainte « pas de régression », l. 67) ; « Prendre en charge », « Voir dans le catalogue », « Paire précédente/suivante » du dossier (Livraison).
1. *Donnée / état* : au bureau, le motif « Doublon » n'est pas présélectionné (choix de l'opérateur, la maquette le montre posé) ; a-14 : après le lot, le produit vide la sélection et montre le bilan, la maquette garde les lignes cochées.

**AC-F**

- AC-F2 et AC-F3 : non cochés. Restent des écarts réels : la feuille du motif au téléphone (a-4, 46 %) et le dossier au téléphone, dont l'en-tête est celui de la coque. AC-F4 : non coché, rail 0,09 à 0,27 et colonne 0,15 à 0,23 tiennent, mais pas le lecteur (a-21) ni l'en-tête de détail au téléphone, tous deux de la coque. AC-F6 : inchangé (non coché, liste à 460 px à 1280).

#### En-tête de détail au téléphone (clôture du 2026-12-04, suite)

Le dossier ouvert (`?dossier=`) se déclare à la barre de la coque au téléphone (`DeclarerEnTete forme="detail"`, `DossierDeModeration.tsx`) : « ← » + la nature (« Doublon ×4 », « Signalé ×3 », « Bien à valider ») ou, pour un avis, « Avis signalé » / « Avis en attente » (clés `superAdmin.moderation.naturesDuTelephone.*`, maquette `AvisTel`) ; « Une à la fois » garde son titre. Le dossier au téléphone commence sous la barre (`max-md:top-15`), sa propre rangée « ‹ titre » ne vit plus qu'au panneau de 768 à 1279, et la bande « Précédent · n sur N · Suivant » prend les 35 px de la maquette (`py-2`, cible tactile de 36 px gardée par `::after`). Comme la flèche de la coque revient par l'historique, **ouvrir un dossier depuis la file au téléphone empile une entrée** (`pushState`) ; précédent/suivant et la décision la remplacent ou la dépilent (`FileDeModeration.tsx`, test « au téléphone, le dossier ouvert depuis la file est une entrée d'historique », rouge par ablation). Un dossier montré d'office (bureau, sans `?dossier=`) ne déclare rien : les écrans de liste gardent leur barre et leurs onglets. Rapports : `takussan-web/.fidelite/DETAIL2/` (non versionné). Relevés du 2026-12-04, téléphone 390 × 844, `--attente 2500`, contre les références gelées.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zones |
|---|---|---|---|---|---|
| a-0 · téléphone (liste) | 30 | 11 | 7 · 12 | 14,57 | en-tête 0,01 · onglets 0,43 |
| a-1 · téléphone | 8 | 11 | 3 · 30 | 25,35 | **en-tête 0,44** (6,9 avant) |
| a-2 · téléphone (semé) | 8 | 14 | 0 · 26 | 20,78 | **en-tête 0,01** (6,83) |
| a-3 · téléphone (semé) | 8 | 7 | 6 · 34 | 27,41 | en-tête 3,87 (7,6) |
| a-5 · téléphone (semé) | 10 | 21 | 0 · 26 | 10,66 | **en-tête 0,01** (7,09) |
| a-6 · téléphone (liste) | 30 | 33 | 4 · 12 | 11,48 | en-tête 0,01 · onglets 0,43 |
| a-8 · téléphone | 6 | 16 | 3 · 42 | 12,81 | **en-tête 0,01** (5,87) |
| a-13 · téléphone (semé) | 8 | 8 | 2 · 30 | 28,12 | **en-tête 0,36** (6,85) |
| a-19 · téléphone, support (semé) | 10 | 19 | 1 · 22 | 13,82 | **en-tête 0,01** (7,38) |

- États semés par AJOUT (bien signalé trois fois, avis signalé, prises par soi et par le support, bien verrouillé — même script qu'au bloc précédent), sous le verrou, puis annulés : compte des tables identique hors `jobs` et `scheduled_task_runs` (planificateur).
- a-3 : 3,87 % = **1 · Donnée / état** — le premier dossier « à valider » de la base porte aussi des soupçons de doublon, sa nature est « Doublon ×11 » (la maquette « Bien à valider »).
- Défaut corrigé : le titre « Signalé » d'un avis ouvert (pastille de la liste) contre « Avis signalé » de la maquette.
- a-4 (feuille du motif) et a-14, a-21 non re-relevés ici : la barre est la même qu'a-1 ; leurs restes (feuille, bilan du lot, lecteur) sont au bloc précédent.

AC-F2, F3, F4 : inchangés (non cochés) — l'en-tête de détail est réglé, la feuille du motif (a-4), le lecteur (a-21) et le bilan du lot (a-14) restent.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (moderation a-0) rail 0,09 %, colonne 0,15 % ; téléphone (moderation a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3052-*`.
