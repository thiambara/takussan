# La refonte de la console `/super-admin`

- **Date** : 2026-12-03
- **Décision** : [ADR-0142](../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) — six familles, deux niveaux de navigation, le geste avant le lien, la charte Lin, les fusions, l'accueil « ce qui brûle, ce qui attend, comment ça va », le journal des alertes, la console sans messagerie. Accepté par le porteur le 2026-12-03 (« je valide tes recommandations, poursuis »).
- **Audits** : [08 — coque, accueil, alertes, entrée](../qa/audit-ux-2026-11/08-console-coque-et-accueil.md) (et l'architecture des 50 pages), puis `09-console-comptes-et-agences.md`, `10-console-argent.md`, `11-console-confiance.md`, `12-…` (Radar) et `13-…` (plateforme) du même dossier.
- **Maquettes** (locales, hors de git, référence de fidélité — [README de l'audit, § Maquettes](../qa/audit-ux-2026-11/README.md#maquettes)) : `console-coque` **c**, `console-accueil` **a**, `console-alertes` **a**, `console-entree` **a** ; coque commune `chrome-console.tsx` ; familles 9 à 13 dans `catalogue-console-09.ts` à `-13.ts`.
- **S'appuie sur** : ADR-0047 (niveaux et gestes), ADR-0055 (impersonation), ADR-0106 (la maquette fait foi au pixel), ADR-0107 (densité du bureau), ADR-0114 § 2 (signalements de conversation), ADR-0140 (une classe de tests par module).

## L'idée

La console est l'outil de l'équipe : le `super_admin` y décide, le `support` y passe ses journées, le `viewer` la lit une fois par semaine. Aujourd'hui une colonne sombre de 33 entrées sans architecture métier, un accueil qui s'ouvre sur des refus pour deux niveaux sur trois, et une page « Alertes » qui ne montre aucune alerte. La refonte pose d'abord **un socle** — un inventaire unique des pages et de leurs gestes, les briques qui empêchent tout refus visible, la coque — puis reprend les pages famille par famille, au pixel.

## Les vagues

> ⚠ **Numéros de vague.** Le brief demandait 93 et 94 ; ces deux numéros sont déjà pris dans `docs/backlog/waves.json` (93 = Le Fil, lot 0 ; 94 = Le Fil, lot 1), et la dernière vague est la 100. Les tickets portent donc **101** et **102**. Les deux lignes à ajouter à `waves.json` (la garde `check-backlog.mjs` refuse une vague absente du catalogue) :
>
> ```json
> "101": "Refonte de la console /super-admin, socle et famille 8 — inventaire unique, briques du geste, coque Lin à deux niveaux, accueil par niveau, journal des alertes, entrée (ADR-0142, plan docs/plans/2026-12-03-refonte-console.md) (TCK-3034 → TCK-3040)",
> "102": "Refonte de la console /super-admin, familles 9 à 13 — comptes et agences, argent, confiance, Radar, plateforme, au pixel des maquettes retenues (ADR-0142) (tickets à écrire)"
> ```

### Vague 101 — le socle et la famille 8

| Ticket | Côté | Dépend de | Ce qu'il pose |
|---|---|---|---|
| [TCK-3034](../backlog/tickets/todo/TCK-3034-journal-et-acquittement-des-alertes.md) | API | — | Journal des déclenchements, résultat de chaque envoi, acquittement, résolution automatique des alertes d'état, lecture par famille selon le niveau |
| [TCK-3035](../backlog/tickets/todo/TCK-3035-inventaire-unique-de-la-console.md) | front | — | L'inventaire familles → pages, chaque entrée avec son geste ; garde de recensement ; redirection de `/system` |
| [TCK-3037](../backlog/tickets/todo/TCK-3037-briques-de-la-console.md) | front (+ API mince) | 3035 | Garde de page « Réservé », `usePeutAgir` / `<Geste>`, `PageDeConsole`, `SousNavigation` ; garde à cliquet des mutations ; `minimum_levels` dans `me/abilities` |
| [TCK-3036](../backlog/tickets/todo/TCK-3036-coque-de-la-console-au-pixel.md) | front | 3035, 3037 | La coque au pixel : rail, colonne, « Aller à », compte et niveau, impersonation, onglets du téléphone par niveau, portée de densité, fin de la messagerie |
| [TCK-3038](../backlog/tickets/todo/TCK-3038-accueil-de-la-console-par-niveau.md) | API + front | 3034, 3036, 3037 | L'accueil par niveau et `GET /api/admin/console/home` |
| [TCK-3039](../backlog/tickets/todo/TCK-3039-alertes-a-deux-onglets.md) | front | 3034, 3036, 3037 | Les alertes à deux onglets |
| [TCK-3040](../backlog/tickets/todo/TCK-3040-entree-de-la-console.md) | API + front | — | Le niveau dit à la preuve de double facteur et à l'activation |

Ordre : **3034 ∥ 3035 ∥ 3040** → **3037** → **3036** → **3038 ∥ 3039**.

### Vague 102 — les pages des familles 9 à 13

Un ticket (ou un petit lot) par chantier des audits 09 à 13, écrit une fois la vague 101 fusionnée, sur la coque et les briques livrées. Chaque ticket de page :

- range ses pages dans l'inventaire (et y déclare ses éventuelles redirections) ;
- monte sa page dans `PageDeConsole`, passe ses actions par `<Geste>` et **retire ses composants de la liste d'exceptions** de la garde à cliquet de TCK-3037 ;
- porte les critères AC-F1 à AC-F6 et gèle ses références.

Familles : 09 comptes et agences · 10 argent (avec l'audit détaillé de Rapports) · 11 confiance (dont l'onglet « Conversations » de la modération, ADR-0142 § 5, et les Référentiels) · 12 Radar · 13 plateforme (Santé à trois onglets, Paramètres à trois onglets, IA, journal d'audit).

## Règles de livraison

- **Arbre partagé**, branche de vague depuis `dev` ; **au plus 5 agents qui implémentent** à la fois, **un agent neuf par ticket**, rapport court ; **la session commite, ticket par ticket** (message en français, `feat(console): … (TCK-NNNN)`), après `./vendor/bin/pint` côté API et `npm run lint` + `npx tsc --noEmit` côté front (tsc une fois en fin de ticket, sous verrou).
- Un agent ne lance que les tests de ce qu'il touche (`php artisan test <fichier>`, `npx vitest run <fichier>`), jamais une suite entière ; les **suites entières sont jouées par la CI** : push, **PR vers `dev`**, et l'implémentation continue pendant ce temps. **Fusion sur CI verte**, jamais sur rouge.
- Chaque garde de sécurité ou de non-fuite se prouve **par ablation**, écrite dans la PR (ce qui a été retiré, ce qui a rougi).
- **Fidélité** : à **360** (relevé) et **390** (référence), et à **1280** et **1440** au bureau ; preuve contre les références gelées, jamais à l'œil sur la visionneuse ; le porteur valide sur le rideau.
- Re-mesurer la prémisse de chaque ticket avant de l'implémenter ; ce qui diffère s'écrit dans ses notes. Ce qu'on trouve en chemin se corrige dans le ticket en cours, sans ticket de suivi.
- Après la fusion de TCK-3034 : `/sync-specs` (les tables `alert_triggers` et `alert_deliveries` dans `docs/models-spec.md`, la ligne de la console dans `docs/features.md` § 2.9).

## Ce qui est exclu

- L'approche ⚑ sombre et dense (décision 1b) : écartée.
- Le résumé du matin par e-mail ou WhatsApp, la notification push d'une alerte (FB1, en attente du porteur).
- La file « Comptes signalés » du `support` : aucune source dans l'API.

## Journal

- **2026-12-03** — Vague 101 (socle) : TCK-3034 (journal et acquittement des alertes), TCK-3035 (inventaire),
  TCK-3037 (briques : « Réservé », gestes, sous-navigation, pastille de niveau), TCK-3040 (entrée) commités sur
  `feat/console-vague-101`. Familles 9 à 13 auditées, maquettées et tranchées par délégation (« Retenu (délégué,
  2026-12-03) » dans chaque audit) ; tickets TCK-3041 → TCK-3089 écrits ; ADR-0143 (relance de réclamation du Radar)
  et amendements d'ADR-0005, 0047, 0077, 0081, 0114. Tickets d'API de la vague 102 commités : 3041, 3043, 3045,
  3050, 3051, 3054, 3056, 3064, 3080, 3081. TCK-3037, 3040, 3080 et 3081 partagent un commit : ils réécrivent les
  mêmes fichiers (routes d'admin, traductions, fiche d'agence) et ne compilent pas séparément.
