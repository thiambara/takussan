---
id: TCK-3070
title: "Console : le geste qui touche toute la plateforme — récapitulatif de l'effet, puis second facteur (brique commune, décision 6a) ; maintenance et rejeu des tâches passent sous step-up"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037]
blocks: [TCK-3072, TCK-3074, TCK-3075, TCK-3076, TCK-3078]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, back, console, super-admin, securite, second-facteur, recapitulatif, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Avant qu'un geste ne ferme la plateforme, ne coupe une IA, ne rejoue une tâche d'argent, n'ouvre une fonction à toutes les agences ou ne change une règle de toutes les agences, le `super_admin` lit **en une phrase ce qui va se passer et pour qui**, puis prouve qui il est. Le second facteur dit *qui* agit ; le récapitulatif dit *ce qu'il fait* ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md), décision 6a, « Retenu (délégué, 2026-12-03) » : règle de **toute** la console).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

**API (petit, prescriptif).** `ProtectedActions::STEP_UP` (`app/Support/Security/ProtectedActions.php:268`) porte déjà les réglages (`PlatformSettingController@bulkUpdate`), les drapeaux (`FeatureFlagController@update`, `@override`), les intégrations (`Admin\IntegrationController@update`, `@test`) et l'IA (`AiRoleController@update`/`@destroy`, `AiUsageController@update`, `AiModelController@store`/`@update`/`@destroy`, `AiProviderController@test`, `AiEvaluationController@store`/`@storeSuite`). **Il n'y figure ni la maintenance ni les tâches en échec** : `Admin\MaintenanceController@store`/`@destroy` et `FailedJobController@retry`/`@retryAll`/`@destroy` partent sur la seule 2FA de session (`EnsureSuperAdmin`), sans step-up — c'est pourquoi l'audit relève « fermer la plateforme part au clic » alors que les réglages exigent le second facteur. Ce ticket les ajoute à `STEP_UP`, chacun avec une ligne de motif (« fermer ou rouvrir la plateforme à tous », « rejouer une tâche peut appliquer deux fois un geste d'argent », « effacer la trace d'un échec »). Avant d'écrire : relever où `ProtectedActionsCoverageTest` recense les actions mutantes de `/api/admin/*` et y retirer ces cinq actions de toute liste d'exemption où elles figureraient.

**Front — la brique** `components/admin/super/briques/RecapitulatifDuGeste.tsx` (exportée par `briques/index.ts`, à côté de `Geste`, `PageDeConsole`, `SousNavigation`) :

