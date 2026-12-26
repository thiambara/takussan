/**
 * ADR-0155 (TCK-3924, P336.06) — sous `src/components`, aucune relecture n'est attendue AVANT un avis de succès, une
 * fermeture ou un départ : l'API a déjà écrit, la personne n'attend pas une lecture. L'attente qu'un écran exige se nomme,
 * `attendreLaRelecture(client, …)` (`src/lib/attendre-la-relecture.ts`) ou l'option du même nom de `useApiMutation`, sa
 * raison en commentaire.
 *
 * Lecture du texte, sans analyseur : ce qui suit l'attente, jusqu'à la fin de son bloc.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '../ignores-git.mjs';

const RACINE = join(process.cwd(), 'src/components');

const ATTENTE = /\bawait\s+(?:Promise\.all\(\s*\[[^;]*?)?(?:[\w$]+(?:\?|!)?\.)*(?:invalidateQueries|refetchQueries|relire\w*)\s*\(/g;
const CONCLUSION = /type:\s*'success'|\b(?:on|sur)[A-Z]\w*\s*(?:\?\.)?\(|\bset\w+\((?:null|false)\)|\b(?:fermer|changer)\w*\(|router\.(?:push|replace)\(|return\s*\{\s*ok:\s*true/;

const sansCommentaires = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** Le texte qui suit `position` dans le même bloc : jusqu'à l'accolade qui le ferme. */
function suiteDuBloc(source: string, position: number): string {
  let profondeur = 0;
  for (let i = position; i < source.length; i++) {
    if (source[i] === '{') profondeur++;
    else if (source[i] === '}' && --profondeur < 0) return source.slice(position, i);
  }
  return source.slice(position);
}

export function attentesAvantLaConclusion(brut: string): string[] {
  const source = sansCommentaires(brut);
  return [...source.matchAll(ATTENTE)].flatMap((m) => {
    const suite = suiteDuBloc(source, m.index);
    const apres = suite.slice(suite.indexOf(';') + 1);
    const conclusion = CONCLUSION.exec(apres);
    return conclusion ? [conclusion[0]] : [];
  });
}

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiers(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

describe('le succès et la fermeture d’abord, la relecture ensuite', () => {
  it('aucun composant n’attend une relecture avant de conclure', () => {
    const tous = fichiers(RACINE);
    expect(tous.length).toBeGreaterThan(1000);
    const fautes = tous.flatMap((f) => attentesAvantLaConclusion(readFileSync(f, 'utf8')).map((c) => `${relative(RACINE, f)} : ${c}`));
    expect(fautes).toEqual([]);
  });

  it.each([
    ['attendue, puis l’avis', "async () => { await client.invalidateQueries({ queryKey: K }); toast.add({ title: t('ok'), type: 'success' }); }", ["type: 'success'"]],
    ['plusieurs, puis la fermeture', 'async () => { await Promise.all([ client.invalidateQueries({ queryKey: A }), client.invalidateQueries({ queryKey: B }) ]); setPending(null); }', ['setPending(null)']],
    ['par une fonction de l’écran', 'async () => { await relire(); return { ok: true as const }; }', ['return { ok: true']],
    ['lancée sans attendre', 'async () => { void client.invalidateQueries({ queryKey: K }); onClose(); }', []],
    ['attendue en dernier', 'async () => { onClose(); await client.invalidateQueries({ queryKey: K }); }', []],
    ['attendue par l’option nommée', 'async () => { await attendreLaRelecture(client, K); onClose(); }', []],
    ['citée en commentaire', 'async () => { // await client.invalidateQueries(K);\n onClose(); }', []],
    ['dans un autre bloc', 'if (a) { await client.invalidateQueries(K); }\nconst f = () => { onClose(); };', []],
  ])('%s', (_cas, source, attendu) => {
    expect(attentesAvantLaConclusion(source)).toEqual(attendu);
  });
});
