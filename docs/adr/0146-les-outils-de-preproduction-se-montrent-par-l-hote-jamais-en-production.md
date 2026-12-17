# ADR-0146 — Les outils de préproduction se montrent par l'hôte du site, jamais en production

- **Statut** : Accepté le 2026-12-17 par le porteur (« ce composant doit être visible seulement en local et sur
  preview […] fais tout de A à Z, jusqu'à preview »)
- **Date** : 2026-12-17
- **Tickets** : [TCK-3094](../backlog/tickets/done/TCK-3094-labo-de-palettes.md)

## Contexte

Le porteur veut comparer plusieurs palettes sur le vrai site, en local et sur la préproduction, sans que la
production en voie la moindre trace. C'est le premier OUTIL DE PRÉPRODUCTION du front : une surface qui existe pour
l'équipe, pas pour l'utilisateur.

L'image du front est **une par commit** (ADR-0069 § 3) : la même sert la préproduction et servira la production.
Une `NEXT_PUBLIC_*` serait inlinée au build, donc la même partout, et `scripts/check-front-env-keys.mjs` les refuse.
Une clé d'exécution de plus exigerait une action dans Dokploy et un élargissement de cette garde.

## Décision

1. **La porte est l'hôte de `SITE_URL`, en liste blanche fermée par défaut** (`src/lib/outils-de-preproduction.ts`) :
   `preview.takussan.com`, `localhost`, `127.0.0.1`, plus `next dev` (`NODE_ENV=development`). L'hôte se compare
   EXACTEMENT. Sans `SITE_URL`, `origineSite()` rend l'origine de production : c'est `NODE_ENV` qui ouvre le local,
   jamais l'absence de configuration. Aucune clé neuve, aucune action de déploiement.
2. **La décision se prend côté serveur, dans le layout racine.** En production, rien n'est rendu : ni le composant,
   ni son morceau de JS, ni ses libellés, ni le script du `<head>`.
3. **Les libellés d'un outil de préproduction ne vont pas dans le dictionnaire de la racine.** Ce dictionnaire est
   servi à toutes les pages, production comprise. Le serveur les résout (`getTranslations`) et les passe en props,
   seulement quand l'outil est rendu.
4. **Le chrome d'un outil de préproduction est hors charte** et ne lit aucun jeton de couleur : il les pilote. Ses
   contrôles natifs sont excusés nommément dans `scripts/check-champs-uniformes.mjs`.

## Conséquences

- Un outil de préproduction neuf passe par `outilsDePreproductionVisibles()` et suit les points 2 à 4.
- Le jour où la production a un hôte de préproduction de plus (une seconde préprod), il s'ajoute à la liste ;
  l'oublier ferme l'outil, ne l'ouvre jamais.
- Le labo surcharge les jetons par une feuille `html:root` injectée à l'exécution : `globals.css` reste la seule
  source de la charte (ADR-0145), et revenir à « Takussan » retire la feuille au lieu de réécrire des valeurs.

## Amendement du 2026-12-17 — le labo du design system (TCK-3095)

Le labo de palettes devient le **labo du design system** : couleurs, typographie, formes, densité, profondeur.

5. **Le labo ne recopie aucun jeton : il les relève dans le CSSOM** (`jetons-de-base.ts`) — les jetons de `:root`
   (bloc `@media` de la densité du bureau compris, ADR-0107), et les règles de classe de quatre familles que
   Tailwind n'écrit pas en jetons : ombres, épaisseurs de bordure, tailles de texte, rayons — et les réécrit par
   `calc()` dans sa feuille hors couche. Hors couche, elle bat toute couche : une famille réglée est donc réémise
   EN ENTIER, dans l'ordre des sources, règles inchangées comprises, pour qu'une annulation (`md:shadow-none`,
   `last:border-b-0`) l'emporte encore. Un jeton ajouté à `globals.css` suit sans qu'on touche au labo.
6. **Un outil de préproduction peut charger des polices de Google Fonts**, à la demande et seulement quand
   l'utilisateur en choisit une : les polices de marque ne sont pas libres, le labo propose des substituts libres.
   La production n'en charge aucune, puisqu'elle ne rend pas le labo (point 2). Les polices de la charte restent
   auto-hébergées par `next/font` : c'est une exception ÉCRITE à ADR-0074, bornée au dossier
   `components/labo-de-palettes/` dans `src/app/__tests__/polices-du-layout-racine.test.ts`.
7. **Le labo garde la charte pour lui-même** : ses jetons sont redéclarés sur son conteneur, et les ombres et
   bordures réécrites l'excluent — sinon le curseur qui règle la densité bougerait sous le pointeur.
8. **Un lien de partage** (`?labo=<code>`) applique des réglages à qui l'ouvre — sur un hôte de préproduction
   seulement, le composant n'existant pas ailleurs. Le code est validé champ par champ, borné, jamais exécuté.
