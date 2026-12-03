---
id: TCK-3058
title: "Console › Modèles de notification : éditeur et aperçu côte à côte — l'aperçu rend la saisie, la portée est dite (3 sur 139), le compteur de SMS compte les caractères étendus, rien ne se perd sans prévenir"
status: todo
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280 les trois colonnes tiennent (l'aperçu garde au moins 320 px) ; sous 1280, l'aperçu passe sous l'éditeur ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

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

