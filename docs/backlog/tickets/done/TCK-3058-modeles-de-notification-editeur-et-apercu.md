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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3058.json` : les sept écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (liste, éditeur, aperçu), zones identiques (coque), alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques (coque) ≤ 0,5 % de pixels différents.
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


### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. Les écrans touchés par les corrections ont été rejoués après coup ; la table donne le dernier relevé. Les rapports sont dans `takussan-web/.fidelite/TCK-3058/`. Le rideau de chaque écran est son `cote-a-cote.png`. Les écrans a-1 à a-3, a-5 et a-6 ont été relevés après la correction typographique mais avant la dernière correction (grille, `stroke-2`). a-0 et a-4 ont été rejoués après.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-0 | 390 | 27 | 12 | 9 | 18 | 16,33 | en-tête du téléphone 5,45, barre d'onglets 0,43 |
| a-0 | 1440 | 86 | 31 | 19 | 7 | 6,11 | rail 0,09, colonne 0,44 |
| a-0 | 1280 | 85 | 32 | 19 | 7 | 6,78 | rail 0,09, colonne 0,44 |
| a-1 | 390 | 27 | 14 | 2 | 20 | 27,1 | en-tête du téléphone 5,45, barre d'onglets 0,43 |
| a-1 | 1440 | 80 | 31 | 20 | 9 | 7,11 | rail 0,09, colonne 0,55 |
| a-1 | 1280 | 73 | 38 | 20 | 9 | 8,8 | rail 0,09, colonne 0,55 |
| a-2 | 390 | 27 | 12 | 9 | 18 | 17,04 | en-tête du téléphone 5,45, barre d'onglets 0,43 |
| a-2 | 1440 | 83 | 37 | 16 | 6 | 7 | rail 0,09, colonne 0,55 |
| a-2 | 1280 | 70 | 50 | 16 | 6 | 8,66 | rail 0,09, colonne 0,55 |
| a-3 | 390 | 27 | 12 | 9 | 26 | 78,6 | en-tête du téléphone 98,01, barre d'onglets 98,06 |
| a-3 | 1440 | 83 | 42 | 17 | 9 | 97,75 | rail 97,82, colonne 98,02 |
| a-3 | 1280 | 70 | 55 | 17 | 9 | 97,66 | rail 97,82, colonne 98,02 |
| a-4 | 390 | 27 | 12 | 9 | 18 | 16,33 | en-tête du téléphone 5,45, barre d'onglets 0,43 |
| a-4 | 1440 | 86 | 32 | 19 | 7 | 6,19 | rail 0,09, colonne 0,44 |
| a-4 | 1280 | 85 | 33 | 19 | 7 | 6,86 | rail 0,09, colonne 0,44 |
| a-5 | 390 | 27 | 6 | 15 | 12 | 11,68 | en-tête du téléphone 5,45, barre d'onglets 0,43 |
| a-5 | 1440 | 60 | 13 | 2 | 13 | 9,13 | rail 0,09, colonne 0,44 |
| a-5 | 1280 | 60 | 13 | 2 | 13 | 8,58 | rail 0,09, colonne 0,44 |
| a-6 | 390 | 32 | 4 | 0 | 6 | 0,55 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-6 | 1440 | 43 | 11 | 3 | 10 | 1,89 | rail 0,27, colonne 3,54 |
| a-6 | 1280 | 43 | 11 | 3 | 10 | 2,13 | rail 0,27, colonne 3,54 |

**Corrections de cette passe**

- `notification-templates.tsx` : typographie ramenée aux tailles de la maquette (`text-legende`, `text-ui`, `text-onglet`, `text-corps`, `text-[0.75rem]` pour les 12 px) ; `stroke-2` sur sept icônes ; grille à trois colonnes `minmax(18.75rem,34%)`. À 1280, l'aperçu mesure 320,4 px, comme la maquette ; il mesurait 356 avant.
- Après correction, a-0 à 1440 passe de 60·57·19·7 à 86·31·19·7.

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` contre `bg-foreground/30`, et le liseré transparent de 1 px de `Button` viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. Il explique les zones de coque à ~98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (forme de pastille, 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; titre de `PanneauDroit` 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 que la maquette n'a pas ; l'en-tête de détail de la coque (retour) diffère de la maquette, de 5 à 7 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. La page force `stroke-2` sur ses icônes, ce qui suit le précédent ba4468bc6. Les chevrons des `Select` restent à 1,5 (écart de brique).
- Données : les absents viennent pour l'essentiel de la base de dev, qui n'a ni les mêmes lignes ni les mêmes volumes que la maquette. Ce ne sont pas des éléments manquants dans le code.
- Au téléphone, l'en-tête de la coque reprend le titre long de la navigation (« Modèles de notific… ») au lieu de « Modèles » : 5,45 % sur la zone, écart de brique.
- Au téléphone encore, la page n'est pas conçue (ticket : « lisible, non conçu ») : pas de barre Enregistrer collante, pas de carte d'éditeur repliée.
- a-6 (support) : la colonne de la coque est à 3,54 % parce que la maquette affiche « Modération 99+ ». C'est un écart de donnée de la coque.

**AC-F**

- AC-F2 et AC-F3 restent non cochés : les écarts et absents restants sont expliqués ci-dessus (briques, données, téléphone non conçu), mais ils ne sont pas à zéro.
- AC-F4 reste non coché : rail ≤ 0,09 et colonne ≤ 0,55 ; la colonne dépasse 0,5 de 0,05 sur trois écrans ; en-tête du téléphone à 5,45 (brique).
- AC-F5 : coché. La table ci-dessus et les rideaux font la preuve, à reprendre dans la PR.
- AC-F6 : vérifié. À 1280, l'aperçu fait 320,4 px. `balayer` à 768, 1024 et 1280 donne un débord de 0. À 1279, il n'y a plus que deux colonnes, et l'aperçu passe sous la liste.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 76 conformes · 41 écarts · 5,92 % (avant : 86 · 31 · 6,11 %) ; a-0 téléphone 30 conformes · 10 écarts · 15,59 % (avant : 27 · 12 · 16,33 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Au bureau, la tête de la page est à sa place (le contenu commence à 97,5 px, comme la maquette, grâce aux 18 px de `PageDeConsole`). Les dix écarts de plus sont des décalages de 2,4 à 4,8 px dans le panneau de l'éditeur : les 21,6 px d'avant les compensaient.

### Fidélité (clôture du 2026-12-04)

Relevé neuf de chaque écran après 3e87781ac, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`). Rapports et rideaux dans `takussan-web/.fidelite/TCK-3058/`. Les états absents de la base ont été semés par AJOUT, sous le verrou, relevés pendant qu'il était tenu, puis annulés (script d'annulation éprouvé avant : compte des tables identique avant et après). Les chargements sont relevés lecture retenue puis « Réessayer » (requête pendante), et non plus sur l'état d'erreur.

| Écran | Appareil | Conformes | Écarts | Absents (produit · maquette) | % px | Zones |
|---|---|---|---|---|---|---|
| a-0 E-mail | 390 | 30 | 10 | 8 · 16 | 16,62 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 E-mail | 1440 | 81 | 36 | 19 · 6 | 5,92 | rail 0,09, colonne 0,15 |
| a-0 E-mail | 1280 | 81 | 36 | 19 · 6 | 6,5 | rail 0,09, colonne 0,15 |
| a-1 SMS au-delà d’un segment (alerte douce) | 390 | 30 | 12 | 1 · 19 | 24,67 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-1 SMS au-delà d’un segment (alerte douce) | 1440 | 81 | 30 | 20 · 8 | 7,03 | rail 0,09, colonne 0,15 |
| a-1 SMS au-delà d’un segment (alerte douce) | 1280 | 81 | 30 | 20 · 8 | 7,34 | rail 0,09, colonne 0,15 |
| a-2 Modifié, non enregistré | 390 | 30 | 10 | 8 · 16 | 16,69 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-2 Modifié, non enregistré | 1440 | 81 | 39 | 16 · 5 | 6,61 | rail 0,09, colonne 0,15 |
| a-2 Modifié, non enregistré | 1280 | 81 | 39 | 16 · 5 | 7,24 | rail 0,09, colonne 0,15 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 390 | 30 | 10 | 8 · 23 | 79,7 | en-tête du téléphone 97,78, barre d'onglets 99,71 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 1440 | 82 | 44 | 16 · 7 | 16,95 | rail 0,09, colonne 0,04 |
| a-3 Changer d’événement : « Abandonner vos modifications ? » | 1280 | 82 | 44 | 16 · 7 | 18,61 | rail 0,09, colonne 0,04 |
| a-4 Enregistré | 390 | 30 | 10 | 8 · 16 | 16,62 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-4 Enregistré | 1440 | 81 | 37 | 19 · 6 | 5,99 | rail 0,09, colonne 0,15 |
| a-4 Enregistré | 1280 | 81 | 37 | 19 · 6 | 6,58 | rail 0,09, colonne 0,15 |
| a-5 Chargement | 390 | 30 | 4 | 14 · 5 | 28,75 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 Chargement | 1440 | 64 | 9 | 2 · 8 | 1,84 | rail 0,09, colonne 0,15 |
| a-5 Chargement | 1280 | 64 | 9 | 2 · 8 | 1,75 | rail 0,09, colonne 0,15 |
| a-6 Niveau Support (réservé) | 390 | 24 | 11 | 1 · 7 | 3,82 | en-tête du téléphone 5,45, barre d'onglets 0 |
| a-6 Niveau Support (réservé) | 1440 | 45 | 9 | 3 · 9 | 1,89 | rail 0,27, colonne 3,34 |
| a-6 Niveau Support (réservé) | 1280 | 45 | 9 | 3 · 9 | 2,13 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- Téléphone : l'éditeur s'empile sans cadre, sa tête (nom et état) passe en lecture d'écran seule, le libellé « Événement » aussi ; canal, texte et pied sans marge de carte (« l'écran téléphone de la maquette fait foi pour l'empilement »).
- Chargement relevé en lecture retenue : a-5 bureau de 9,0 à 1,8 %.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates et photos de la base de dev. C'est l'essentiel du % de pixels des listes ; une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* (signalées, non corrigées) : `StatusBadge` 22/12 (amendement d'ADR-0142) ; tête de `DataTable` 11/600 en capitales contre 12/500 ; `Button` à liseré transparent (marges 12,6 contre 10,8) ; chevrons et trait des `Select` ; squelette générique d'`EtatDeLecture`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce` (rgb 76,70,65).
5. *Appariement de l'outil* : l'entrée « Radar » du rail appariée à « Annonces » ; titres longs appariés au texte de la description.

**Coque, signalée sans correction** (agent de la coque) : largeur du titre et de la description de `PageHeader` (424 px contre 1 102) et description affichée au téléphone ; en-tête de détail du téléphone (5,4 à 7,6 % sur sa zone) ; voile de `ui/Dialog` (zones de coque à 16 à 99 % sous un dialogue) ; colonne du support et du lecteur (3,34 à 3,38 %, rail 4,69 pour le lecteur).

4. *Choix assumés* (Livraison) : « Continuer la saisie », variables non surlignées, cadre d'e-mail sans expéditeur ; langue et variables gardées au téléphone (non dessinées, mais nécessaires).
1. *Donnée* : textes des modèles (« 4 sur 140 », 107 caractères contre 101).
- a-5 au téléphone : 28,8 %, la maquette du chargement n'a pas la même pile que le produit (squelette d'`EtatDeLecture`, brique).

**AC-F**

- AC-F2 et AC-F3 : non cochés — au téléphone, la pile reste plus riche que la maquette (a-0 16,6 %, a-1 24,7 %). AC-F4 : non coché, rail 0,09 et colonne 0,04 à 0,15 tiennent hors support (a-6, colonne 3,34, coque) et hors dialogue (a-3, voile). AC-F6 : coché, inchangé.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 36 → 35 écarts, 5,92 → 5,92 % ; a-0 · telephone : 10 → 12 écarts, 16,62 → 18,92 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés au bureau : largeur et interligne d'un bouton. Au téléphone, le sous-titre de page passe hors du flux comme dans 29 des 33 maquettes ; la maquette de `console-modeles` écrit à cette place une ligne de page, « 3 sur 139 sont modifiables ici ; les autres suivent le texte par défaut. », absente du produit (page `templates`, reste) — d'où la hausse des pixels (16,62 → 18,92 %). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (modeles a-0) rail 0,09 %, colonne 0,15 % ; téléphone (modeles a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3058-*`.
