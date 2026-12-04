---
id: TCK-3062
title: "Radar · Fiche d'un annonceur au pixel : tête d'état et prochain geste, « À faire » d'abord, annonceur suivant de la file, sections vides retirées, accord confirmé dit à chaque niveau"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3060, TCK-3061]
blocks: [TCK-3063]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

En ouvrant un annonceur, le `support` lit **où il en est** et trouve **le prochain geste au premier écran** — lire et trancher une réponse, relancer, préparer le message, suivre la réclamation — puis passe à l'annonceur suivant de la même file sans revenir à la liste ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **B**, décisions **7a**, **3a**, **5a**).

## Contrat de données

**Lit** : `GET /api/admin/radar/advertisers/{id}` avec `state` et `publication_readiness` (TCK-3060) ; pour « Annonceur 2 sur 5 › », la file d'où l'on vient (`?queue=` de l'adresse, posé par TCK-3061) lue par `GET advertisers?filter[queue]=<file>&fields[radar_advertisers]=id` (même tri que la liste), **sans** nouvelle route. Sans `?queue=`, la file est `state.queue`. Au-delà d'une page : `N` est le `total` de la réponse, la position se cherche page par page à partir de la page portée par l'adresse (`?page=` de la file) ; si l'annonceur n'est plus dans la file (son issue vient d'être posée), « suivant » est le premier de la page qu'il occupait. Tranché à la rédaction : pas de route « suivant » côté API tant que les files restent sous quelques centaines d'annonceurs.
**Produit** : les gestes existants, inchangés (prise en charge, préparation, retouches, envoi manuel et par l'API, dépôt de réponse, issue, relance, « sans réponse », relance d'activation, délier le compte) — routes d'`admin-radar.php:49-62`, `128`, `138-139`.

