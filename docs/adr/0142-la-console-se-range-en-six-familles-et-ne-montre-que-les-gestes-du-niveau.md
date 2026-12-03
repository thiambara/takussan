# ADR-0142 — La console se range en six familles et ne montre que les gestes du niveau de l'opérateur

- **Statut** : Accepté le 2026-12-03 par le porteur (« je valide tes recommandations, poursuis » sur
  l'audit de la famille 8 : maquettes coque c, accueil a, alertes a, entrée a ; décisions 1a → 12a)
- **Date** : 2026-12-03
- **Source** : [audit UX de la console, famille 8](../qa/audit-ux-2026-11/08-console-coque-et-accueil.md)
  (§ « Architecture de la console », § « Décisions qui reviennent au porteur ») ; familles 9 à 13 dans
  les fichiers `09-…` à `13-…` du même dossier
- **S'appuie sur** : [ADR-0047](0047-niveaux-d-operateur-plateforme.md) (niveaux d'opérateur, gestes
  `platform.*`), [ADR-0106](0106-la-maquette-retenue-fait-foi-au-pixel.md) et
  [ADR-0107](0107-la-densite-du-bureau-est-un-jeu-de-jetons.md) (fidélité au pixel, densité),
  [ADR-0055](0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md) (impersonation)
- **Précise** : [ADR-0114](0114-signaler-une-conversation-et-elargir-un-fil-direct.md) § 2 — les signalements de
  conversation reçoivent un écran (§ 5 ci-dessous)

## Contexte

L'audit du 2026-11-23 a relevé, sur la coque et l'accueil de `/super-admin` (49 pages, ~33 entrées
de colonne), trois défauts de structure qu'aucune retouche visuelle ne corrige :

- **La navigation n'a pas d'architecture métier.** Une colonne sombre de 33 entrées (1 342 px pour
  715 visibles), en groupes techniques (« Vue d'ensemble », « Opérations », « Plateforme »), où
  Système compte 5 pages, les référentiels 4 entrées éparses, et où un écran manque (signalements
  de conversation).
- **Les niveaux `viewer` et `support` tombent sur des refus.** La colonne filtre ses entrées par
  geste (TCK-600), mais pas l'accueil : ses files, son activité récente et 6 tuiles mènent à des
  pages fermées, affichées en erreur rouge, souvent avec le message brut de l'API. Des pages
  ouvertes par URL proposent des boutons (« Nouvelle règle », « Nouvelle agence ») qu'aucun geste
  du niveau n'autorise.
- **L'accueil ne dit pas si la plateforme va bien** (ni santé, ni alertes), et la page « Alertes »
  ne montre aucune alerte : elle règle des envois, sans journal des déclenchements.

## Décision

1. **Six familles, deux niveaux de navigation.** Au bureau : un **rail** de six familles —
   **Accueil · Comptes · Argent · Confiance · Radar · Plateforme** — et une **colonne** des pages de
   la famille active, « Aller à » (⌘K) en tête, compte et niveau au pied. Une famille dont le
   niveau n'ouvre aucune page **disparaît du rail**. Au téléphone, le rail devient une barre
   d'onglets **propre au niveau** (`super_admin` : Accueil · Modération · KYC · Santé · Menu ;
   `support` : Accueil · Recherche · Modération · Radar · Menu ; `viewer` : Accueil · Agences ·
   Santé · Menu).
2. **Le geste avant le lien.** Rien de ce que la console affiche ne mène à un refus : entrée de
   colonne, file et tuile de l'accueil, bouton d'action, lien d'une fiche. Chaque élément déclare le
   geste `platform.*` qu'il exige et ne s'affiche que si le niveau le porte ; une page ouverte par
   URL sans le geste rend un état **« Réservé »** propre (qui peut, à qui demander), jamais
   l'erreur brute de l'API. La liste des gestes reste lue sur l'API (`fetchPlatformAbilities`),
   jamais recopiée côté front.
3. **L'identité reste la charte Lin** (approche c) : rail `--muted`, colonne `--card`, contenu
   `--background`, densité du bureau ×0,9 et jetons d'ADR-0107, tables à lignes de 40 px. Le signal
   « console » tient au liseré terracotta, à la pastille « Console » et à la structure — **pas
   d'écart de charte**, pas de surface sombre. La console partage les primitives de `/app`.
