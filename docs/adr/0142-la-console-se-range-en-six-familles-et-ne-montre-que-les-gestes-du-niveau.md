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

## Amendement du 2026-12-03 — la console a sa portée de jetons

**Source** : la passe de fidélité des familles 8 à 13 (blocs « Fidélité (passe du 2026-12-03) » des tickets
TCK-3036 à TCK-3089). Chaque famille y bute sur les **mêmes** écarts, qui ne viennent d'aucune page : ils
viennent des primitives partagées avec `/app`, dont les maquettes de la console écrivent d'autres valeurs.

| Brique | Produit (densité ×0,9 de `/app`) | Maquettes de la console |
|---|---|---|
| `Button` `sm` / `default`, déclencheur de `Select` | 28,8 à 32,4 px, rayon 9, texte 12,6 | 32 px, rayon 7,2, texte 13 (500 pour le `Select`, chevron au trait 2) |
| `DataTable` | corps 12,6 ; en-têtes 10,8 / 500 | corps 13 ; en-têtes 11 / 600, capitales, interlettrage 0,05 em |
| `console/StatusBadge` | 10,8 px, 21,6 de haut, bordé | 12 px, 22 de haut, `px-2`, sans bordure |
| `PuceDeFiltre` `sm` | 28,8 px | 30 px |
| `PageDeConsole` | 21,6 px de la tête au contenu ; en-tête de page rendu au téléphone | 18 px ; au téléphone, la barre du haut porte le titre |
| texte de 12 px | aucun jeton : 202 `text-[0.75rem]` écrits par la branche | — |

**Décision.** § 3 est précisé : la console **partage les primitives** de `/app`, mais pas toutes leurs
valeurs. Sa coque pose, en plus de `data-portee-app`, un marqueur **`data-portee-console`** ; sous lui, les
jetons que ces primitives lisent prennent les valeurs des maquettes de la console — par le même mécanisme
que `/app` (ADR-0107 : un jeton par propriété, redéfini sur `:root:has([data-portee-…])`, jamais une classe
`portee-console:h-8` par appelant). Une primitive qui écrit aujourd'hui sa taille en dur passe par un jeton
dont la valeur hors portée est exactement l'ancienne : **`/app` et le site public ne changent pas d'un pixel**.
Le 12 px reçoit un jeton nommé, `text-detail`, à côté de `text-legende` 11 et `text-ui` 13.

**Ce qui était partagé tel quel, puis réglé sous la portée (lot « fidélité 5 », 2026-12-04).** Le dialogue, la bordure
de `Button` et l'état vide se règlent désormais par jetons sous `data-portee-console`. `/app` et le site public sont
prouvés inchangés au pixel : 14 relevés, plancher 0.
- **`ui/Dialog`** : au bureau de la console, le dialogue est posé à 64 px du haut (`top-haut-dialogue`,
  `translate-y-decalage-dialogue`, `max-h-hauteur-max-dialogue`) au lieu d'être centré. C'est la valeur de f09, f10 et f13.
  f11, f12 et les alertes dessinent 72 et 56 px : écart de système (§ « Le système avant la maquette de famille »).
  La palette garde ses 96 px. Au téléphone, les dialogues de la console sont des feuilles du bas.
- **`Button`** : sous la console, aucune bordure pour `default`, `secondary`, `ghost`, `link` et `sombre`
  (`--epaisseur-bord-bouton`). `outline` et `destructive` gardent 1 px. L'anneau de focus ne dépend pas de la bordure.
- **`EmptyState`** : la forme `Vide` des maquettes. Disque de 48 px pour une icône de 24, titre DM Sans 16/600, phrase
  13/19,5, carte en trait plein.

Les encres douces (TCK-658) restent opaques.

