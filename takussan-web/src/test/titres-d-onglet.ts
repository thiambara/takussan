/**
 * Le recensement des titres d'onglet, lu dans la SOURCE des pages : les gardes de `/app` (TCK-382) et de la console
 * (TCK-3905) jugent la même liste.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

export function resous(dictionnaire: unknown, chemin: string): unknown {
  return chemin.split('.').reduce<unknown>(
    (noeud, cle) =>
      noeud && typeof noeud === 'object' ? (noeud as Record<string, unknown>)[cle] : undefined,
    dictionnaire,
  );
}

export interface TitreDePage {
  readonly rel: string;
  /** Toutes les clés que `generateMetadata` peut rendre, dans l'ordre du fichier. */
  readonly cles: readonly string[];
}

/** Les clés `t('…')` d'un bloc `generateMetadata`, préfixées par l'espace de noms qu'il ouvre. */
function clesDeMetadata(source: string): string[] {
  // Les DEUX formes légales sous Next. Ne reconnaître que `function` faisait rougir une page
  // juste écrite `export const generateMetadata = async () => …` avec le message trompeur
  // « ne lit aucune clé » — et `etats-de-route.test.ts` acceptait déjà les deux : deux gardes
  // du même lot n'étaient pas d'accord sur ce qu'est une `generateMetadata`.
  const debut = source.search(/export\s+(async\s+)?(function\s+generateMetadata|const\s+generateMetadata\s*=)/);
  if (debut < 0) return [];
  const bloc = source.slice(debut);
  const fin = bloc.search(/\n\}[;\n]/);
  const corps = fin > 0 ? bloc.slice(0, fin) : bloc;
  // `(await getTranslations('<espace>'))('<clé>')` : l'espace est sur place (fiche d'une agence).
  const directes = [...corps.matchAll(/getTranslations\('([^']+)'\)\)\('([^']+)'/g)].map((m) => `${m[1]}.${m[2]}`);
  const espace = corps.match(/getTranslations\('([^']+)'\)/)?.[1];
  return [...directes, ...(espace ? [...corps.matchAll(/\bt\('([^']+)'/g)].map((m) => `${espace}.${m[1]}`) : [])];
}

/** Les pages de `racine` qui rendent un document (redirections exclues), et les clés de leur titre : la page, ou la mise en page voisine. */
export function titresDesPages(racine: string): TitreDePage[] {
  const sortie: TitreDePage[] = [];
  const parcours = (dir: string) => {
    for (const entree of readdirSync(dir, { withFileTypes: true })) {
      const chemin = join(dir, entree.name);
      if (entree.isDirectory()) {
        if (entree.name !== '__tests__') parcours(chemin);
        continue;
      }
      if (entree.name !== 'page.tsx') continue;
      const source = readFileSync(chemin, 'utf8');
      const corps = source.slice(Math.max(0, source.search(/export default (async )?function/)));
      const redirectionSeule =
        /\b(permanentRedirect|redirect)\(/.test(corps) && !/return\s*\(|return\s*</.test(corps);
      if (redirectionSeule) continue;
      let cles = clesDeMetadata(source);
      if (cles.length === 0) {
        const layout = join(dir, 'layout.tsx');
        if (existsSync(layout)) cles = clesDeMetadata(readFileSync(layout, 'utf8'));
      }
      sortie.push({ rel: relative(racine, chemin), cles });
    }
  };
  parcours(racine);
  return sortie.sort((a, b) => a.rel.localeCompare(b.rel));
}
