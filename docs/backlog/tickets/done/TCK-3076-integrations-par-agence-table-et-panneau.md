---
id: TCK-3076
title: "Paramètres › Intégrations par agence : table agence × fournisseur (environnement, état, dernier paiement, dernier contrôle), panneau identifiants + test + notifications reçues, filtre par agence adressable — et l'API qui nomme l'agence"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, back, console, super-admin, integrations, paiements, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Quand une agence appelle « mes paiements Orange Money ne passent plus », le `super_admin` trouve **son** intégration en un filtre, voit si elle est en test ou en production, quand elle a encaissé pour la dernière fois et quand elle a été contrôlée, la teste, lit les notifications reçues du fournisseur et remplace un identifiant **en sachant de quelle agence il s'agit** ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 9, chantier C, décision 8a).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui : `GET admin/integrations` (`IntegrationService::all()`, non paginé, trié par fournisseur) rend `id, provider, label, category, critical, agency_id, is_active, status, last_used_at, last_health_check_at, metadata, masked_credentials` (`IntegrationService.php:142-158`) — **le front n'en affiche ni l'agence, ni l'environnement (`metadata.environment`), ni les dates** ; la carte montre les deux premières clés stockées (`slice(0, 2)`), le formulaire « Éditer » lit le **schéma** du fournisseur (`GET …/schema`) ; `GET …/webhooks` (journal expurgé, ADR-0051 § 4) ; `PATCH …` et `POST …/test` sous step-up.

**API (petit, prescriptif)** — `GET admin/integrations` :

```
data: [ { …champs actuels…,
          agency: { id, name, city|null } | null,
          environment: sandbox|production|null,         // lu dans metadata.environment
          last_payment_at: ISO|null,
          masked_credentials: [ { field, label_key, masked } ] } ]   // dans l'ordre du schéma
filters: filter[agency_id], filter[provider], filter[status]
meta: { total, failing }
```

