---
id: TCK-3075
title: "Paramètres › Plateforme et › Fonctions activables : sommaire, une seule barre, avant → après et valeur par défaut ; une phrase par fonction, portée en clair, « Pour vous » séparé de l'état général, rôles en cases et agences en jetons"
status: todo
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: [TCK-3036, TCK-3037, TCK-3070]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, back, console, super-admin, parametres, fonctions-activables, recapitulatif, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Avant d'enregistrer une règle de toute la plateforme (frais de retard, relances, plafonds) ou d'ouvrir une fonction aux agences, le `super_admin` voit **ce qu'il change, pour qui, et ce qui était là avant** ; il se repère dans 27 réglages sans faire défiler 3 300 px ; il essaie une fonction **pour lui seul** sans confondre cet essai avec l'état de tout le monde ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) §§ 7-8, chantier F, décisions 7a et 10a).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

**Plateforme** — `GET admin/settings`, `PATCH admin/settings` (`PlatformSettingController@bulkUpdate`, déjà sous step-up) ; catalogue `Domain/Settings/EditablePlatformSettings.php`, 27 clés, 7 catégories ; chaque clé porte déjà `default_value` (`types/super-admin.ts:542`) et l'auteur de la dernière modification. L'API reçoit déjà le brouillon entier (`patchPlatformSettings(draft)`) : **aucun delta d'API** ; le front n'envoie que les clés modifiées de **toutes** les sections en un seul `PATCH`.

**Fonctions activables** — `GET admin/feature-flags`, `PATCH admin/feature-flags/{key}`, `POST admin/feature-flags/{key}/override` (tous sous step-up). Mesuré dans `FeatureFlagEvaluator::evaluate()` :

- les segments se cumulent **en « ou »** : un compte est servi s'il a un profil actif d'un des rôles, **ou** un profil actif dans une des agences, **ou** s'il tombe dans le pourcentage (seau par compte, sur **tous** les comptes) ; des segments vides valent « tout le monde » (TCK-1125) ;
- `enabled_for_me` est l'état **évalué** (bascule de session comprise) : il est vrai dès que la fonction est ouverte à tous, d'où le « Vous testez » faux de l'audit ;
- la bascule de session (`setOverride`) vit 1 h en cache (`feature_flag_override:{user}:{key}`) et n'est **pas** rendue par l'index.

**API (petit, prescriptif)** — `GET admin/feature-flags` rend en plus, par fonction :

```
override: true|false|null              // la bascule de session de l'opérateur, null sans bascule
override_expires_at: ISO|null
segments: { roles: [..], agency_ids: [..], rollout_percentage,
            agencies: [ {id, name} ] }  // noms résolus des agences ciblées
```

