---
id: TCK-3059
title: "Console › Modération, onglet Conversations : les fils signalés (motif, signalants, participants, agence, bien, antécédents), « Marquer traité » avec une issue motivée, l'historique des fils traités — au super-admin seul, jamais le contenu des messages"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3051, TCK-3052]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
    - "docs/features.md#29-administration--configuration"
tags: [front, console, super-admin, confiance, moderation, messagerie, signalement, non-fuite, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin voit enfin les conversations signalées — qui signale quoi, qui parle dans le fil, à propos de quel bien et de quelle agence, ce qui a déjà été signalé sur ces personnes — et marque le fil **traité** avec son issue, après avoir agi par la page qui convient (fiche de l'utilisateur, catalogue des biens). Le signalant n'a plus signalé dans le vide ([audit 11 § 1](../../../qa/audit-ux-2026-11/11-console-confiance.md#1-modération--super-adminmoderation) ; décision 2 ajustée ; [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 5).

## Contrat de données

- Lit `GET /api/admin/conversation-reports` sous la forme **par fil** de [TCK-3051](TCK-3051-signalements-de-conversation-etats-et-decision-api.md) (`filter[status]=open|handled`, `filter[reason]`, `sort`, `meta.counts`).
- Produit `POST /api/admin/conversation-reports/conversations/{conversation}/handle` (`outcome`, `note`).
- **Ce ticket ajoute** le troisième onglet de l'entrée `moderation` (les deux premiers sont posés par [TCK-3052](TCK-3052-moderation-liste-et-dossier.md)) : route `/super-admin/moderation/conversations`, geste **`'super_admin'`** dans l'inventaire, et son **compte** (`meta.counts.open`, clé de compteur de l'inventaire, lue seulement si le niveau porte le geste). Le `support` ne voit pas l'onglet, aucune requête de compte ne part pour lui, et l'URL lui rend « Réservé » (garde de page de TCK-3037) sans code propre à cette page.
- Liens sortants, **chacun rendu seulement si la page cible est ouverte au niveau** (inventaire) : fiche d'un participant `/super-admin/users/{id}` (famille 09) ; bien du fil : `/super-admin/properties?filter[search]=<référence>` (TCK-3053) ; agence : `/super-admin/agencies/{id}`.
- Invalide, après une décision, le compte de l'onglet et la file `conversation_reports` de l'accueil (TCK-3038).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-moderation&a=a` — écrans **« Conversations · liste par fil + dossier »**, **« Dossier d'un fil signalé »**, **« Marquer traité (décision motivée) »**, **« Conversations · un fil traité (qui, quand, motif) »**, **« Conversations vide »** ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- **Bureau** : même gabarit que les onglets Biens et Avis (TCK-3052) — liste de 40 px (motif en pastille, fil : bien ou type, agence, nombre de signalements, âge) avec la bascule « 2 fils à traiter · 1 fil traité » ; **dossier de 480 px** : encadré permanent « Le contenu des messages n'est pas consultable depuis la console. Vous voyez le signalement, ses auteurs et le fil, jamais ce qui s'y est écrit. » ; « Un signalement sur ce fil » / « N signalements » (signalant, motif, commentaire ou « Sans commentaire. », « il y a 1 h ») ; **« Qui est dans le fil »** (nom, rôle, « Fiche ↗ ») ; Fil · Agence · Bien ; **« Déjà signalé »** (« Mamadou Fall : 1 autre fil ce mois, traité sans suite le 8 nov. » / « Aucun autre signalement sur ces participants. ») ; puis **« Marquer traité »**.
- **« Marquer le signalement traité »** (dialogue au bureau, feuille du bas au téléphone) : « Ce qui a été fait » en quatre choix — **Sans suite** (« Rien à reprocher, ou pas assez pour agir. ») · **Traité : compte bloqué** (« Par la fiche de … ↗ ») · **Traité : bien retiré** (« Par le catalogue des biens ↗ ») · **Traité : agence prévenue** — ; « Précision (gardée au journal) », requise hors « Sans suite » ; rappel « Aucune mesure n'est prise sur le fil lui-même. Bloquer un compte, retirer un bien ou prévenir l'agence passe par leur page ; le signalement se marque ensuite traité. » et « Les 2 signalements de ce fil passent à « Traité ». Le fil n'est ni gelé ni restreint. »
- **Fil traité** : pastille « Traité · sans suite » (ou l'issue), qui, quand, précision.
- **Vide** : « Aucune conversation signalée. » (texte de la maquette) ; erreur grise et chargement comme TCK-3052.
- **Téléphone** : cartes de 88 px, dossier du fil plein écran, « Marquer traité » en barre collée, l'issue en feuille du bas.
- Vocabulaire : motifs traduits (`spam` « Spam », `harassment` « Harcèlement », `fraud` « Fraude », `inappropriate` « Propos inappropriés », `other` « Autre ») ; rôles traduits depuis leur code ; `<title>` « Conversations · Modération · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** (ADR-0106 § 2) :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Traité : agence prévenue » → « Message à Dakar Immo ↗ » | « Fiche de l'agence ↗ » (`/super-admin/agencies/{id}`) | incohérence avec [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 8 (« la console n'a pas de messagerie ») ; l'issue reste déclarée (TCK-3051) |
| Noms, biens, agences, antécédents | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Jamais le contenu des messages** : la page n'appelle aucune route de messagerie (`/api/conversations/*`) — vérifié par l'espion du client — et n'affiche que ce que rend TCK-3051.
- **Le geste avant le lien** : `support` — ni onglet, ni requête de compte, et l'URL rend « Réservé » ; un lien « Fiche ↗ » n'est rendu que si sa page est ouverte au niveau (règle de l'inventaire, jamais une liste en dur).
- Une décision qui échoue en 409 (`conversation_report.already_handled`) dit « Ce fil vient d'être traité par un autre opérateur. » et relit la liste.

## Delta à produire

- [x] Inventaire : troisième onglet de `moderation` et son compteur.
- [x] Page `/super-admin/moderation/conversations` en `PageDeConsole`, liste, dossier du fil, dialogue / feuille « Marquer traité », bascule à traiter / traités, filtre par motif.
- [x] Dictionnaire : motifs, rôles, issues, textes de l'encadré.
- [x] Références gelées des cinq écrans et entrée dans `references/retenues.json`. — vérifié le 2026-12-03 : écrans 9 à 12 et 20 de `console-moderation`, 15 références présentes, page retenue dans `retenues.json`.
- [x] `features.md` § 1.7 après fusion (`/sync-specs`) — reporté avant fusion, 2026-12-03.

## Critères d'acceptation

- [x] AC1 — Un fil à deux signalements s'affiche en une ligne ; son dossier montre les deux signalants, leurs motifs, les commentaires (ou « Sans commentaire. »), deux participants avec leur rôle, l'agence, le bien et « Déjà signalé ».
- [x] AC2 — L'encadré « Le contenu des messages n'est pas consultable depuis la console. » est présent dans **chaque** dossier ; aucune requête vers `/api/conversations` n'est émise par la page (espion). Ablation : faire lire `…/conversations/{id}/messages` au dossier → rouge.
- [x] AC3 — « Marquer traité » : « Traité : compte bloqué » sans précision → bouton inactif et aide ; avec précision → `POST …/handle` `{outcome: "account_blocked", note}` ; le fil passe dans « traités » avec « Traité · compte bloqué », qui et quand ; le compte de l'onglet baisse de 1 et la file de l'accueil est invalidée.
- [x] AC4 — « Sans suite » se valide sans précision.
- [x] AC5 — **Support** : l'onglet « Conversations » est absent de la modération, **aucune** requête vers `admin/conversation-reports` ne part (ni compte ni liste, espion du client), et `/super-admin/moderation/conversations` → « Réservé » ; `super_admin` : l'onglet porte le compte `meta.counts.open`. Ablation : déclarer l'onglet `platform.moderation.view` dans l'inventaire → rouge.
- [x] AC6 — 409 à la décision → message traduit, liste relue, jamais le message brut de l'API.
- [x] AC7 — Les liens « Fiche ↗ » mènent à `/super-admin/users/{id}` ; si l'inventaire ferme cette page au niveau, le lien n'est pas rendu (test avec une autorisation simulée).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3059.json` : les cinq écrans « Conversations » de l'approche a, persona `super_admin`, route, état reproduit, rôles des composants de données, zones identiques (coque, en-tête et onglets de la modération), alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — Mêmes largeurs intermédiaires que TCK-3052 (1280 côte à côte ; panneau superposé sous 1280 ; `scrollWidth − innerWidth = 0` à 1024 et 768).

## Tests attendus

`moderation-conversations.test.tsx` (liste, dossier, traité, vide, erreur), `moderation-conversations-acces.test.tsx` (AC5, AC7), `moderation-conversations-non-fuite.test.tsx` (AC2).

## Hors périmètre

- Toute sanction sur le fil, toute lecture des messages, tout message à l'agence depuis la console.
- Prévenir le signalant (ambition de l'audit).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Fait** : il y a un troisième onglet `/super-admin/moderation/conversations`. Son geste dans l'inventaire est `super_admin` et son compteur `conversation-reports-open`, un champ `compteur` neuf sur `OngletDeConsole`. Le hook `useCompteDeLOnglet` lit `meta.counts.open` seulement si le niveau porte le geste de l'onglet. `FileDesConversations` reprend le gabarit de TCK-3052 : une liste de 40 px, la colonne Agence retirée sous 34rem, et un dossier de 480 px collant dès `xl`, superposé de 768 à 1279 px et en plein écran au téléphone. Il y a la bascule « À traiter · Traités », les filtres Motif et Agence, et des cartes de 88 px au téléphone. `DossierDuFil` montre l'encadré, les signalants, les participants avec leur rôle, le fil, l'agence, le bien et « Déjà signalé ». « Marquer traité » s'ouvre dans `FeuilleDuBas` (dialogue au bureau, feuille du bas au téléphone), avec quatre issues et une précision requise hors « Sans suite ».
- **Décision** : elle invalide `['super-admin','conversation-reports']` (la liste et le compte de l'onglet) et l'accueil. Un 409 affiche « Ce fil vient d'être traité par un autre opérateur. » et relit la liste. La file `conversation_reports` de l'accueil (`ATraiter`) mène maintenant à la page. Le libellé du journal `conversation_reports_handled` existait déjà.
- **Tests** : `moderation-conversations.test.tsx` (10 cas), `-acces` (6 cas), `-non-fuite` (1 cas), plus les deux tests de TCK-3052, verts. Gardes vertes : `gestes-des-ecritures`, `promesses-de-delai`, `pluriels`, `check:champs` et la navigation (sauf `modules.test.ts`, rouge à cause de `droits/`, TCK-3089). `tsc` passe.
- **Ablations** (md5 restaurés) : un dossier qui lit `/api/conversations/{id}/messages` rend AC2 rouge. L'onglet déclaré `platform.moderation.view` rend AC5 rouge (3 cas). Le lien « Fiche » sans `lienOuvert` rend AC7 rouge.
- **Fidélité** : les références sont celles déjà gelées (écrans 9 à 12 et 20, `retenues.json` déjà présent). Seule l'a-9 a été comparée : 29 conformes, 41 écarts, 29 absents, 5,97 % de pixels différents à 1440 ; 13 conformes, 11 écarts, 14 absents, 13,11 % au téléphone. Les écarts viennent surtout de la donnée de dev. Aucun débordement à 768, 1024 ni 1280. AC-F2 à F5 ne sont pas tenus.
- **Écarts** (`TCK-3059.json`) : « Fiche de l'agence ↗ » remplace « Message à … » (exception du ticket). « Bloquer X ↗ » devient « Fiche de X ↗ ». L'API ne sert ni la date d'ouverture du fil, ni la date de décision des antécédents, ni de rôle genré. Le texte vide suit la maquette (« Aucun signalement de conversation. »), pas le ticket.

### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, avec `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. La table donne le dernier relevé de chaque écran ; les écrans touchés par une correction ont été rejoués après elle. Les rapports sont dans `takussan-web/.fidelite/TCK-3059/`, avec le rideau de chaque écran dans son `cote-a-cote.png`.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-9 | 390 | 29 | 13 | 0 | 9 | 13,14 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-9 | 1440 | 58 | 48 | 14 | 12 | 6,12 | rail 0,09, colonne 0,44 |
| a-9 | 1280 | 58 | 47 | 14 | 10 | 6,21 | rail 0,09, colonne 0,44 |
| a-10 | 390 | 1 | 28 | 4 | 31 | 18,3 | en-tête du téléphone 6,68 |
| a-10 | 1440 | 58 | 55 | 7 | 11 | 6,02 | rail 0,09, colonne 0,44 |
| a-11 | 390 | 0 | 40 | 5 | 35 | 25,63 | en-tête du téléphone 6,55 |
| a-11 | 1440 | 59 | 69 | 7 | 14 | 17,23 | rail 0,09, colonne 0,44 |
| a-12 | 390 | 29 | 9 | 4 | 9 | 12,56 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-12 | 1440 | 58 | 46 | 9 | 12 | 4,71 | rail 0,09, colonne 0,44 |
| a-20 | 390 | 29 | 11 | 0 | 7 | 7,29 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-20 | 1440 | 58 | 26 | 5 | 7 | 1,86 | rail 0,09, colonne 0,44 |

**Corrections de cette passe**

- `moderation/conversations/DossierDuFil.tsx`, `FileDesConversations.tsx` et `MarquerTraite.tsx` :
  - les tailles de 12 px passent en `text-[0.75rem]`, au lieu de `text-xs`, qui donnait 10,8 ;
  - les lignes de la file passent en `text-ui`, au lieu de `text-sm` (12,6) ;
  - `stroke-2` sur CheckCheck, les chevrons, EyeOff, UserRound et Info.

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` au lieu de `bg-foreground/30`, et le liseré transparent de 1 px de `Button`, viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. C'est ce qui met les zones de coque à environ 98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (pastille 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; chevrons des `Select` à 1,5 ; titre de `PanneauDroit` à 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 absent de la maquette, et l'en-tête de détail de la coque (retour) s'en écarte de 5 à 10 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. Les icônes de la page sont forcées en `stroke-2`, selon le précédent ba4468bc6.
- Données : l'essentiel des absents vient de la base de dev (autres lignes, autres volumes que la maquette), non d'un élément manquant dans le code.
- a-10 et a-11 au téléphone : l'en-tête de détail de la coque s'écarte de 6,7 %, ce qui est un écart de brique. Le dossier montré est celui d'un fil de groupe de la base de dev (« Groupe · 3 participants »), pas le fil direct de la maquette ; c'est une différence de données.
- Filtre « Motif » : la maquette affiche une étiquette suivie de « Tous », le produit un `Select` « Motif : ». La pastille du motif fait 21,6 px de haut contre 20.
- « Bloquer… » (`lucide-ban`) n'apparaît pas pour le fil de dev relevé.

**AC-F**

- AC-F2 et AC-F3 : non cochés, à cause des écarts expliqués ci-dessus.
- AC-F4 : non coché. Rail et colonne sont à 0,09 et 0,44 ; l'en-tête de détail au téléphone est à 6,7 % (brique).
- AC-F5 : coché.
- AC-F6 : il était déjà coché. `balayer` le confirme : débord 0 à 768, 1024 et 1280.

**Après la portée de la console (ADR-0142, amendement)** : a-9 bureau 1440 58 conformes · 48 écarts · 5,9 % (avant : 58 · 48 · 6,12 %) ; a-9 téléphone 29 conformes · 13 écarts · 10,75 % (avant : 29 · 13 · 13,14 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé neuf de chaque écran après 3e87781ac, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`). Rapports et rideaux dans `takussan-web/.fidelite/TCK-3059/`. Les états absents de la base ont été semés par AJOUT, sous le verrou, relevés pendant qu'il était tenu, puis annulés (script d'annulation éprouvé avant : compte des tables identique avant et après). Les chargements sont relevés lecture retenue puis « Réessayer » (requête pendante), et non plus sur l'état d'erreur.

| Écran | Appareil | Conformes | Écarts | Absents (produit · maquette) | % px | Zones |
|---|---|---|---|---|---|---|
| a-9 Conversations · liste par fil + dossier | 390 | 30 | 12 | 0 · 8 | 8,79 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-9 Conversations · liste par fil + dossier | 1440 | 68 | 40 | 12 · 10 | 5,59 | rail 0,09, colonne 0,15 |
| a-9 Conversations · liste par fil + dossier | 1280 | 68 | 39 | 12 · 8 | 6,01 | rail 0,09, colonne 0,15 |
| a-10 Dossier d’un fil signalé | 390 | 1 | 28 | 4 · 29 | 17,75 | en-tête du téléphone 6,68 |
| a-10 Dossier d’un fil signalé | 1440 | 68 | 47 | 5 · 9 | 5,33 | rail 0,09, colonne 0,15 |
| a-10 Dossier d’un fil signalé | 1280 | 68 | 46 | 5 · 7 | 5,73 | rail 0,09, colonne 0,15 |
| a-11 Marquer traité (décision motivée) | 390 | 1 | 39 | 5 · 33 | 26,16 | en-tête du téléphone 6,55 |
| a-11 Marquer traité (décision motivée) | 1440 | 69 | 62 | 4 · 12 | 16,7 | rail 0,09, colonne 0,04 |
| a-11 Marquer traité (décision motivée) | 1280 | 69 | 61 | 4 · 10 | 17,69 | rail 0,09, colonne 0,04 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 390 | 30 | 8 | 4 · 8 | 8,31 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 1440 | 68 | 38 | 7 · 10 | 4,32 | rail 0,09, colonne 0,15 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 1280 | 68 | 37 | 7 · 9 | 4,71 | rail 0,09, colonne 0,15 |
| a-20 Conversations vide | 390 | 30 | 10 | 0 · 6 | 6,88 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-20 Conversations vide | 1440 | 66 | 20 | 3 · 5 | 1,71 | rail 0,09, colonne 0,15 |
| a-20 Conversations vide | 1280 | 66 | 20 | 3 · 5 | 1,83 | rail 0,09, colonne 0,15 |

**Défauts corrigés**

- Filtre d'agence en `AgencyCombobox compacte`, comme la file des biens.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates et photos de la base de dev. C'est l'essentiel du % de pixels des listes ; une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* (signalées, non corrigées) : `StatusBadge` 22/12 (amendement d'ADR-0142) ; tête de `DataTable` 11/600 en capitales contre 12/500 ; `Button` à liseré transparent (marges 12,6 contre 10,8) ; chevrons et trait des `Select` ; squelette générique d'`EtatDeLecture`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce` (rgb 76,70,65).
5. *Appariement de l'outil* : l'entrée « Radar » du rail appariée à « Annonces » ; titres longs appariés au texte de la description.

**Coque, signalée sans correction** (agent de la coque) : largeur du titre et de la description de `PageHeader` (424 px contre 1 102) et description affichée au téléphone ; en-tête de détail du téléphone (5,4 à 7,6 % sur sa zone) ; voile de `ui/Dialog` (zones de coque à 16 à 99 % sous un dialogue) ; colonne du support et du lecteur (3,34 à 3,38 %, rail 4,69 pour le lecteur).

1. *Donnée* : fils de dev sans agence (« Sans agence »), motifs et participants différents de la maquette.
2. *Brique* : pastilles de motif à 18 px contre 20.

**AC-F**

- AC-F2 et AC-F3 : non cochés — dossier du fil au téléphone (a-10, a-11) sous l'en-tête de la coque. AC-F4 : non coché, rail 0,09 et colonne 0,04 à 0,15 tiennent, pas l'en-tête de détail au téléphone (6,6 %, coque). AC-F6 : coché, inchangé.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-9 · bureau-1440 : 40 → 38 écarts, 5,59 → 5,55 % ; a-9 · telephone : 12 → 12 écarts, 8,79 → 5,75 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : interlignes, marges et trait des icônes (bureau), rangée d'onglets (téléphone, y et hauteur). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (moderation a-9) rail 0,09 %, colonne 0,15 % ; téléphone (moderation a-9) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3059-*`.
