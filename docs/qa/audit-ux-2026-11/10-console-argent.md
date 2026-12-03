# Famille 10 — Console `/super-admin` : Argent (paiements, reversements, abonnements, crédits, mise en avant) et Rapports

> Audit du 2026-12-03 sur `docs/audit-console-super-admin` (2006cf23f, arbre de `dev` après #1732).
> Méthode, sévérités et limites : [README](README.md). Forme et cadre : [famille 08](08-console-coque-et-accueil.md),
> dont la section « Retenu par le porteur (2026-12-03) » s'applique ici sans être rouverte : **coque c**
> (Lin, rail de six familles + colonne de la famille active, niveau affiché, « Aller à », densité ×0,9,
> lignes de table de 40 px), décisions 1a à 12a, **bureau d'abord**.
> Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome jetable, `next dev`, front `localhost:3001`.
> Jeton d'opérateur émis **directement** par l'émetteur de la connexion après TOTP (`jeton.sh`) : la
> limite de tentatives de `/api/auth/login`, partagée par trois agents d'audit, refusait les connexions.
> L'écran de connexion lui-même n'est donc pas relevé ici (famille 08, § 4).
> Opérateurs : `super@takussan.sn` (`super_admin`), `viewer@audit.takussan.sn` (`viewer`),
> `support@audit.takussan.sn` (`support`).
> Captures : `scratchpad/audit-console/captures/f10/` (non versionnées) ; les pleines hauteurs sont sous
> `f10/pleine/`.

**Périmètre.** Dix pages : `payments`, `payouts`, `plans` (« Abonnements » dans la coque retenue),
`credits` et `credits/[agencyId]`, `boosts`, `boosts/catalogue`, `boosts/stats`, `boosts/agences`, et
**`reports`** (« Rapports »), rangée dans la famille Accueil par la décision 5a mais dont l'audit détaillé
revient à cette famille, qui en a la lecture métier.

**Qui vient ici, et pour quoi.** Toutes les pages d'argent sont au **`super_admin` seul** : aucune route
de `routes/api/admin.php:244-310` ni de `routes/api/admin-credits.php` ne déclare de geste, donc
`viewer` et `support` reçoivent 403 (mesuré le 2026-12-03 : 403 sur les dix lectures d'argent pour les
deux niveaux). Seuls les **rapports** sont ouverts à tous les niveaux (`PlatformAbility::ReportsView`,
`admin.php:293`).

- **`super_admin`** (le porteur, un associé). Il vient **une fois par mois** pour la chaîne des
  reversements : clôturer la période, faire approuver par l'autre (les quatre yeux d'ADR-0039 § 4),
  marquer payé avec la référence du virement Wave ou Orange Money. Il vient **chaque semaine** voir
  l'argent qui n'arrive pas (échéances en retard, paiements en échec, webhooks non appariés) et
  **de temps en temps** pour un geste commercial : offrir des crédits, une Vedette, une place dans
  l'annuaire, corriger un prix du catalogue ou d'un plan.
- **`viewer`** (associé, investisseur, comptable). Il ne vient que pour **Rapports** : comment va
  l'affaire ce mois-ci, et depuis un an. C'est sa page principale avec l'accueil.
- **`support`**. Rien à faire ici, sauf lire les rapports. Il ne doit tomber sur aucune page d'argent.

**La mesure de succès de la famille** : un super-admin sait **en une lecture** (1) combien d'argent
n'est pas arrivé, chez qui, et que faire ; (2) quel reversement attend **son** geste dans la chaîne
clôturer → approuver → payer, pour quelle agence et quel montant ; (3) ce que coûte et rapporte la
mise en avant. Un `viewer` lit le revenu **réel** de la plateforme du mois. Aucun geste d'argent ne
part sans que l'écran dise ce qu'il va faire, à qui, et pour combien ; aucun niveau ne voit un
bouton qu'il ne peut pas utiliser ni un refus déguisé.

**Limites de l'environnement relevées**

- **Machine très chargée** (`load average` de 29 à 48 sur 8 cœurs pendant les captures) : avec 4 s
  d'attente, toutes les pages étaient encore en squelette ; les captures retenues ont été prises
  avec 15 à 20 s d'attente. **Aucune lenteur n'est comptée comme un défaut.**
- **Aucun reversement en base** (`platform_payouts` : 0 ligne). La table des reversements et le
  panneau de détail sont décrits **à la lecture du code** (`PayoutTable.tsx`, `PayoutDetailPanel.tsx`).
  Aucune période n'a été clôturée pour en produire : un reversement ne se supprime pas, il ne
  s'annule qu'avec motif, et l'action est journalisée.
- **Aucun webhook en base** (journal vide), **aucune place d'annuaire** (`agency_spotlights` : 0).
  Ces écrans sont relevés dans leur état vide, et leur table au code.