- `masked_credentials` suit **les champs du schéma** du fournisseur (les mêmes que « Remplacer des identifiants »), un champ absent rendu `masked: null` (« non renseigné ») ; plus jamais une clé stockée hors schéma.
- `last_payment_at` : le dernier paiement **réussi** encaissé par cette intégration. **À re-mesurer** : si un paiement ne se rattache pas à son intégration (agence + fournisseur), rendre `last_used_at` sous ce nom n'est pas permis — garder `last_used_at`, et la colonne s'intitule « Dernière utilisation » (exception de donnée à écrire dans la PR). **Tranché à la rédaction** : on n'affiche jamais une date sous un nom qu'elle ne mérite pas.
- Tests : `AdminIntegrationIndexTest` (agence nommée, environnement, champs du schéma dans l'ordre, filtres, aucun secret en clair dans la réponse).

**Front** — gestes `super_admin` : « Tester la connexion » (`POST …/test`, step-up ; un appel réel au fournisseur, sans récapitulatif : il n'écrit rien chez l'agence) ; « Remplacer des identifiants… » (`PATCH …`) par `RecapitulatifDuGeste` (TCK-3070) : « Remplacer le Client secret d'Orange Money de Dakar Immo (production). Les paiements en cours utiliseront le nouvel identifiant dès l'enregistrement. ».

**Ligne « Fournisseurs de la plateforme »** (8a, en lecture) : `GET admin/health` (le `super_admin` porte `platform.health.view`), sondes `sms`, `whatsapp`, `mail`, `ai_providers`, `lemon_squeezy_webhook` : « Fournisseurs de la plateforme : SMS ✓ · WhatsApp ✓ · E-mail ⚠ · IA ✓ — voir Santé › ».

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-parametres&a=a`, écrans « Intégrations · table par agence », « Intégrations · panneau d'Orange Money · Dakar Immo », « Intégrations · aucune », et pour cet onglet « Lecture en échec » et « Niveau Lecture : réservé (les trois onglets) » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Onglet « Intégrations » de la `SousNavigation` de Paramètres, avec **⚠** quand `meta.failing > 0` (le bandeau rouge actuel devient ce signe et une ligne en tête).
- En-tête : « Comptes de paiement des agences · 8 · ⚠ 1 en échec », filtres Agence (combobox) et Fournisseur ; **le filtre d'agence est dans l'adresse** (`?agence=<id>`), pour que la fiche d'agence (famille 09) puisse y mener.
- Table de 40 px : Agence (nom, ville en sous-ligne) · Fournisseur · Environnement (« Production », « Test ») · État (« Sain », « En échec », « Désactivée », « **Jamais testée** » quand `last_health_check_at` est nul — plus « État inconnu ») · Dernier paiement · Contrôlé (heure ou date relative). En échec d'abord.
- **Panneau latéral** : « Orange Money · Dakar Immo · Production » ; identifiants masqués **sous les noms du schéma** ; « Tester la connexion… » (« 123 ms » ou motif traduit, jamais `response.data.error` brut) ; « Remplacer des identifiants… » ; **« Notifications reçues »** (10 dernières : événement, statut traduit, reçu ; contenu expurgé replié ; le mot « webhook » en infobulle seulement) ; « Voir l'agence › » (vers sa fiche, `platform.agencies.view`).
- Téléphone : lisible (agence, fournisseur, état ; panneau en feuille, en lecture ; ni test ni remplacement).
- Vocabulaire : « Intégrations » (jamais « Intégrations tierces »), « fournisseur » (jamais « provider »), « Remplacer des identifiants » (jamais « Éditer »), « Notifications reçues » (jamais « Webhooks », « Payload »). Sous-titre conforme au contenu : « Les comptes de paiement des agences, leur état et ce que le fournisseur leur a envoyé. » `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Intégrations · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Colonne « Dernier paiement » | « Dernière utilisation » si `last_payment_at` ne peut être mesuré | donnée (voir contrat) |
| Agences, fournisseurs, dates de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Aucun secret en clair**, ni dans la réponse ni dans le DOM (assertion sur la réponse doublée et sur le rendu).
- **On ne remplace jamais un identifiant sans que l'agence et l'environnement soient nommés** dans le récapitulatif.
- **Le geste avant le lien** : « Voir l'agence » et la ligne « voir Santé » passent par `<Geste>` ; `viewer`/`support` ont l'état « Réservé » sans lecture.
- **Pas de régression** (« à garder », audit § 9) : groupe par catégorie remplacé par la colonne Fournisseur (une seule catégorie existe : Paiements) — si une catégorie autre que Paiements apparaît, la table la montre en colonne ; formulaire lu dans le schéma, champs vides, « Les valeurs existantes restent masquées. Remplissez uniquement les champs à remplacer. », seuls les champs remplis partent ; rejeu après la preuve ; journal conservé 90 jours (paiements) / 30 jours (messagerie), dit dans le panneau ; état vide.
- Retirer `integrations.tsx` de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et sa ligne « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] API : `agency`, `environment`, `last_payment_at`, `masked_credentials` par schéma, filtres, `meta` ; test.
- [x] `integrations.tsx` refait : table, filtres adressables, panneau (identifiants, test, notifications), ligne des fournisseurs de la plateforme, signe ⚠ de l'onglet.
- [x] Références de `console-f13-parametres` a=a : celles gelées par TCK-3075 ; si TCK-3075 n’est pas fusionné, ce ticket gèle la page et TCK-3075 les reprend.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — API : deux intégrations Orange Money de deux agences → chacune nomme son agence ; `filter[agency_id]` n'en rend qu'une ; `masked_credentials` d'Orange Money liste les champs de son schéma (relevé à l'écran : Client ID, Client secret, Merchant key, Webhook secret — clés exactes à re-mesurer), dans cet ordre, et aucune autre clé stockée ; aucune valeur complète d'identifiant dans le JSON.
- [x] AC2 — Front, 8 intégrations de 4 agences : 8 lignes, chacune avec le nom de son agence ; `?agence=<id>` à l'arrivée → 2 lignes et le filtre affiché.
- [x] AC3 — `last_health_check_at: null` → « Jamais testée » ; « État inconnu » absent.
- [x] AC4 — Panneau : les noms des identifiants sont ceux du formulaire de remplacement ; « Notifications reçues » s'affiche **dans le panneau** (pas sous la dernière ligne de la page) ; « Remplacer des identifiants… » → récapitulatif qui contient le nom de l'agence et l'environnement **avant** tout `PATCH`.
- [x] AC5 — « Tester la connexion » en échec : motif traduit, la chaîne brute d'erreur du fournisseur absente du DOM.
- [x] AC6 — `meta.failing: 1` → ⚠ sur l'onglet et « ⚠ 1 en échec » en tête ; 0 → ni l'un ni l'autre.
- [x] AC7 — `viewer` sur `/super-admin/integrations` : « Réservé », zéro lecture.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3076.json` (modèle de TCK-2684) : écrans « Intégrations · table par agence », « Intégrations · panneau d'Orange Money · Dakar Immo », « Intégrations · aucune » de `console-f13-parametres` a=a, persona `super_admin`, route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références de la page gelées par TCK-3075 (le gel est par page), ou par ce ticket s’il passe le premier.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, le panneau ouvert laisse lisibles Agence, Fournisseur et État ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, agence et état visibles sans défilement de côté.

## Hors périmètre

- Le lien « Intégrations » sur la fiche d'agence : ticket de la fiche (famille 09) ; ce ticket fournit l'adresse filtrée.
- Régler les fournisseurs **de la plateforme** (SMS, WhatsApp, e-mail, IA) : la ligne les lit, elle ne les règle pas.
- Rejouer une notification reçue (`webhook-logs/{id}/replay`, console « Paiements », famille 10).

## Notes d'implémentation

Voir « Livraison ».

## Livraison

- **API** : `GET admin/integrations` rend `agency { id, name, city }` (ville de l'adresse principale, un seul chargement), `environment` borné à `sandbox|production` (sinon `null`), `masked_credentials` = **champs du schéma dans son ordre** `{ field, label, secret, masked }` (`null` = non renseigné, aucune clé hors schéma, `••••` seul sous 12 caractères, sinon `••••` + 4) ; `filter[agency_id|provider|status]` (`IndexIntegrationsRequest`) ; en échec d'abord ; `meta { total, failing }`, `failing` **hors filtres** (signe de l'onglet). `show` et la réponse du `PATCH` ont la même forme. agence supprimée en douceur toujours nommée (`withTrashed`) ; `AdminIntegrationIndexTest` (5), `IntegrationAdminTest` adapté, `DateInventoryByValueTest`, `PlatformRoutesDefaultDenyTest`, `AdminConsoleValidationTest` verts.
- **`last_payment_at` non livré (exception de donnée)** : une facture (`invoices`) n'a aucune date d'encaissement — le dernier paiement d'une intégration ne se mesure pas sur les trois payables. La colonne rend `last_used_at` sous « Dernière utilisation » (infobulle : paiement lancé, ou test réussi depuis l'agence), comme le ticket le prescrit.
- **Front** : page serveur gardée (`garderPageDeConsole`, `<title>`) ; `PageDesIntegrations` : ligne « Fournisseurs de la plateforme » (Santé, `platform.health.view`, lien par `<Geste>`), en-tête « · N · ⚠ K en échec », filtres Agence (`?agence=`) et Fournisseur (`?fournisseur=`) dans l'adresse, table 40 px (Catégorie seulement si une autre que Paiements), « Jamais testée » ; `PanneauDroit` : identifiants masqués sous les noms du formulaire, « Tester la connexion » (motif traduit : deux codes connus, sinon générique — jamais `error` brut), « Notifications reçues » (10, statut traduit, contenu expurgé replié, « webhook » en infobulle, rétention dite), « Voir l'agence » par `<Geste>` ; « Remplacer des identifiants… » par `RecapitulatifDuGeste` (champs vides dans `choix`, effet qui nomme champ, fournisseur, agence/plateforme et environnement — « environnement non renseigné » sinon —, la saisie jamais redite, seuls les champs remplis partent). Téléphone : liste et feuille en lecture.
- **Tests** : `integrations/__tests__/page.test.tsx` (17 ; dont plateforme / agence absente par son numéro) remplace `Integrations.test.tsx`, `integrations.double-facteur.test.tsx` et le cas TCK-1270 de `WebhookTrailTable…` ; `gestes-refuses.p228-04` suit le libellé. Ablations : motif brut → 2 rouges ; « Jamais testée » retiré → 1 ; agence ou environnement absents du récapitulatif → 2 chacun ; garde de page → 1 ; masque sans longueur minimale (API) → 1 ; clé hors schéma rendue (API) → 1 ; saisie redite dans le récapitulatif (`changements`) → 1.
- **Gardes** : `integrations.tsx` retiré de `gestes-des-ecritures` (16 → 15) et de la liste « en attente » de `gestes-de-plateforme`.
- **Écarts assumés** : sous-titre du ticket (pas celui, commun, de la maquette) ; « Sain » (ticket) au lieu de « Fonctionne » ; panneau à 480 px (`PanneauDroit`) au lieu de 440 ; « Tester la connexion » sans points de suspension (aucun dialogue) ; le formulaire lit les champs du schéma dans `masked_credentials` (plus de `GET …/schema`) ; pas de bandeau de motif de la dernière notification dans le panneau (l'API n'en sert pas).
- **Non fait** : fiche `fidelite/TCK-3076.json` et comparaisons au pixel AC-F1 à F6 ; captures relevées sous charge (1280 et 390 lisibles, `scrollWidth − innerWidth = 0` ; 1440 restée en squelette) ; panneau et dialogue de remplacement **non vus au navigateur** (éprouvés au test seulement) ; 1024 et 768 non mesurés. Écarts vus : combobox d'agence sans « Agence : » (brique partagée `AgencyCombobox`), ville absente des données de dev (aucune adresse d'agence seedée).

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3076/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-5 Intégrations · table par agence | telephone | 31 | 13 | 10 + 4 | 14.85 % |
| a-5 Intégrations · table par agence | bureau-1440 | 71 | 47 | 41 + 7 | 5.21 % |
| a-5 Intégrations · table par agence | bureau-1280 | 71 | 47 | 41 + 7 | 5.55 % |
| a-6 Intégrations · panneau d’Orange Money · Dakar Immo | telephone | 31 | 13 | 10 + 20 | 46.37 % |
| a-6 Intégrations · panneau d’Orange Money · Dakar Immo | bureau-1440 | 68 | 53 | 47 + 19 | 10.97 % |
| a-6 Intégrations · panneau d’Orange Money · Dakar Immo | bureau-1280 | 65 | 56 | 47 + 19 | 12.02 % |
| a-8 Intégrations · aucune | telephone | — | — | — | non relevé : aucune intégration : il faudrait supprimer les comptes de paiement de la base de dev (interdit) |
| a-8 Intégrations · aucune | bureau-1440 | — | — | — | non relevé : aucune intégration : il faudrait supprimer les comptes de paiement de la base de dev (interdit) |
| a-8 Intégrations · aucune | bureau-1280 | — | — | — | non relevé : aucune intégration : il faudrait supprimer les comptes de paiement de la base de dev (interdit) |

**Corrigé dans cette passe :**

- Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3076.json` écrite : écrans 5, 6 et 8 de `console-f13-parametres`, route `/super-admin/integrations`, alias « Fonctionne » → « Sain » et « Dernier paiement » → « Dernière utilisation », zones de tête et d'onglets.
- « Tester la connexion » quitte le corps du panneau pour son pied, à côté de « Remplacer des identifiants… », comme la maquette (`integrations.tsx`, `IntegrationTestButton` prend une `className`).

