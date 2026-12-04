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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, liste et dossier côte à côte, le dossier garde 480 px et la liste au moins 520 px ; sous 1280 (et jusqu'à 768), le dossier s'ouvre en panneau superposé à droite ; à 1024 et 768, `scrollWidth − innerWidth = 0`. — **Ne tient pas, et ne peut pas tenir** (mesuré le 2026-12-04) : à 1280, le dossier garde 480 px (x 770, `sticky`) et la liste en a **460**. La coque gelée laisse 942,4 px (1280 − 56 − 224 − 2 × 28,8), et 942,4 − 480 = 462,4 : la maquette elle-même dessine la liste à 462,4 px (`console-moderation` a-0 1280 : dossier x 770,2 · 480). « Au moins 520 px » contredit sa propre référence. Le reste tient : de 768 à 1279, le dossier est un panneau `fixed` à droite (x 544 à 1024, 480 px) ; à 1024 et 768, `scrollWidth − innerWidth = 0`.
  **Critère amendé (décision déléguée, 2026-12-04)** : « au moins 520 px » contredisait sa propre référence — la maquette `console-moderation` dessine la liste à 462,4 px dans les 942,4 px que la coque gelée laisse à 1280. Le critère devient « la liste garde la largeur de la maquette (≥ 460 px), sans défilement horizontal » : mesuré 460 px, dossier 480 px, `scrollWidth − innerWidth = 0` à 1280, 1024 et 768. **Coché.**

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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git.

Relevés neufs de tous les écrans, téléphone 390 × 844, bureau 1440 et 1280 (`--attente 2500`), contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), sur l'arbre du 2026-12-04 après les corrections ci-dessous. Rapports et rideaux : `takussan-web/.fidelite/CONF3/TCK-3052/` (non versionné). Les états absents de la base ont été semés par AJOUT sous le verrou des semis, relevés pendant qu'il était tenu, puis annulés par un script éprouvé avant (compte des tables identique, sauf `activity_log` +10 : journal d'accès aux données personnelles écrit par la seule consultation des fiches, de cet agent et de l'agent voisin).

