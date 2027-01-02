/**
 * TCK-4105 (ADR-0022, amendement) — le dictionnaire part hors du document : une URL par contenu, mise en cache un an.
 * Ce qui casserait en silence : une URL qui ne change pas quand un texte change (l'ancien texte resterait un an), ou un
 * script dont le contenu n'est pas celui de la frontière.
 */
import { describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/api/dictionnaire/[langue]/[fichier]/route';

import { REGISTRE, type Messages } from '../dictionnaire-reference';
import { dictionnaireServi } from '../messages';
import { loadMessages } from '../request';

const demander = (langue: string, fichier: string) =>
  GET(new Request('http://localhost/'), { params: Promise.resolve({ langue, fichier }) });

/** Exécute le script servi, comme le navigateur, et rend ce qu'il a rangé sous `url`. */
function executer(script: string, url: string): Messages | undefined {
  const self: Record<string, Record<string, Messages>> = {};
  new Function('self', script)(self);
  return self[REGISTRE]?.[url];
}

describe('le dictionnaire servi', () => {
  it.each(['fr', 'en', 'wo'] as const)('%s : le script rend exactement les messages de la frontière, en cache un an', async (langue) => {
    const { url, messages } = dictionnaireServi(langue, '[locale]/(public)', await loadMessages(langue));
    const reponse = await demander(langue, url.split('/').at(-1)!);

    expect(reponse.status).toBe(200);
    expect(reponse.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(reponse.headers.get('content-type')).toContain('application/javascript');
    expect(executer(await reponse.text(), url)).toEqual(messages);
  });

  it('un texte modifié change l’URL', async () => {
    const tous = await loadMessages('fr');
    const { url: avant, messages } = dictionnaireServi('fr', '[locale]/(public)', tous);
    const [espace] = Object.keys(messages);
    vi.resetModules(); // l'URL est calculée une fois par processus : une nouvelle version est un nouveau processus
    const { dictionnaireServi: nouveau } = await import('../messages');
    const apres = nouveau('fr', '[locale]/(public)', { ...tous, [espace!]: { autre: 'texte' } }).url;
    expect(apres).not.toBe(avant);
  });

  it('une page servie par une version précédente reçoit le texte courant, sans qu’il soit gardé', async () => {
    const { url } = dictionnaireServi('fr', '[locale]/(public)', await loadMessages('fr'));
    const perimee = url.replace(/\.[0-9a-f]{12}\.js$/, '.000000000000.js');
    const reponse = await demander('fr', perimee.split('/').at(-1)!);
    expect(reponse.headers.get('cache-control')).toBe('no-store');
    expect(executer(await reponse.text(), perimee)).toBeDefined();
  });

  it.each([
    ['xx', 'public.000000000000.js'],
    ['fr', 'inconnue.000000000000.js'],
    ['fr', '..%2Fsecret.js'],
  ])('%s/%s : 404', async (langue, fichier) => {
    expect((await demander(langue, fichier)).status).toBe(404);
  });
});