- **Aucun geste d'écriture** n'a été tenté. Deux contrôles de la famille **écrivent au clic sans
  dialogue** (« Supprimer » d'un plan, case « Active » du catalogue) : ils n'ont pas été touchés, et
  le constat se fonde sur le code.
- **Données de démo** (signalées une fois, jamais comptées) : agences créées entre 2017 et 2023, d'où
  « Total : 0 » en Croissance › Agences sur 12 mois et des cohortes vides ; biens nommés « Property
  Test Filter – … » ; 137 Vedettes offertes toutes « En pause ».
- **Une page hors inventaire** : `/super-admin/web-vitals` (« Vitesse du site », TCK-3025) est
  apparue sous « Vue d'ensemble », à côté de Rapports, après l'inventaire des 49 pages de la famille
  08. Elle n'est pas auditée ici (à ranger par la session).
- **Outils de `next dev`** (le rond « N ») et bouton flottant « Messagerie » (décision 10a de la
  famille 08, déjà retenue) : non comptés.

## Pages

1. [Paiements : `/super-admin/payments`](#1-paiements--super-adminpayments)
2. [Reversements : `/super-admin/payouts`](#2-reversements--super-adminpayouts)
3. [Abonnements : `/super-admin/plans`](#3-abonnements--super-adminplans)
4. [Crédits : `/super-admin/credits` et `/credits/[agencyId]`](#4-crédits--super-admincredits-et-creditsagencyid)
5. [Mise en avant : `/super-admin/boosts` et ses trois onglets](#5-mise-en-avant--super-adminboosts-et-ses-trois-onglets)
6. [Rapports : `/super-admin/reports`](#6-rapports--super-adminreports)

Puis : [Navigation de la famille](#navigation-de-la-famille--bureau-et-téléphone),
[Transversal](#transversal), [Synthèse](#synthèse) et
[Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. Paiements — `/super-admin/payments`

Code : `app/(super-admin)/super-admin/payments/page.tsx` (17 lignes), `components/admin/super/payments.tsx`
(416 : `PaymentSummarySection`, `PaymentListSection`, `WebhookJournalSection`), `ConfirmActionDialog` ;
API `PaymentSupervisionController` (`admin.php:270-271`), `WebhookLogController` (`:265-267`),
`app/Services/Admin/PaymentSupervisionService.php`. Décisions : TCK-602,
[ADR-0051](../../adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md) (journal des webhooks,
rejeu sous second facteur), TCK-2034 (restitution échue).

**Rôle business.** « Quel argent n'arrive pas ? ». Une échéance de loyer en retard, c'est un bailleur
qui n'est pas payé et un reversement plus maigre ; un paiement Wave en échec, c'est un locataire qui
croit avoir payé ; un webhook non apparié, c'est de l'argent encaissé chez le fournisseur que
Takussan ne sait rattacher à rien. C'est la seule page de la console qui voit ces trois signaux
ensemble.

**Fonctions existantes : à garder**

- H1 « Paiements », sous-titre « L'argent qui n'arrive pas : paiements en échec ou en retard, et
  webhooks des fournisseurs. »
- *Par fournisseur* : table Fournisseur (Wave, Orange Money, « Carte (Lemon Squeezy) ») × En échec ·
  En retard · Webhooks non appariés ; bascule **7 derniers jours** (défaut) / **30 derniers jours**
  (`payments.tsx:98`).
- *Paiements à suivre* : filtres en boutons bascule **Motif** (En échec — défaut, En retard,
  Restitution échue, Tous) et **Fournisseur** (Tous, Wave, Orange Money, Carte) ; table Motif
  (pastille rouge « En échec », ambre sinon) · Type (« Échéance de loyer », « Paiement de
  réservation ») · Référence (chasse fixe, « LPY-RQDGN4 ») · Statut · Fournisseur · Montant
  (« 1 570 000 F CFA ») · Date (l'échéance pour un retard, l'horodatage sinon) ; 20 par page,
  pagination ; état vide « Rien à suivre ».
- *Journal des webhooks* : rétention dite (« Conservé 90 jours pour les paiements, 30 jours pour la
  messagerie. Les numéros et adresses y sont masqués. ») ; filtres Canal (Paiement — défaut, SMS,
  WhatsApp, Tous) et « Non appariés seulement » ; table Reçu · Source (« Paiement · Wave ») · Statut
  (Reçu, Traité, Rejeté, En échec, **Non apparié** quand traité sans correspondance) · HTTP · Erreur
  · Identifiant fournisseur ; **« Rejouer »** sur les lignes rejouables → dialogue « Rejouer ce
  webhook » avec phrase à retaper **REJOUER**, sous second facteur récent
  (`avecGardeDoubleFacteur`, `ProtectedActions` TCK-602) ; résultat « Webhook rejoué : Traité. » ou
  erreur avec « Fermer » ; invalidation de toute la console.
- États : squelettes par section, erreur « Impossible de charger les paiements. » + « Réessayer ».

**Ce que voit chaque niveau**

- `super_admin` : tout.
- `viewer`, `support` : pas d'entrée de colonne. Par URL : la page se rend avec ses filtres, puis
  « Impossible de charger les paiements. Réessayer » dans les trois sections : un **refus lu comme
  une panne** (`payments-viewer-bureau.png`).

**Ce qui marche**

- **La question est la bonne**, et les trois lectures se tiennent sur une page.
- **Le rejeu est bien gardé** : phrase à retaper, second facteur, et la phrase de confirmation dit
  « Un paiement déjà réglé ne l'est pas deux fois ».
- La rétention et le masquage sont dits à l'écran.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | ouverture | **La page s'ouvre sur « Rien à suivre » alors que 9 échéances sont en retard.** Les deux défauts se combinent : résumé sur **7 jours** (`payments.tsx:98`, tout à 0), liste filtrée sur **« En échec »** (`:149`). L'état vide dit alors « Aucun paiement en échec **ni en retard** sur les 30 derniers jours » (`superAdmin.payments.list.empty_description`) : c'est faux. Il suffit de cliquer « En retard » et « 30 derniers jours » pour voir 9 échéances de loyer, **12 640 000 F CFA**, en retard depuis le 5 novembre (`payments-super-bureau.png` contre `pleine/payments-super-bureau.png`). La page la plus utile de la famille rassure à tort. |
| P1 | liste | **Aucune ligne ne dit chez qui, ni ne mène nulle part.** L'API rend `agency_id` (relevé : « agency_id: 4 » sur LPY-RQDGN4), la page ne l'affiche pas : ni agence, ni bail, ni locataire, ni bailleur (`payments.tsx:159-181`). La référence n'est pas un lien. Le super-admin sait qu'1 570 000 F CFA manquent, pas à qui téléphoner. |
| P2 | résumé | **Le résumé par fournisseur ne compte pas les paiements sans fournisseur.** Sur 30 jours : 5 Wave + 3 Orange Money = 8 en retard, la liste en montre **9**, dont « LPY-QVISQG · Fournisseur inconnu · 630 000 F CFA ». Une ligne « Sans fournisseur » manque, et le total aussi. |
| P2 | liste | **Statut brut en anglais** : la colonne Statut affiche « late » (`payments.tsx:167`, `row.status` non traduit), à côté de la pastille « En retard » qui dit la même chose. |
| P2 | liste | **Le retard ne se lit pas** : la Date est l'échéance (« 5 nov. 2026 ») ; ni « en retard de 28 j », ni tri par ancienneté ou par montant. Les montants n'ont pas de total. |
| P2 | filtres | **Deux « Tous » côte à côte** : les groupes Motif et Fournisseur n'ont pas de libellé visible (seulement `aria-label`, `payments.tsx:71`), et leurs boutons « Tous » se suivent (`pleine/payments-super-bureau.png`). On ne sait pas quel « Tous » est actif. |
| P2 | journal | **Le journal mêle l'argent et la messagerie** : SMS et WhatsApp (accusés de remise) sont dans la page « Paiements » (`payments.tsx:337-342`). Leur place est l'exploitation (Santé, famille 13). Colonnes techniques sans aide : « HTTP », « Erreur » (code brut), « Identifiant fournisseur ». |
| P2 | montants | **Chiffres sans chasse fixe** : `DataTable` aligne à droite (`console/DataTable.tsx:193`) sans `tabular-nums`, et ni la colonne Montant (`payments.tsx:170-174`) ni les compteurs du résumé n'en posent ; les montants de la liste ne s'alignent pas au chiffre. |
| P2 | `viewer`, `support` | Refus lu comme une panne : « Impossible de charger les paiements. Réessayer » (voir § Transversal). |
| P3 | page | `<title>` générique « Takussan — Immobilier au Sénégal » (comme les neuf autres pages de la famille) ; « webhook », « non apparié » sans explication pour un associé. |

**Proposition — bureau**

```
┌─ Paiements ───────────────────────────────── 30 derniers jours ▾ · à jour à 14:02 ─┐
│ À SUIVRE  9 · 12 640 000 F     EN ÉCHEC 3 · 412 500 F     NON APPARIÉS 0     RESTITUTIONS 1 │  4 chiffres cliquables = filtres
├──────────────────────────────────────────────────────────────────────────────────┤
│ [En retard 9] [En échec 3] [Restitutions 1] [Tout]     Fournisseur : Tous ▾      │
│ Agence            Bail / locataire          Échéance  Retard   Fournisseur  Montant │
│ Keur Immo Mbour   Villa Saly · Awa Ndiaye   5 nov.    28 j     Orange Money 1 570 000 F › │
│ Dakar Immo        Appt Mermoz · M. Diop     5 nov.    28 j     Wave           630 000 F › │
│ …                                                  Total des 9 lignes : 12 640 000 F │
└──────────────────────────────────────────────────────────────────────────────────┘
 Onglet « Webhooks » : le journal des paiements seulement (non appariés d'abord), Rejouer
```

- **La période par défaut est 30 jours, le filtre par défaut est « tout ce qui est à suivre »**, trié
  par retard décroissant ; l'état vide ne dit que ce qui a été cherché.
- **Quatre chiffres en tête** qui servent de filtres (ils remplacent la table « Par fournisseur » ;
  le fournisseur devient un filtre et une colonne), avec une ligne « sans fournisseur » comptée.
- **Chaque ligne nomme l'agence et le bail**, et mène à la fiche de l'agence dans la console
  (famille 09) avec le bail en tête ; le statut brut disparaît, la colonne **Retard** apparaît.
- **Le journal des webhooks devient un onglet** de la page (« Paiements à suivre · Webhooks »),
  limité au canal paiement ; SMS et WhatsApp rejoignent Santé (décision 1).

**Téléphone aujourd'hui** : peu lisible. La table « Par fournisseur » coupe sa quatrième colonne
(« WEBHOOKS… »), les deux rangées de filtres prennent 300 px, la liste commence sous le pli et
tronque Montant et Date (`payments-super-tel.png`).

**Proposition — téléphone** *(lisible ; pas un geste urgent)* : les quatre chiffres en grille 2 × 2,
puis la liste en lignes de 64 px (agence, montant à droite, « en retard de 28 j » dessous) ; le rejeu
n'est pas proposé au téléphone.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Une file « à suivre » nommée, webhooks en onglet** *(recommandée)* | 4 chiffres-filtres, table Agence · Bail · Échéance · Retard · Fournisseur · Montant, total ; onglet Webhooks | Répond à « chez qui, combien, depuis quand » ; un seul défaut honnête | Ticket API : agence et bail nommés dans la réponse (`agency_id` seul aujourd'hui) |
| **B — Regroupée par agence** | Une ligne par agence (« Dakar Immo · 4 échéances · 3 120 000 F · plus vieux 28 j »), dépliable | Lit l'argent comme le super-admin appelle : par agence | Perd le tri global par montant ; une agence à une ligne prend la même place |
| **C — Page actuelle corrigée** | Même trois sections, défauts 30 j et « Tout », colonne Agence, libellés | Le moins de travail | Garde la table par fournisseur qui ne dit rien la plupart du temps |

**Recommandation : A**, B en variante d'affichage (« Grouper par agence ») si la maquette le permet.

---

## 2. Reversements — `/super-admin/payouts`

Code : `payouts/page.tsx` (17), `components/billing/AdminPayoutsClient.tsx` (119), `PayoutCloseDialog.tsx`
(109), `PayoutTable.tsx` (186, partagé avec la console d'agence), `PayoutDetailPanel.tsx` (226),
`AgencyCombobox` ; API `PlatformPayoutController` (`admin.php:305-310`), gestes sous second facteur
(`ProtectedActions.php:269-272`). Décisions :
[ADR-0039](../../adr/0039-les-sorties-d-argent.md) (brut calculé, quatre yeux, décaissement manuel
tracé), TCK-223, TCK-594 (séparation des gestes), TCK-1751 (pagination), TCK-2078 (statuts),
TCK-2320 (remboursé depuis le versement).

**Rôle business.** C'est **la sortie d'argent** de la plateforme vers les agences : une erreur ici
paie la mauvaise agence, paie deux fois, ou ne paie pas, et chacune coûte la confiance d'un client
qui confie ses loyers à Takussan. ADR-0039 exige trois gestes qu'une même personne ne tient jamais
deux fois de suite : **clôturer** (le serveur calcule le brut), **approuver** (un autre), **marquer
payé** (encore un autre, avec la référence du virement).

**Fonctions existantes : à garder**

- H1 « Reversements plateforme », sous-titre « Clôture des périodes, approbation et marquage des
  virements vers les agences. »
- *Clôturer une période* (carte en tête) : **fin de période** (date, défaut aujourd'hui), **agence**
  par son nom (`AgencyCombobox`, « Agence (vide = toutes) »), bouton « Clôturer » ; sous second
  facteur ; résultat en toast (« Aucun paiement éligible » / « 3 payouts créés ») ; **agences
  écartées** listées avec leur motif (« agence suspendue ou non active », « période déjà
  clôturée », « devises mélangées », TCK-594).
- *Filtres* : agence par son nom (TCK-363), statut (Tous, En attente, Approuvé, Payé, Annulé :
  `processing` et `failed` retirés, TCK-2078), compteur « 0 reversement — tri par fin de période
  décroissante. » ; 30 par page.
- *Table* (au code) : Période (bouton, clavier, TCK-661) · Agence · Brut · Commission (« -… ») · Net
  (gras) · Statut (pastille ; « Remboursé depuis » en plus, TCK-2320) · Versé le ; chiffres en
  `tabular-nums`, montants dans la devise du reversement (`fmt.montant`, TCK-738).
- *Détail* (au code, sous la table) : « Reversement #12 », statut ; Agence, Période, Devise, Brut,
  Commission, Net, Approuvé le, Référence du virement ; lignes remboursées depuis le versement
  (« Aucun montant n'est retenu automatiquement. ») ; **ventilation** Réservations / Baux (« 4
  paiements · 1 250 000 F CFA brut · -37 500 F CFA com. ») ; gestes selon le statut : **Approuver**
  (désactivé et expliqué si on a clôturé soi-même), **date + référence du virement + Marquer payé**
  (désactivé et expliqué si on a approuvé soi-même), **motif + Annuler** (3 caractères au moins,
  borne de l'API) ; tous sous second facteur.
- État vide « Aucun reversement enregistré pour le moment. ».

**Ce que voit chaque niveau**

- `super_admin` : tout.
- `viewer`, `support` : pas d'entrée de colonne, mais la tuile « Volume d'affaires » de l'accueil
  y mène (famille 08, § 2). Par URL : **la carte « Clôturer une période » avec un bouton actif**,
  les filtres, puis « 0 reversement » et **« Aucun reversement enregistré pour le moment. »**
  (`payouts-viewer-bureau.png`, `payouts-support-bureau.png`).

**Ce qui marche**

- **La séparation des gestes est dite à l'écran**, pas seulement refusée par le serveur : « Vous avez
  clôturé cette période : une autre personne doit approuver le reversement. »
- **Les agences écartées d'une clôture sont nommées avec leur motif** : « 0 créé » ne se lit plus
  « rien à payer ».
- La référence du virement est obligatoire avant « Marquer payé ».

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **Le refus se déguise en état vide, sous un bouton qui paraît actif.** `AdminPayoutsClient` n'a aucune branche d'erreur (`:47-112`) : un 403 rend « 0 reversement » et « Aucun reversement enregistré pour le moment. », sous un « Clôturer » plein (`payouts-viewer-bureau.png`). Un associé en lecture conclut qu'aucun reversement n'a jamais été fait. Plus grave que le refus rouge d'`/alerts` (famille 08, P2) : la page est **atteinte depuis la tuile « Volume d'affaires » de l'accueil**, rien ne signale le refus, et le faux « aucun reversement » est cru. Pour un super-admin, une panne de l'API se lirait de même. |
| P1 | table, détail | **L'agence est un numéro.** Colonne « Agence » : « #3 » (`PayoutTable.tsx:147`) ; détail : « Agence #3 » (`PayoutDetailPanel.tsx:105`) ; agences écartées : « Agence #3 — agence suspendue » (`excludedRow`). On approuve et on paie un virement **sans voir à qui**. |
| P1 | clôture | **Clôturer est un clic, sans aperçu ni confirmation.** La date vaut aujourd'hui, l'agence vide vaut « toutes », le bouton est toujours actif (`PayoutCloseDialog.tsx:30, 84-92`). Rien ne dit avant le geste combien d'agences, quels montants, quels paiements seront pris. Le second facteur prouve l'identité, il ne montre pas le contenu. Une clôture ne s'efface pas, elle s'annule reversement par reversement, avec motif. |
| P2 | chaîne | **La chaîne des quatre yeux ne se voit pas.** Pas de file « à approuver » ni « à payer » (filtre par défaut : tous statuts), pas de compte dans la colonne (la maquette de l'accueil en attend un : « Octobre clos · 5 agences · 18 740 000 F · Approuver »), ni **qui** a clôturé ou approuvé (le détail n'affiche que « Approuvé le »). Le super-admin qui doit approuver doit savoir qu'un autre a clôturé, et le chercher. |
| P2 | détail | **Le détail s'ouvre sous la pagination, hors de l'écran, et ne se ferme pas.** Il est rendu après la table et la pagination (`AdminPayoutsClient.tsx:114-116`) : avec 30 lignes, il apparaît ~1 200 px plus bas, sans défilement ni focus. Aucun bouton « Fermer » (`onClose` n'est appelé qu'après une annulation, `PayoutDetailPanel.tsx:88`). Relevé au code (aucune donnée). |
| P2 | détail | **Les paiements qui composent le reversement ne sont pas listés** : la ventilation donne des comptes (« 4 paiements ») sans les références ni les baux. Pour approuver, on ne peut pas vérifier ce qu'on approuve. |
| P2 | formulaires | **Champs sans libellé visible** : « Raison de l'annulation » n'est qu'un texte indicatif, sans `aria-label` (`PayoutDetailPanel.tsx:173-178`) ; la référence du virement et la date n'ont qu'un `aria-label`. La date de clôture se lit « 3 décembre 2026 » sans dire « fin de période ». |
| P2 | libellés | **Anglais et jargon** : titre de section « **Breakdown** » (`billing.platformPayouts.detail.breakdown`), toast « 3 **payouts** créés » (`close.toastCreated`), « com. ». « Reversements plateforme » contre « Reversements » dans la colonne. |
| P3 | téléphone | La carte de clôture et les filtres s'empilent ; lisible (`payouts-super-tel.png`). Aucun geste de reversement n'est à concevoir au téléphone. |

**Proposition — bureau**

```
┌─ Reversements ───────────────────────────────────────────── [Clôturer une période…] ┐
│ [À approuver 5 · 18 740 000 F] [À payer 0] [Payés] [Annulés] [Tous]                  │  onglets = étapes
├──────────────────────────────────────────────────────────────┬──────────────────────┤
│ Agence            Période        Brut        Commission  Net  │ DAKAR IMMO · OCTOBRE │  panneau à droite
│▸Dakar Immo        1–31 oct.   6 618 557 F   198 557 F  6 420 000 F│ Clôturé par Mariama │
│ Thiès Properties  1–31 oct.   4 120 000 F   123 600 F  3 996 400 F│ Diallo · 1er nov.   │
│ …                                                             │ 12 loyers · 2 séjours│
│                                     Total : 18 740 000 F net  │ LPY-… LPY-… (liste)  │
│                                                               │ [Approuver]          │
│                                                               │ Pape Ndiaye approuvera│
└──────────────────────────────────────────────────────────────┴──────────────────────┘
```

- **Les étapes deviennent des onglets** (À approuver · À payer · Payés · Annulés), chacun avec son
  compte et son total ; l'onglet ouvert par défaut est celui qui attend un geste.
- **Clôturer devient un assistant en deux temps** : choisir la fin de période et les agences →
  **aperçu** (« 5 agences · 47 paiements · 18 740 000 F net · 1 agence écartée : Ziguinchor Logis,
  suspendue ») → « Clôturer et créer 5 reversements » sous second facteur. L'aperçu demande une
  lecture « à blanc » à l'API (ticket API).
- **Le détail passe dans un panneau latéral** (même patron que la file KYC), avec la chaîne nommée
  (« Clôturé par Mariama Diallo le 1er nov. · approbation par une autre personne »), la liste des
  paiements (référence, bail, montant) et un seul geste, celui de l'étape.
- **L'agence est toujours nommée**, avec lien vers sa fiche (famille 09).

**Proposition — téléphone** : lisible seulement ; les onglets d'étape et la liste en lignes (agence,
net, statut) ; pas de geste.

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Étapes en onglets, panneau latéral, clôture avec aperçu** *(recommandée)* | Onglets À approuver · À payer · Payés · Annulés ; table ; panneau à droite ; assistant de clôture en 2 temps | La chaîne d'ADR-0039 se lit ; le geste attendu est devant ; on voit ce qu'on clôture | Ticket API : aperçu de clôture, auteur de la clôture rendu nommé, agence nommée |
| **B — Par période** | Une carte par période (« Octobre 2026 · clôturée · 5 agences · 18 740 000 F · 3 approuvés, 2 en attente »), dépliée en table | Colle au rythme mensuel ; l'état d'un mois se lit d'un coup | Une période étalée entre étapes mélange les gestes ; moins bon pour « tout ce qui attend mon geste » |
| **C — Table actuelle corrigée** | Agence nommée, filtre par défaut « En attente », détail en dialogue, confirmation de clôture avec compte | Petit | La chaîne reste implicite ; la clôture reste sans aperçu du contenu |

**Recommandation : A** (décision 4).

---

## 3. Abonnements — `/super-admin/plans`

Code : `plans/page.tsx` (17), `components/billing/AdminPlansClient.tsx` (131) ; API `PlanController`
(`admin.php:244-247`, suppression refusée en 409 `plan.in_use` si le plan a des abonnements,
`PlanController.php:65`). Décisions : TCK-222, ADR-0135 (champs texte à profil de clavier).

**Rôle business.** Le prix de l'abonnement et la **commission plateforme** (le taux prélevé sur les
flux) sont les deux leviers de revenu de Takussan. Changer « 3 » en « 30 » dans la commission du plan
« Pro » change ce que **toutes les agences de ce plan** paient sur chaque loyer encaissé. Les
**quotas** (annonces actives, agents, agences) sont ce qui fait passer une agence au plan supérieur.

**Fonctions existantes : à garder**

- H1 « Plans plateforme », sous-titre « Catalogue SaaS, commissions et quotas agence. »
- *Nouveau plan* : code, libellé, prix mensuel (XOF), commission (%), « Créer » (désactivé tant
  qu'un champ manque ou qu'un nombre est illisible) ; toasts de succès et d'échec avec le message
  de l'API.
- *Une carte par plan* : les quatre mêmes champs éditables, « Enregistrer », « Supprimer » ; saisie
  des montants en texte lu à l'envoi (ADR-0135 : « 12, » ne s'efface pas).
- La suppression d'un plan en usage est refusée par l'API (409 `plan.in_use`), et le toast le dit.

**Ce que voit chaque niveau**

- `super_admin` : tout.
- `viewer`, `support` : par URL (la tuile « MRR en essai » de l'accueil y mène, famille 08) :
  squelette, puis **le seul formulaire « Nouveau plan » et « Créer »**, sans aucun plan et sans
  message (`plans-viewer-bureau.png`). La page n'a pas de branche d'erreur (`AdminPlansClient.tsx:60-80`).

**Ce qui marche**

- Une modification se fait sur place, sans détour.
- L'API protège un plan utilisé contre la suppression.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | gestes | **Les leviers de revenu se changent sans confirmation ni second facteur.** « Supprimer » part au clic (`AdminPlansClient.tsx:123`). « Enregistrer » change prix et commission d'un plan en usage sans dire combien d'agences sont touchées ni demander confirmation. Aucun de ces gestes n'est dans `ProtectedActions`, alors que **tous les autres gestes d'écriture de cette famille y sont** (reversements, rejeu des webhooks, crédits, mise en avant, places d'annuaire, `ProtectedActions.php:269-272, 327-340`) ; et **changer le prix d'une Vedette en crédits exige le second facteur** (`AdminBoostCatalogue.tsx:39`). |
| P1 | lecture | **Des champs sans libellés ni en-têtes.** Deux cartes « free · Free · 0 · 0 » et « pro · Pro · 50000 · 3 » : rien ne dit que « 3 » est une commission en %, ni que « 50000 » est un prix mensuel ; les libellés ne sont que des textes indicatifs ou des `aria-label` (`:69-72, :115-118`). Le prix n'est pas formaté (« 50000 », pas « 50 000 F »). |
| P1 | contenu | **La page tait la moitié du plan.** L'API rend `description`, `trial_days` (14 pour « Free »), `limits` (« Free » : 5 annonces, 2 agents, 1 agence ; « Pro » : 100, 15, 3), `is_active`, `sort_order` : rien n'est affiché ni modifiable, alors que le sous-titre promet les « quotas agence ». Pire, **la création écrit des quotas en dur** (10 annonces, 3 agents, 1 agence, `:48`) que l'opérateur ne voit pas. |
| P1 | `viewer`, `support` | **Le refus rend une page vide avec un formulaire de création** (voir plus haut) : on croit qu'il n'existe aucun plan. Plus grave que le refus rouge d'`/alerts` (famille 08, P2) : rien ne signale un refus, la page est **atteinte depuis une tuile de l'accueil** (« MRR en essai »), et l'information fausse (« aucun plan ») est crue. |
| P2 | contenu | **Aucun abonné.** Ni le nombre d'agences par plan, ni le revenu mensuel qu'il porte, ni la liste des abonnements (essais qui finissent, impayés). L'entrée s'appelle « Abonnements » dans la coque retenue ; la page ne montre que le catalogue. Il n'existe pas de route d'administration des abonnements (ticket API, décision 2). |
| P2 | gestes | **Le code d'un plan reste modifiable après création** (`:115`) : c'est une clé (« pro ») que l'API et les rapports utilisent. |
| P3 | libellés | « Catalogue SaaS », « Free », « prix XOF » (contre « F » ailleurs), « code », « libellé » en minuscules comme textes indicatifs. |

**Téléphone** : **pas lisible**. Les quatre champs de chaque plan s'empilent sans libellé :
« free · Free · 0 · 0 », puis « Enregistrer » et « Supprimer » pleine largeur (`plans-super-tel.png`).

**Proposition — bureau**

```
┌─ Abonnements ─────────────────────────── [Abonnements des agences] [Plans] ─┐
│ PLANS                                                       [Nouveau plan] │
│ Plan        Prix / mois   Commission  Essai   Quotas (annonces·agents·agences)  Agences  Revenu/mois │
│ Gratuit           0 F       0 %       14 j    5 · 2 · 1                         2        0 F       › │
│ Pro          50 000 F       3 %        —      100 · 15 · 3                      2   100 000 F       › │
└──────────────────────────────────────────────────────────────────────────────┘
 › ouvre le panneau du plan : champs libellés, « Ce changement touche 2 agences » ,
   confirmation + second facteur ; Supprimer seulement si 0 agence.
```

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Deux onglets, plans en table, panneau d'édition** *(recommandée)* | Onglet « Abonnements des agences » (agence, plan, depuis, prochaine échéance, état : essai, actif, impayé) et onglet « Plans » (table lisible, panneau avec quotas, essai, actif, impact, confirmation) | La page porte son nom ; l'impact d'un changement se voit avant ; quotas visibles | Ticket API : liste des abonnements, compte d'agences par plan, second facteur sur `PlanController` |
| **B — Plans en cartes comparatives** | Une carte par plan, comme une grille tarifaire, avec quotas et agences abonnées ; édition en dialogue | Lisible par un associé ; montre ce que voit le client | Peu dense ; ne montre pas les abonnements |
| **C — Table actuelle corrigée** | En-têtes de colonnes, prix formaté, quotas en colonnes éditables, confirmations | Petit | Pas d'abonnés, pas d'impact, l'édition en ligne reste risquée |

**Recommandation : A** (décisions 2 et 8). En attendant l'API, l'onglet « Abonnements des agences »
peut être montré en maquette avec l'état « bientôt » et les correctifs de C livrés seuls.

---

## 4. Crédits — `/super-admin/credits` et `/credits/[agencyId]`

Code : `credits/page.tsx` (17), `credits/[agencyId]/page.tsx` (22), `components/boost/admin/AdminCreditWallets.tsx`
(76), `AdminCreditWalletDetail.tsx` (137), `components/boost/admin/api.ts` ; API `AdminCreditWalletController`
(`admin-credits.php:20-22`). Décisions : TCK-633 lot F,
[ADR-0061](../../adr/0061-credits-d-espace-et-boost-des-annonces.md) § 1-2 (les crédits ne sont pas
des montants ; l'achat de packs viendra en phase 2).

**Rôle business.** Les crédits paient la mise en avant. Aujourd'hui ils sont **offerts** (offre de
bienvenue, programme de lancement, gestes commerciaux) : la page sert à voir qui en a, à en offrir
après un incident, à corriger une erreur. Demain, quand les packs s'achèteront, chaque crédit aura
un prix et la page deviendra un grand livre.

**Fonctions existantes : à garder**

- *Liste* : H1 « Crédits des espaces », sous-titre « Soldes, lots et ajustements motivés et
  journalisés. » ; recherche « Rechercher un espace » (libellé visible, envoi par bouton) ; table
  Espace · Solde · Prochaine expiration · « Ouvrir » ; 25 par page ; vide « Aucun espace n'a encore
  de crédits. », erreur avec « Réessayer ».
- *Portefeuille* : nom de l'espace (« Dakar Immo »), « Solde : 50 crédits », « Tous les
  portefeuilles » ; **Ajuster le solde** (« Un montant positif crédite l'espace… un montant négatif
  le débite. Le motif est journalisé. »), montant entier non nul, motif d'au moins 5 caractères,
  sous second facteur, retour « Ajustement enregistré. » ; **Lots** : Origine (« Crédits offerts par
  Takussan », « Offre de bienvenue ») · Restant / initial (« 50 / 60 ») · Expiration · Motif ;
  **Journal** : Date · Opération (« Mise en avant ») · Crédits (« -10 ») · Motif, paginé.
- Le détail distingue refus, introuvable et panne (`DataState` avec `erreurBrute`,
  `AdminCreditWalletDetail.tsx:71-78`) : la seule page de la famille à le faire.

**Ce que voit chaque niveau** : `super_admin` tout ; `viewer` et `support`, par URL, « Impossible
de charger les portefeuilles. Réessayer » sur la liste (refus lu comme une panne,
`credits-viewer-bureau.png`) ; sur le détail, un refus distinct, sans formulaire : « Votre profil actif
ne permet pas d'ouvrir ce contenu. » (`credits_1-viewer-bureau.png`), dans le vocabulaire de `/app`
(« profil actif ») et sans nommer le niveau.

**Ce qui marche** : la page est la plus soignée de la famille : libellés visibles, exemples utiles
(« Ex. : crédits offerts après un double prélèvement »), motif obligatoire, journal.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | lots | **Expiré et consommé se confondent** : « 0 / 60 · 28 nov. 2026 » ne dit pas si les 60 crédits ont été dépensés ou ont expiré (`pleine/credits_1-super-bureau.png`). Huit lots dont un seul vivant occupent la table ; rien ne sépare les lots actifs de l'historique. |
| P2 | ajustement | **Pas de récapitulatif avant l'écriture** : ni « solde après : 70 crédits », ni rappel de l'espace dans le bouton ; un « -20 » mal tapé en « -200 » part (le serveur refuse-t-il un solde négatif ? l'écran ne le dit pas). |
| P2 | liste | **Rien ne dit l'ensemble** : ni crédits en circulation, ni crédits qui expirent ce mois (tous les soldes expirent le 29 décembre), ni tri par solde ou par expiration ; la liste ne sert qu'à chercher un nom. |
| P2 | vocabulaire | **« Espace » ici, « Agence » ailleurs** pour la même chose (« Studio de Aminata » est une agence individuelle) ; la mise en avant emploie les deux mots dans la même table (`superAdmin.boosts.colAgency` = « Espace »). |
| P3 | détail | L'en-tête répète le titre et le sous-titre de la liste ; le nom de l'agence n'est qu'un `h2`, sans lien vers sa fiche (famille 09). Les crédits n'ont pas d'équivalent en F CFA (normal tant que la phase 2 n'existe pas, ADR-0061). |

**Téléphone** : lisible pour la liste et le formulaire (libellés visibles) ; la table des lots est
tronquée à droite (« Mot… », `credits_1-super-tel.png`).

**Proposition — bureau** : liste avec trois chiffres en tête (« 120 crédits en circulation ·
120 expirent le 29 déc. · 4 agences »), table triable ; portefeuille en deux colonnes : à gauche lots
**actifs** puis « Historique des lots » replié et le journal ; à droite le panneau « Ajuster » avec
« Solde après : 70 crédits » et le rappel « Dakar Immo », puis second facteur.

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Liste chiffrée + portefeuille à deux colonnes** *(recommandée)* | Chiffres en tête, table triable ; lots actifs / historique, journal, panneau d'ajustement avec solde après | Petit écart avec l'existant ; corrige les trois P2 | Une page de plus à tenir tant que les crédits sont gratuits |
| **B — Le portefeuille dans la fiche d'agence** | Onglet « Crédits » de la fiche agence (famille 09) ; la page Crédits n'est plus qu'une liste | Un seul endroit pour une agence | Déplace un écran d'argent dans la famille Comptes, que le `viewer` lit (le geste doit y être masqué) |

**Recommandation : A** (décision 3).

---

## 5. Mise en avant — `/super-admin/boosts` et ses trois onglets

Code : `boosts/page.tsx`, `boosts/catalogue/page.tsx`, `boosts/stats/page.tsx`, `boosts/agences/page.tsx`
(18 lignes chacune, même `PageHeader` et même `BoostsNav`), `components/boost/admin/AdminBoosts.tsx` (195),
`AdminBoostCatalogue.tsx` (162), `AdminBoostStats.tsx` (131), `AdminAgencySpotlights.tsx` (331),
`BoostsNav.tsx` (42) ; API `admin-credits.php:16-33`. Décisions : TCK-633 lot F, ADR-0061 § 4, 5, 10,
TCK-2520 et [ADR-0092](../../adr/0092-une-agence-mise-en-avant-par-ville-gardee-par-la-base.md) (une
agence par ville et par instant, gardé par la base), TCK-2525.

**Rôle business.** La mise en avant est le seul produit que Takussan vend **en plus** de
l'abonnement : Remontée, Vedette, Badge, et la place en tête de l'annuaire d'une ville. Le
super-admin y règle les prix, offre des gestes commerciaux, annule et rembourse, et mesure si les
emplacements sont vus et cliqués, c'est-à-dire si le produit vaut ce qu'il coûte.

**Fonctions existantes : à garder**

- *En-tête commun* : H1 « Mise en avant », sous-titre « Boosts du parc, catalogue des offres et
  mesure des emplacements. », quatre onglets en boutons à droite : **Boosts · Catalogue ·
  Statistiques · Agences mises en avant** (`aria-current`).
- *Boosts* : filtre statut (Tous, Actifs, En pause, Terminés, Annulés, Remboursés) ; table Bien ·
  Espace · Genre (« Vedette (offert) ») · Statut · Fin · Prix (crédits) · « Annuler » sur les boosts
  vivants ; 25 par page (6 pages) ; dialogue **« Annuler ce boost »** (case « Rembourser les jours
  pleins restants », motif de 5 caractères au moins, « Confirmer l'annulation », second facteur) ;
  formulaire **« Offrir une Vedette »** : numéro du bien, durée (7, 15, 30 jours, depuis les offres
  Vedette actives du catalogue), motif, second facteur.
- *Catalogue* : table Offre (« Remontée », « Vedette », « Badge — Urgent », « Badge — Baisse de
  prix ») · Durée (« instantanée », « 7 jours ») · Prix (crédits) éditable + « Enregistrer » ·
  case **Active** ; « Nouvelle offre » (genre, variante pour un badge, durée sauf Remontée, prix) ;
  tous les gestes sous second facteur.
- *Statistiques* : « Du / Au » (92 jours au plus, bornés à demain jour de l'API, P230.05),
  « Afficher » ; trois chiffres (Impressions 32 592, Clics 704, Taux de clic 2,16 %) ; table par jour
  en `tabular-nums` ; **Mise en avant des agences** (places achetées, offertes, crédits dépensés,
  rendus), affichée même sans impression (TCK-2525).
- *Agences mises en avant* : phrase d'explication (« Une seule par ville à la fois ; la liste garde
  son ordre ») ; filtre Toutes / En cours / À venir / Terminées ; table Agence · Ville · Période · État
  (« Libérée le …, 12 crédits rendus ») · Motif · Origine (« Achetée — 40 crédits par … »,
  « Offerte par … ») · « Retirer » ; formulaire **« Offrir une mise en avant »** : agence par
  recherche puis choix, ville (ou « Tout l'annuaire »), du / au (inclus), motif, récapitulatif
  « Agence choisie : … » ; dialogue « Retirer cette mise en avant ? » qui dit le remboursement au
  prorata d'une place achetée ; chevauchement refusé par l'API (422, message affiché).

**Ce que voit chaque niveau** : `super_admin` tout ; `viewer` et `support`, par URL : les filtres, puis
« Impossible de charger la mise en avant. Réessayer », **et le formulaire « Offrir une Vedette »**
au-dessous (`boosts-support-bureau.png`).

**Ce qui marche**

- **Tous les gestes de valeur sont sous second facteur**, avec motif obligatoire.
- Le dialogue de retrait d'une place achetée dit le remboursement avant le geste ; le dialogue
  « Annuler ce boost » (relevé : `dialogue/boosts-super-bureau.png`) nomme le bien, libelle la case
  de remboursement et le motif, et garde « Confirmer l'annulation » désactivé sans motif.
- Les statistiques ont une vraie mesure (impressions, clics, taux) et des chiffres en chasse fixe.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | Boosts | **Offrir une Vedette à un numéro tapé de mémoire** : « Numéro du bien · Ex. : 1042 » (`AdminBoosts.tsx:133-136`), sans recherche ni rappel du bien et de son agence avant l'envoi. Une faute de frappe offre la Vedette au bien d'une autre agence. La place d'annuaire, elle, cherche l'agence par son nom. |
| P2 | Boosts | **Le formulaire d'offre est sous six pages de table** (`pleine/boosts-super-bureau.png`, y ≈ 1 530 px) : le geste vient après 25 lignes, sans bouton en tête. |
| P2 | Boosts | **La table ne dit ni quand ni combien** : « Fin — » pour 137 boosts en pause (l'API rend `remaining_seconds`, non affiché), « Prix 0 » sans unité ; « En pause » sans raison ; le bien n'est pas un lien ; ni recherche ni filtre par agence. |
| P2 | Catalogue | **« Active » se décoche au clic, sans confirmation** (`AdminBoostCatalogue.tsx:93`) : retirer une offre de la vente pour toutes les agences tient dans un clic (le second facteur est demandé, pas une confirmation qui dit l'effet). Aucune offre ne dit combien elle s'est vendue. |
| P2 | Statistiques | **Les jours sans donnée disparaissent** : la table saute du 13 au 15 novembre puis au 18 (`boosts_stats-super-bureau.png`) ; un jour à zéro impression ne se distingue pas d'un trou de mesure. Dates en champ natif (« 04-11-2026 ») quand le reste de la console a le sélecteur maison. Pas de ventilation par offre, ni de crédits dépensés pour les boosts d'annonces (seulement pour les places d'agence). |
| P2 | Agences | **L'en-tête parle d'autre chose** : sous-titre « Boosts du parc, catalogue des offres et mesure des emplacements » sur la page des places d'annuaire (en-tête partagé). État vide « Aucune agence mise en avant **pour cette période** » sous le filtre « Toutes ». Deux formulaires imbriqués visuellement (chercher l'agence, puis offrir) ; Ville sans texte indicatif. |
| P2 | `viewer`, `support` | Refus lu comme une panne, **et le formulaire d'offre reste proposé** (`boosts-support-bureau.png`). |
| P3 | libellés | « Boosts », « Genre », « Espace » et « Agence » mêlés ; les onglets sont des boutons à droite du titre (au téléphone, deux rangées, `boosts-super-tel.png`) ; table du téléphone tronquée à droite (actions hors champ). |

**Proposition — bureau**

```
┌─ Mise en avant ───────────────── [Annonces] [Agences dans l'annuaire] [Offres et prix] [Mesure] ┐
│ Annonces mises en avant      Actives 12 · En pause 137 · 3 210 crédits dépensés ce mois  [Offrir une Vedette…] │
│ Rechercher un bien ou une agence…    Statut : Tous ▾   Genre : Tous ▾                        │
│ Bien                       Agence          Offre          Statut     Reste    Payé      │
│ Villa F4 Saly Portudal     Keur Immo Mbour Vedette 15 j   Active     6 j      35 crédits │
│ Appartement Mermoz         Dakar Immo      Vedette 30 j   En pause   30 j     offerte    │
└──────────────────────────────────────────────────────────────────────────────────────┘
 « Offrir une Vedette… » : dialogue, bien cherché par titre ou référence, carte du bien et
 de son agence, durée, motif → second facteur.
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 lisible pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Quatre onglets renommés, gestes en dialogue, chiffres en tête** *(recommandée)* | Onglets Annonces · Agences dans l'annuaire · Offres et prix · Mesure ; chiffres de chaque onglet ; « Offrir… » en bouton de tête et dialogue avec recherche ; reste en jours ; catalogue avec ventes et confirmation de désactivation | Garde la structure (déjà groupée, décision du § Architecture de la famille 08) ; chaque geste devant | Ticket API : recherche de bien pour l'offre, ventes par offre, jours à zéro |
| **B — Mise en avant par agence** | Une ligne par agence : crédits, Vedettes actives, place d'annuaire, dépenses du mois ; dépliée | Lit le produit du point de vue du client (« combien Dakar Immo dépense ») | Perd la vue d'ensemble du parc et du catalogue |
| **C — Mesure en premier** | L'onglet par défaut devient « Mesure » (impressions, clics, crédits dépensés, ventes par offre, places), les listes en second | Répond d'abord à « le produit marche-t-il ? » | Le geste quotidien (offrir, annuler) passe en second |

**Recommandation : A.**

---

## 6. Rapports — `/super-admin/reports`

Code : `reports/page.tsx` (22), `components/reporting/ReportingShell.tsx` (92), `GrowthChart.tsx` (147),
`RevenueChart.tsx` (172), `CohortHeatmap.tsx` (128), `FunnelChart.tsx` (110), `TimeSeriesChart.tsx` (433),
`ReportWindowControls.tsx` (133), `ReportExportButton.tsx` (52), `ReportError.tsx` (36) ; API
`ReportingController` (`admin.php:293-298`, geste `platform.reports.view`, tous niveaux). Décisions :
TCK-227, TCK-361 (plage libre, comparaison), TCK-388 (durées inégales), TCK-389 (refus du plafond de
60 intervalles), TCK-595 (`?tab=`), P168.05.

**Rôle business.** C'est **la page du `viewer`** (associé, investisseur, comptable) et le rapport du
mois du porteur : la plateforme grandit-elle, combien rapporte-t-elle, les agences restent-elles,
les annonces se transforment-elles en baux ? Rangée dans la famille Accueil (décision 5a), elle
prolonge « Ce mois » de l'accueil.

**Fonctions existantes : à garder**

- H1 « Reporting plateforme », sous-titre « Croissance, MRR/ARR, cohortes de rétention agences et
  funnel de conversion. Lecture seule super-admin. » ; quatre onglets (Croissance, Revenu, Cohortes,
  Funnel) avec icône, écrits dans `?tab=` (rechargement fidèle, lien de l'accueil vers Revenu) ;
  un seul graphique monté à la fois (une requête).
- *Croissance* : métrique (Agences, Utilisateurs, Annonces), période (3, 6, 12 mois) **ou plage
  libre** (début, fin, « Appliquer », « Effacer la plage »), **« Comparer à la période
  précédente »** (seconde série, avertissement de durées inégales), « Total : », « Exporter CSV »
  (téléchargé ou envoyé par e-mail s'il est volumineux), courbe mensuelle avec mois partiels
  marqués (« 2025-12 · 29 j »).
- *Revenu* : mêmes contrôles ; pastilles « MRR courant » (100 000 F CFA), « ARR courant »
  (1 200 000 F CFA), « Souscriptions actives » (4) ; courbe ; table Période · MRR · ARR ·
  Souscriptions actives (`tabular-nums`, XOF sans décimales).
- *Cohortes* : agences par mois d'inscription, 12 mois, carte de chaleur (taux arrondi visible, taux
  au dixième dans le nom accessible), export.
- *Funnel* : 30 jours, 90 jours, 3 mois ; « Conversion globale : 17,4 % » ; barres Annonces publiées
  (23), Réservations demandées (49), Réservations confirmées (10), Baux signés (4) ; export.
- Erreurs de calcul rendues (« Le rapport n'a pas pu être calculé », message de l'API, TCK-389).

**Ce que voit chaque niveau** : les trois niveaux ouvrent la page et ses quatre onglets (API 200).

**Ce qui marche**

- **La plage libre et la comparaison honnête** (durées inégales signalées) sont rares et justes.
- **L'export porte exactement la fenêtre affichée.**
- L'onglet est dans l'URL : on peut partager « l'onglet Revenu ».

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | Revenu | **« Revenu » ne compte que les abonnements.** Le rapport n'a que MRR, ARR et souscriptions (`RevenueChart.tsx:81-83`, `ReportingController::revenue`) : 100 000 F CFA par mois. Les **commissions sur les flux** (la tuile « Take rate » de l'accueil : `platform_fees_30d` = 6 501 007 F mesurés le 2026-12-03, 65 fois l'abonnement), et demain la vente de crédits, sont absentes. Un investisseur qui lit « Revenu » sous-estime le revenu de la plateforme, ou le confond avec l'abonnement. Aucun rapport ne donne non plus l'**encaissé** (« Flux encaissé » de l'accueil). |
| P2 | en-tête | **Le sous-titre ment au lecteur principal** : « Lecture seule super-admin » alors que `viewer` et `support` y ont accès (TCK-600). « Reporting », « MRR/ARR », « funnel », « cohortes de rétention » : jargon pour l'associé qui la lit. |
| P2 | Revenu, Croissance | **Périodes en clé brute** : « 2025-12 », « 2026-01 » dans la table (`RevenueChart.tsx:148`) et sur l'axe, « 2025-12 · 29 j » ; « Total: 0 » à l'anglaise (sans espace avant les deux-points) ; « MRR par mois, en XOF » quand les montants disent « F CFA ». |
| P2 | Revenu | **Les chiffres du mois sont des pastilles de 10 px** dans la barre de contrôle, renvoyées à la ligne à 1440 (`pleine/reports_tab_revenue-super-bureau.png`) ; aucune variation (« +0 % sur octobre ») alors que la comparaison existe. |
| P2 | Cohortes | **Une grille vide au lieu de l'état vide** : 12 cohortes de taille 0 rendent 12 lignes de cases grises (`pleine/reports_tab_cohorts-super-bureau.png`) ; l'état vide ne vient que s'il n'y a aucune ligne (`CohortHeatmap.tsx:22`). Une erreur de l'API rend aussi l'état vide (pas de branche d'erreur, `:17-28`) : c'est le défaut que TCK-389 avait fermé pour les autres onglets. |
| P2 | Funnel | **Les étapes ne s'emboîtent pas** : 49 réservations demandées pour 23 annonces publiées sur la période ; les barres sont relatives à la plus grande, pas à la première étape, et « Conversion globale : 17,4 % » (4 / 23) mélange des populations différentes. Le graphique a la forme d'un entonnoir sans en être un. |
| P3 | page | `<title>` générique ; « Exporter CSV » (« Exporter en tableur ») ; « notifiés par email » ; les contrôles de plage et la comparaison occupent toute une rangée pour un `viewer` qui ne veut que « ce mois ». |

**Téléphone** : lisible mais lourd : les contrôles (métrique, période, plage, comparaison, export)
occupent 700 px avant le graphique (`reports-super-tel.png`) ; le `viewer` au téléphone veut le
chiffre du mois, pas la plage libre.

**Proposition — bureau** *(dans la famille Accueil, entrée « Rapports »)*

```
┌─ Rapports ──────────────────────────────── Novembre 2026 ▾  [Comparer à octobre]  [Exporter] ┐
│ REVENU DE LA PLATEFORME   7 288 094 F  (+6 %)                                                 │
│   Commissions sur les flux 7 188 094 F · Abonnements 100 000 F · Crédits vendus 0 F           │
│ ENCAISSÉ POUR LES AGENCES 297 291 670 F (+8 %)      AGENCES 7 (2 vérifiées)   BIENS 147 (+12) │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ [Revenu] [Croissance] [Fidélité des agences] [Parcours de location]                          │
│  courbe sur 12 mois, mois en clair (« nov. 2026 »), table dessous                            │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 lisible pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Le rapport du mois, puis les onglets** *(recommandée)* | Bandeau « ce mois » : revenu ventilé (commissions, abonnements, crédits), encaissé, agences, biens, avec variation ; onglets renommés dessous ; mois en clair | Le `viewer` a sa réponse sans toucher un contrôle ; le revenu est vrai | Ticket API : commissions et crédits dans le rapport Revenu |
| **B — Un rapport en lecture continue** | Une page qui défile : Revenu, Croissance, Fidélité, Parcours, chacun avec sa phrase (« Les agences de mars restent à 100 % ») | Se lit comme un document, s'imprime | Plus de requêtes ; la plage libre par section devient lourde |
| **C — Onglets actuels corrigés** | Mêmes quatre onglets ; libellés, mois en clair, état vide des cohortes, entonnoir emboîté | Petit | Le revenu reste l'abonnement seul |

**Recommandation : A** (décision 5).

---

## Navigation de la famille — bureau et téléphone

**Aujourd'hui** : groupe « Revenus » de la colonne, dans cet ordre : Plans · Reversements · Paiements
· Crédits · Mise en avant (`SuperAdminSidebar.tsx:138-150`), aucune pastille ; « Reporting » est sous
« Vue d'ensemble » avec « Vitesse du site ». Mise en avant a ses 4 onglets en boutons ; les
reversements n'ont ni onglet ni file ; le détail d'un portefeuille n'a pas de fil d'Ariane (bouton
« Tous les portefeuilles »).

**Coque retenue (c)**, colonne de la famille **Argent** (ids de `FAMILLES_CONSOLE`) :

```
Argent
  Paiements        ⑨   (à suivre : retards + échecs + non appariés)
  Reversements     ⑤   (à approuver ou à payer pour CE super-admin)
  Abonnements          (Abonnements des agences · Plans)
  Crédits
  Mise en avant        (Annonces · Agences dans l'annuaire · Offres et prix · Mesure)
Accueil
  … Rapports           (tous les niveaux)
```

- **Pastilles** : Paiements compte ce qui est à suivre sur 30 jours ; Reversements compte ce qui
  attend un geste **que l'opérateur peut faire** (il a clôturé → les approbations ne comptent pas
  pour lui).
- La famille Argent **disparaît du rail** du `viewer` et du `support` (aucune entrée pour eux) ; la
  tuile « Volume d'affaires » et la tuile « MRR en essai » de l'accueil mènent à **Rapports** pour
  eux (déjà prévu par `CHIFFRES_MOIS`, famille 08).

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| Super-admin : quel loyer n'est pas arrivé ? | Paiements → « Rien à suivre » → cliquer « En retard » → « 30 derniers jours » → lire des références sans agence : 3 gestes, réponse incomplète | Paiements (pastille ⑨) → la liste, agence et retard en clair : 1 geste |
| Super-admin : approuver les reversements d'octobre | Reversements → filtrer « En attente » → cliquer une période → défiler jusqu'au détail sous la pagination → « Approuver » pour « Agence #3 » : 4 gestes par agence | Reversements (onglet « À approuver » par défaut) → ligne → panneau → « Approuver » : 2 gestes, agence nommée |
| Super-admin : changer la commission du plan Pro | Abonnements → deviner que « 3 » est la commission → taper → « Enregistrer » (sans confirmation) | Onglet Plans → Pro → panneau « touche 2 agences » → confirmer, second facteur |
| Super-admin : offrir une Vedette à un bien | Mise en avant → défiler sous 25 lignes → taper un numéro de bien de mémoire | « Offrir une Vedette… » en tête → chercher le bien par son titre → durée, motif |
| `viewer` : combien la plateforme a-t-elle gagné ce mois ? | Reporting → Revenu → « MRR courant 100 000 F CFA » (faux : commissions absentes) | Rapports → bandeau « Revenu de la plateforme » ventilé : 0 geste |
| `viewer` : clique « Volume d'affaires » sur l'accueil | `/payouts` : « Aucun reversement enregistré » et un bouton « Clôturer » | Mène à Rapports |

**Téléphone** : aucune page de la famille n'est un geste urgent. Toutes doivent rester **lisibles** :
chiffres de tête en grille 2 × 2, listes en lignes de 64 px au lieu de tables tronquées, aucun geste
d'argent proposé au téléphone (clôture, approbation, paiement, prix) ; Rapports en bandeau du mois
puis graphique pleine largeur.

---

## Transversal

- **Le refus prend trois visages, aucun n'est le bon.** Sur les dix pages, pour `viewer` et `support`
  atteignant une page d'argent par URL ou par une tuile de l'accueil : **une panne** (« Impossible de
  charger les paiements / les portefeuilles / la mise en avant. Réessayer » : `payments`, `credits`,
  `boosts`), **un vide** (« Aucun reversement enregistré pour le moment. », et un formulaire de
  création sans plan : `payouts`, `plans`), ou **un refus distinct** (le seul `credits/[agencyId]`,
  par `DataState` + `erreurBrute`, mais dans les mots de `/app` : « Votre profil actif ne permet pas
  d'ouvrir ce contenu. »). Et chaque fois **les gestes restent proposés** (« Clôturer »,
  « Créer », « Offrir une Vedette »). Règle de la famille 08 (« le geste avant le lien ») : la page
  lit le niveau, rend « Cette page est réservée aux super-administrateurs. Votre niveau : Lecture »
  et ne monte aucun formulaire. Correctif sans maquette : brancher `DataState` avec `erreurBrute`
  partout, et un garde de page par geste.
- **Les montants n'ont pas une règle, ils en ont trois.** « 1 570 000 F CFA » (Paiements,
  `fmt.montant`), « 100 000 F CFA » sans décimales forcées (Rapports, `maximumFractionDigits: 0`),
  « 50000 » brut (Plans, champ texte) ; `/app` affiche « F » (`montantCourt`, TCK-2685, décision du
  porteur). La chasse fixe dépend de chaque colonne : `DataTable` n'en pose pas sur `align: 'end'`.
  Proposé : une colonne « montant » de `DataTable` qui pose `tabular-nums`, aligne à droite et
  formate par `montantCourt` (« 1 570 000 F ») ; F CFA en toutes lettres seulement dans les
  confirmations de geste (décision 7).
- **Un geste d'argent dit ce qu'il fait avant de le faire.** Le second facteur est bien posé sur les
  reversements, le rejeu, les crédits et la mise en avant, mais il ne remplace pas une confirmation
  qui dit l'effet (« 5 reversements, 18 740 000 F », « retire la Vedette 30 jours de la vente pour
  toutes les agences », « touche 2 agences »). Et il manque sur les plans.
- **Les objets se nomment** : « Agence #3 », un numéro de bien tapé, une référence de paiement sans
  agence. Toute ligne d'argent nomme l'agence et mène à sa fiche (famille 09).
- **Vocabulaire** : « Reporting », « MRR/ARR », « funnel », « Breakdown », « payouts », « boosts »,
  « webhooks », « Free », « Catalogue SaaS », « late ». Proposé : Rapports, revenu mensuel récurrent
  (sigle en infobulle), parcours de location, ventilation, reversements, mise en avant,
  notifications des fournisseurs (« webhook » en infobulle), Gratuit, « en retard ». « Espace » et
  « Agence » : un seul mot (glossaire).
- **`<title>`** générique sur les dix pages (pages client sans `generateMetadata`).

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Paiements « à suivre » honnête et nommé** : défauts 30 j et « Tout », agence et bail, retard, total, sans-fournisseur compté, webhooks en onglet (paiement seul) | `/payments` | P1 | M | L'argent qui n'arrive pas, aujourd'hui caché par un faux « Rien à suivre » |
| B | **Reversements par étapes** : onglets À approuver · À payer, agence nommée, panneau latéral, chaîne des quatre yeux nommée, clôture avec aperçu (ticket API) | `/payouts` | P1 | L | La sortie d'argent ; trois P1 |
| C | **Abonnements** : plans lisibles (quotas, essai, actif), panneau d'édition avec impact, confirmation et second facteur (ticket API), onglet Abonnements des agences (ticket API) | `/plans` | P1 | M | Les deux leviers de revenu changent sans garde |
| D | **Rapports** : bandeau du mois, revenu ventilé avec commissions (ticket API), mois en clair, cohortes et entonnoir corrigés | `/reports` | P1 | M | La page du `viewer` sous-estime le revenu |
| E | **Le geste avant le lien, pour l'argent** : refus propre, aucun formulaire monté pour `viewer` et `support`, tuiles de l'accueil vers Rapports | toutes | P1 | S | Trois refus déguisés |
| F | **Mise en avant** : onglets renommés, « Offrir » en dialogue avec recherche, reste en jours, confirmation de désactivation, jours à zéro | `/boosts/*` | P2 | M | Produit vendu ; gestes bien gardés mais mal placés |
| G | **Crédits** : lots actifs et historique, solde après, chiffres de tête | `/credits/*` | P2 | S | Déjà la page la plus juste |
| H | **Montants** : colonne « montant » de `DataTable` (chasse fixe, « F »), une seule règle | toutes | P2 | S | Lisibilité des tables d'argent |

**Comptes** : 10 pages auditées (6 fiches). **P0 = 0 · P1 = 10 · P2 = 30 · P3 = 6** (lignes des
tables de constats ; le § Transversal regroupe des constats déjà comptés dans les pages et n'ajoute
rien au compte).
Détail : paiements 2 P1 · 7 P2 · 1 P3 ; reversements 3 P1 · 5 P2 · 1 P3 ; abonnements 4 P1 · 2 P2 ·
1 P3 ; crédits 0 P1 · 4 P2 · 1 P3 ; mise en avant 0 P1 · 7 P2 · 1 P3 ; rapports 1 P1 · 5 P2 · 1 P3.

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- Paiements : période par défaut **30 jours**, motif par défaut **« Tous »**, état vide qui ne dit
  que ce qui a été cherché ; traduire le statut (ou retirer la colonne) ; compter les paiements sans
  fournisseur dans le résumé (A).
- Reversements et Plans : branche d'erreur (`DataState` + `erreurBrute`) ; ne pas monter
  « Clôturer » ni « Nouveau plan » sans le niveau (E).
- Reversements : afficher le **nom** de l'agence (table, détail, écartées) ; traduire « Breakdown »
  et « payouts » ; libellé du motif d'annulation ; défiler et focaliser le détail à l'ouverture,
  bouton « Fermer » (B).
- Plans : **confirmation de suppression**, en-têtes de colonnes, prix formaté ; ne plus écrire de
  quotas en dur à la création sans les montrer (C).
- Rapports : retirer « Lecture seule super-admin » du sous-titre ; mois en clair ; « Total : » ;
  état vide des cohortes quand toutes les tailles sont nulles, et branche d'erreur (D).
- Mise en avant : sous-titre propre à « Agences mises en avant » ; état vide « Aucune agence mise
  en avant » sous « Toutes » ; afficher le reste (`remaining_seconds`) (F).
- `tabular-nums` sur les colonnes `align: 'end'` de `DataTable` qui portent des nombres (H) ;
  `generateMetadata` sur les dix pages.

## Décisions qui reviennent au porteur

1. **Le journal des webhooks.**
   a) Un onglet « Webhooks » de la page Paiements, **canal paiement seul** ; les accusés SMS et
   WhatsApp rejoignent Santé (famille 13, onglet État ou Tâches en échec).
   b) Garder le journal entier (paiement, SMS, WhatsApp) dans Paiements, en onglet.
   c) Tout le journal dans Santé ; Paiements n'en garde que le compte « non appariés ».
   **Recommandation : a.** Le non apparié est de l'argent ; un SMS non remis est de l'exploitation.

2. **« Abonnements » : ce que la page contient.**
   a) Deux onglets : **Abonnements des agences** (agence, plan, depuis, essai, prochaine échéance,
   impayé) et **Plans** ; ticket API pour la liste et le compte par plan.
   b) Les plans seuls, la page renommée « Plans » dans la colonne.
   c) Les plans dans Paramètres (famille 13), les abonnements dans la fiche d'agence (famille 09).
   **Recommandation : a.** La décision du 2026-12-03 a nommé l'entrée « Abonnements » : elle doit
   montrer qui paie, pas seulement le tarif.

3. **Crédits et mise en avant.**
   a) Deux entrées distinctes (Crédits, Mise en avant), liées entre elles (le solde d'une agence est
   un lien depuis la mise en avant).
   b) Une seule entrée « Mise en avant et crédits » à cinq onglets.
   c) Le portefeuille dans la fiche d'agence (famille 09), une liste seule dans Argent.
   **Recommandation : a.** Les crédits deviendront un grand livre payant (phase 2 d'ADR-0061) :
   ils méritent leur entrée ; cinq onglets sont trop.

4. **Les reversements.**
   a) Onglets par étape (À approuver · À payer · Payés · Annulés), panneau latéral, clôture en deux
   temps avec aperçu ; ticket API pour l'aperçu et les noms.
   b) Une carte par période, dépliée en table.
   c) La table actuelle, agence nommée, filtre par défaut « En attente », confirmation de clôture.
   **Recommandation : a.** C'est la seule qui rende visible la chaîne d'ADR-0039 et ce qu'on
   clôture avant de le clôturer. c est le correctif minimal sans API.

5. **Le revenu dans Rapports.**
   a) « Revenu de la plateforme » ventilé (commissions sur les flux, abonnements, crédits vendus),
   l'encaissé à côté ; ticket API sur `ReportingController::revenue`.
   b) Garder le MRR seul, renommer l'onglet « Abonnements ».
   c) Garder tel quel.
   **Recommandation : a.** Mesuré le 2026-12-03 (`GET /api/admin/system/metrics`) : frais
   plateforme sur 30 jours **6 501 007 F**, abonnements **100 000 F** par mois, soit 65 fois plus ;
   un rapport de revenu qui omet les commissions est faux pour l'associé qui le lit. b est le
   correctif honnête si l'API attend.

