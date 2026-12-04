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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git.

Relevés neufs de tous les écrans, téléphone 390 × 844, bureau 1440 et 1280 (`--attente 2500`), contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), sur l'arbre du 2026-12-04 après les corrections ci-dessous. Rapports et rideaux : `takussan-web/.fidelite/CONF3/TCK-3059/` (non versionné). Aucun semis pour ce ticket : ses états se tiennent sur la base de dev ou par réponse simulée du navigateur.

|---|---|---|---|---|---|---|
| a-9 Conversations · liste par fil + dossier | 390 | 30 | 12 | 0 · 8 | 5,76 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-9 Conversations · liste par fil + dossier | 1440 | 70 | 38 | 12 · 10 | 5,57 | rail 0,09, colonne 0,15 |
| a-9 Conversations · liste par fil + dossier | 1280 | 70 | 37 | 12 · 8 | 5,98 | rail 0,09, colonne 0,15 |
| a-10 Dossier d’un fil signalé | 390 | 10 | 22 | 1 · 15 | 17,68 | en-tête du téléphone 0,01 |
| a-10 Dossier d’un fil signalé | 1440 | 70 | 45 | 5 · 9 | 5,3 | rail 0,09, colonne 0,15 |
| a-10 Dossier d’un fil signalé | 1280 | 70 | 44 | 5 · 7 | 5,7 | rail 0,09, colonne 0,15 |
| a-11 Marquer traité (décision motivée) | 390 | 10 | 34 | 1 · 16 | 14,83 | en-tête du téléphone 0,01 |
| a-11 Marquer traité (décision motivée) | 1440 | 71 | 60 | 4 · 11 | 16,55 | rail 0,09, colonne 0,04 |
| a-11 Marquer traité (décision motivée) | 1280 | 71 | 59 | 4 · 9 | 17,56 | rail 0,09, colonne 0,04 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 390 | 30 | 8 | 4 · 8 | 5,28 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 1440 | 70 | 36 | 7 · 10 | 4,29 | rail 0,09, colonne 0,15 |
| a-12 Conversations · un fil traité (qui, quand, motif) | 1280 | 70 | 35 | 7 · 9 | 4,68 | rail 0,09, colonne 0,15 |
| a-20 Conversations vide | 390 | 29 | 11 | 0 · 6 | 6,09 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-20 Conversations vide | 1440 | 68 | 18 | 3 · 5 | 1,73 | rail 0,09, colonne 0,15 |
| a-20 Conversations vide | 1280 | 68 | 18 | 3 · 5 | 1,85 | rail 0,09, colonne 0,15 |

**Défauts corrigés**

- **Dossier du fil au téléphone (a-10, a-11 : en-tête 6,7 → 0,01 %)** : le fil ouvert se déclare à la barre de la coque (`DeclarerEnTete forme="detail"`, « ← Fil signalé »), commence sous elle (`max-md:top-15`) et ne garde sa propre rangée « ‹ titre » qu'au panneau de 768 à 1279 ; la bande « Précédent · n sur N · Suivant » prend les 35 px de la maquette. Comme pour le dossier de TCK-3052, ouvrir un fil depuis la liste au téléphone empile une entrée d'historique, que la flèche et le retour du système dépilent (`FileDesConversations.tsx`, `DossierDuFil.tsx`).
- **« Marquer traité » au téléphone (a-11, 26 → 14,8 %)** : la feuille s'appelle comme son geste, « Marquer traité » (maquette `FeuilleTraite`), et son intitulé « Ce qui a été fait » n'est plus que pour les lecteurs d'écran (`MarquerTraite.tsx`).

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates, photos et noms de la base de dev ; pastille « Service dégradé » du rail (santé du poste de dev). Une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* : `StatusBadge` 22/12 (maquette 20/11) et tête de `DataTable` 11/600 en capitales (maquette en phrase 12/500) — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; `Button` à liseré transparent (résolu, lot fidélité 5), rayon 8 contre 10 et corps 14 contre 15 ; chevrons et trait des `Select` ; titre d'`EmptyState` (résolu, lot fidélité 5) ; squelette générique d'`EtatDeLecture` ; voile et position de `ui/Dialog` (lot fidélité 5 : 64 px du haut, la maquette dessine 72 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; et ce que tranche [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md), « La coque gelée » : colonne et rail des pages réservées sans entrée allumée (TCK-3037), marge de 16 px du `main`, `PageHeader` masqué au téléphone, `DropdownMenu`, `PanneauDroit`, `PuceDeFiltre`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce`.
5. *Appariement de l'outil* : l'entrée « Radar » du rail (absente du produit) appariée à « Annonces » (absente de la maquette) ; titres longs appariés à la description.
1. *Donnée* : fils de dev sans agence (« Sans agence »), motifs et participants différents de la maquette ; a-10 et a-11 ouvrent le fil n° 2 de la base (« Groupe · 3 participants »), la maquette un fil direct sur un bien.
2. *Brique* : pastilles de motif à 18 px contre 20 (`Pastille`).

**Absents (AC-F3)** — chacun a son alias ou son motif (catégorie entre parenthèses). Absents du produit : « Radar » (5) ; « Appartement F3 Sacré-Cœur », « Fil direct », « Bien », « Déjà signalé », « Mamadou Fall »… (1, fil de dev sans bien ni antécédent) ; « Message à Dakar Immo » (1, fil sans agence). Absents de la maquette : « Sans agence », « Groupe · 3 participants », « Agency Admin », « Signalé il y a 23 heures » (1) ; « Annuler » de la feuille au bureau (2, `FeuilleDuBas`) ; « Une précision est requise… » (1, état : la maquette montre une précision saisie).

**Zones (AC-F4)** — Aucune zone au-dessus de 0,5 % : rail 0,09, colonne 0,04 à 0,15, en-tête du téléphone 0,01, onglets ≤ 0,45.

**AC-F** — AC-F2, AC-F3 et AC-F4 cochés. AC-F6 : coché, inchangé.