et `meta.profile_types: [..]` (la liste fermée des rôles ciblables, `profileTypes()`, ≤ 7). Test : `FeatureFlagIndexTest` (bascule de session rendue, agences nommées, liste des rôles).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-parametres&a=a`, écrans « Plateforme · sommaire, 2 modifications, barre d'enregistrement », « Plateforme · récapitulatif avant → après », « Fonctions activables · en phrases », « Fonctions activables · « Régler… » (rôles, agences, part, résumé) », « Fonctions activables · ouvrir à tout le monde, récapitulatif », « Fonctions activables · aucune », « Lecture en échec », « Niveau Lecture : réservé (les trois onglets) » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page dans `PageDeConsole`, H1 « Paramètres », `SousNavigation` Plateforme · Fonctions activables · Intégrations (l'onglet Intégrations est à TCK-3076).
- **Plateforme** : **sommaire collant** à gauche (sept catégories, ancres, compteur de modifications par catégorie) ; sections à droite ; chaque clé : libellé, phrase, champ, bornes ; quand la valeur diffère du défaut : « par défaut : 480 » et « Revenir au défaut » ; « Modifié par … le … » gardé. **Une barre collante** en bas, visible dès la première modification : « N modifications · Annuler · Vérifier et enregistrer… » → `RecapitulatifDuGeste` (TCK-3070) avec une ligne `AvantApres` par clé et sa phrase d'effet (« Les relances partiront à J+3, J+7, J+15 pour toutes les agences qui n'ont pas leur propre réglage »), verbe « Enregistrer N modifications ». Le bandeau « paramètres marqués comme sensibles… » disparaît ; la clé ou la section qui exige un redémarrage porte sa propre mention. **Garde de sortie** : quitter la page (lien de la console ou `beforeunload`) avec des modifications non enregistrées demande confirmation.
- **Fonctions activables** : table Fonction (libellé et phrase traduits par clé, la clé technique en petit) · Ouverte à · Pour vous · « Régler… » ; « Ouverte à » en phrase : « Personne », « Tout le monde », ou la **somme** des segments (voir exception) ; « Pour vous » : « Essayer pour moi » / « Vous l'essayez (encore 45 min) · Arrêter » selon `override`, jamais selon `enabled_for_me`. Dialogue « Régler » : interrupteur général, rôles en **cases** (libellés traduits de `meta.profile_types`), agences en **jetons** (sélecteur `AgencyCombobox`), part en curseur 0-100 %, et un **résumé** qui se met à jour ; puis `RecapitulatifDuGeste` (« Ouvrir « Filigrane sur les photos » à toutes les agences ? »).
- Téléphone : **lisible** (aucun réglage au téléphone) — valeurs en lecture, pas de barre, pas de « Régler… » ni « Essayer pour moi ».
- Vocabulaire : « Paramètres » (jamais « Paramètres plateforme »), « Fonctions activables » (jamais « Feature flags », « rollout », « override », « segment », « Global »). `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Paramètres · Console Takussan », « Fonctions activables · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Ouverte à : 30 % des agents · Dakar Immo, Thiès Properties » | « Les agents · les comptes de Dakar Immo et Thiès Properties · 30 % des autres comptes » (segments joints par « · », lus « ou ») | donnée : `evaluate()` cumule les segments en « ou » et le pourcentage porte sur tous les comptes ; la phrase de la maquette se lit comme une intersection, ce qui ferait croire la fonction plus fermée qu'elle n'est. **Tranché à la rédaction** |
| Réglages et fonctions de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **La phrase de portée dit ce que l'API fait** : elle est calculée par une fonction pure, testée contre `evaluate()` sur les mêmes segments.
- **Un seul enregistrement** pour la page Plateforme ; rien ne part sans le récapitulatif.
- **Le geste avant le lien** : `viewer`/`support` ont l'état « Réservé » (les trois onglets) sans aucune lecture.
- **Pas de régression** (« à garder », audit §§ 7-8) : ordre des sept catégories, section sans clé masquée ; libellés et phrases traduits (TCK-600), options traduites (TCK-2525) ; XOF toujours coché et non décochable ; décimal vide = « aucun plafond », virgule acceptée (ADR-0135) ; liste d'entiers « 3, 7, 15 » ; équivalent F CFA du plafond d'IA (TCK-2979) ; validations avant envoi ; rejeu après la preuve (TCK-1203) ; « Enregistré » après succès ; erreur dans le récapitulatif ; les agences ciblées déjà posées sont renvoyées telles quelles (TCK-1125) ; clé de fonction cliquable au téléphone remplacée par une ligne lisible ; état vide « Aucune fonction activable… ».
- Retirer `platform-settings.tsx` et `feature-flags.tsx` de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et leurs lignes « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] API : `override`, `override_expires_at`, `segments.agencies`, `meta.profile_types` ; test.
- [x] `platform-settings.tsx` refait : sommaire, barre unique, défaut et « Revenir au défaut », récapitulatif, garde de sortie.
- [x] `feature-flags.tsx` refait : phrases, « Ouverte à », « Pour vous », dialogue à cases et jetons, résumé, récapitulatif.
- [x] Clés de traduction des fonctions (libellé et phrase) et des rôles.
- [x] Références gelées des écrans cités de `console-f13-parametres` a=a et entrée dans `references/retenues.json` (le gel est par page : **ce ticket gèle `console-f13-parametres`** pour lui et pour TCK-3076).
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Modifier « Frais de retard » (Location) et « Durée d'une session » (Limites techniques) : la barre dit « 2 modifications », le sommaire porte « 1 » sur deux catégories ; « Vérifier et enregistrer… » → deux lignes « avant → après » ; confirmer → **un seul** `PATCH admin/settings` contenant **ces deux clés seulement**.
- [x] AC2 — Une clé modifiée affiche « par défaut : <valeur> » ; « Revenir au défaut » met le brouillon à `default_value` (et compte une modification si la valeur enregistrée diffère).
- [x] AC3 — Avec une modification non enregistrée, cliquer une entrée de la colonne ouvre une confirmation ; « Rester » ne navigue pas.
- [x] AC4 — **Portée** : pour `{roles: [agent], agency_ids: [Dakar Immo], rollout_percentage: 30}`, la phrase nomme les trois segments séparément et **ne contient pas** « 30 % des agents » ; un test croise la phrase avec `evaluate()` sur trois comptes (un agent hors Dakar Immo, un compte de Dakar Immo non agent, un compte hors des deux dans le seau) — tous servis. Ablation : une phrase qui écrirait l'intersection rougit.
- [x] AC5 — « Pour vous » : fonction ouverte à tous, `override: null` → « Essayer pour moi » n'est **pas** rendu comme « Vous l'essayez » (le défaut de l'audit) ; `override: true` → « Vous l'essayez » et « Arrêter », qui envoie `enabled: false`.
- [x] AC6 — Dialogue « Régler » : cocher « Administrateur d'agence » et « Agent », ajouter une agence, glisser à 30 % → le `PATCH` porte `roles: [agency_admin, agent]`, `agency_ids: [id]`, `rollout_percentage: 30` ; une agence déjà ciblée s'affiche en jeton **nommé** et part dans le `PATCH`.
- [x] AC7 — Ouvrir une fonction à tous : récapitulatif « … à toutes les agences » avant tout `PATCH`.
- [x] AC8 — À 390 : aucun champ de saisie, ni barre, ni « Régler… », ni « Essayer pour moi » dans le DOM.
- [x] AC9 — `viewer` sur `/super-admin/settings` et `/super-admin/feature-flags` : « Réservé », zéro lecture.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3075.json` (modèle de TCK-2684) : les huit écrans de `console-f13-parametres` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, sommaire et sections côte à côte, la barre collante ne masque aucun champ (marge basse) ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, aucune valeur coupée.

## Hors périmètre

- Intégrations (TCK-3076).
- Ajouter ou retirer une clé du catalogue des réglages ; une catégorie par sous-onglet (approche c écartée).
- Changer la sémantique des segments (« ou » → « et ») : décision de produit, pas de console.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `GET admin/feature-flags` rend `override`, `override_expires_at` (échéance sous sa propre clé de cache), `segments` de forme fixe avec `agencies` nommées (un seul `whereIn`), `global_only` (`Flag::readWithoutUser()`) et `meta.profile_types` (`FeatureFlagEvaluator::PROFILE_TYPES`). `FeatureFlagIndexTest` (8 cas) et `DateInventoryByValueTest` verts.
- **Portée** : `portee-des-fonctions.ts` (fonction pure) ; `takussan-api/tests/fixtures/portee-des-fonctions.json` est lu par `FeatureFlagIndexTest` (contre `evaluate()`) ET par `portee-des-fonctions.test.ts`. Ablation : lecture en « et » → 2 rouges.
- **Front** : pages serveur (`garderPageDeConsole`, `generateMetadata`) ; `PageDesParametres` (sommaire, barre unique, défaut, récapitulatif, garde de sortie par `useGardeDeSortie` réemployée) ; `PageDesFonctionsActivables` (phrases, « Pour vous », « Régler » à cases, jetons et curseur, récapitulatif). `AgencyCombobox` gagne `surChoix`.
- **Tests** : `settings/__tests__/parametres.test.tsx` (13) et `feature-flags/__tests__/page.test.tsx` (12) remplacent 5 fichiers. Ablations : « Pour vous » sur `enabled_for_me` → 2 rouges ; envoi du brouillon entier → 4 rouges ; garde de page retirée → 1 rouge par page.
- **Gel** : `console-f13-parametres` a=a, 11 écrans × 3 appareils (pour ce ticket et TCK-3076) ; fiche `fidelite/TCK-3075.json`.
- **Écarts assumés** : `media_watermark` et `radar_mandate` sont lues sans compte, donc ni ciblage ni « Essayer pour moi » (un segment les fermerait pour tous) ; l'aide « Sans agence choisie, la fonction vaut pour toutes » de la maquette est fausse contre `evaluate()`, remplacée ; bornes dans la phrase de chaque clé (l'API n'en sert pas) ; phrase d'effet propre à trois clés, la phrase de la clé ailleurs.
- **Non fait** : comparaisons au pixel AC-F2 à F5 (captures 1440, 1280 et 390 relevées, `scrollWidth − innerWidth = 0` ; 1024 et 768 non mesurés).
