# ADR-0156 — Au changement de page, la coque annonce la page, place le focus et rend la position au retour

- **Statut** : Accepté le 2026-12-26 par la session, sur la délégation du porteur du 2026-12-23
- **Date** : 2026-12-26
- **Pistes** : P337.02, P337.03 et P337.05
- **Voisins** : [ADR-0134](0134-au-telephone-la-page-de-app-defile-et-ses-barres-s-effacent.md) (au téléphone, le document défile) ;
  [ADR-0149](0149-une-page-de-l-app-se-relit-au-retour-qui-suit-une-ecriture.md) (la relecture au retour qui suit une écriture) ; TCK-335 (la liste publique rend déjà sa position)

## Contexte

Les coques de `/app` et de `/super-admin` laissent Next gérer le changement de page. Mesuré le 2026-12-26, sur un build de production et une API
factice :

- **l'annonce** : Next lit le titre une seule fois. Quand il arrive après le squelette, rien n'est annoncé : huit fiches sur huit, ouvertes
  aussitôt après un défilement ;
- **le focus** : après un choix dans la colonne, il reste dans le menu, à une douzaine de Tab de la page. Après un choix dans la palette ou
  le tiroir, il retombe sur `<body>` ;
- **la position** : c'est le `<main>` qui défile au bureau, et le navigateur ne rend que la position du document. Une liste quittée à 899 px
  revient à 0.

Pour le tiroir, laisser le focus au début du document venait d'une revue de code (TCK-2481, M1), qui voulait seulement éviter de le rendre au
bouton « Menu », dernier élément du document. La règle 2 garde cette intention.

## Décision

1. **L'annonce.** Une région polie, tenue par une seule brique que montent les deux coques, dit le titre une fois que le chemin a changé et que
   le titre de la page neuve est là. Elle se tait si Next vient de dire ce même titre, et ne dit jamais celui de la page quittée. Deux pages de
   même titre s'annoncent quand même. Un changement de filtre ou de paramètre d'adresse ne s'annonce pas.
2. **Le focus.** Après un choix dans la colonne, la palette ou le tiroir, il va au `<main>` de la coque une fois la page neuve rendue, sans
   provoquer de défilement. Jamais pour un onglet de section, un filtre, un lien ouvert dans un autre onglet du navigateur, ni si la page a
   déjà placé son focus ou si la personne l'a déplacé entre-temps.
3. **La position.** Au retour ou à l'avance dans l'historique, la coque rend au `<main>` la position qu'il avait pour cette entrée, quand la
   hauteur le permet. Elle y renonce dès que la personne défile, ou si la hauteur ne revient pas. Un lien commence en haut ; une ancre garde
   la sienne. Une relecture de la page (ADR-0149) ne fait pas perdre la position rendue. Là où le document défile, le navigateur continue seul.

Écarté : `htmlLimitedBots`, qui sert les métadonnées d'un bloc (trois fiches sur trois restent muettes) ; remplacer l'annonce de Next, dont la
région ne nous appartient pas.

## Conséquences

- Une page de plus ou un écran de plus n'a rien à faire : la règle vit dans la coque.
- Reconnaître ce que Next vient de dire dépend de son annonceur interne : un test le garde, à relire à chaque montée de version.
- Aucun banc n'a joué un vrai lecteur d'écran. Une écoute avec VoiceOver reste à faire ; elle peut faire revoir la règle 1 ou 2.

## Application

`AppShell.tsx`, `SuperAdminShell.tsx`, `useListeDeLaPalette.ts` et `NavigationDeConsole.tsx` (`takussan-web/src/components/layout`). À livrer
avec le commentaire de `RouteSkeleton.tsx`, qui s'en remet à Next, et des tests de coque : titre arrivé après le squelette → une seule annonce ;
focus par voie d'arrivée ; retour contre lien. La position se vérifie aussi dans un navigateur, jsdom ne calculant pas de hauteur.

## Amendement du 2026-12-27 — l'annonce est tenue par le layout racine (TCK-4079)

La règle 1 ne valait que dans les deux coques. Mesuré sur le site public par un vrai navigateur : la liste des biens, ouverte depuis une
autre page, ne s'annonçait jamais, et la connexion s'annonçait sous le nom d'un de ses titres cachés. Aucune coque ne peut tenir le passage
de l'une à l'autre surface.

- `AnnonceDeLaPage` est montée une fois, par le layout racine, et sert toutes les surfaces ; la règle 1 est la même. Les coques ne la montent
  plus : `ChangementDePage` garde le focus et la position.
- La règle 2 (le focus) reste propre aux coques. Sur le site public, chaque page porte sa barre : le lien choisi disparaît avec la page
  quittée, le premier Tab mène à « Aller au contenu principal », comme après un chargement entier (mesuré).