**Le voile de `ui/Dialog` passe par jetons (clôture du 2026-12-04).** Mesuré : toutes les maquettes de la console
(`Dialogue` de `f10-pieces`, `f11-pieces`, `f12-pieces`, `console-alertes`, la palette « Aller à ») couvrent la coque
entière d'un voile `foreground/30` **sans flou** ; `ui/Dialog` posait `scrim/10` et un flou de 4 px. Sous un dialogue
ouvert, rail, colonne et en-tête lisaient ~98 % de pixels différents : une valeur, pas une méthode — la zone de coque
sous le voile reste « à contenu identique ». `--color-voile-dialogue` et `--blur-voile-dialogue` valent `scrim/10` et
4 px hors de la console (la classe d'avant), `foreground/30` et 0 sous elle. La feuille du bas du téléphone garde son
`foreground/35` (`RecapitulatifDuGeste`, `MenuDeConsole`).

**Les autres jetons de la clôture (2026-12-04).** `StatusBadge` prend les tons des pastilles des maquettes sous la
console (`warning/12` et encre `warning`, 5,03:1 ; `success/12` ; `primary/12` ; aplat `foreground/7` du neutre, son
encre restant `encre-douce`), ronde et sans marge verticale. `ui/ligne-de-liste` lit la graisse du titre, son
interligne, la taille, la graisse et l'alignement du montant par jetons : sous la console, titre 15/600, interligne
1,5, montant 15/600 en haut de la ligne, sur la ligne du titre (`LigneTel` des maquettes) ; hors d'elle, 500,
`leading-snug`, `text-sm` 500 centré. Le contenu commence à 16 px au téléphone (`p-4` des maquettes), les onglets
collants d'une page à 68 px (8 px de fond au-dessus d'eux dans ce qui colle), et la tête d'une page à fil d'Ariane à
21,6 px au bureau. Un détail qui garde la barre d'onglets du téléphone (portefeuille, reversement : maquettes
`EnTeteConsole retour` sans `sansOnglets`) le déclare (`DeclarerEnTete forme="detail" gardeLesOnglets`). Le refus
d'une sous-page de fiche (« Publier pour un annonceur » au support) est une carte sous la tête de la page
(`CarteReservee`, maquette `console-f12-publication` a-3), et non la page « Réservé » de `console-entree`.