6. **Les paiements : lecture ou geste.**
   a) Lecture, mais chaque ligne nommée et liée à la fiche de l'agence ; la relance reste à l'agence.
   b) Ajouter des gestes (relancer le locataire, notifier l'agence) depuis la console.
   **Recommandation : a.** La relance d'un locataire est le métier de l'agence ; la plateforme
   surveille et appelle l'agence. b se rouvrira si le support en a besoin.

7. **Les montants dans la console.**
   a) « 1 570 000 F » comme `/app` (`montantCourt`, TCK-2685), chasse fixe partout ; « F CFA » en
   toutes lettres dans les confirmations de geste seulement.
   b) « F CFA » partout dans la console (outil interne, pas de contrainte de largeur).
   **Recommandation : a.** Une seule règle dans le produit, des colonnes plus étroites ; la
   confirmation d'un geste d'argent reste explicite.

8. **L'édition des plans.**
   a) Panneau d'édition : quotas, essai, actif, **impact** (« touche 2 agences, 100 000 F par
   mois »), confirmation, second facteur (ticket API : `PlanController` dans `ProtectedActions`) ;
   suppression seulement d'un plan sans agence.
   b) Édition en ligne actuelle, avec en-têtes et une confirmation.
   **Recommandation : a.** Une commission change le revenu de toutes les agences du plan ; le
   catalogue de la mise en avant est déjà sous second facteur pour des montants bien plus petits.

### Retenu (délégué, 2026-12-03)

Le porteur a délégué le choix (« valide tes propres recommandations après mûre réflexion, sois
ambitieux », 2026-12-03). Retenu : **1a · 2a · 3a · 4a · 5a · 6a · 7a · 8a**, maquettes des approches
recommandées. Pesé avant de retenir :

- **6a plutôt que b** : relancer un locataire est le métier de l'agence (ADR-0105, la relance part du
  téléphone de l'agence) ; la console nomme et lie chaque paiement pour que la plateforme **appelle
  l'agence**. Ajouter ici un geste vers le locataire doublerait la relance et brouillerait qui parle.
- **5a** : le revenu ventilé (commissions, abonnements, crédits) est la correction d'un chiffre faux ;
  c'est un ticket API sur `ReportingController::revenue`, pas un habillage.
- **8a** et **4a** : un geste d'argent qui touche plusieurs agences passe par aperçu, confirmation et
  second facteur, comme le catalogue de la mise en avant.
- `/super-admin/web-vitals` (TCK-3025, apparue après l'audit 08) va dans la famille 13, à côté de la
  santé (ADR-0142 § 4 la range dans Rapports : à trancher dans l'audit 13).