| Prop | Rôle |
|---|---|
| `titre` | le geste en verbe et objet (« Programmer une maintenance », « Couper « Extraction des annonces du Radar » ? ») |
| `effet` (`ReactNode`) | **obligatoire** : la phrase d'effet, qui nomme qui est touché et quand (« Takussan sera fermé à tous les visiteurs et à toutes les agences jeudi 26 nov. de 22:00 à 23:00 ; un bandeau les préviendra dès 21:30. La console reste ouverte. ») |
| `changements?` | lignes « avant → après » (`AvantApres` de la maquette : libellé, ancienne valeur barrée, nouvelle, phrase d'effet en dessous) |
| `avertissement?` | encadré `warning` (« Cette tâche n'est pas sûre à rejouer : … ») |
| `libelleConfirmer` | **le verbe du geste**, jamais « Confirmer » ni « OK » (« Fermer Takussan jeudi de 22:00 à 23:00 », « Couper l'usage », « Enregistrer 2 modifications ») |
| `ton` | `destructive` (fermer, couper, retirer, supprimer) ou `primary` |
| `phraseARetaper?` | réservée aux gestes **de masse irréversibles** (tout rejouer, supprimer) : bouton inactif tant que la phrase n'est pas retapée à l'identique — le patron « REJOUER » / « SUPPRIMER » de `failed-jobs.tsx:194-263`, déplacé ici |
| `surConfirmer` | la mutation, appelée **dans** `avecGardeDoubleFacteur` (`lib/double-facteur.ts:62`) : un 403 `two_factor_step_up_required` ouvre la boîte de code (`useGardeDoubleFacteur`), puis rejoue **une** fois |

- Le dialogue reste ouvert pendant la preuve et l'envoi ; il ne se ferme qu'au succès ; une erreur se lit **dans** le dialogue, au-dessus des boutons (message par `useMessageErreurApi`, jamais le `message` brut) ; un second clic pendant l'envoi ne renvoie rien.
- Au téléphone (sous `md`), même contenu en **feuille du bas** (la feuille de `f11-pieces` reprise dans le produit), boutons pleine largeur de 48 px.
- Mention du second facteur sous le récapitulatif (icône clé, 12 px, `muted-foreground`).

**Inventaire des gestes de 6a, et qui les branche** (la garde ci-dessous le tient) :

| Geste | Composant | Ticket |
|---|---|---|
| Programmer, annuler une maintenance | `maintenance.tsx` (refait) | TCK-3074 |
| Rejouer une tâche ; tout rejouer, supprimer (phrase) | `failed-jobs.tsx` (refait) | TCK-3072 |
| Enregistrer les réglages (avant → après) | `platform-settings.tsx` | TCK-3075 |
| Ouvrir ou fermer une fonction pour tout le monde, régler sa portée | `feature-flags.tsx` | TCK-3075 |
| Remplacer les identifiants de paiement d'une agence | `integrations.tsx` | TCK-3076 |
| Couper un usage d'IA, retirer un modèle, réinitialiser une chaîne | `ai/AiUsagesPanel.tsx`, `ai/AiModelsPanel.tsx`, `ai/AiRolesPanel.tsx` | TCK-3078 |

## Direction UX / Artistique

- Maquettes de référence — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes) : la pièce `Recapitulatif` / `AvantApres` / `SecondFacteur` de `…/maquettes/pages/console/f13-pieces.tsx`, rendue dans `?p=console-f13-maintenance&a=a` écrans « Récapitulatif de l'effet, puis second facteur » et « Annuler la maintenance · récapitulatif (téléphone : confirmé) », `?p=console-f13-ia&a=a` écran « Couper un usage · récapitulatif », `?p=console-f13-sante&a=a` écrans « Rejouer une tâche sûre · récapitulatif » et « Rejouer les 3 · phrase à retaper (geste de masse) », `?p=console-f13-parametres&a=a` écrans « Plateforme · récapitulatif avant → après » et « Fonctions activables · ouvrir à tout le monde, récapitulatif ».
- Bloc « Ce qui va se passer » : surtitre 11 px capitales `muted-foreground`, fond `muted/40`, bordure, 14 px au bureau, 15 px au téléphone.
- Textes au vouvoiement, `fr`/`en`/`wo` (`wo` = le texte français tel quel).

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Un second facteur vous sera demandé. » | « Un second facteur peut vous être demandé. » | donnée : le step-up vaut 10 min sur le jeton (`RequireRecentTwoFactor`, « TOTP saisi sur CE jeton il y a moins de 10 min ») ; dans cette fenêtre, la phrase de la maquette serait fausse. **Tranché à la rédaction** (la plus prudente : ne rien promettre que l'API ne tient pas). |

## Contraintes strictes (métier)

- **Le récapitulatif n'est pas une confirmation générique** : `effet` est obligatoire (type), et le test refuse un `libelleConfirmer` égal à « Confirmer » / « OK » / « Valider ».
- **La phrase à retaper reste aux gestes de masse irréversibles** : aucun des gestes unitaires de la table ne la demande.
- **Le front ne remplace pas l'API** : la brique s'ajoute au step-up, elle ne le simule pas ; un appel direct à la route sans step-up rend 403, quel que soit l'écran.
- **Pas de régression** : les gestes déjà sous step-up gardent leur rejeu après la preuve (TCK-1203) ; « Rejouer tout » garde sa limite de 500 dite dans le texte ; l'erreur d'une action se lit au bon endroit (`failed-jobs.tsx:98-101`).

## Delta à produire

- [x] API : cinq actions ajoutées à `STEP_UP` avec leur motif ; test.
- [x] **Les écrans actuels suivent, dans ce même ticket** : relevé du 2026-12-03, ni `maintenance.tsx` ni `failed-jobs.tsx` n'appellent `avecGardeDoubleFacteur` — sans changement, le step-up ajouté casserait « Programmer », « Annuler la fenêtre », « Rejouer », « Rejouer tout » et « Supprimer » jusqu'à TCK-3072 et TCK-3074. Les cinq appels existants passent dans `avecGardeDoubleFacteur` (preuve puis rejeu), sans autre changement d'écran.
- [x] `RecapitulatifDuGeste` (dialogue au bureau, feuille au téléphone), `AvantApres`, mention du second facteur ; export par `briques/index.ts`.
- [x] **Garde à cliquet** `briques/__tests__/gestes-de-plateforme.test.ts` : chaque fichier de la table ci-dessus importe `RecapitulatifDuGeste`, **ou** figure sur une liste « en attente » qui nomme son ticket ; la liste ne peut que rétrécir (un ajout rougit). À la livraison de ce ticket, les six lignes y sont ; chaque ticket de la table retire la sienne.
- [x] Tests (harnais `rendre` / `doublerLApi()`, TCK-3010).

## Critères d'acceptation

- [x] AC1 — **API** : sur un jeton 2FA sans step-up récent, `POST admin/maintenance`, `DELETE admin/maintenance`, `POST admin/jobs/failed/{id}/retry`, `POST admin/jobs/failed/retry-all` et `DELETE admin/jobs/failed/{id}` rendent 403 `two_factor_step_up_required` **sans rien écrire** (aucune `MaintenanceWindow`, la ligne de `failed_jobs` toujours là) ; après `POST auth/two-factor/step-up`, ils passent. **Ablation** : retirer une des cinq entrées de `STEP_UP` → son cas rougit (écrit dans la PR).
- [x] AC1b — **Les écrans actuels ne cassent pas** : sur `maintenance.tsx` et `failed-jobs.tsx` tels qu'ils sont, chacun des cinq gestes, rejeté une première fois en 403 `two_factor_step_up_required` par le double d'API, ouvre la boîte de code puis réussit au rejeu (cinq tests). Ablation : retirer l'enrobage d'un geste → son test rougit.
- [x] AC2 — La brique, ouverte sur un `effet` connu : la phrase est dans le dialogue **avant** tout appel ; un clic sur le verbe appelle la mutation une fois ; sur 403 step-up, la boîte de code s'ouvre, la preuve faite, la mutation est rejouée **une** fois (deux appels au total, compte du double d'API) ; preuve annulée → aucun troisième appel, le dialogue reste ouvert avec son récapitulatif.
- [x] AC3 — Une erreur 422 rend son message traduit **dans** le dialogue ; le dialogue ne se ferme pas ; aucun `message` brut d'API dans le DOM.
- [x] AC4 — Avec `phraseARetaper="REJOUER"` : bouton inactif tant que la saisie diffère (« rejouer », « REJOUER  ») ; sans la prop, aucun champ de saisie. Un composant de la table qui passerait `phraseARetaper` à un geste unitaire est refusé par la garde (liste blanche : tout rejouer, supprimer).
- [x] AC5 — À 390, le récapitulatif s'ouvre en feuille du bas ; le bouton du verbe mesure au moins 44 px de haut et reste visible sans défilement avec un `effet` de trois lignes.
- [x] AC6 — La garde à cliquet est verte sur l'arbre livré ; retirer l'import de `RecapitulatifDuGeste` d'un fichier déjà branché la fait rougir ; ajouter une entrée « en attente » la fait rougir (ablations écrites dans la PR).

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) — pour le dialogue seul (la page autour relève de son ticket) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3070.json` (modèle de TCK-2684) : écrans « Couper un usage · récapitulatif » (`console-f13-ia` a=a) et « Récapitulatif de l'effet, puis second facteur » (`console-f13-maintenance` a=a), bureau et téléphone ; persona `super_admin` ; zone comparée = le dialogue (la page derrière exclue). Le gel est par page (`references/retenues.json`) : **ce ticket gèle les pages `console-f13-ia` et `console-f13-maintenance`** (il passe le premier) ; TCK-3074 et TCK-3078 reprennent ces références sans les regeler.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, [ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)), hors l'exception ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Aucun libellé ni icône de la maquette absent sans alias ou motif écrit.
- [x] AC-F4 — Sans objet (aucune zone identique à une autre page dans ce périmètre).
- [x] AC-F5 — Preuve dans la PR : par écran et par appareil, `conformes · écarts · absents · % pixels`, chemin du rideau.
- [ ] AC-F6 — À 360 et à 1280, le dialogue tient sans défilement horizontal (`scrollWidth − innerWidth = 0`) ; au bureau sa largeur est celle de la maquette, au téléphone la feuille prend toute la largeur.

- **Relevé de TCK-3045 (2026-12-03, ajout de la session)** : `AgencySubscriptionController@store`, `@cancel` et `@updateOverrides` changent aussi le prix ou la commission d'une agence et ne sont **pas** sous second facteur. Les mettre dans `ProtectedActions::STEP_UP` avec les gestes de ce ticket (récapitulatif de l'effet compris côté front), test d'ablation à l'appui.

## Hors périmètre

- Brancher chaque geste : les tickets de la table (3072, 3074, 3075, 3076, 3078) ; les familles 9 à 12 l'emploient pour leurs propres gestes qui touchent toute la plateforme (abonnements, reversements), sans la redécrire.
- Changer la durée de validité du step-up (10 min) ou exiger une preuve fraîche à chaque geste.
- `ConfirmActionDialog` pour les gestes qui ne touchent qu'un objet (bloquer un compte) : il reste.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `ProtectedActions::STEP_UP` + `MaintenanceController@store|destroy`, `FailedJobController@retry|retryAll|destroy` et (relevé de TCK-3045) `AgencySubscriptionController@store|cancel|updateOverrides`, chacun motivé ; aucune liste d'exemption ne les portait (`/api/admin/*` hors du registre). `PlatformWideGestureStepUpTest` (8 gestes × refus sans écriture / passage après `auth/two-factor/step-up`, jeton à 2FA de session vieille d'une heure) + `ProtectedActionsCoverageTest::test_les_gestes_de_toute_la_plateforme_exigent_le_step_up`. Ablations : retirer `retryAll` ou `updateOverrides` de `STEP_UP` → leur cas rougit.
- **Écrans actuels (AC1b)** : `maintenance.tsx` (2), `failed-jobs.tsx` (3) et `billing/AdminAgencySubscriptionPanel.tsx` (3) appellent `avecGardeDoubleFacteur` ; une preuve annulée n'affiche plus d'échec. Tests `*.double-facteur.test.tsx` avec la vraie `GardeDoubleFacteur` ; ablation geste par geste : 8/8 rougissent.
- **Brique** `briques/RecapitulatifDuGeste.tsx` (+ `AvantApres`, `SecondFacteur`, exportés par `briques/index.ts`) : un seul dialogue Base UI, feuille du bas sous `md` (pied hors défilement, boutons 48 px), dialogue 520/540/560 au bureau ; `surConfirmer` asynchrone dans la garde, `surSucces`, `surErreur` (→ `true` : traitée par l'appelant, pour le 409 de TCK-3072), `repliDErreur`. Verbe générique refusé (lève hors production). Ablations : garde retirée, filtre de preuve annulée, fermeture pendant l'envoi, phrase rognée → chacune rougit.
- **Garde à cliquet** `briques/__tests__/gestes-de-plateforme.test.ts` : 9 écrans « en attente » (les 8 de la table + `AdminAgencySubscriptionPanel` → TCK-3084) ; juge pur éprouvé par cas synthétiques permanents (import retiré, entrée ajoutée, entrée périmée, phrase sur un geste unitaire).
- **Mesuré au navigateur** (hôte local temporaire, retiré) : à 390 × 844 le verbe fait 48 px, bas à 832, `scrollWidth − innerWidth = 0` ; à 1280 largeur 560/540 comme la maquette, 0 débordement.
- **Écarts** : exception de la maquette appliquée (« peut vous être demandé ») ; fiche de fidélité TCK-3070.json et gel de `console-f13-ia`/`console-f13-maintenance` non faits (AC-F1–F6 non cochés : aucun écran du produit ne monte encore la brique, `retenues.json` est en cours d'édition par un autre ticket) ; deux dialogues superposés (récapitulatif + boîte de code) non éprouvés au navigateur, seulement en jsdom — même patron que `super-admins/page.tsx`.

### Fidélité (passe du 2026-12-03)

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) |
|---|---|---|---|---|
| `console-f13-parametres` a-4 (fonction ouverte à tout le monde, récapitulatif) · 1440 | 48 | 34 | 41 · — | 87,62 (page derrière sous le voile) |

Relevé sur `/super-admin/feature-flags` : « Régler… » sur une fonction fermée, interrupteur ouvert, « Vérifier et enregistrer… » — le récapitulatif s'ouvre, rien n'est confirmé. Le récapitulatif de la maintenance n'a pas pu être atteint par l'outil (sélecteur de date du premier pas).

Prouvé, conforme nœud à nœud : boîte de l'effet (502 px, bord, fond `muted/40`, 12 + 16 px de marge), surtitre « Ce qui va se passer » 11/600 majuscules, ligne « libellé : avant → après » 14 px (libellé 600, avant en encre douce, après 600), clé du second facteur 12 px trait 1,75, pied à filet haut, largeur du dialogue 540 px, bouton primaire terre cuite. Corrigé : flèche de `AvantApres` en trait 2 (maquette). Tests `RecapitulatifDuGeste.test.tsx` 16/16.

Écarts acceptés :
- « Un second facteur **peut** vous être demandé » : exception de la maquette déjà écrite (le step-up vaut 10 min).
- La page des fonctions pose une phrase d'effet au-dessus de la ligne avant → après (« Tous les comptes… ») et un libellé « Ouverte à » ; la maquette met le nom de la fonction dans la ligne — contenu de TCK-3075, pas de la brique.
- « Retour » au lieu d'« Annuler » : `libelleRenoncer` de la page.
- Boutons 12,6 px rayon 9 (primitive `Button` à densité ×0,9) contre 13 px rayon 7,2 de `BoutonConsole` ; bord transparent de 1 px — écart de brique signalé (`components/ui`).
- Page derrière le dialogue : voile flouté de `components/ui/dialog`.

AC-F1 (fiche propre, gel ia/maintenance), AC-F2, AC-F5 et AC-F6 restent ouverts : un seul écran relevé au bureau, sans téléphone. Rapports : `takussan-web/.fidelite/TCK-3070/`.

**Après la portée de la console (ADR-0142, amendement)** : a-4 bureau 1440 47 conformes · 29 écarts · 89,04 % (avant : 48 · 34 · 87,62 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Aucun écran téléphone n'est relevé pour cet écran : la passe n'avait gelé que le bureau.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Fiche `TCK-3070.json` créée (étend `TCK-3036.json`) : les deux écrans du dialogue, zone « dialogue » = la boîte du récapitulatif, page derrière exclue des pixels. Téléphone sans objet : les deux références téléphone ne montrent pas le dialogue (« Couper un usage se fait depuis le bureau », « Programmer une maintenance se fait depuis le bureau »). Les comptes du tableau portent sur la page entière ; **dans la boîte du dialogue seule** : ia a-2 6 conformes · 12 écarts · 2 absents du produit · 4 de la maquette (1440), 8 · 13 · 2 · 4 (1280) ; maintenance a-6 12 · 9 · 6 · 4 (1440 et 1280). Largeur du dialogue au bureau : 540 et 560 px, celles de la maquette.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-ia` a-2 · bureau-1440 | 72 | 74 | 8 · 39 | 10,78 | dialogue 13,63 |
| `console-f13-ia` a-2 · bureau-1280 | 72 | 74 | 8 · 39 | 10,3 | dialogue 13,64 |
| `console-f13-maintenance` a-6 · bureau-1440 | 86 | 22 | 8 · 7 | 3,3 | dialogue 17,77 |
| `console-f13-maintenance` a-6 · bureau-1280 | 86 | 22 | 8 · 7 | 3,6 | dialogue 17,77 |

Rapports : `takussan-web/.fidelite/TCK-3070/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : montants du jour (« 0 F CFA dépensés sur 1 998 » contre « 512 F CFA / 2 000 »), date de la fenêtre (10 déc. contre 26 nov.).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `ui/Dialog` (voile, dialogue posé plus bas, croix 1,5 en encre douce).
- **4 · choix assumé** : « Un second facteur **peut** vous être demandé » (exception de la maquette, step-up de 10 min) ; verbe de la maintenance « Fermer Takussan jeudi de 22:00 à 23:00 » au lieu de « Programmer » (TCK-3074, « verbe d'AC2 au lieu de « Programmer » »).

**Défauts corrigés :** Aucun dans la brique : elle est conforme nœud à nœud sur sa structure (titre, surtitre « Ce qui va se passer », boîte de l'effet, ligne de la clé, pied à filet, largeur).

**Reste :**

- Contenu passé par les pages, compté dans la zone « dialogue » (13,6 % ia, 17,8 % maintenance) : l'effet de la maintenance en un paragraphe contre une phrase grasse suivie de trois puces (`maintenance.tsx`, `effet` du récapitulatif) ; le gras « elles restent en attente » absent de l'effet de « Couper » (`AiUsagesPanel.tsx`, `recapCouper`) ; « Garder l'usage actif » au lieu d'« Annuler » (`AiUsagesPanel.tsx`, `libelleRenoncer`).
- AC-F6 : la feuille du bas à 360 n'est pas relevée (la maquette ne la dessine pas) ; mesurée à 390 à la livraison seulement.

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 414 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 coché. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe. AC-F1 coché pour la fiche et les références, gelées par TCK-3074 et TCK-3078 : la fiche ne porte que le bureau, le téléphone étant sans objet (ci-dessus). AC-F4 : sans objet. AC-F6 du dialogue reste ouvert : la feuille du bas n'est pas relevée à 360.

**Après la passe des briques (2026-12-04)** — non re-relevé : les deux écrans du ticket sont des dialogues obtenus par des scripts de perturbation hors dépôt (`ia2.js`, `m6.js`), absents de cette passe. Les écarts de brique que le bloc ci-dessus signale sont traités dans les briques, sous la portée de la console : trait des icônes lucide à 2 (au lieu de 1,5 / 1,75), `Button` à `px-3` (10,8 px) et interligne 19,5 (ADR-0142, amendement de la passe des briques), mesurés sur `/super-admin/alerts` et `/super-admin/audit`. Restent : `ui/Dialog` (voile et position : catégorie 2, cf. TCK-3044 a-5) et le contenu passé par les pages (`maintenance.tsx`, `AiUsagesPanel.tsx`, cf. « Reste »). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-parametres a-4) rail 99,6 %, colonne 99,68 %, dialogue 16,02 %. Rail, colonne et dialogue au-dessus de 0,5 % : l'écran a-4 est le dialogue, et son voile couvre la coque (catégorie 2). AC-F4 reste « sans objet ». Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3070-*`.