**L'en-tête de détail au téléphone.** Les maquettes d'une fiche ou d'un dossier au téléphone (`EcranConsole
sansOnglets`, `EnTeteConsole retour`) montent « ← » et le nom de l'objet dans la barre de la coque et effacent les
onglets. La console reprend pour cela le mécanisme de `/app` (`DeclarerEnTete`, TCK-2617) — son fournisseur monte
dans `SuperAdminShell` — mais n'en lit que `forme: 'detail'`, `titre` et `repli` : une page déclare, la coque rend.

**La pastille d'état : une seule taille (décidé le 2026-12-04).** Les maquettes ne s'accordent pas entre elles : celles
des familles 11 (confiance) et 12 (Radar) dessinent la pastille à 20 px de haut et 11 px de texte, celles des familles
8, 9, 10 et 13 à 22 px et 12 px. `StatusBadge` garde **22 / 12** pour toute la console. Une variante par famille
ferait lire deux tailles au même opérateur pour le même objet (« Payé », « En attente ») selon la page qu'il ouvre ;
la majorité des familles et des écrans dessine 22 / 12. Sur les écrans des familles 11 et 12, l'écart de hauteur
(2 px) et de taille de texte (1 px) des pastilles est donc **un écart accepté**, pas un défaut.

**La passe des briques (2026-12-04) : une forme par brique, la majorité des maquettes.** Relevé sur toutes les
références gelées de la console (`docs/qa/audit-ux-2026-11/fidelite/references/console-*`) :

| Brique | Majorité (retenue) | Minorité (écart accepté) |
|---|---|---|
| Onglets de page (`SousNavigation`), bureau | 14 px / 500, `pb-3` (rangée de 32,8 px) : 170 rangées, familles 9 à 13 | 12,6 px (`text-sm`) : 11 rangées, `console-alertes` seule |
| Onglets de page, téléphone | 14 px, `pb-3` (rangée de 34 px), dans la marge de la page (x 16, 358 px, filet compris), `gap-6` : 72 rangées, familles 9 à 12 et `console-alertes` | pleine largeur, `px-4`, `gap-5`, 15 px sur 48 : 34 rangées, famille 13 |
| `DataTable` | en-tête de 36 px, 11 / 600 capitales ; lignes de 40 px au moins, sans marge verticale, centrées ; `first:pl-4 last:pr-4` : 438 en-têtes, ~1 800 cellules | en-tête de 40 px en 12 / 500, lignes de 52 px : `console-alertes` seule (la table de `chrome-app`) |
| Panne de lecture (`LectureIndisponible`) | `PanneLecture` des familles 11 à 13 : boîte `muted/50`, nuage dans un disque, titre 15 / 600, une phrase, « Réessayer » à l'icône | `Erreur` de la famille 10 (cercle d'alerte, sans disque) |
| Squelette d'une lecture de lignes (`EtatDeLecture`) | `SqueletteLignes` : carte, tête et lignes de 40 px, barres par colonne | `SqueletteTable` de la famille 10 (tête de 36 px) |

Au téléphone, la cible de l'onglet est la rangée dessinée, 33 px (au-dessus des 24 px de WCAG 2.5.8, sous les 44 px
d'avant) : un pseudo-élément de 44 px est rogné par le défilement horizontal de la rangée et la fait défiler en hauteur
(mesuré : `scrollHeight` 39 contre 33). Écart accepté, catégorie 4. *Levé par la coque gelée (2026-12-04, ci-dessous) : 44 px, sans défilement.* Le reste de la passe est porté par des jetons (ou des
variantes `portee-console:` / `bureau-console:` sur les classes INTERNES d'une brique, qu'aucun appelant ne fusionne) dont
la valeur hors de la console est l'ancienne : marge (10,8) et interligne (19,5) de `Button`, marge gauche (9) de
`Select`, interligne de la petite `PuceDeFiltre`, champ de `DebouncedSearchInput` (`rounded-md`, 13 px, loupe de 15 px ; sa hauteur reste celle de la primitive,
`h-controle`, 32,4 px contre 32 : `Input` ne prend pas de hauteur d'appelant, TCK-2460) et saisie de `Combobox` (32 px,
`rounded-md`, 13 px), trait 2 des icônes lucide (le défaut des maquettes, au lieu du 1,5 de `/app`). Relevés avant/après
de `/app` et du site public (six pages, bureau et téléphone, 32 paires) : zéro écart, hors trois paires qui ne doivent
rien à la passe — `profil` au téléphone (5 écarts d'appariement de rôle, les mêmes en comparant un relevé à lui-même) et
`/fr/properties` aux deux appareils (le bien « En vedette » tourne d'un relevé à l'autre : donnée).

`ui/Dialog` : réglé par jetons, à 64 px du haut au bureau de la console (lot « fidélité 5 », voir plus haut).

`PageHeader` sous la forme console : le bloc du titre prend la largeur au bureau (`TeteConsole` : `min-w-0 flex-1`) ;
au téléphone, sous un titre porté par la barre, le sous-titre quitte le flux avec le titre (29 des 33 maquettes de page
du téléphone ne l'écrivent pas ; `f12-collecte` et `f12-publication` si : écart accepté) ; la page courante du fil reste
à l'encre discrète (`TetePortefeuille`). Au téléphone, « ⋯ » d'un détail ouvre les `actions` qu'il déclare, suivies de
« Menu de la console » (TCK-3084) ; sans action déclarée, il ouvre le menu comme avant.

**Conséquence.** Les pages ne surchargent plus une brique au cas par cas (`h-[2rem] px-3 text-ui` sur un
`Button`) : ces surcharges sont retirées quand le jeton les rend inutiles.

### La coque gelée (2026-12-04)

Dernière passe sur la coque et les briques partagées avant la clôture de la fidélité. Chaque valeur est décidée sur
plusieurs maquettes, et ce qui reste un écart est écrit ici avec sa catégorie.

- **Marge du haut de `main` au téléphone : 16 px**, la valeur de la majorité. On la retrouve sur environ 18 écrans sans
  onglets : accueil, annonces, biens, agence, passages, utilisateur, rapports, détail d'un reversement, collecte, fiche
  d'annonce, fiche d'annonceur, observatoire, publication, IA, journal, maintenance, modèles, détail des crédits. Neuf
  listes la dessinent à 12 px (`pt-3`) : `f09` agences, droits, KYC, opérateurs, utilisateurs ; `f10` liste des crédits,
  paiements ; `f12` annonces, annonceurs. Écart accepté, catégorie 4 : la première ligne de ces listes se pose à 4 px de
  la maquette (76 contre 72 pour `f12-annonces`).
- **Sous des onglets collants, 8 px** : abonnements, mise en avant, reversements, référentiels, modération. Deux
  exceptions, acceptées en catégorie 4 : `f13` paramètres, santé et vitesse posent 0 px, alertes pose 4 px.
- **`PageHeader` au téléphone : ce qui est masqué sort du flux.** Sous la forme console, le titre est porté par la
  barre. Quand l'en-tête n'a aucune action visible (toutes en `max-md:hidden`), il ne garde plus sa hauteur : il passe en
  visuellement masqué (`data-tete-sous-la-barre`, règle du bloc `portee-de-la-console`), et l'emplacement `dessous` qui le
  suit perd ses 20 px. Sur les biens, la recherche remonte à y 76, comme la maquette (elle était à 92, TCK-3053). Hors de
  la console, aucun attribut n'est posé, et le DOM de `/app` reste le même.
- **Un seul `<h1>` par page, et c'est la page qui le porte.** Le titre de la barre du téléphone reste un `span`.
  Quand un détail n'affiche pas son nom au téléphone parce que la barre le porte (fiche d'une agence, fiche d'un
  utilisateur), la page ajoute un `<h1 class="sr-only">`. Compté au navigateur, après le correctif, sur onze pages aux deux appareils, puis au téléphone sur un dossier de
  modération et un dossier KYC ouverts : exactement un `<h1>` partout. Dans ces deux derniers cas, c'est celui de la liste,
  sorti du flux. Le détail d'un reversement au téléphone n'a pas été compté : les données de dev n'y ont aucune ligne.
- **`DropdownMenu` sous la console** : 13 px, interligne 1,5 (19,5 contre 18,6), surbrillance `primary/6` comme la
  maquette (`MenuGestes`). L'anneau de focus du produit est gardé à la place du bord de la maquette : écart accepté,
  catégorie 4.
- **`PanneauDroit` sous la console, dès `xl`** : le panneau commence à 4 px, sous le liseré, et sa tête passe de
  `h-14` centrée à `py-3.5 items-start` (`PanneauDroit` de `f10-pieces`). La largeur reste 480 par défaut : les maquettes
  en dessinent six (360, 420, 440, 460, 480, 520) selon l'écran, et c'est l'appelant qui la fixe. Écart accepté,
  catégorie 4.
- **Colonne et rail aux niveaux support et lecteur**, re-mesurés sur la coque nue : colonne 0,01 %, rail 0,17 % et
  0,09 %. Les 3,34 % (TCK-3053 a-7) et 4,69 % (TCK-3042 a-8) viennent des seules pages réservées à un autre niveau, sans
  entrée allumée dans le rail : c'est le comportement accepté par TCK-3037, et non un écart de la coque. L'encre du texte
  de la colonne (`foreground/80` contre `rgb(76,70,65)`) relève de la catégorie 3.
- **Compteur de `PuceDeFiltre`** : 13 px, graisse 500, sans fond, comme la maquette. L'encre active est identique
  (`encre-douce-inverse`) ; l'encre inactive (`muted-foreground` contre `foreground/70`) relève de la catégorie 3. Les
  puces de la liste des agences, qui surchargeaient la brique (`h-8` : 28,8 px, interligne 18,6), lisent désormais les
  jetons de la petite puce (30 px, interligne 19,5).
- **Onglets de page (`SousNavigation`) au téléphone : 44 px de cible, et aucun défilement vertical.** La passe des
  briques s'était arrêtée à 33 px (plus haut). Le pseudo-élément de 44 px avait été retiré parce que le conteneur de
  défilement le rognait. Le filet et le fond passent maintenant sur une enveloppe, hors de ce conteneur, et le conteneur
  porte un remplissage vertical compensé par une marge négative :
  - 8 px au-dessus, dans le `pt-2` de la racine collante de `PageHeader` : la barre de la coque finit à y 60 ;
  - 3 px au-dessous, à cheval sur le filet.

  Le `::before` de chaque onglet couvre ce remplissage : la cible fait 44 px. Mesuré au navigateur : elle va de y 60 à
  y 104, la barre garde y ≤ 59 et le contenu garde y ≥ 104. Le `scrollHeight` égale le `clientHeight` au téléphone
  (44/44) comme au bureau (32/32). Le px de défilement venait du trait de l'onglet courant (`after:-bottom-px
  after:h-0.5`) : sa moitié basse tombait dans le filet, hors de la boîte de remplissage. Le trait est désormais
  `after:bottom-0 after:h-px`.

  Comparaison produit avant/après, sur les 18 écrans de tête à onglets :
  - **au téléphone, rien de visible ne bouge** (le trait d'1 px était déjà le seul visible, comme dans la maquette) ;
  - **au bureau, le trait apparaît.** Le même rognage, sur une hauteur fractionnaire (densité ×0,9), l'effaçait
    entièrement, dans la maquette comme dans le produit : l'onglet courant n'était distingué que par la couleur de son
    texte (WCAG 1.4.1). Écart accepté, catégorie 4. La zone « onglets » des fiches passe de 0,19 à 0,47 % (TCK-3075)
    et à 0,50 % (TCK-3076).

  Une limite : quand la rangée colle et que la page défile dessous, les 2 px de cible sous le filet prennent le toucher
  du contenu qui passe là.
- **Les gestes d'en-tête ne se perdent plus au téléphone.** Un détail déclare à la barre (`DeclarerEnTete actions`) ce que
  son en-tête de bureau porte. « ⋯ » ouvre ces actions, suivies de « Menu de la console », et une ligne choisie referme
  la feuille. Les dialogues restent tenus par la page. Pages vérifiées :
  - fiche d'une agence : les gestes de modération et d'abonnement, et « Profil public » ;
  - portefeuille de crédits : « Mise en avant » et la fiche de l'agence ;
  - dossier KYC : « Ouvrir la fiche », déclarée seulement avec le geste `platform.agencies.view` (sans lui, « ⋯ » ne
    doit pas ouvrir une section vide).

  Les autres n'ont rien à déclarer :
  - fiche d'un utilisateur : son « ⋯ » et sa feuille sont dans la page ;
  - passage en agence : barre de décision collante, et seul le retour à la file est masqué (la barre le reprend) ;
  - dossier de modération : les champs du motif sont masqués, et chaque décision ouvre son motif dans une feuille du bas ;
  - état d'un annonceur : seuls le retour (repris par la barre) et la position dans la file (rendue ailleurs) sont
    masqués ;
  - fiche d'annonce, publication et reversement : aucune action d'en-tête masquée au téléphone.

  Le parcours de la fiche d'une agence a été vérifié au navigateur, au téléphone :
  1. « ⋯ » montre Suspendre et « Profil public » ;
  2. Suspendre referme la feuille et ouvre la confirmation ;
  3. après Échap, aucun dialogue ne reste ouvert, la page n'est pas inerte et le défilement n'est pas verrouillé.

- **La barre d'onglets du téléphone suit la décision 9 ; une maquette dessinée à un autre niveau se relève à ce
  niveau** (`persona_par_appareil` de la fiche, avec son motif). Aucun écart de barre ne reste accepté :
  - `f09-agences` : **écart résolu par la persona (clôture du 2026-12-04)**. Sa maquette téléphone dessine la barre
    du lecteur (4 cases, « Agences » allumé) ; relevée en `console-viewer`, barre à 0,34 % (TCK-3083) ;
  - `f12-collecte` et `f12-observatoire` : **écart résolu par la persona (clôture du 2026-12-04)**. Leurs maquettes
    téléphone dessinent la barre du support (Accueil · Recherche · Modération · Radar · Menu) ; les 7,18 % venaient
    d'un relevé en super-admin. Relevés en `console-support` (`persona_par_appareil`, TCK-3067, TCK-3068) : barre
    d'onglets à 0 % sur les neuf écrans de Collecte et les cinq de l'Observatoire.

  Les rangées d'onglets de la famille 13 (TCK-3072, TCK-3078, TCK-3079 : 3,3 à 6,5 %) restent l'écart déjà accepté plus
  haut. Une correction : la première lecture des zones, pendant cette passe, n'avait retenu que celles marquées « oui ».
  Les notes des tickets ont été réécrites sur la lecture complète, et AC-F4 de TCK-3083 est décoché.

**Preuve.** Relevés avant et après de `/app` et du site public, sur les mêmes pages que la passe des briques. Pour les
calques, la preuve tient en deux parties. Au bureau : le menu ouvert et le panneau ouvert de `/app`. Au téléphone : le
test de classes, parce que le menu de `/app` ne s'y ouvre pas sous l'outil et que `/app/tasks` y rend une `FeuilleDuBas`.
La comparaison rend zéro écart, hors le plancher de bruit mesuré entre deux relevés pris avant toute modification
(`profil` au téléphone, `/fr/properties`, vitrine : appariement et donnée). Contrôle positif, sous la console :
- le menu des gestes passe à 13 px, interligne 19,5 ;
- le panneau des demandes de droits commence à y 4, titre à y 16,6. L'écran
de tête de chaque fiche TCK-3036 à TCK-3089 a été recomparé, au bureau 1440 et au téléphone.

### Le système avant la maquette de famille (2026-12-04, lot « fidélité 5 »)

Le gel de la coque avait classé en catégorie 2 des écarts de briques. Ce classement était un choix de cadence, pas une
contrainte : le lot « fidélité 5 » les rouvre et les ferme. Les briques propres à la console se corrigent directement. Les
briques partagées avec `/app` (`ui/Dialog`, `EmptyState`, `Button`) se corrigent sous la portée `data-portee-console`, preuve
avant/après à l'appui que `/app` et le site public n'ont pas bougé.

Le relevé des références gelées montre que **les maquettes divergent entre familles** sur trois briques :

| Brique | f09, f10, f13 (`f10-pieces`) | f11, f12 |
|---|---|---|
| Pastille d'état | 22 px, 12/500 | 20 px, 11/600 |
| En-têtes de table | capitales 11/600 (824 textes) | phrase 12/500, ligne de 40 px (585 textes) |
| Dialogue, distance au haut | 64 px | 72 px |

Les alertes placent le dialogue à 56 px, et la palette de commande à 96 px.

**Décision : une seule valeur par brique pour toute la console.** Pastille 22/12, en-têtes en capitales 11/600, dialogue
à 64 px du haut, alertes comprises. La palette de commande est un autre composant et garde ses 96 px.

Écarté : un marqueur de famille posé par la coque, sous lequel Confiance et Radar redéfiniraient les jetons. Il donnait
0 % d'écart en pixels, mais une console qui change de grammaire d'une famille à l'autre. Les maquettes ont divergé parce que
chaque famille a été dessinée à part, pas par intention. Le système passe avant la maquette isolée.

Sur f11, f12 et les alertes, l'écart restant est donc de **catégorie 4, décision de système** : une décision, pas une dette.

**Briques de la console, valeurs décidées par le lot « fidélité 5 »** (relevées sur toutes les références qui les dessinent) :
- `RecapitulatifDuGeste` :
  - interligne 1,5 ;
  - la mention du second facteur est « Un second facteur vous sera demandé. », comme dans f09 et f13 (l'exception de TCK-3070 est levée). La phrase propre à f10 est un écart de système ;
  - au téléphone, le pied de la feuille met ses verbes à 44 px, en 15 px, rayon 8 ;
  - le verbe porte l'icône que dessine la maquette.
- `PageReservee` :
  - le surtitre est le nom de l'entrée de la colonne (« Intelligence artificielle », pas l'onglet « Usages ») ;
  - le lien dit « Revenir à l'accueil » ;
  - une famille entière réservée (le Radar en lecture) se rend en carte sous la tête de la page (`FamilleReservee`).
- `LectureIndisponible` :
  - le titre est « Momentanément indisponible » ;
  - la phrase propre à la page passe par `detailDePanne` ;
  - au téléphone, « Réessayer » garde le plancher tactile de `Button`.
- `BarreDeDecision`, au téléphone et au repos :
  - fond `card`, sans encadré ;
  - la phrase est réservée aux lecteurs d'écran ;
  - les verbes font 44 px, en 15 px, rayon 8.
