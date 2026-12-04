---
id: TCK-3089
title: "Demandes de droits : une file à échéance en jours restants (ocre sous 7 jours, rouge dépassée), un panneau de traitement par type qui mène au geste qui répond (export, effacement planifié, fiche) et garde la preuve ; la file entre dans « À traiter » de l'accueil à 7 jours (décision 6a)"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3038, TCK-3081]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#79-privacyrequest-"
tags: [front, back, console, super-admin, comptes, droits, donnees-personnelles, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Une demande d'accès, de rectification, d'opposition, d'effacement ou de portabilité n'atteint **jamais son échéance légale** (30 jours, loi n° 2008-12, [ADR-0044](../../../adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md) § 4) sans qu'on l'ait vue venir : le `super_admin` la voit dans « À traiter » de l'accueil **dès 7 jours avant**, reçoit une alerte à 3 jours, et y répond **depuis la demande** — préparer l'export, voir l'effacement planifié, ouvrir la fiche — au lieu de trois pages et d'un identifiant à recopier ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#8-demandes-de-droits--super-adminprivacy-requests), chantier **G** ; décision **6a**).

## Contrat de données

Lit, de **TCK-3081** § 4 : `GET admin/privacy-requests` (`days_left`, `user` avec `who`, `handler`, `response_summary`, `data_export`, `erasure` et ses obligations, `filter[due_within]`, `meta.counts`), `GET admin/privacy-requests/{id}/activity` ; recherche de compte par `GET admin/users?filter[search]=`. Écrit : `POST admin/privacy-requests` (`user_id` issu de la recherche), `PATCH admin/privacy-requests/{id}` (statut, résumé, preuve PDF ou image ≤ 10 Mo), `POST admin/users/{user}/data-exports` avec `privacy_request_id` (TCK-3081 ; step-up existant), `GET admin/privacy-requests/export` (preuve de double facteur, inchangé).

**Accueil et colonne (petit delta d'API, ce ticket)** : la file `privacy_requests` de [TCK-3038](TCK-3038-accueil-de-la-console-par-niveau.md) (`App\Services\Admin\ConsoleHome\Queues\…`) compte par le scope **`PrivacyRequest::scopeDueWithin(7)`** de TCK-3081 (échéance sous 7 jours **ou dépassée**) au lieu de toutes les demandes ouvertes, garde l'urgence `deadline`, et mène à `/super-admin/privacy-requests?echeance=7` — **le nombre est celui qu'on trouve en cliquant**. La pastille « Demandes de droits » de la colonne (TCK-3036) lit ce même compte, du même cache. Test dans la classe de l'accueil (ADR-0140).

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/privacy-requests/page.tsx` (25, serveur), `components/admin/super/PrivacyRequestsConsole.tsx` (504 : table, `UpdatePrivacyRequestForm`), `CreatePrivacyRequestForm.tsx` (identifiant de compte saisi à la main `:171`), `PrivacyRequestChamps.tsx`, `lib/queries/privacy-requests.ts`.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-droits&a=a` — écrans « La file à échéance », « Panneau · Effacement (Aminata Ba) », « Panneau · Accès (Mamadou Kane) », « Dialogue « Enregistrer une demande reçue » », « Registre vide », « Niveau Support : réservé », « Niveau Lecture : réservé » — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Demandes de droits », sous-titre « Accès, rectification, opposition, effacement, portabilité : chaque demande suivie jusqu'à sa réponse, dans le délai légal de 30 jours. » ; « Enregistrer une demande » et « Exporter le registre (CSV) ».
- **Bandeau des urgences** (« 1 demande à échéance dans 4 jours · En retard · 1 » + « Voir les urgentes ») ; onglets « Ouvertes · n » · « Répondues » · « Toutes » ; tri « Échéance la plus proche d'abord ».
- **Table** : **Échéance en jours restants** (« dans 4 j » en ocre sous 7 jours, « en retard de 2 j » en rouge, date en dessous) · Type · Demandeur (nom, contact, « qui ») · Reçue (date et canal) · Statut · Preuve · chevron.
- **Panneau latéral par type** : en-tête « Accès · Mamadou Kane » ; « Ce qui est demandé » ; le compte (« Locataire · Saint-Louis Habitat · 77 301 44 09 » → « Ouvrir sa fiche ») ; **« Ce qui répond à la demande »** :
  - Accès / Portabilité → « 1 · Préparer ce qu'on lui transmet » : « Préparer l'export de ses données » (« Profil, baux, paiements, messages : un fichier ZIP envoyé à son adresse vérifiée, valable 7 jours. ») ou l'export déjà préparé (« Export transmis par courriel le 23 nov. ; lien valable 7 jours. ») ;
  - Effacement → « Effacement planifié le 6 déc. » (« elle peut encore l'annuler jusqu'au 5 déc., l'effacement se fait ensuite seul »), les obligations (« Aucun bail ouvert », « Aucun paiement en attente », « Pièces comptables gardées 10 ans (obligation légale) : elles seront anonymisées, pas effacées »), l'alerte « Le 6 déc. dépasse l'échéance du 27 nov. » quand c'est le cas, et « Passera « Répondue » d'elle-même à l'effacement. » ;
  - Rectification / Opposition → « Ouvrir sa fiche » ;
  - « 2 · Garder la preuve de la réponse » : résumé, « Joindre la preuve » (PDF ou image, 10 Mo au plus), « Marquer répondue… » (« « Répondue » date la réponse et ferme la demande. ») ;
  - « Journal de la demande » (« Enregistrée par Mariama Diallo (courriel) », « Mariama Diallo a pris la demande », « Export préparé par Mariama Diallo »).
- **Enregistrer une demande reçue** : « Pour une demande arrivée hors de l'application. L'échéance se calcule depuis la date de réception. » ; type, canal, demandeur, contact, reçue le, **« Compte concerné »** cherché par nom, téléphone ou e-mail (« facultatif si la personne n'a pas de compte ») — **plus d'identifiant numérique** ; « Enregistrer · échéance le 23 déc. ».
- Vide : « Aucune demande de droits · Les demandes faites depuis l'application (export, effacement) s'inscrivent ici d'elles-mêmes ; celles reçues par courriel, courrier ou téléphone s'enregistrent à la main. ».
- **Téléphone** (lisible) : la file à échéance en lignes, **sans saisie** (ni enregistrer, ni joindre, ni marquer).
- `<title>` « Demandes de droits · Console Takussan » (gardé). Vocabulaire : « Exporter ses données » (jamais « Export RGPD »). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms, échéances, obligations | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien** : page `'super_admin'` — « Réservé » pour `support` et `viewer`, **sans** « Enregistrer une demande » ni « Exporter le registre » (TCK-3037) ; `PrivacyRequestsConsole.tsx` et `CreatePrivacyRequestForm.tsx` quittent la liste d'exceptions de la garde à cliquet ; « Ouvrir sa fiche » par l'inventaire.
- **Une seule règle d'échéance** : jours restants, couleur, file de l'accueil et pastille viennent de `days_left` et du scope `dueWithin` — jamais d'un calcul d'échéance côté front (seule l'annonce du dialogue de saisie ajoute `meta.deadline_days` à la date tapée).
- **Pas de régression** (inventaire de l'audit) : registre complet (canal, échéance calculée, preuve jointe, export du registre sous preuve de double facteur) ; filtres statut, type, « En retard seulement » (devenu l'onglet et le jeton « En retard ») ; alimentation automatique (export → Portabilité, effacement → Effacement, annulation → Retirée) ; « Passer au statut « Répondue » date la réponse. » ; état vide explicatif ; « `<title>` » gardé.

## Delta à produire

- [x] API : file `privacy_requests` de l'accueil et pastille de la colonne sur `dueWithin(7)` ; test.
- [x] Page refaite : bandeau, onglets, table à jours restants, panneau par type, journal, dialogue d'enregistrement avec recherche de compte, « Préparer l'export » lié à la demande.
- [x] Références gelées de `console-f09-droits` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Échéances : `days_left` 4 → « dans 4 j » ocre ; -2 → « en retard de 2 j » rouge ; 12 → « dans 12 j » sans couleur ; triées de la plus proche à la plus lointaine.
- [x] AC2 — **Accueil** : avec une demande à J+4, une en retard et une à J+12, la file `privacy_requests` vaut **2**, et `/super-admin/privacy-requests?echeance=7` en liste exactement 2 ; la pastille de la colonne vaut 2. Ablation : compter toutes les demandes ouvertes → rouge.
- [x] AC3 — Panneau « Accès » d'une demande liée à un compte : « Préparer l'export de ses données » envoie `POST admin/users/<id>/data-exports` avec `privacy_request_id` (un appel ; preuve de double facteur si demandée) ; ensuite le panneau montre l'export préparé. Demande sans compte : le geste n'est pas rendu, « Rattacher un compte » l'est.
- [x] AC4 — Panneau « Effacement » : la date planifiée, les obligations et, si la date dépasse l'échéance, la phrase d'alerte.
- [x] AC5 — « Enregistrer une demande reçue » : aucun champ numérique d'identifiant ; choisir « Awa Ndiaye » dans la recherche envoie `user_id` de cette personne ; l'échéance annoncée est la date de réception plus `meta.deadline_days` (jamais un « 30 » écrit dans le front).
- [x] AC6 — `support` et `viewer` par URL : « Réservé », ni « Enregistrer une demande » ni « Exporter le registre », zéro appel à `admin/privacy-requests*` (page serveur et navigateur). Ablation : retirer la garde serveur → rouge.
- [x] AC8 — Non-régression (inventaire de l'audit) : export du registre sous preuve de double facteur ; filtres statut et type ; « En retard » ; preuve PDF ou image ≤ 10 Mo jointe et lisible ; « Répondue » date la réponse ; état vide explicatif ; entrées créées par l'application (Portabilité, Effacement, Retirée) listées.
- [x] AC7 — À 390 : aucun bouton d'écriture ; la file se lit en lignes.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3089.json` : les sept écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, état « Réservé »), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, panneau ouvert, la table garde Échéance, Type, Demandeur sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API et l'alerte à 3 jours (TCK-3081) ; la règle d'alerte elle-même (action de déploiement de TCK-3081).
- La demande en pleine page (approche C) ; un échange avec le demandeur depuis la console.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- API : `PrivacyRequestsQueue` compte, date et échéance sur `dueWithin(7)` (ablation « toutes les ouvertes » → rouge, md5 rétabli) ; **delta** : `PATCH admin/privacy-requests/{id}` accepte `user_id` (« Rattacher un compte »), refusé 422 `privacy.request_already_linked` si déjà rattachée.
- Front : `PrivacyRequestsConsole` refaite (jetons Ouvertes · En retard · Répondues · Toutes, `?echeance=7`, bandeau sur `meta.counts`, table à jours restants, téléphone en lignes), `droits/PanneauDeDemande` (accès, effacement, fiche, preuve, journal), `droits/RechercheDeCompte`, dialogue sans identifiant numérique, échéance = réception + `meta.deadline_days`. Pastille de la colonne lue du cache de l'accueil ; « À traiter » → `?echeance=7`.
- Tests : `droits/__tests__/droits.test.tsx` (19) remplace `__tests__/PrivacyRequestsConsole.test.tsx` ; ablations AC6 (garde serveur retirée → 2 rouges) et AC3 (export rendu sans compte → rouge), md5 rétablis. Cliquet `gestes-des-ecritures` 22 → 20.
- Écarts : pas de « Ce qui est demandé » libre (aucune colonne) ; journal par `PhraseDAction` ; panneau 480 px ; bandeau « sous 7 jours » ; pas de « Prendre la demande » (statut dans la preuve). Fiche : `fidelite/TCK-3089.json`.
- AC-F2 à F5 : références gelées, comparaison écran par écran à faire en PR (non relevée ici).

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-droits a-0 · telephone | 14 | 2 | 10 | 12.83 % |
| console-f09-droits a-0 · bureau-1440 | 31 | 34 | 28 | 4.2 % |
| console-f09-droits a-0 · bureau-1280 | 31 | 34 | 28 | 4.57 % |
| console-f09-droits a-1 · telephone | 14 | 2 | 10 | 12.83 % |
| console-f09-droits a-1 · bureau-1440 | 31 | 27 | 48 | 9.26 % |
| console-f09-droits a-1 · bureau-1280 | 31 | 27 | 48 | 10.01 % |
| console-f09-droits a-2 · telephone | 14 | 2 | 10 | 12.83 % |
| console-f09-droits a-2 · bureau-1440 | 31 | 31 | 42 | 9.34 % |
| console-f09-droits a-2 · bureau-1280 | 31 | 31 | 42 | 10.05 % |
| console-f09-droits a-3 · telephone | 14 | 2 | 10 | 12.83 % |
| console-f09-droits a-3 · bureau-1440 | 31 | 50 | 40 | 81.35 % |
| console-f09-droits a-3 · bureau-1280 | 31 | 50 | 40 | 79.15 % |
| console-f09-droits a-5 · telephone | 17 | 2 | 7 | 0.55 % |
| console-f09-droits a-5 · bureau-1440 | 24 | 7 | 9 | 1.37 % |
| console-f09-droits a-5 · bureau-1280 | 24 | 7 | 9 | 1.54 % |
| console-f09-droits a-6 · telephone | 14 | 3 | 9 | 0.58 % |
| console-f09-droits a-6 · bureau-1440 | 18 | 7 | 9 | 1.36 % |
| console-f09-droits a-6 · bureau-1280 | 18 | 7 | 9 | 1.53 % |

**Corrections de cette passe** : aucune correction de page dans cette passe.

**Écarts acceptés ou restants** :
- écran 3 (« Enregistrer une demande reçue ») relevé à l'état initial : la maquette montre le type choisi, un compte trouvé et le texte saisi ; le produit présente le type en puces et une rangée « Nom du demandeur / Contact » en plus — écart de page non résolu, plus le voile de `Dialog` (94 %) ;
- écran 4 (registre vide) non relevé : quatre demandes en base, aucune suppression permise ;
- tête de page à 1,19 % à 1280 sur les écrans à panneau ouvert.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3089/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 31 conformes · 34 écarts · 4,02 % (avant : 31 · 34 · 4,2 %) ; a-0 téléphone 14 conformes · 2 écarts · 12,14 % (avant : 14 · 2 · 12,83 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Écart de page fermé (2026-12-03, passe des quatre écarts)** — « Enregistrer une demande reçue » : le type se choisit comme dans la maquette (cadres de 36 px bordés, rond peint, coché en bord primaire et fond primaire à 6 %, sur `ui/radio-group`), plus en puces. Relevé avec le dialogue ouvert et « Rectification » coché (perturbation) : a-3 bureau 1440 · 31 conformes · 50 écarts · 40 absents · 79,19 % ; bureau 1280 · 31 · 50 · 40 · 76,72 % (le pourcentage reste celui du voile et de la position de `Dialog`, écart de brique). Le cadre « Rectification » mesure 122,3 × 36 px contre 123,9 × 36 ; ses écarts restants sont de position (dialogue centré). Test : `droits.test.tsx` (« le type se choisit comme dans la maquette »), rouge avant (les puces n'étaient pas le radio de la partie connectée), vert après. Écarts acceptés :
- **rangée « Nom du demandeur / Contact du demandeur »** (absente de la maquette) : elle sert une demande dont l'auteur n'a pas de compte — sans elle, une demande reçue par courrier d'une personne inconnue de Takussan ne s'enregistre pas (`requester_name` est exigé par l'API) ;
- **« Ce qui est demandé »** (champ de la maquette) : l'API n'a aucune colonne pour le texte de la demande (`StorePrivacyRequestRequest` : type, canal, nom, contact, compte, date) — un contenu à livrer, pas un écart de mise en forme ;
- libellé « Type de demande » (maquette : « Type ») : la clé existante, lue aussi par le filtre de la file.
Rapports : `takussan-web/.fidelite/TCK-3089/ecarts4/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3089.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| droits a-0 · telephone | 30 | 4 | 2 · 7 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-0 · 1440 | 70 | 35 | 12 · 13 | 3,85 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-0 · 1280 | 70 | 35 | 12 · 13 | 4,11 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · telephone | 30 | 4 | 2 · 7 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-1 · 1440 | 70 | 28 | 10 · 35 | 9,5 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · 1280 | 70 | 28 | 10 · 35 | 10,2 | rail 0,09 · colonne 0,03 · tête de page 1,19 |
| droits a-2 · telephone | 30 | 4 | 2 · 7 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-2 · 1440 | 70 | 32 | 9 · 31 | 9,9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-2 · 1280 | 70 | 32 | 9 · 31 | 10,64 | rail 0,09 · colonne 0,03 · tête de page 1,19 |
| droits a-3 · telephone | 30 | 4 | 2 · 7 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-3 · 1440 | 70 | 51 | 15 · 21 | 14,22 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-3 · 1280 | 70 | 51 | 15 · 21 | 15,58 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-5 · telephone | 27 | 9 | 0 · 7 | 3,4 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| droits a-5 · 1440 | 49 | 9 | 0 · 8 | 1,37 | rail 0,17 · colonne 0 · tête de page 0 |
| droits a-5 · 1280 | 49 | 9 | 0 · 8 | 1,54 | rail 0,17 · colonne 0 · tête de page 0 |
| droits a-6 · telephone | 22 | 9 | 0 · 8 | 3,41 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| droits a-6 · 1440 | 37 | 9 | 0 · 8 | 1,36 | rail 0,09 · colonne 0 · tête de page 0 |
| droits a-6 · 1280 | 37 | 9 | 0 · 8 | 1,53 | rail 0,09 · colonne 0 · tête de page 0 |

**Défauts corrigés** (`PrivacyRequestsConsole.tsx`, `droits/PanneauDeDemande.tsx`, `droits/RechercheDeCompte.tsx`, `PrivacyRequestChamps.tsx`, `CreatePrivacyRequestForm.tsx`) : colonne « Type » en 600 (contre 500) ; « Voir les urgentes » à 13 px ; icônes « Exporter » et « Enregistrer » à 12,6 px trait 2 ; textes du panneau à 13 px (`text-sm` → `text-ui`) et « Export de ses données » à 14 px ; « Joindre la preuve » à 32 px sur fond de carte ; libellés du formulaire à 13 px ; trait 2 des icônes (flèches, chevrons, alerte, fermer, dépôt) ; `text-xs` → `text-detail`.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : demandeurs, échéances, canaux, preuves.
- **2 · Brique** : écran 3 (dialogue « Enregistrer une demande ») sous le voile de `ui/Dialog` ; « Toutes » en `PuceDeFiltre` (28,8 contre 30 px).
- **4 · Choix assumé** (`## Livraison`, « Écarts ») : pas de « Ce qui est demandé » libre ; panneau à 480 px ; bandeau « sous 7 jours » ; date d'échéance sous les jours restants (AC du ticket : « date en dessous ») et rattachement « qui » sous le contact. D'où des lignes de table de 56 à 60 px contre 40 px.
- **5 · Appariement** : en-tête de colonne « Type » apparié au libellé du dialogue (écran 3).

**Ce qui reste** :
- Alerte d'effacement (écran 1) : `triangle-alert` en rouge `rgb(183,1,16)` contre l'ocre `rgb(138,84,16)` de la maquette, à trancher (le ton rouge dit l'irréversible).
- Zone « tête de page » à 1,19 % à 1280, écrans 1 et 2 (panneau ouvert) : le panneau recouvre l'extrémité de la tête de page. Signalé, non masqué.
- Téléphone : 12,45 % sur les écrans 0 à 3, à cause de la tête de page `PageDeConsole` (brique). Les écrans 1 à 3 rendent la liste : le panneau et le formulaire ne s'ouvrent pas au téléphone (pas d'écriture au téléphone, `## Livraison`).
- Écran 4 (registre vide) : non reproductible sans modifier les demandes existantes.

**Écarts acceptés, par catégorie (BRIEF-CLOTURE)** — communs à la famille 9 :
- **2 · Brique partagée** : `ui/Dialog` (voile, position, largeur ; rail et colonne à 97-99 % sous le voile de tout écran de dialogue ou de menu en feuille) ; filet transparent de `Button` (ADR-0142 §3 : `bordure 0 → 1` sur tous les boutons) ; pastille d'état 22/12 (ADR-0142, amendement) contre les pastilles de la maquette ; `X` de fermeture du dialogue 14,4 contre 18 px.
- **3 · Encre opaque** (TCK-658) : entrées de la colonne `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : la cellule de table de la maquette (`td`, 40 px, sans fond) appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; les libellés de menu appariés à la largeur de la feuille (`largeur 269,2 → ~110 px`).

**Écarts de brique signalés, non corrigés ici** (fichiers interdits sans accord) :
- `PageDeConsole` : au téléphone, la tête de page (titre, sous-titre, actions) est rendue alors que la maquette n'a que la barre du haut. D'où un décalage d'environ 99 px de tout le contenu, et la quasi-totalité des écarts et absents au téléphone.
- `DebouncedSearchInput` : loupe 18 px trait 1,5 contre 15 px trait 1,75.
- `DataTable` : en-têtes 23,7 px de haut contre 36 px.
- `PuceDeFiltre` : 28,8 contre 30 px, interligne 18,6 contre 19,5 px.
- `ui/DropdownMenu` : entrées 12,6 contre 13 px, interligne 18 contre 19,5 px.
- `EmptyState` : description repliée sur deux lignes, sur une largeur différente.
- En-tête de détail : « Retour aux … » contre le fil « … » de la maquette (coque).

Rapports : `takussan-web/.fidelite/CLO09/TCK-3089/` (non versionné).

AC-F2 et AC-F3 restent ouverts : alerte d'effacement à trancher, téléphone sous `PageDeConsole`, absents sans alias. AC-F4 ouvert : « tête de page » à 1,19 % à 1280 (écrans 1 et 2, panneau ouvert).

#### Passe 09b (2026-12-04) — l'ocre de l'alerte d'effacement

**Décision de la session** : l'alerte d'effacement prend l'ocre (`warning`) de la maquette, comme tout avertissement. Le rouge reste sur le bouton qui efface.

Ce qui était déjà en place :
- La note du panneau (« … dépasse l'échéance du 7 déc. », `PanneauDeDemande`) est déjà `text-warning`, et le produit la rend : rien à changer.

Ce que montre la comparaison :
- L'écart venait de l'outil (5) : il appariait le triangle ocre de cette note à celui du bandeau d'urgence.
- Dans la maquette, le bandeau d'urgence est un `lucide-circle-alert` rouge, que le produit dessinait en triangle.

**Défaut corrigé** : l'icône du bandeau devient `CircleAlert` (rouge), comme dans la maquette.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| droits a-0 · telephone | 30 | 5 | 1 · 6 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-0 · 1440 | 70 | 36 | 11 · 12 | 3,85 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-0 · 1280 | 70 | 36 | 11 · 12 | 4,11 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · telephone | 30 | 5 | 1 · 6 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-1 · 1440 | 70 | 29 | 9 · 35 | 9,5 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · 1280 | 70 | 29 | 9 · 35 | 10,2 | rail 0,09 · colonne 0,03 · tête de page 1,19 |
| droits a-2 · telephone | 30 | 5 | 1 · 6 | 12,45 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-2 · 1440 | 70 | 33 | 8 · 30 | 9,9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-2 · 1280 | 70 | 33 | 8 · 30 | 10,64 | rail 0,09 · colonne 0,03 · tête de page 1,19 |

**Restes et écarts acceptés** :
- (1) Données. La seconde ligne du bandeau de la maquette (« Rectification de Coumba Diouf, échue depuis 2 jours ; effacement d'Aminata Ba… ») demande des données que l'API ne sert pas : −18 px.
- (2) Brique. La « tête de page » à 1,19 % à 1280 (a-1 et a-2), en zone de brique.
- Au téléphone, a-1 et a-2 rendent le même relevé que a-0 : la perturbation n'ouvre pas le panneau au téléphone. Ce n'est pas éprouvé.

**AC-F** : inchangés (AC-F2, F3 et F4 ouverts ; AC-F5 et F6 cochés).

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 34 → 36 écarts, 4,2 → 4,12 % ; a-0 · telephone : 2 → 5 écarts, 12,83 → 5,24 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : 82 écarts de l'en-tête de table et des cellules (`DataTable` : 11 / 600 capitales, 36 / 40 px). Apparus : couleur du texte de la colonne (catégorie 3) ; colonnes de la table 3,3 px plus à gauche (`Type` à x 449,5 contre 452,8, largeurs automatiques des colonnes) ; icône d'alerte à `stroke-width` 2 contre 1,9 (maquette). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-droits a-0) rail 0,09 %, colonne 0,03 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f09-droits a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %, coque · barre du haut (titre de la page) 0,01 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3089-*`. Le panneau commence à y 4 et son titre est à y 16,6, comme dans la maquette (`PanneauDroit` sous la console, dès `xl`). Sa largeur reste fixée par l'appelant : écart accepté, catégorie 4.