**Gestes** : page sous `platform.radar.operate` ; « Publier pour lui › » et « Délier le compte » sous `<Geste geste="platform.radar.publish">` (aujourd'hui `RadarAdvertiserCard.tsx:181`, `:280`, à faire passer par `usePeutAgir`, TCK-3037).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-fiche-annonceur&a=a`, écrans « Réponse à lire (Moussa Diop, pris en charge) », « Dialogue « Issue du message » », « Relance due (Fatou Sarr) », « À contacter : message et aperçu (Awa Ndiaye) », « Accord confirmé, vu par le support », « Accord confirmé, vu par le super-admin », « Ne pas contacter (Cheikh Ba) », « Téléphone du support : trancher la réponse » ; fichiers `…/pages/console/f12-fiche-annonceur.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Ligne du haut** : « ← <file> » (retour à la file d'où l'on vient, avec sa recherche et sa page) et « Annonceur 2 sur 5 › ».
- **Tête d'état** : nom, nature, numéro formaté ; prise en charge (« Prendre en charge » / « Vous le traitez jusqu'à 14:32 · Rendre ») ; phrase d'état (« ● Relance due depuis le 26 nov. · 1 annonce contactée · aucune réponse ») et **le prochain geste en bouton** (`state.next_action` : « Poser l'issue », « Préparer la relance », « Publier pour lui › » au `super_admin`, « Relancer la réclamation » au `support` — ce dernier rendu par TCK-3063).
- **« À faire » en premier**, selon l'état : la réponse (extrait, verdict de l'IA, numéro concordant, clauses retrouvées) et « Poser l'issue » ; la relance due ; la préparation ; sur un accord : « Accord confirmé le 20 nov. · réclamation attendue jusqu'au 20 déc. », « Lien de réclamation valable jusqu'au … · N jours », et la préparation résumée « 1 annonce prête sur 2 · la n° 1028 attend des photos » (`publication_readiness`, aux deux niveaux) ; au `support` : « L'annonceur publie lui-même par son lien ; sinon, un super-administrateur peut publier pour lui ».
- **Annonces** à cocher à côté (raisons de non-cochage gardées) ; **Identité** et **Historique** repliés avec leur compte ; **plus de section vide** (« Messages envoyés · Aucun message… » n'est plus rendue).
- « Nouveau message » n'apparaît que si une annonce est cochable ; clauses fixes grisées.
- Dépôt de réponse : le champ de fichiers stylé et traduit (plus de « Choose Files ») ; « Saisir l'issue » et « Déposer la réponse » hiérarchisés (correctif sans maquette, audit § 4 P3).
- **Téléphone (5a)** : lire la réponse et « Poser l'issue » en barre basse ; le reste lisible.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement. La phrase d'une action (famille 13, décision 9a) s'applique si elle est livrée avant ; sinon, les phrases d'aujourd'hui.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Relancer la réclamation » (support, accord confirmé) | absent jusqu'à TCK-3063 | donnée : geste inexistant dans l'API, amendement d'ADR requis |
| Noms, dates, verdicts de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Conformité, rien ne se perd** (ADR-0077, ADR-0081 ; chaque point a un test, existant ou neuf) :
  - prise en charge **exclusive** ; ouvrir la fiche ne prend rien ; « Pape Ndiaye traite cet annonceur… Vous ne pouvez rien y préparer » ;
  - bandeau d'une réponse non tranchée : **rien ne se prépare ni ne part** tant qu'elle n'est pas tranchée ;
  - « Accord » n'est possible **qu'avec une réponse déposée** ; écarts du verdict → **motif obligatoire** ;
  - STOP en **double confirmation** (« Oui, c'est définitif ») ;
  - clauses fixes non modifiables ; « Enregistrez vos retouches : WhatsApp n'ouvre que le texte enregistré » ; brouillon bloqué ; envoi ambigu compté comme envoyé ;
  - historique = preuve : texte exact, version des clauses, auteur, canal, remise et motifs Meta, réponses déposées ;
  - relance d'activation (vues, demandes, crédits, « Prochaine relance possible le … ») ; relecture périodique pendant une vérification (30 s au plus après l'arrivée).
- **Le geste avant le lien**, trois niveaux : `super_admin` voit « Publier pour lui › » et « Délier le compte » ; `support` ne les voit pas ; `viewer` lit « Réservé » sans requête.
- **Pas de régression** : « Cet annonceur a demandé à ne plus être contacté (le …) » ; `RadarNav` retirée (colonne).

## Delta à produire

- [x] `RadarAdvertiserCard` réordonnée en tête d'état + « À faire » + colonnes ; panneaux existants réemployés (pas réécrits) ; sections vides retirées.
- [x] « ← <file> » et « Annonceur n sur N › » (adresse, lecture de la file).
- [x] Préparation résumée sur l'accord ; champ de fichiers stylé.
- [x] Références gelées de `console-f12-fiche-annonceur` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Pour chacun des quatre états (`reply_to_read`, `follow_up_due`, `to_contact`, `consented`), le bouton du prochain geste est le premier bouton d'action après la prise en charge dans l'ordre du document, et le bloc « À faire » précède « Annonces » et « Identité ».
- [x] AC2 — Arrivé par `?queue=follow_up` sur le 2ᵉ de 5 : « Annonceur 2 sur 5 › » mène au 3ᵉ, avec `?queue=follow_up` ; « ← À relancer » rétablit la file.
- [x] AC3 — **Accord, par niveau** : `super_admin` : « Publier pour lui › » rendu ; `support` : absent (ablation : retirer le `<Geste>` → le test du `support` rougit) et la phrase « … un super-administrateur peut publier pour lui » rendue ; les deux lisent « 1 annonce prête sur 2 ».
- [x] AC4 — Annonceur neuf sans message : aucune section « Messages envoyés » ni « … en attente d'une issue » dans le DOM.
- [x] AC5 — Réponse non tranchée : « Préparer le message » et « J'ai envoyé » ne sont pas offerts ; le bandeau est rendu (test existant gardé).
- [x] AC6 — `viewer` : « Réservé », aucune requête `radar/*` ; ablation : monter la fiche avant la garde de page (serveur et client, TCK-3037) → le double reçoit `GET radar/advertisers/{id}` → rouge.
- [x] AC7 — Non-régression conformité, **chaque point couvert par un test nommé dans la PR** — existant (`annonceur/__tests__/RadarAdvertiserCard.test.tsx`, `RadarReplyAndVerdict.test.tsx`, `RadarEnvoiApi.tck-2426.test.tsx`, `RadarEtatDeRemise.tck-2437.test.tsx`, `RadarMotifEchecRemise.tck-2444.test.tsx`, `ApercuMessageDemande.tck-2471.test.tsx`, `RelanceActivation.test.tsx`), gardé sans être affaibli, **ou neuf** s'il n'existe pas : prise en charge exclusive (fiche d'un autre opérateur : rien ne se prépare) ; motif obligatoire quand le verdict ne va pas dans le sens d'un accord ; « Accord » refusé sans réponse déposée ; STOP en double confirmation ; brouillon bloqué ; envoi ambigu compté comme envoyé.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3062.json` : les huit écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, « À faire » et « Annonces » restent côte à côte ; sous 1280, « Annonces » passe dessous ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- « Relancer la réclamation » : TCK-3063.
- La fiche en conversation (décision 7b, écartée).
- La page de publication : TCK-3068.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Fiche réordonnée (`RadarAdvertiserCard`) : ligne du haut (`TeteDEtat.LigneDuHaut`), tête (nom, nature · numéro formaté, prise), phrase d'état + prochain geste (`state.next_action` → « Poser l'issue » ouvre LE dialogue du message, « Préparer la relance » / « Classer sans réponse », « Publier pour lui › » sous `<Geste>` seul), « À faire » par état avant « Annonces » (côte à côte dès `xl`), Identité / Historique repliés (`<details>`), sections vides retirées ; `AccordConfirme` (accord, lien, phrase du support, « 1 annonce prête sur 2 · la n° … attend des photos ») ; place de TCK-3063 gardée. Téléphone : le même bouton en barre basse.
- Restes de 3061 : la liste passe `q` et `page` (`hrefDeLaFiche`), la page serveur relit `searchParams` (prop `vue`) ; `position.ts` cherche la place page par page (`fields[radar_advertisers]=id`, même `per_page` partagé : `PAR_PAGE_DES_FILES`). Pastille : `relire()` invalidait déjà `radarKeys.all` (la clé de la coque y est) — prouvé par test.
- Champ de fichiers traduit (« Choisir des captures »), « Déposer la réponse » en second plan ; `message.replyPending` ne cite plus la section supprimée.
- Tests : `FicheParEtat.tck-3062.test.tsx` (19, harnais), `[id]/__tests__/page.test.tsx` (+2) ; AC7 = existants gardés : prise d'un autre (`RadarAdvertiserCard.test` « prise par un autre » + neuf « Poser l'issue fermé »), motif (`RadarReplyAndVerdict` 258, 285), accord sans réponse (361), STOP double (375), brouillon bloqué (`RadarAdvertiserCard.test` 445, 462), envoi ambigu (`RadarEtatDeRemise` 87, 129). Assertions changées : STOP → « Préparer le message » absent (était grisé) ; viewer → « Réservé » ; lien de la liste avec `q`/`page`.
- Ablations rouges puis restaurées (md5) : `<Geste>` neutralisé (support), garde client retirée (viewer : lectures), garde serveur retirée, invalidation restreinte à la fiche (pastille), fermeture de « Poser l'issue » (prise d'un autre), fermeture de la relance (réponse non tranchée), page suivante non lue (position).
- Fidélité : 24 références gelées (8 écrans × 3), fiche `TCK-3062.json`. Mesuré a-0 bureau-1440 : 40 conformes · 21 écarts · 31 absents · 12,75 % ; a-0 téléphone : 0 · 12 · 31 · 29,07 % (la maquette dessine un écran sans coque). AC-F1 à F5 non cochés : 2 couples sur 24, écran STOP non reproduit (aucun annonceur STOP dans le jeu de dev). AC-F6 : `debordementX = 0` à 1024, 768, 1280 (côte à côte à 1280, capture).
- Écarts : prise en charge par `BandeauPriseEnCharge` (phrases existantes) ; prochain geste fermé sans prise (l'API exige la prise pour préparer) ; « Relancer la réclamation » absent (TCK-3063).

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôtures du 2026-12-04) : voir l'historique git. Relevé frais de chaque écran sur les trois appareils (téléphone 390 × 844, bureau 1440 et 1280 à la densité ×0,9), en série (`--attente 2500`), à la persona de la fiche — le téléphone à celle de `persona_par_appareil` quand la maquette le dessine à un autre niveau. Mesures dans `TCK-3062.json` ; rapports `takussan-web/.fidelite/CLO3/radar/TCK-3062/` (non versionnés). Les états absents du jeu de dev sont semés NEUFS sous le verrou de semis (réponse à lire n° 41 pour a-0, a-1, a-7 ; à contacter n° 42 pour a-3 ; accord confirmé n° 43 pour a-4, a-5 ; STOP n° 44 pour a-6 ; a-2 sur l'annonceur 9 du jeu de dev), puis défaits par un script éprouvé avant : compte des tables `radar_*` identique avant et après (14 annonceurs, 20 annonces, 9 messages, 3 accords). Le perturbateur de a-1 ouvre le dialogue d'issue et coche la case ; celui de a-3 coche l'annonce.

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| fiche-annonceur a-0 | téléphone | support | 5 | 15 | 15 | 15,22 | en-tête du téléphone 0,01 |
| fiche-annonceur a-0 | bureau-1440 | support | 60 | 32 | 27 | 7 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-0 | bureau-1280 | support | 60 | 32 | 27 | 7,35 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-1 | téléphone | support | 5 | 15 | 29 | 40,73 | en-tête du téléphone 96,9 |
| fiche-annonceur a-1 | bureau-1440 | support | 60 | 41 | 34 | 17,47 | rail 0,17 · colonne 0,04 |
| fiche-annonceur a-1 | bureau-1280 | support | 60 | 41 | 34 | 18,5 | rail 0,17 · colonne 0,04 |
| fiche-annonceur a-2 | téléphone | support | 4 | 4 | 38 | 15,93 | en-tête du téléphone 4,33 |
| fiche-annonceur a-2 | bureau-1440 | support | 55 | 26 | 37 | 5,08 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-2 | bureau-1280 | support | 55 | 26 | 35 | 5,56 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-3 | téléphone | support | 4 | 4 | 31 | 28,39 | en-tête du téléphone 4,82 |
| fiche-annonceur a-3 | bureau-1440 | support | 58 | 30 | 23 | 17,27 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-3 | bureau-1280 | support | 58 | 30 | 23 | 16,33 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-4 | téléphone | support | 4 | 4 | 29 | 14,76 | en-tête du téléphone 4,14 |
| fiche-annonceur a-4 | bureau-1440 | support | 58 | 27 | 28 | 6,02 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-4 | bureau-1280 | support | 58 | 27 | 28 | 6,41 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-5 | téléphone | super-admin | 4 | 4 | 31 | 19,6 | en-tête du téléphone 4,14 |
| fiche-annonceur a-5 | bureau-1440 | super-admin | 62 | 29 | 31 | 5,62 | rail 0,09 · colonne 0,15 |
| fiche-annonceur a-5 | bureau-1280 | super-admin | 62 | 29 | 31 | 5,99 | rail 0,09 · colonne 0,15 |
| fiche-annonceur a-6 | téléphone | support | 4 | 4 | 41 | 15,37 | en-tête du téléphone 4,2 |
| fiche-annonceur a-6 | bureau-1440 | support | 54 | 17 | 27 | 3,75 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-6 | bureau-1280 | support | 56 | 15 | 27 | 3,73 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-7 | téléphone | support | 5 | 15 | 15 | 15,22 | en-tête du téléphone 0,01 |
| fiche-annonceur a-7 | bureau-1440 | support | 60 | 32 | 27 | 7 | rail 0,17 · colonne 0,15 |
| fiche-annonceur a-7 | bureau-1280 | support | 60 | 32 | 27 | 7,35 | rail 0,17 · colonne 0,15 |

**Décision de la session (2026-12-04) : la case d'attestation du dialogue d'issue est implémentée.** Poser une issue débloque ou bloque les envois et peut mener à une publication ; la maquette validée par le porteur la dessine. Règles retenues :
- elle paraît dès qu'une réponse est déposée et qu'une issue est choisie ; sans réponse déposée, il n'y a rien à attester : pas de case (« Sans réponse », « Refus », STOP sans réponse restent posables) ;
- sa phrase dit ce que l'issue choisie affirme : pour « Accord », « J'ai lu la réponse : elle accepte les clauses du message pour l'annonce n° 1036 » (les annonces du message, au pluriel s'il y en a plusieurs) ; pour les autres issues, une phrase propre (« … l'annonceur pose une question, sans donner son accord. ») ;
- « Poser l'issue … » reste désactivé tant qu'elle n'est pas cochée ; elle se décoche à chaque ouverture et à chaque changement d'issue ;
- garde-fou **du seul écran**, non doublé côté API : ADR-0077 et ADR-0081 inchangés (écrit dans le docblock de `DialogueIssue`).

La case est celle de la partie connectée (`ui/Checkbox`, coche lucide), le libellé l'enveloppe et en est la cible. Preuves : `RadarReplyAndVerdict.test.tsx` — « l'attestation de lecture : … fermé tant qu'elle n'est pas cochée, décochée au changement d'issue et à chaque ouverture » (fermer puis rouvrir) et « sans réponse déposée, rien à attester » ; ablation (retrait de la condition du bouton) : rouge. Les tests qui posent une issue cochent la case (`FicheParEtat.tck-3062`, `RadarEnvoiApi.tck-2426`, `RadarReplyAndVerdict`), aucune assertion relâchée. Clés `superAdmin.pages.radar.advertiser.outcome.attestation.*` (fr, en ; wo = fr).

Zones (la fiche étend `TCK-3036.json`) : rail 0,09 à 0,17 %, colonne 0,04 à 0,15 %, en-tête du téléphone 0,01 % sur a-0 et a-7 (l'écran dont la maquette téléphone est celle de l'état). Hors compte, écrits : a-1, voile du `Dialog` (catégorie 2 : en-tête du téléphone 96,9 %) ; téléphone de a-2 à a-6 (4,1 à 4,8 %), l'en-tête nomme un autre annonceur que la maquette unique (catégorie 5). **AC-F4 coché.**

**Écarts acceptés, par catégorie**

1. Donnée : noms, numéros, dates avec l'année, « Annonceur n sur N », phrases de préparation et numéros d'annonce des annonceurs semés.
2. Brique partagée : `StatusBadge` 22/12 (catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; voile et placement du `Dialog` (la maquette le pose à 72 px du haut ; lot fidélité 5 : 64 px — même décision de système) ; bordure transparente de `Button` (résolu, lot fidélité 5) ; `ui/Checkbox` de la case d'attestation (18 px, coche au trait 2,5 ; la maquette : 16 px, trait 3) ; `PageHeader` garde `mt-1` sous un titre `sr-only` ; couleur des icônes de l'en-tête du téléphone.
3. Encre opaque : encres translucides de la maquette.
4. Choix assumé (Livraison, STRUCT-C ; Contraintes « historique = preuve », gestes inchangés) : transcription, captures, dépôt, « Saisir l'issue » et relance restent sous la réponse au téléphone ; la case de l'annonce contactée reste décochée ; l'aperçu du message de a-3 (`ApercuMessage` réemployé) ; la description du dialogue (son nom accessible).
5. Appariement de l'outil : le téléphone de a-1 à a-6 est comparé à la même maquette (la réponse à lire) ; « Numéro concordant » / « Clauses retrouvées » (le nœud s'arrête au texte dans la maquette, à la ligne ici) ; a-1 : la phrase de la case nomme l'annonce semée (clé de texte différente) et les coches `lucide-check` s'apparient dans l'ordre.

Absents : les rôles des autres états (une fiche, huit états : catégorie 5), le lien d'évitement.

**Défauts corrigés dans cette passe** : aucun. Avant (cumul) : prise en charge en pastille au bureau et en ligne au téléphone, position « Annonceur n sur N », réponse en tête, contrôles du verdict, note « réponse non tranchée » en pied d'« À faire », suivi du message sans cadre, barres de 44 px d'« Annonces » et d'« À faire », barre basse sur la forme de détail, préparation du message, dialogue d'issue (560 px, titre daté, issues en liste, bouton qui nomme l'issue), case d'attestation.

**AC-F2 et AC-F3 cochés** (relevé de cette passe) : chaque écart et chaque absent a sa catégorie ci-dessus.
