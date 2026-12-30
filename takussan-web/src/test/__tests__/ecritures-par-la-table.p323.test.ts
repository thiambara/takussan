/**
 * ADR-0150 (P323.06) — une action serveur qui écrit un bien, un client ou une agence s'appelle dans le hook `useEcriture`,
 * seul à périmer les lectures du navigateur : `const ecrire = useEcriture('bien')`, puis `ecrire(() => createPropertyAction(…))`.
 * Appelée ailleurs, elle laisse un bloc de l'écran sur l'état d'avant (P323.01 à P323.05).
 *
 * Lecture du texte, sans analyseur : l'action doit être ÉCRITE dans les parenthèses d'un appel dont le nom vient de
 * `useEcriture`. Passée en valeur (`onSubmit={createCustomerAction}`), elle est refusée aussi.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '../ignores-git.mjs';

const RACINE = process.cwd();
const ACTIONS = join(RACINE, 'src/app/actions');

/** Les modules d'actions des familles de `CLES_PERIMEES`. */
const MODULES = ['dashboard-properties', 'publish-property', 'property-contacts', 'dashboard-customers', 'admin-agency'];
/** Une page de ces familles : un module qui la relit écrit l'un de leurs objets. */
const PAGE_D_UNE_FAMILLE = /revalidatePath\(\s*[`'"]\/app\/(properties|customers|owners|agency)\b/;
/** Les modules qui relisent une de ces pages sans écrire l'objet de sa famille, avec leur raison. */
const AUTRES_OBJETS: Readonly<Record<string, string>> = {
  'admin-settings': 'les intégrations de paiement : seule la page serveur les lit',
};
/** Ce qui n'écrit rien de relisible au retour, avec sa raison. */
const HORS_DU_HOOK: Readonly<Record<string, string>> = {
  regenerateAgencyWatermarksAction: 'le travail part en file (202) : rien n’a changé quand elle répond',
};

const sansCommentaires = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const sansImports = (source: string) => source.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?$/gm, '');

function actionsDEcriture(): string[] {
  return MODULES.flatMap((module) =>
    [...readFileSync(join(ACTIONS, `${module}.ts`), 'utf8').matchAll(/^export async function (\w+)/gm)].map((m) => m[1]!),
  ).filter((nom) => !nom.startsWith('fetch') && !(nom in HORS_DU_HOOK));
}

/** Les noms des appels dont les parenthèses entourent `position`, du plus proche au plus lointain. */
function appelsEnglobants(source: string, position: number): string[] {
  const noms: string[] = [];
  let fermees = 0;
  for (let i = position - 1; i >= 0; i--) {
    if (source[i] === ')') fermees++;
    else if (source[i] === '(' && fermees > 0) fermees--;
    else if (source[i] === '(') noms.push(/([\w$]+)\s*(?:<[^()]*>)?$/.exec(source.slice(Math.max(0, i - 120), i))?.[1] ?? '');
  }
  return noms;
}

export function ecrituresHorsDuHook(brut: string, actions: readonly string[]): string[] {
  const source = sansImports(sansCommentaires(brut));
  const hooks = new Set([...source.matchAll(/(?:const|let)\s+(\w+)\s*=\s*useEcriture\(/g)].map((m) => m[1]!));
  return actions.flatMap((action) =>
    [...source.matchAll(new RegExp(`(?<![\\w$.])${action}\\b`, 'g'))]
      .filter((m) => !/typeof\s+$/.test(source.slice(0, m.index)))
      .filter((m) => !/^\s*\(/.test(source.slice(m.index + action.length)) || !appelsEnglobants(source, m.index).some((nom) => hooks.has(nom)))
      .map(() => action),
  );
}

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' || chemin === ACTIONS || chemin === join(RACINE, 'src/test') ? [] : fichiers(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

describe('les écritures des familles de la table passent par `useEcriture`', () => {
  it('aucune action d’écriture appelée hors du hook', () => {
    const actions = actionsDEcriture();
    expect(actions.length).toBeGreaterThan(15);
    const fautes = fichiers(join(RACINE, 'src')).flatMap((f) => ecrituresHorsDuHook(readFileSync(f, 'utf8'), actions).map((a) => `${relative(RACINE, f)} : ${a}`));
    expect(fautes).toEqual([]);
  });

  it('aucun module d’actions neuf n’écrit une de ces familles sans être listé', () => {
    const oublies = readdirSync(ACTIONS)
      .filter((f) => f.endsWith('.ts') && !MODULES.includes(f.slice(0, -3)) && !(f.slice(0, -3) in AUTRES_OBJETS))
      .filter((f) => PAGE_D_UNE_FAMILLE.test(sansCommentaires(readFileSync(join(ACTIONS, f), 'utf8'))));
    expect(oublies).toEqual([]);
  });

  it.each([
    ['dans le hook', "const ecrire = useEcriture('bien'); ecrire(() => agir(1), { ids: [1] });", []],
    ['dans le hook, sous la garde du second facteur', "const ecrire = useEcriture('agence'); ecrire(() => garder(() => agir(1), garde));", []],
    ['seulement citée en commentaire', '/* agir(1) */ // agir(2)', []],
    ['nue', "const ecrire = useEcriture('bien'); ecrire(() => autre()); await agir(1);", ['agir']],
    ['dans une fonction qui n’est pas le hook', 'const ecrire = (f) => f(); ecrire(() => agir(1));', ['agir']],
    ['passée en valeur', "const ecrire = useEcriture('bien'); ecrire(agir);", ['agir']],
  ])('%s', (_cas, source, attendu) => {
    expect(ecrituresHorsDuHook(source, ['agir'])).toEqual(attendu);
  });
});