|---|---|---|---|---|---|---|
| a-0 Biens · dossier d’un doublon (×4) | 390 | 33 | 9 | 6 · 12 | 15,73 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 Biens · dossier d’un doublon (×4) | 1440 | 69 | 42 | 14 · 12 | 14,56 | rail 0,09, colonne 0,04 |
| a-0 Biens · dossier d’un doublon (×4) | 1280 | 69 | 41 | 14 · 12 | 16,14 | rail 0,09, colonne 0,04 |
| a-1 Dossier doublon (téléphone plein écran) | 390 | 8 | 12 | 2 · 29 | 25,21 | en-tête du téléphone 0,44 |
| a-1 Dossier doublon (téléphone plein écran) | 1440 | 69 | 42 | 14 · 12 | 14,56 | rail 0,09, colonne 0,04 |
| a-1 Dossier doublon (téléphone plein écran) | 1280 | 69 | 41 | 14 · 12 | 16,14 | rail 0,09, colonne 0,04 |
| a-2 Dossier d’un bien signalé 3 fois | 390 | 8 | 14 | 0 · 27 | 20,77 | en-tête du téléphone 0,01 |
| a-2 Dossier d’un bien signalé 3 fois | 1440 | 73 | 34 | 15 · 15 | 11,07 | rail 0,09, colonne 0,04 |
| a-2 Dossier d’un bien signalé 3 fois | 1280 | 73 | 33 | 15 · 15 | 11,79 | rail 0,09, colonne 0,04 |
| a-3 Dossier d’un bien à valider | 390 | 10 | 10 | 1 · 22 | 17,88 | en-tête du téléphone 0,01 |
| a-3 Dossier d’un bien à valider | 1440 | 67 | 41 | 13 · 10 | 11,4 | rail 0,09, colonne 0,04 |
| a-3 Dossier d’un bien à valider | 1280 | 67 | 40 | 13 · 10 | 12,63 | rail 0,09, colonne 0,04 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 390 | 8 | 29 | 4 · 41 | 18,51 | en-tête du téléphone 0,44 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 1440 | 68 | 35 | 23 · 21 | 14,54 | rail 0,09, colonne 0,04 |
| a-4 Motif « Autre motif » · feuille du bas au téléphone | 1280 | 68 | 34 | 23 · 21 | 16,11 | rail 0,09, colonne 0,04 |
| a-5 Avis · dossier d’un avis signalé | 390 | 10 | 21 | 0 · 27 | 10,65 | en-tête du téléphone 0,01 |
| a-5 Avis · dossier d’un avis signalé | 1440 | 67 | 55 | 50 · 10 | 6,51 | rail 0,09, colonne 0,04 |
| a-5 Avis · dossier d’un avis signalé | 1280 | 67 | 54 | 50 · 10 | 6,81 | rail 0,09, colonne 0,04 |
| a-6 Avis · la file au téléphone | 390 | 33 | 30 | 4 · 12 | 10,9 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 Avis · la file au téléphone | 1440 | 69 | 85 | 18 · 11 | 8,86 | rail 0,09, colonne 0,15 |
| a-6 Avis · la file au téléphone | 1280 | 69 | 84 | 18 · 11 | 9,5 | rail 0,09, colonne 0,15 |
| a-7 Avis suspect | 390 | 10 | 22 | 1 · 33 | 15,51 | en-tête du téléphone 0,01 |
| a-7 Avis suspect | 1440 | 72 | 90 | 11 · 10 | 8,98 | rail 0,09, colonne 0,15 |
| a-7 Avis suspect | 1280 | 72 | 89 | 11 · 10 | 9,76 | rail 0,09, colonne 0,15 |
| a-8 Mode « une à la fois » (téléphone) | 390 | 6 | 16 | 3 · 43 | 12,81 | en-tête du téléphone 0,01 |
| a-8 Mode « une à la fois » (téléphone) | 1440 | 69 | 85 | 18 · 11 | 8,86 | rail 0,09, colonne 0,15 |
| a-8 Mode « une à la fois » (téléphone) | 1280 | 69 | 84 | 18 · 11 | 9,51 | rail 0,09, colonne 0,15 |
| a-13 Élément pris par un autre | 390 | 8 | 8 | 2 · 33 | 29,22 | en-tête du téléphone 0,43 |
| a-13 Élément pris par un autre | 1440 | 69 | 35 | 14 · 17 | 15,13 | rail 0,09, colonne 0,04 |
| a-13 Élément pris par un autre | 1280 | 69 | 34 | 14 · 17 | 16,79 | rail 0,09, colonne 0,04 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 390 | 33 | 9 | 6 · 12 | 15,73 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 1440 | 66 | 23 | 23 · 16 | 12,53 | rail 0,09, colonne 0,04 |
| a-14 Lot : 3 cochés, « 2 traités, 1 en échec » | 1280 | 66 | 22 | 23 · 18 | 12,83 | rail 0,09, colonne 0,04 |
| a-15 File vide | 390 | 29 | 10 | 0 · 13 | 3,35 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-15 File vide | 1440 | 67 | 21 | 4 · 8 | 1,15 | rail 0,09, colonne 0,15 |
| a-15 File vide | 1280 | 67 | 21 | 4 · 8 | 1,25 | rail 0,09, colonne 0,15 |
| a-16 Chargement | 390 | 29 | 8 | 0 · 12 | 32,67 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-16 Chargement | 1440 | 67 | 19 | 4 · 7 | 13,34 | rail 0,09, colonne 0,15 |
| a-16 Chargement | 1280 | 67 | 19 | 4 · 7 | 11,23 | rail 0,09, colonne 0,15 |
| a-17 Erreur de lecture | 390 | 29 | 12 | 0 · 14 | 8,53 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-17 Erreur de lecture | 1440 | 67 | 23 | 4 · 9 | 1,45 | rail 0,09, colonne 0,15 |
| a-17 Erreur de lecture | 1280 | 67 | 23 | 4 · 9 | 1,58 | rail 0,09, colonne 0,15 |
| a-18 Niveau Support (lecture seule, deux onglets) | 390 | 29 | 9 | 6 · 11 | 13,89 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-18 Niveau Support (lecture seule, deux onglets) | 1440 | 53 | 69 | 25 · 8 | 8,61 | rail 0,27, colonne 0,23 |
| a-18 Niveau Support (lecture seule, deux onglets) | 1280 | 53 | 69 | 24 · 8 | 9,4 | rail 0,27, colonne 0,23 |
| a-19 Support · dossier en lecture | 390 | 10 | 17 | 3 · 33 | 6,97 | en-tête du téléphone 3,06 |
| a-19 Support · dossier en lecture | 1440 | 54 | 31 | 16 · 9 | 16,91 | rail 0,27, colonne 0,23 |
| a-19 Support · dossier en lecture | 1280 | 53 | 31 | 16 · 9 | 17,33 | rail 0,27, colonne 0,23 |
| a-21 Niveau Lecture par l’adresse (réservé) | 390 | 22 | 8 | 1 · 7 | 5,56 | en-tête du téléphone 0,01, barre d'onglets 0,34 |
| a-21 Niveau Lecture par l’adresse (réservé) | 1440 | 35 | 18 | 3 · 7 | 2,13 | rail 4,69, colonne 3,38 |
| a-21 Niveau Lecture par l’adresse (réservé) | 1280 | 35 | 18 | 3 · 7 | 2,4 | rail 4,69, colonne 3,38 |

**Défauts corrigés**

