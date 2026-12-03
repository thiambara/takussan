---
id: TCK-3076
title: "Paramètres › Intégrations par agence : table agence × fournisseur (environnement, état, dernier paiement, dernier contrôle), panneau identifiants + test + notifications reçues, filtre par agence adressable — et l'API qui nomme l'agence"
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

- [ ] API : `agency`, `environment`, `last_payment_at`, `masked_credentials` par schéma, filtres, `meta` ; test.
- [ ] `integrations.tsx` refait : table, filtres adressables, panneau (identifiants, test, notifications), ligne des fournisseurs de la plateforme, signe ⚠ de l'onglet.
- [ ] Références de `console-f13-parametres` a=a : celles gelées par TCK-3075 ; si TCK-3075 n’est pas fusionné, ce ticket gèle la page et TCK-3075 les reprend.
- [ ] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [ ] AC1 — API : deux intégrations Orange Money de deux agences → chacune nomme son agence ; `filter[agency_id]` n'en rend qu'une ; `masked_credentials` d'Orange Money liste les champs de son schéma (relevé à l'écran : Client ID, Client secret, Merchant key, Webhook secret — clés exactes à re-mesurer), dans cet ordre, et aucune autre clé stockée ; aucune valeur complète d'identifiant dans le JSON.
- [ ] AC2 — Front, 8 intégrations de 4 agences : 8 lignes, chacune avec le nom de son agence ; `?agence=<id>` à l'arrivée → 2 lignes et le filtre affiché.
- [ ] AC3 — `last_health_check_at: null` → « Jamais testée » ; « État inconnu » absent.
- [ ] AC4 — Panneau : les noms des identifiants sont ceux du formulaire de remplacement ; « Notifications reçues » s'affiche **dans le panneau** (pas sous la dernière ligne de la page) ; « Remplacer des identifiants… » → récapitulatif qui contient le nom de l'agence et l'environnement **avant** tout `PATCH`.
- [ ] AC5 — « Tester la connexion » en échec : motif traduit, la chaîne brute d'erreur du fournisseur absente du DOM.
- [ ] AC6 — `meta.failing: 1` → ⚠ sur l'onglet et « ⚠ 1 en échec » en tête ; 0 → ni l'un ni l'autre.
- [ ] AC7 — `viewer` sur `/super-admin/integrations` : « Réservé », zéro lecture.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3076.json` (modèle de TCK-2684) : écrans « Intégrations · table par agence », « Intégrations · panneau d'Orange Money · Dakar Immo », « Intégrations · aucune » de `console-f13-parametres` a=a, persona `super_admin`, route, état reproduit, rôles des composants, zones identiques (coque, `SousNavigation`), alias ; références de la page gelées par TCK-3075 (le gel est par page), ou par ce ticket s’il passe le premier.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, le panneau ouvert laisse lisibles Agence, Fournisseur et État ; à 1024 et 768, `scrollWidth − innerWidth = 0` ; à 360, agence et état visibles sans défilement de côté.

## Hors périmètre

- Le lien « Intégrations » sur la fiche d'agence : ticket de la fiche (famille 09) ; ce ticket fournit l'adresse filtrée.
- Régler les fournisseurs **de la plateforme** (SMS, WhatsApp, e-mail, IA) : la ligne les lit, elle ne les règle pas.
- Rejouer une notification reçue (`webhook-logs/{id}/replay`, console « Paiements », famille 10).

## Notes d'implémentation

_(à remplir par implementing-specs)_