**Écarts acceptés :**

- Colonnes « Dernière utilisation » et « Sain », sous-titre, bandeau de motif d'échec : données de dev (aucun compte en échec, aucune notification reçue).
- `PanneauDroit` de 480 px et `AgencyCombobox` (largeur, hauteur 44, filtres repliés sur deux lignes à 1280) : écart de brique.
- Au téléphone, le détail est une `FeuilleDuBas` (voile sur l'en-tête, 97 %).
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F1 coché (la fiche). AC-F5 coché (le tableau). AC-F6 coché : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe ; à 1280, le panneau ouvert laisse lisibles Agence, Fournisseur et État. AC-F2/F3 ouverts : les écarts de brique, et l'écran 8 n'est pas relevé. AC-F4 ouvert : colonne 0,53 %, tête de page 6,7 % (le sous-titre diffère).

**Après la portée de la console (ADR-0142, amendement)** : a-5 bureau 1440 73 conformes · 45 écarts · 5,14 % (avant : 71 · 47 · 5,21 %) ; a-5 téléphone 31 conformes · 13 écarts · 16,57 % (avant : 31 · 13 · 14,85 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Décision de la session (2026-12-03, déléguée, `/sync-specs`)** — le « dernier paiement » promis par la colonne d'une intégration n'existe pas dans l'API : la table lit `last_used_at` (dernier usage des identifiants), qui répond à la même question (« l'intégration sert-elle ? ») sans nouvelle lecture des paiements. Le ticket est amendé en ce sens.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écran 8 : `--fixtures integrations-vide.json`. Écran 6 au téléphone : page seule, la référence n'ouvre pas le panneau. État atteint vérifié (ligne « Dakar Immo · Orange Money »).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-parametres` a-5 · telephone | 31 | 13 | 10 · 3 | 9,95 | ≤ 0,5 partout |
| `console-f13-parametres` a-5 · bureau-1440 | 72 | 57 | 30 · 5 | 5,08 | tête de page (titre et sous-titre) 6,74 |
| `console-f13-parametres` a-5 · bureau-1280 | 72 | 57 | 30 · 5 | 5,38 | tête de page (titre et sous-titre) 6,74 |
| `console-f13-parametres` a-6 · telephone | 31 | 13 | 10 · 3 | 9,95 | ≤ 0,5 partout |
| `console-f13-parametres` a-6 · bureau-1440 | 69 | 60 | 39 · 17 | 7,91 | tête de page (titre et sous-titre) 6,74 |
| `console-f13-parametres` a-6 · bureau-1280 | 68 | 61 | 39 · 17 | 8,14 | tête de page (titre et sous-titre) 6,65 ; onglets (SousNavigation, TCK-3037) 4,21 |
| `console-f13-parametres` a-8 · telephone | 31 | 7 | 16 · 5 | 10,51 | ≤ 0,5 partout |
| `console-f13-parametres` a-8 · bureau-1440 | 72 | 17 | 2 · 5 | 1,69 | tête de page (titre et sous-titre) 6,74 |
| `console-f13-parametres` a-8 · bureau-1280 | 72 | 17 | 2 · 5 | 1,83 | tête de page (titre et sous-titre) 6,74 |

Rapports : `takussan-web/.fidelite/TCK-3076/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : la base de dev n'a ni compte en production, ni compte en échec, ni notification reçue (« Production », « En échec », « Paiement confirmé / en attente / refusé », « Remboursement confirmé », « Contenu reçu, expurgé », « traité », « hier » absents ; « Jamais testée » à la place de « Fonctionne »).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `SousNavigation` (onglets du téléphone 14/44 contre 15/48) ; `ui/panneau-droit` (bord et ombre du panneau).
- **4 · choix assumé** (Livraison) : sous-titre du ticket, non celui commun de la maquette (rétabli après un essai de cette passe) ; « Sain » au lieu de « Fonctionne » ; « Tester la connexion » sans points de suspension.
- **5 · appariement** : la boîte de la maquette est la cellule `td` (40–48 px, filet bas) ; celle du produit, la pastille `StatusBadge` ou le bouton qu'elle contient (« hauteur 40→22/28 », « rayon », « fond »).

**Défauts corrigés :** `integrations.tsx` : en-tête de table 36 px graisse 600 (était 700 par la feuille du navigateur), lignes 40 px à filet par cellule, colonne « Dernière utilisation » 150 px ; filtre d'agence en forme compacte de `AgencyCombobox` ; « Fournisseur : » ; panneau ramené à 440 px (`xl:w-[27.5rem]!`, la maquette ; le jeton `w-panneau` vaut 480 — l'écart « panneau à 480 px » de la Livraison est levé).

**Reste :**

- Zone « tête de page » 6,7 % sur tous les écrans du bureau : le sous-titre du ticket, choix assumé (catégorie 4) — il suffit à garder AC-F4 ouvert.
- Écran 6 à 1280 : zone « onglets » 4,21 % sous le panneau (bord et ombre de `PanneauDroit`, brique `ui`).

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 589 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-5 · bureau-1440 : 57 → 54 écarts, 5,08 → 5,08 % ; a-5 · telephone : 13 → 13 écarts, 9,95 → 14,7 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Famille 13 : sa maquette du téléphone dessine la rangée d'onglets pleine largeur, 15 px sur 48, `gap-5` ; la brique suit les 72 rangées des familles 9 à 12 (dans la marge, 14 px sur 34, `gap-6`) — **écart accepté catégorie 2** (ADR-0142, passe des briques), d'où la hausse des pixels au téléphone (9,95 → 14,7 %). La zone de tête du bureau (6,74 %) est celle de la clôture. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-parametres a-5) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 6,74 %, onglets (SousNavigation, TCK-3037) 0,5 % ; téléphone (f13-parametres a-5) en-tête du téléphone 0,01 %, barre d'onglets 0,1 %. Tête de page à 6,74 % au bureau : le titre « Intégrations » mesure 79 px de large contre 97 dans la maquette. Préexistant, inchangé. Zone « onglets » : 0,19 → 0,50 %, à cause du trait de l'onglet courant, désormais visible au bureau. Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3076-*`.
