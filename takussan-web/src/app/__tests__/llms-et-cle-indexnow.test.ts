import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { origineSite } from '@/lib/alternates';
import { estCheminLocalisable } from '@/i18n/routing';
import { SECTIONS_A_VENIR } from '@/lib/llms-txt';

/**
 * TCK-3021 — les deux fichiers texte de la racine : `/llms.txt` (AC4) et le fichier de clé
 * IndexNow. Tous deux hors de la surface localisée, éprouvés jusqu'au proxy.
 */
describe('TCK-3021 · AC4 — /llms.txt', () => {
  it('répond 200 en text/plain', async () => {
    const { GET } = await import('../llms.txt/route');
    const reponse = GET();

    expect(reponse.status).toBe(200);
    expect(reponse.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  });

  it('décrit le site et pointe vers le sitemap, en URL absolues', async () => {
    const { GET } = await import('../llms.txt/route');
    const texte = await GET().text();

    expect(texte.startsWith('# Takussan\n\n> ')).toBe(true);
    expect(texte).toContain(`(${origineSite()}/sitemap.xml)`);
    expect(texte).toContain(`(${origineSite()}/en/properties)`);
    for (const lien of texte.matchAll(/\]\(([^)]+)\)/g)) {
      expect(lien[1]!.startsWith(`${origineSite()}/`), lien[1]).toBe(true);
    }
  });

  it('n’annonce ni guides ni indice tant que leur route n’existe pas — et les annonce dès qu’elle existe', async () => {
    const { GET } = await import('../llms.txt/route');
    const texte = await GET().text();
    const racine = join(process.cwd(), 'src/app/[locale]/(public)');

    for (const section of SECTIONS_A_VENIR) {
      const servie = existsSync(join(racine, section.dossier));
      // Le jour où TCK-3029 ou TCK-3032 crée son dossier, ce cas rougit jusqu'à ce que
      // `disponible` passe à `true` : un lien vers une page qui existe ne reste pas tu.
      expect(section.disponible, `${section.titre} (${section.ticket})`).toBe(servie);
      for (const { chemin } of section.liens) {
        expect(texte.includes(`${origineSite()}${chemin})`), chemin).toBe(servie);
      }
    }
  });
});

describe('TCK-3021 — le fichier de clé IndexNow', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sert la clé posée, en text/plain', async () => {
    vi.stubEnv('INDEXNOW_KEY', 'cle-de-test-0123456789');
    const { GET } = await import('../indexnow-key.txt/route');
    const reponse = GET();

    expect(reponse.status).toBe(200);
    expect(reponse.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await reponse.text()).toBe('cle-de-test-0123456789');
  });

  it.each(['', 'court', 'avec espace 123456'])('rend 404 sans clé valide (« %s »)', async (cle) => {
    vi.stubEnv('INDEXNOW_KEY', cle);
    const { GET } = await import('../indexnow-key.txt/route');

    expect(GET().status).toBe(404);
  });
});

describe('TCK-3021 — les deux fichiers échappent au proxy', () => {
  it.each(['/llms.txt', '/indexnow-key.txt'])('%s n’est ni localisé ni redirigé', async (chemin) => {
    const { proxy } = await import('@/proxy');
    const { NextRequest } = await import('next/server');

    expect(estCheminLocalisable(chemin)).toBe(false);
    const reponse = await proxy(new NextRequest(new URL(`${origineSite()}${chemin}`)));
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get('location')).toBeNull();
  });
});
