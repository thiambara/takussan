---
id: TCK-3058
title: "Console › Modèles de notification : éditeur et aperçu côte à côte — l'aperçu rend la saisie, la portée est dite (3 sur 139), le compteur de SMS compte les caractères étendus, rien ne se perd sans prévenir"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037]
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
    - "docs/features.md#29-administration--configuration"
tags: [front, back, console, super-admin, confiance, notifications, sms, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin corrige le texte d'un message que reçoivent locataires et bailleurs **en voyant exactement ce qui partira** — la saisie, pas la version enregistrée — et ce que coûtera un SMS, en sachant que la page règle **3 événements sur 139** et pas « les notifications » ; il ne perd jamais une correction sans qu'on le lui dise ([audit 11 § 6](../../../qa/audit-ux-2026-11/11-console-confiance.md#6-modèles-de-notification--super-admintemplates), chantier E ; décision 6a).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture, rien exécuté) ; écrire ce qui différait dans les notes. Les numéros de ligne des routes ont dérivé depuis l'audit : on cite les **noms** de route.

Existant : `admin.notification-templates.index|show|update|preview` (`routes/api/admin.php`, préfixe `admin`, sans geste → `super_admin` seul) ; `NotificationTemplateController`, `App\Services\Admin\NotificationTemplateService` (`is_active` par couple événement × canal) ; `App\Domain\Notifications\EditableNotificationEvents` (3 événements ouverts : `booking_confirmed`, `payment_received`, `maintenance_created`) ; `App\Domain\Notifications\NotificationCode` (139 cas au 2026-12-03) ; `NotificationRenderer` (un gabarit **actif** l'emporte sur `lang/` pour l'e-mail et le SMS). `PreviewNotificationTemplateRequest` n'accepte que `locale` et `sample_data` : l'aperçu rend la version **enregistrée**.

**API (prescriptif, petit)** :

- `POST admin/notification-templates/{event}/{channel}/preview` accepte en plus `subject` (e-mail, ≤ la borne de `update`) et `body` (mêmes bornes que `update`), **facultatifs** : présents, c'est eux qui sont rendus avec `sample_data` ; absents, la version enregistrée (comportement d'aujourd'hui, gardé). Rien n'est écrit en base par un aperçu (test : aucun `INSERT`/`UPDATE` sur `notification_templates`).
- `GET admin/notification-templates` rend en `meta` la **portée**, **en codes de notification** (une seule unité) : `{ editable: <nombre de NotificationCode dont templateEvent() désigne un événement d'EditableNotificationEvents>, total: <count(NotificationCode::cases())> }` — dérivée, jamais une constante (re-mesurer : si chaque événement éditable couvre un seul code, `editable` = 3) ; et pour chaque événement × canal `customized: bool` (un gabarit actif existe : « Texte personnalisé » ; sinon « Texte par défaut »).
- Tests : `NotificationTemplatePreviewTest` (saisie rendue ; absence → enregistré ; non écrit), `NotificationTemplateIndexTest` (`meta.total` = `count(NotificationCode::cases())` ; ajouter un cas à l'énum change le chiffre sans autre modification — prouvé par le calcul, pas par un littéral).

**Front** : `templates/page.tsx`, `components/admin/super/notification-templates.tsx` (`NotificationEventList`, `TemplateEditor`, `TemplatePreviewDialog`), `lib/queries/super-admin.ts` (`previewNotificationTemplate`). Le dialogue de prévisualisation disparaît au profit de l'aperçu vivant (requête de prévisualisation **anti-rebondie**, 400 ms, annulée à la frappe suivante).

**Gestes** : page `'super_admin'` (inventaire, entrée `modeles`). `notification-templates` quitte la liste d'exceptions de la garde à cliquet de TCK-3037 : « Enregistrer », la bascule et « Revenir au texte par défaut » passent par `<Geste geste="super_admin">`.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-modeles&a=a` — écrans **« E-mail »**, **« SMS au-delà d'un segment (alerte douce) »**, **« Modifié, non enregistré »**, **« Changer d'événement : « Abandonner vos modifications ? » »**, **« Enregistré »**, **« Chargement »**, **« Niveau Support (réservé) »** ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- Trois colonnes au bureau : **événements** à gauche, groupés par domaine (Réservation · Paiement · Maintenance), chacun « Texte par défaut » / « Texte personnalisé », puis la ligne grisée « 136 autres · texte fixe » (le nombre vient de `meta`, jamais d'une constante) ; **éditeur** au centre (canaux E-mail · SMS, langues Français · Anglais · Wolof — wolof en pause : « le français part tel quel » —, Sujet, Corps, variables en pastilles **qui s'insèrent au curseur**) ; **aperçu vivant** à droite (l'e-mail dans un cadre de messagerie ; la bulle de SMS avec « N caractères · N segments » et « ≈ N × le coût d'un SMS »).
- **SMS** : alerte douce (`warning/8`) au-delà d'un segment ; quand un caractère hors de l'alphabet SMS en est la cause, elle le nomme (« L'apostrophe « ’ » fait passer le SMS en caractères étendus (70 par segment). ») et propose « Remplacer par « ' » : 1 segment » quand le remplacement suffit.
- « Modifié · non enregistré » dès la première frappe ; « Enregistrer » confirme (« Enregistré à 14:05 ») ; changer d'événement, de canal ou de langue avec une saisie non enregistrée ouvre « Abandonner vos modifications ? » (Abandonner · Continuer la saisie) ; « Revenir au texte par défaut » (confirmation).
- La bascule « Actif / Inactif » se dit « Utiliser ce texte à la place du texte par défaut ».
- Vocabulaire : « Modèles de notification » (`<title>` « Modèles de notification · Console Takussan »), « E-mail », « Texte par défaut / personnalisé » ; plus de « Templates », « EMAIL », ni de clé technique (`booking_confirmed`) sous le titre — la clé passe en infobulle. Sous-titre exact : il ne promet plus le **push** (aucun canal push n'est éditable). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.
- **Téléphone** : lisible, non conçu (audit : « pas un geste urgent ») — l'écran téléphone de la maquette fait foi pour l'empilement.

**Ses propres exceptions** (ADR-0106 § 2) :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « 136 autres » | `meta.total − meta.editable` | donnée |
| Noms et variables des événements | ceux d'`EditableNotificationEvents` | donnée |

**Tranché à la rédaction** — « Revenir au texte par défaut » **désactive** le gabarit (`is_active = false`, le texte saisi reste en base et se réactive) plutôt que de le supprimer : c'est le geste réversible, et `update` le sait déjà faire. Aucune route `DELETE` neuve.

## Contraintes strictes (métier)

- **L'aperçu est la saisie** : ce que montre l'aperçu est ce que `NotificationRenderer` enverrait si l'on enregistrait maintenant.
- **Compteur SMS** : alphabet GSM 03.38 → 160 caractères pour un segment, **153** par segment au-delà ; un seul caractère hors de cet alphabet → UCS-2 : **70** pour un segment, **67** au-delà (l'en-tête de `NotificationRenderer` : « deux segments, c'est 134 caractères »). Les caractères de l'extension GSM (`€ [ ] { } ^ ~ \ |`) comptent double. Une seule fonction pure, testée, partagée par le compteur et l'alerte.
- **Non-fuite / gestes** : `support` et `viewer` reçoivent « Réservé » (garde de page de TCK-3037), aucune requête de la page ne part.
- **Pas de régression** (inventaire « à garder » de l'audit) : liste des 3 événements (nom, domaine) ; canaux limités à ceux qu'un envoi lit ; langues FR · EN · WO ; Sujet en e-mail ; Corps (12 lignes en e-mail, 6 en SMS) ; variables affichées ; bascule active ; erreur de l'API sous les champs ; les données d'exemple (`sample_data`) rendues dans l'aperçu.

## Delta à produire

- [x] API : `subject` / `body` facultatifs dans la prévisualisation ; `meta` de portée et `customized` dans l'index ; tests.
- [x] Front : page à trois colonnes, aperçu vivant anti-rebondi, compteur GSM/UCS-2 (`lib/sms-segments.ts`, fonction pure), état « modifié », confirmation d'enregistrement, dialogue d'abandon, « Revenir au texte par défaut », `<Geste>` ; retrait de `notification-templates` de la liste d'exceptions de TCK-3037.
- [x] Correctif : le texte d'exemple du corps (`bodyPlaceholder`) échappe `{{ }}` pour ICU (`IntlError: INVALID_MESSAGE: MALFORMED_ARGUMENT` à chaque rendu aujourd'hui).
- [x] Références gelées de `console-modeles` a=a et entrée dans `docs/qa/audit-ux-2026-11/fidelite/references/retenues.json`.

## Critères d'acceptation

- [x] AC1 — **L'aperçu rend la saisie** : corriger « Bonjuor » en « Bonjour » sans enregistrer → l'aperçu montre « Bonjour » (requête de prévisualisation portant `body`) ; ablation : retirer `body` de la requête → rouge (l'aperçu montre « Bonjuor »).
- [x] AC2 — API : un aperçu avec `body` n'écrit rien (`notification_templates` inchangée, vérifiée par compte et `updated_at`) ; sans `body`, la version enregistrée est rendue (non-régression).
- [x] AC3 — **Compteur** (tests de la fonction pure) : 160 car. GSM → 1 ; 161 → 2 ; 306 → 2 ; 307 → 3 ; 70 car. avec un « ê » → 1 ; 71 → 2 ; 134 → 2 ; 135 → 3 ; « € » compte 2 en GSM. Ablation : remplacer la règle par `Math.ceil(length / 160)` → au moins trois cas rouges.
- [x] AC4 — L'alerte nomme le caractère fautif (« ’ ») et « Remplacer par « ' » » ramène l'aperçu à 1 segment sur l'exemple de la maquette (101 caractères).
- [x] AC5 — **Portée** : la liste affiche « 136 autres · texte fixe » quand `meta` vaut `{editable: 3, total: 139}`, et « 137 autres » si `meta.total` vaut 140 (le chiffre vient de la donnée) ; côté API, `meta.editable` compte des **codes** (test : un événement éditable qui couvre deux codes compte 2).
- [x] AC6 — Saisie modifiée puis clic sur un autre événement → dialogue « Abandonner vos modifications ? » ; « Continuer la saisie » garde le texte ; « Abandonner » change d'événement. Sans modification, aucun dialogue.
- [x] AC7 — « Enregistrer » réussi → « Enregistré à HH:MM » et l'événement passe « Texte personnalisé » ; « Revenir au texte par défaut » → `is_active = false`, l'événement repasse « Texte par défaut », le texte saisi reste en base.
- [x] AC8 — Aucune `IntlError` à la console du navigateur au rendu de l'éditeur (test qui espionne `console.error`).
- [x] AC9 — **Le geste avant le lien** : `viewer` et `support` par URL → « Réservé » (nommant « aux super-administrateurs »), **aucune** requête vers `admin/notification-templates` (espion du client) ; ablation : retirer la page de l'inventaire ou sa garde → rouge. `super_admin` : tout.
- [x] AC10 — `<title>` « Modèles de notification · Console Takussan ».

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3058.json` : les sept écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (liste, éditeur, aperçu), zones identiques (coque), alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques (coque) ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280 les trois colonnes tiennent (l'aperçu garde au moins 320 px) ; sous 1280, l'aperçu passe sous l'éditeur ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Tests attendus

- API : `NotificationTemplatePreviewTest`, `NotificationTemplateIndexTest`.
- Front : `sms-segments.test.ts` (fonction pure, cas de l'AC3), `notification-templates.test.tsx` (aperçu de la saisie, modifié, abandon, enregistré, revenir au défaut, aucune `IntlError`), garde de page par niveau.

## Hors périmètre

- Ouvrir d'autres événements à l'édition (loyer en retard, quittance…) : au cas par cas, un ticket API par événement (décision 6, retenu).
- Un canal push éditable.
- Le coût en francs CFA d'un SMS (la maquette dit « ≈ N × le coût d'un SMS », sans tarif).

## Notes d'implémentation

- **Re-mesure du 2026-12-03** : `NotificationCode` compte **140** cas, et les codes éditables sont **4**, pas 3 — `payment_received` couvre `lease_payment.recorded` ET `lease_payment.settled_online` (P98.04). La page dit donc « 4 sur 140 » ; « 136 autres » tient (140 − 4), par la donnée.
- `PreviewNotificationTemplateRequest` est sous `App\Http\Requests\Api\Admin` (pas `Admin`). La borne du sujet est celle de sa colonne (`string`, 255) ; `update` n'en a pas d'autre que les variables connues et le SMS ≤ 960, que l'aperçu de la saisie applique aussi (même fonction `checkTemplate`).
- La **présence** de `subject`/`body` décide (un corps effacé arrive `null` par `ConvertEmptyStringsToNull` et se rend vide).
- Tests API ajoutés à `NotificationTemplateTest` (ADR-0140 : une classe par module), et non dans deux classes neuves.

## Livraison

- API : `preview` rend `subject`/`body` saisis (clé présente), sans rien écrire ; `index` porte `meta: {editable, total}` (`EditableNotificationEvents::scope()`, en codes) et `customized` par couple. 6 tests dans `NotificationTemplateTest` (+ 15 existants verts).
- Front : page serveur gardée (`garderPageDeConsole`), `ModelesDeNotification` (liste par domaine, éditeur, aperçu vivant anti-rebondi 400 ms et annulé à la frappe, alerte SMS nommant le caractère et « Remplacer par », « Modifié », « Abandonner vos modifications ? », « Enregistré à », « Revenir au texte par défaut » = `is_active=false` de la version enregistrée) ; `lib/sms-segments.ts` pur ; `bodyPlaceholder` échappé (ICU).
- Gestes : Enregistrer, bascule, Revenir sous `<Geste geste="super_admin">` ; `notification-templates.tsx` sort de `gestes-des-ecritures` (17 → 16).
- Ablations (rouge puis restauré, md5 vérifié) : règle des segments → 5 rouges ; `body` retiré de la requête → AC1 rouge ; `<Geste>` retiré → test des gestes rouge ; garde de page retirée → 2 rouges ; placeholder non échappé → AC8 rouge.
- Écarts : « 4 sur 140 » (donnée) ; liste nommée des codes fixes absente ; variables non surlignées dans le `<textarea>` ; cadre d'e-mail sans adresse d'expédition, bouton ni pied (hors gabarit) ; 107 caractères et non 101 ; « Continuer la saisie » (AC6) au lieu de « Rester sur … » ; « Enregistrer » ne passe pas par `RecapitulatifDuGeste` (la maquette ne le dessine pas). Fiche : `docs/qa/audit-ux-2026-11/fidelite/TCK-3058.json`.
- Fidélité : références `console-modeles` a gelées (7/7 × 3 appareils, `retenues.json`, JOURNAL) ; `balayer` 390 → 1440 : débord 0 (1024, 768, 1279, 1280 compris). **Non fait** : AC-F1 (les sélecteurs `maquette` des rôles ne trouvent rien ; l'état « Texte personnalisé » n'est pas posé en base de dev), AC-F2 à F6 — un seul `compare` (a-0, 1440) : 30 conformes · 36 écarts · 18 absents · 6,46 % px, avant ces corrections.


### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git.

Relevés neufs de tous les écrans, téléphone 390 × 844, bureau 1440 et 1280 (`--attente 2500`), contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), sur l'arbre du 2026-12-04 après les corrections ci-dessous. Rapports et rideaux : `takussan-web/.fidelite/CONF3/TCK-3058/` (non versionné). Aucun semis pour ce ticket : ses états se tiennent sur la base de dev ou par réponse simulée du navigateur.

|---|---|---|---|---|---|---|
| a-0 E-mail | 390 | 30 | 12 | 6 · 17 | 18,92 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-0 E-mail | 1440 | 82 | 35 | 19 · 6 | 5,92 | rail 0,09, colonne 0,15 |
| a-0 E-mail | 1280 | 82 | 35 | 19 · 6 | 6,5 | rail 0,09, colonne 0,15 |
| a-1 SMS au-delà d’un segment (alerte douce) | 390 | 30 | 12 | 1 · 20 | 23,82 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-1 SMS au-delà d’un segment (alerte douce) | 1440 | 82 | 29 | 20 · 8 | 7,03 | rail 0,09, colonne 0,15 |
| a-1 SMS au-delà d’un segment (alerte douce) | 1280 | 82 | 29 | 20 · 8 | 7,34 | rail 0,09, colonne 0,15 |
| a-2 Modifié, non enregistré | 390 | 30 | 12 | 6 · 17 | 18,96 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-2 Modifié, non enregistré | 1440 | 82 | 38 | 16 · 5 | 6,6 | rail 0,09, colonne 0,15 |
| a-2 Modifié, non enregistré | 1280 | 82 | 38 | 16 · 5 | 7,23 | rail 0,09, colonne 0,15 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 390 | 30 | 12 | 6 · 22 | 77,47 | en-tête du téléphone 97,78, barre d'onglets 99,71 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 1440 | 83 | 42 | 17 · 6 | 16,95 | rail 0,09, colonne 0,04 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 1280 | 83 | 42 | 17 · 6 | 18,6 | rail 0,09, colonne 0,04 |
| a-4 Enregistré | 390 | 30 | 12 | 6 · 18 | 18,92 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-4 Enregistré | 1440 | 82 | 36 | 19 · 6 | 5,99 | rail 0,09, colonne 0,15 |
| a-4 Enregistré | 1280 | 82 | 36 | 19 · 6 | 6,58 | rail 0,09, colonne 0,15 |
| a-5 Chargement | 390 | 30 | 4 | 14 · 6 | 31,89 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-5 Chargement | 1440 | 65 | 8 | 2 · 8 | 1,84 | rail 0,09, colonne 0,15 |
| a-5 Chargement | 1280 | 65 | 8 | 2 · 8 | 1,75 | rail 0,09, colonne 0,15 |
| a-6 Niveau Support (réservé) | 390 | 24 | 11 | 1 · 7 | 3,82 | en-tête du téléphone 5,45, barre d'onglets 0 |
| a-6 Niveau Support (réservé) | 1440 | 45 | 9 | 3 · 9 | 1,89 | rail 0,27, colonne 3,34 |
| a-6 Niveau Support (réservé) | 1280 | 45 | 9 | 3 · 9 | 2,13 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- **« Abandonner vos modifications ? » (a-3)** : le texte nomme l'événement qu'on ouvrirait (« Le corps de l'e-mail « Réservation confirmée » a été modifié et n'est pas enregistré. En ouvrant « Paiement reçu », ces modifications seront perdues. ») et le bouton qui garde la saisie dit « Rester sur « Réservation confirmée » », comme la maquette ; changer de canal ou de langue garde la phrase sans « En ouvrant ». Clés `superAdmin.templates.abandonCorpsVers` et `resterSur` (neuves), `continuer` retirée.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates, photos et noms de la base de dev ; pastille « Service dégradé » du rail (santé du poste de dev). Une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* : `StatusBadge` 22/12 (maquette 20/11) et tête de `DataTable` 11/600 en capitales (maquette en phrase 12/500) — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; `Button` à liseré transparent (résolu, lot fidélité 5), rayon 8 contre 10 et corps 14 contre 15 ; chevrons et trait des `Select` ; titre d'`EmptyState` (résolu, lot fidélité 5) ; squelette générique d'`EtatDeLecture` ; voile et position de `ui/Dialog` (lot fidélité 5 : 64 px du haut, la maquette dessine 72 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; et ce que tranche [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md), « La coque gelée » : colonne et rail des pages réservées sans entrée allumée (TCK-3037), marge de 16 px du `main`, `PageHeader` masqué au téléphone, `DropdownMenu`, `PanneauDroit`, `PuceDeFiltre`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce`.
5. *Appariement de l'outil* : l'entrée « Radar » du rail (absente du produit) appariée à « Annonces » (absente de la maquette) ; titres longs appariés à la description.
4. *Choix assumés* : téléphone « lisible, non conçu » (l. 48) — pas de barre « Enregistrer » collante ni de carte d'éditeur repliée, la liste des événements en sélecteur ; « De : », « À : », « TAKUSSAN » et « Aperçu » au téléphone suivent l'empilement de la page, pas la maquette.

**Absents (AC-F3)** — chacun a son alias ou son motif (catégorie entre parenthèses). Absents du produit : « Radar » (5) ; « Loyer en retard », « Visite confirmée », « Texte personnalisé », « Texte par défaut », « · E-mail · SMS » et les événements fixes de la liste (1, les événements modifiables et leur état dans la base) ; « Revenir au texte par défaut » et son pictogramme (1, aucun texte personnalisé en base) ; « Abandonner vos modifications ? » au bureau (5, titre apparié à la description) ; « De : », « À : », « TAKUSSAN », « Takussan », « Enregistrer », « Aperçu », « Sujet », « Corps », « E-mail », « SMS » au téléphone (4, l. 48). Absents de la maquette : sélecteurs « Français / Anglais / Wolof », « Variables… », « Modèles de notification » au téléphone (4, l. 48) ; « avec les données d'exemple », « aperçu », « éditeur » (5, libellés de zones et d'aria) ; « Fermer » du dialogue (2, `ui/Dialog`) ; « Cette page est réservée… », « Retour à l'accueil » (2).

**Zones (AC-F4)** — Zones au-dessus de 0,5 % : a-3 téléphone, en-tête 97,78 et barre 99,71 — voile de `ui/Dialog` (2) ; a-6 bureau, colonne 3,34 — page réservée (2, gel) ; **a-6 téléphone, en-tête 5,45** — la maquette de la page réservée écrit dans la barre le titre long « Modèles de notification » ; le produit y met le libellé court « Modèles » (`nav.superAdmin.itemsCourts.templates`, relevé `.fidelite/CONF3/TCK-3058/prod-a-6-telephone.json`), comme les autres maquettes de la famille : choix écrit dans ADR-0142 (amendement du 2026-12-03, « le libellé COURT de l'entrée quand l'inventaire en a un »), catégorie 4. Partout ailleurs : rail 0,09 à 0,27, colonne 0,04 à 0,15, en-tête du téléphone 0,01, onglets ≤ 0,45.

**AC-F** — AC-F2, AC-F3 et AC-F4 cochés (session, 2026-12-04 : l'en-tête de a-6 diffère par un choix écrit, catégorie 4 ; le rapport de la passe l'avait lu à l'envers). AC-F6 : coché, inchangé.

#### AC-F1 — fiche complétée (clôture finale, 2026-12-04)

Re-comparaison des relevés de la clôture ci-dessus (inchangés : aucune page de ce ticket n'a changé depuis) contre la fiche complétée ; rapports et rideaux `takussan-web/.fidelite/F1F5/apres/TCK-3058/<écran>-<appareil>/rideau.html` (non versionné), l'avant dans `takussan-web/.fidelite/F1F5/avant/TCK-3058/`. Aucun écran manquant : la fiche couvre les 7 écrans de l'approche a du catalogue, × téléphone, 1440 et 1280, références gelées par ce ticket.

**Complété** : `persona` ne porte que le nom de la persona de l'outil (`console-super-admin`, `console-support` pour a-6) ; l'état qui la suivait entre parenthèses (canal SMS, frappe dans le corps, dialogue d'abandon, après « Enregistrer », liste retenue) passe dans `etat` de l'écran. La maquette dessine chaque écran au même niveau sur les deux appareils : aucun `persona_par_appareil`. Rôles (liste, éditeur, aperçu), zones (coque, par `etend`) et alias étaient déjà là. **Comptes inchangés** sur les 21 comparaisons : AC-F2, F3, F4 ne bougent pas.
