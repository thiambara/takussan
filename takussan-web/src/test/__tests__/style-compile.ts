/**
 * Le style qu'une liste de classes donne à une taille d'écran — compilée par le Tailwind du dépôt, avec les variantes
 * et les jetons de `globals.css` (TCK-3424).
 *
 * jsdom n'applique aucune feuille : un test qui lit la chaîne `ecran-bas:static` resterait vert si la variante
 * disparaissait de `globals.css`. Ici la règle est compilée, puis ses requêtes de largeur et de hauteur évaluées.
 *
 * Ne rend que ce qui vaut au repos : une règle sous un état (`hover:`), un descendant ou une autre requête est ignorée.
 * La police est celle d'usine (16 px).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import tailwind from '@tailwindcss/postcss';
import postcss, { type AtRule, type Container, type Root } from 'postcss';

export interface Ecran {
  readonly largeur: number;
  readonly hauteur: number;
}

const GLOBALS = join(process.cwd(), 'src/app/globals.css');

let compilations = 0;

async function compiler(classes: readonly string[]): Promise<Root> {
  const feuille = readFileSync(GLOBALS, 'utf8').replace(/^@import\s+"tailwindcss".*$/m, '');
  const source = `@import "tailwindcss" source(none);\n@source inline("${classes.join(' ')}");\n${feuille}`;
  // Un nom par compilation : le greffon garde son compilateur par `from`, et rendrait les classes de l'appel précédent.
  const from = GLOBALS.replace(/\.css$/, `.compile-${++compilations}.css`);
  const resultat = await postcss([tailwind()]).process(source, { from });
  return postcss.parse(resultat.css);
}

function clauseVraie(clause: string, { largeur, hauteur }: Ecran): boolean {
  const m = /^(not )?\((?:(min|max)-(width|height):|(width|height)\s*(<=|>=|<|>))\s*([\d.]+)rem\)$/.exec(clause.trim());
  if (!m) return false;
  const mesure = (m[3] ?? m[4]) === 'height' ? hauteur : largeur;
  const seuil = Number(m[6]) * 16;
  const operateur = m[2] === 'max' ? '<=' : m[2] === 'min' ? '>=' : m[5];
  const vraie =
    operateur === '<=' ? mesure <= seuil : operateur === '<' ? mesure < seuil : operateur === '>' ? mesure > seuil : mesure >= seuil;
  return m[1] ? !vraie : vraie;
}

/** Compile `classes` une fois ; la fonction rendue donne les déclarations retenues à un écran. */
export async function styleCompile(classes: string): Promise<(ecran: Ecran) => Record<string, string>> {
  const liste = classes.split(/\s+/).filter(Boolean);
  const racine = await compiler(liste);
  return (ecran) => {
    const style: Record<string, string> = {};
    const lire = (conteneur: Container) => {
      conteneur.each((noeud) => {
        if (noeud.type === 'decl') style[noeud.prop] = noeud.value;
        else if (noeud.type === 'atrule' && noeud.name === 'media') {
          if (noeud.params.split(' and ').every((clause) => clauseVraie(clause, ecran))) lire(noeud);
        }
      });
    };
    racine.walkAtRules('layer', (couche: AtRule) => {
      if (couche.params !== 'utilities') return;
      couche.each((regle) => {
        if (regle.type !== 'rule') return;
        if (regle.selector.startsWith('.') && liste.includes(regle.selector.slice(1).replace(/\\(.)/g, '$1'))) lire(regle);
      });
    });
    return style;
  };
}