4. **Fusions et regroupements** (les URL existantes redirigent vers leur nouvelle place) :
   - **Accueil** : Accueil · Alertes · Rapports (l'actuel « Reporting », et la vitesse du site) ;
   - **Santé** à trois onglets (État · Tâches en échec · Planificateur) et **Maintenance** à part ;
     `/super-admin/system` redirige vers Santé ;
   - **Paramètres** à trois onglets (Plateforme · Fonctions activables · Intégrations) ;
   - **Référentiels** à quatre onglets (Équipements et tags · Quartiers · Propositions · Valeurs
     métier), dans Confiance — `geo` et `enums` quittent la plateforme ;
   - **Modération** à trois onglets (Biens · Avis · Conversations) ;
   - **Radar** devient une famille à **quatre** entrées (Annonces · Annonceurs · Collecte · Observatoire) ;
     Cibles et Révisions de l'IA sont des onglets de Collecte ([audit 12](../qa/audit-ux-2026-11/12-console-radar.md), décision 2a).
5. **Les signalements de conversation ont un écran** : l'onglet « Conversations » de la modération,
   au `super_admin` seul, qui montre le signalement (qui, quand, motif, conversation visée,
   participants) **sans le contenu des messages** ; ADR-0114 § 2 est précisé en ce sens.
   Amendé le 2026-12-03 (TCK-3051) : le signalement a un état (« à traiter » → « traité ») et une
   issue **déclarée**, décidée par fil, sans sanction neuve — [ADR-0114 § 2](0114-signaler-une-conversation-et-elargir-un-fil-direct.md), amendement.
6. **L'accueil est « ce qui brûle, ce qui attend, comment ça va »** : un bandeau santé et alertes,
   une liste « À traiter » triée de la plus urgente à la moins urgente et filtrée par le niveau, et
   « Ce mois » à droite. Une seule page, qui s'adapte au niveau.
7. **Les alertes ont un journal.** L'API garde chaque déclenchement d'une règle (événement, objet,
   quand, destinataires prévenus, résultat de l'envoi) et son **acquittement** (« Vu par … à … ») ;
   une alerte d'état (santé, file à l'arrêt) se **résout seule** quand l'état revient. La page
   « Alertes » a deux onglets, **Déclenchées** et **Règles** ; le téléphone montre les
   déclenchements et permet « Marquer vu ».
8. **La console n'a pas de messagerie** : le bouton flottant « Messagerie » en est retiré. La
   sortie vers `/app` passe par le menu du compte, nommée (« Ouvrir mon espace Takussan »), et
   seulement pour un compte qui a un espace.

## Conséquences

- **Positives.** Un opérateur `viewer` ou `support` ne voit plus de refus ; le rail tient en
  ~26 entrées réparties en six familles, rien sous le pli ; l'astreinte a sa page et son geste au
  téléphone ; un seul système visuel avec `/app`.
- **Coûts.** Deux tickets d'API (journal et acquittement des alertes ; lecture des signalements de
  conversation pour la console, si la route existante ne suffit pas), une coque neuve, des
  redirections d'URL à tenir, et chaque page de la console à reprendre au pixel (familles 9 à 13).
- **Interdits.** Une entrée, une tuile ou un bouton de la console sans geste déclaré ; une page qui
  affiche le message brut d'un refus de l'API ; un écart de charte pour « faire console ».

## Application

- Coque : `takussan-web/src/components/layout/SuperAdminShell.tsx` et son inventaire de navigation,
  réécrits en `familles → pages`, chaque page portant son `ability` (aujourd'hui optionnelle : elle
  devient **obligatoire**, et une page sans geste déclare explicitement `super_admin`).
- Garde : un test de recensement parcourt l'inventaire de navigation et les pages sous
  `app/(super-admin)/super-admin/` et échoue si une page n'est rangée dans aucune famille ou si une
  entrée n'a pas de geste.
- Référence de fidélité : maquettes de la visionneuse, familles 8 à 13 (locales, non versionnées —
  `docs/qa/audit-ux-2026-11/README.md` § Maquettes).
- Tickets : vague de la refonte de la console (voir `docs/plans/2026-12-03-refonte-console.md`).
