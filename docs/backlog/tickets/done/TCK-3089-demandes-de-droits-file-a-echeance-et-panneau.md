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
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3089.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3089/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| droits a-0 · telephone | 30 | 5 | 1 · 6 | 5,24 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-0 · 1440 | 73 | 33 | 11 · 12 | 3,12 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-0 · 1280 | 74 | 32 | 11 · 12 | 3,43 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · telephone | 30 | 5 | 1 · 6 | 5,24 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-1 · 1440 | 71 | 27 | 10 · 35 | 6,49 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-1 · 1280 | 71 | 27 | 10 · 35 | 7,04 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-2 · telephone | 30 | 5 | 1 · 6 | 5,24 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-2 · 1440 | 71 | 32 | 8 · 30 | 6,76 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-2 · 1280 | 71 | 32 | 8 · 30 | 7,35 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-3 · telephone | 30 | 5 | 1 · 6 | 5,24 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-3 · 1440 | 73 | 49 | 14 · 20 | 13,57 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-3 · 1280 | 74 | 48 | 14 · 20 | 15,11 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-4 · telephone | 30 | 5 | 1 · 6 | 5,24 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| droits a-4 · 1440 | 70 | 15 | 0 · 20 | 5,44 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-4 · 1280 | 70 | 15 | 0 · 20 | 5,44 | rail 0,09 · colonne 0,03 · tête de page 0 |
| droits a-5 · telephone | 27 | 9 | 0 · 7 | 3,4 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| droits a-5 · 1440 | 49 | 9 | 0 · 8 | 1,37 | rail 0,17 · colonne 0 · tête de page 0 |
| droits a-5 · 1280 | 49 | 9 | 0 · 8 | 1,54 | rail 0,17 · colonne 0 · tête de page 0 |
| droits a-6 · telephone | 22 | 9 | 0 · 8 | 3,41 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| droits a-6 · 1440 | 37 | 9 | 0 · 8 | 1,36 | rail 0,09 · colonne 0 · tête de page 0 |
| droits a-6 · 1280 | 37 | 9 | 0 · 8 | 1,53 | rail 0,09 · colonne 0 · tête de page 0 |

États : base de dev (demandes de Coumba Diouf, Aminata Ba, Mamadou Kane, Lamine Gaye). a-1 et a-2 (panneau) par perturbateur, a-3 (« Enregistrer une demande reçue ») par perturbateur, a-4 par `--fixtures` (registre vide). Téléphone : références a-0 à a-4 identiques ; un relevé, copié.

**Défauts corrigés** :
- `PrivacyRequestsConsole.tsx` : le bandeau nomme, au bureau, qui est en retard et qui est proche (« Rectification de Coumba Diouf, échue depuis 3 jours ; effacement d'Aminata Ba, échéance le 7 déc. »), seulement quand la page porte toutes les urgentes du compte ; au téléphone, le bandeau reste sur une ligne. Clés `superAdmin.privacyRequests.urgences.detailRetard` et `detailProche` (fr, en ; `wo` = texte français). Tests : 2 cas neufs dans `droits.test.tsx`, rouges par ablation.
- Jetons de vue aux jetons de la petite puce (30 px, 13 px, interligne 1,5 ; 28,8 / 12,6 / 18 avant) ; « Voir les urgentes » en interligne 1,5.
- `droits/PanneauDeDemande.tsx` : panneau à 460 px (`xl:w-[28.75rem]!`, la maquette le pose à x 820 à 1280) : la zone « tête de page » passe de 0,79 % à 0 à 1280 (a-1, a-2). « En cours » en ton `primary` (terracotta), comme la maquette, au lieu de `info`.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : demandeurs, échéances (« en retard de 3 j » contre 2), dates de réception, canaux, preuves, ordre des lignes.
- **4 · Choix assumé** (`## Livraison`, « Écarts ») : jeton « Répondues » et filtre « Tous les types » (jetons Ouvertes · En retard · Répondues · Toutes) ; bandeau « sous 7 jours » ; pas de « Ce qui est demandé » libre ; journal par `PhraseDAction` ; pas de « Prendre la demande » (statut dans la preuve, d'où le formulaire « Garder la preuve de la réponse » du panneau) ; « Ouvrir sa fiche » (libellé de l'inventaire, `PanneauDeDemande`) contre « Voir sa fiche ». Le panneau n'est plus à 480 px : la ligne « panneau 480 px » de `## Livraison` est caduque.
- **2 · Brique** : titre du dialogue « Enregistrer une demande reçue » en Bricolage (`ui/Dialog`) ; dialogue a-3 (13 à 15 %).
- **5 · Appariement** : en-tête de colonne « Type » apparié au libellé du dialogue (a-3).

**AC-F3** : « Voir sa fiche » (libellé, choix assumé ci-dessus) ; « Ce qui est demandé » et « Effacer son compte… » (`## Livraison`) ; « Journal de la demande » (`PhraseDAction`) ; « Tous » (filtre « Tous les types », `## Livraison`) ; « Portabilité » (demande répondue, donnée) ; motif commun pour le reste.

**AC-F4** : toutes les zones ≤ 0,5 % sur les 21 relevés.

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.
