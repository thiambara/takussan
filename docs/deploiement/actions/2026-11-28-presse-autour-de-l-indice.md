---
titre: "Relation presse à la première publication de l'indice Takussan des prix"
type: externe
tickets: [TCK-3033]
cles: []
creee: 2026-11-28
preview: sans-objet
production: a-faire
---

## Quoi faire

[ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 3 et § 7 : l'indice des
prix (TCK-3031, TCK-3032) est publié sous **licence CC BY 4.0** (attribution : « Indice Takussan ») précisément pour
être cité. Une citation par la presse est le lien entrant qui compte le plus — encore faut-il que la presse le sache.

**Déclencheur : la première publication de l'indice en production**, c'est-à-dire le premier instantané mensuel
publié et servi sur `https://www.takussan.com` (pas avant : on n'annonce pas une page vide ou une préproduction).

1. Le porteur relève, sur la page publique de l'indice, trois à cinq chiffres qui se disent en une phrase (loyer
   médian d'un deux-pièces dans deux quartiers de Dakar, prix au m² médian d'une ville de la Petite-Côte…), **tels
   que la page les affiche** — avec le mois de l'instantané.
2. Il rédige un communiqué court : ce que l'indice mesure (**des prix demandés**, jamais des prix de transaction — la
   page le dit, le communiqué aussi), la méthode (lien vers la page de méthode), la licence et l'attribution, le lien
   de téléchargement CSV.
3. Il l'envoie aux rubriques économie et immobilier des médias sénégalais qu'il choisit, et aux journalistes qui
   couvrent le logement. La liste des destinataires vit dans l'Historique (noms des médias, pas des personnes).
4. Chaque mois suivant, un rappel bref aux destinataires qui ont repris l'indice.

⚠ Aucun chiffre écrit de mémoire ni recalculé à la main : seuls les chiffres que la page publie. Un chiffre faux
cité par la presse ne se corrige plus.

## Comment vérifier

- Le communiqué part le mois de la première publication ; la ligne d'Historique dit la date et les médias.
- À J+30, une recherche « Indice Takussan » relève les reprises ; les liens qui pointent vers le site sont notés dans
  l'Historique (et visibles dans la Search Console, rubrique Liens).

## Historique

- 2026-11-28 · preview · sans-objet · Claude (TCK-3033, pour le porteur) · une relation presse ne vise que le site de production
