---
id: TCK-3062
title: "Radar · Fiche d'un annonceur au pixel : tête d'état et prochain geste, « À faire » d'abord, annonceur suivant de la file, sections vides retirées, accord confirmé dit à chaque niveau"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3062.json` : les huit écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références gelées par ce ticket.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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