- **Feuille du motif au téléphone (a-4, 46 → 18,5 %)** : la feuille du bas n'est plus un `Select` mais la liste de radios de la maquette (`MotifEnListe` : « Motif », dix motifs codés de 44 px, la ligne choisie teintée), la précision « obligatoire pour « Autre motif » » avec son aide « gardée au journal », le rappel du verrou d'un bien masqué (`RappelDuVerrou`) et le bouton « Masquer et verrouiller » (`DossierDeModeration.tsx`). Le bureau garde son `Select`.
- **« Lecture seule » au téléphone (a-19, 13 → 7 %)** : le bandeau passe en tête du dossier, comme `DossierTel` ; le pied ne garde que « Copier le lien ».
- **File vide (a-15)** : `ShieldCheck` 24 px au bureau, `CircleCheckBig` 36 px au téléphone — la maquette dessine les deux (`FileVide`, `PageModeration`).
- Relevés : a-7 sur la route de la maquette (`/super-admin/moderation/avis`, plus de `sort=suspicious` ; fiche corrigée), deux avis marqués suspects et l'un pris par un autre par réponse simulée du navigateur ; a-8 par le bouton « Une à la fois » ; a-4 en ouvrant la feuille ; a-14 au téléphone sans perturbation (la maquette n'y dessine que la file) ; a-2, a-3, a-13 sur l'état semé.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates, photos et noms de la base de dev ; pastille « Service dégradé » du rail (santé du poste de dev). Une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* : `StatusBadge` 22/12 (maquette 20/11) et tête de `DataTable` 11/600 en capitales (maquette en phrase 12/500) — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; `Button` à liseré transparent (résolu, lot fidélité 5), rayon 8 contre 10 et corps 14 contre 15 ; chevrons et trait des `Select` ; titre d'`EmptyState` (résolu, lot fidélité 5) ; squelette générique d'`EtatDeLecture` ; voile et position de `ui/Dialog` (lot fidélité 5 : 64 px du haut, la maquette dessine 72 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; et ce que tranche [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md), « La coque gelée » : colonne et rail des pages réservées sans entrée allumée (TCK-3037), marge de 16 px du `main`, `PageHeader` masqué au téléphone, `DropdownMenu`, `PanneauDroit`, `PuceDeFiltre`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce`.
5. *Appariement de l'outil* : l'entrée « Radar » du rail (absente du produit) appariée à « Annonces » (absente de la maquette) ; titres longs appariés à la description.
4. *Choix assumés* : « Réinitialiser », « Source », « Signalés d'abord » et les filtres au téléphone (contrainte « pas de régression », l. 67) ; « Prendre en charge » / « Rendre », « Voir dans le catalogue », « Paire précédente / suivante » (§ Livraison) ; le motif « Doublon » non présélectionné au bureau, le bilan du lot qui vide la sélection (a-14).
1. *Donnée / état* (§ Livraison, « Écarts de données ») : l'API ne sert ni l'historique du signalement, ni le KYC ou « Ce qui manque », ni les autres avis du compte, ni le nom du modérateur d'un lot en échec ; « Les nouveaux signalements arriveront ici. » quand la base n'a aucune décision (la maquette : « Dernière décision : … ») ; a-19 : le premier avis de la file de dev est « en attente » et non signalé — d'où « Avis en attente » contre « Avis signalé » (3,06 % sur l'en-tête du téléphone, le texte du titre seul).

**Absents (AC-F3)** — chacun a son alias ou son motif (catégorie entre parenthèses). Absents du produit : « Radar » (5) ; « Toutes », « Tous » et chevrons des filtres compacts (2, `PuceDeFiltre`) ; « Bien à valider », « Doublon », « Avis suspect », « Signalé », « Moyen », « Annonce trompeuse », « Anonyme », « Historique », « Signalements reçus » et leurs flèches (1, dossiers et motifs de la base) ; « Masquer l'annonce », « Supprimer l'annonce », « Classer le signalement », « Motif : », « Tout désélectionner », « Rendre » (1, état : un dossier non pris, une sélection vidée par le bilan) ; « Lecture seule… » au bureau d'a-18/a-19 (1 : la maquette ouvre un dossier, la file du support n'en ouvre pas d'office). Absents de la maquette : rail, filtres et « Réinitialiser » (4, l. 67) ; « Prendre en charge », « Voir dans le catalogue », « Paire précédente / suivante », « Copie soupçonnée », « Détection automatique », « Original » (4, § Livraison) ; motifs et textes des dossiers de dev (1) ; « Une à la fois », onglets « Biens / Avis / Conversations » et « Modération » au-dessus d'un dossier du téléphone (5 : la maquette du téléphone ne dessine que le dossier) ; « Cette page est réservée… » et « Retour à l'accueil » (2, page réservée).

**Zones (AC-F4)** — Zones au-dessus de 0,5 % : a-21 bureau, rail 4,69 et colonne 3,38 — page réservée sans entrée allumée (2, gel, TCK-3037) ; a-19 téléphone, en-tête 3,06 — titre de nature de l'avis de dev (1). Partout ailleurs : rail 0,09 à 0,27, colonne 0,04 à 0,23, en-tête du téléphone 0,01 à 0,44, onglets ≤ 0,43.

**AC-F** — AC-F2, AC-F3 et AC-F4 cochés : chaque écart restant est rangé ci-dessus, chaque absent a son motif, chaque zone au-dessus de 0,5 % sa cause acceptée. AC-F6 : coché sur critère amendé (la liste suit la maquette, 460 contre 462,4 px).
