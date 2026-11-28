import { describe, expect, it } from 'vitest';

import robots from '../robots';
import { origineSite } from '@/lib/alternates';
import { estCheminLocalisable } from '@/i18n/routing';

/**
 * TCK-431 · AC2 — `robots.txt` renvoie au sitemap et ferme les surfaces internes.
 *
 * Le test s'exerce sur l'objet que Next sérialise, pas sur une réponse HTTP : c'est le seul
 * artefact que le code de ce dépôt produise. Ce que Next en fait — `Disallow: <chemin>` par ligne,
 * `Sitemap: <url>` en fin de fichier — est figé par le sérialiseur du framework
 * (`resolve-route-data.js`), et le tester reviendrait à tester Next.
 */
describe('robots.txt', () => {
  const sortie = robots();

  it('déclare une directive Sitemap ABSOLUE', () => {
    // Un `Sitemap:` relatif n'est pas suivi. AC1 en dépend : sans cette ligne, le sitemap n'a
    // aucun chemin d'entrée depuis un moteur.
    expect(sortie.sitemap).toBe(`${origineSite()}/sitemap.xml`);
    expect(String(sortie.sitemap)).toMatch(/^https?:\/\//);
  });

  const regles = Array.isArray(sortie.rules) ? sortie.rules : [sortie.rules!];
  const interdits = regles.flatMap((r) =>
    Array.isArray(r.disallow) ? r.disallow : r.disallow ? [r.disallow] : [],
  );

  it('s’adresse à tous les agents et autorise la racine', () => {
    expect(regles[0]!.userAgent).toBe('*');
    expect(regles[0]!.allow).toBe('/');
  });

  /**
   * TCK-3021 · AC2 (ADR-0141 § 4) — un bloc PAR robot nommé, chacun admis et portant les MÊMES
   * interdictions : un robot qui trouve son nom n'applique que son bloc, et un bloc sans `Disallow`
   * lui ouvrirait la console. Éprouvé sur le texte sérialisé par Next, pas seulement sur l'objet.
   */
  describe('TCK-3021 · AC2 — les robots de recherche et d’IA, nommés', () => {
    const NOMMES = [
      'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
      'PerplexityBot', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'CCBot',
    ];

    it.each(NOMMES)('%s a son bloc, `Allow: /` et toutes les interdictions de `*`', async (robot) => {
      const { resolveRobots } = await import('next/dist/build/webpack/loaders/metadata/resolve-route-data');
      const blocs = resolveRobots(sortie).trim().split(/\n\s*\n/);
      const sien = blocs.filter((b) => b.split('\n').includes(`User-Agent: ${robot}`));
      const etoile = blocs.find((b) => b.startsWith('User-Agent: *'))!;
      const interdits = (b: string) => b.split('\n').filter((l) => l.startsWith('Disallow:'));

      expect(sien, robot).toHaveLength(1);
      // Un bloc d'un seul robot : deux `User-Agent` dans un groupe ne sont pas « un bloc par robot ».
      expect(sien[0]!.split('\n').filter((l) => l.startsWith('User-Agent:'))).toHaveLength(1);
      expect(sien[0]!.split('\n')).toContain('Allow: /');
      expect(interdits(sien[0]!)).toEqual(interdits(etoile));
      expect(interdits(etoile).length).toBeGreaterThan(0);
    });

    it('la ligne `Sitemap:` est absolue, dans le texte servi', async () => {
      const { resolveRobots } = await import('next/dist/build/webpack/loaders/metadata/resolve-route-data');
      expect(resolveRobots(sortie)).toContain(`Sitemap: ${origineSite()}/sitemap.xml\n`);
    });
  });

  it.each(['/app', '/admin', '/super-admin', '/api'])(
    'interdit %s — la disparition de l’un des quatre fait rougir',
    (chemin) => {
      // TCK-926 — deux règles par segment, ancrées : le segment, et ce qu'il contient.
      expect(interdits).toContain(`${chemin}/`);
      expect(interdits).toContain(`${chemin}$`);
    },
  );

  it.each(['/auth', '/onboarding', '/publish', '/maintenance'])(
    'interdit aussi %s',
    (chemin) => {
      expect(interdits).toContain(`${chemin}/`);
      expect(interdits).toContain(`${chemin}$`);
    },
  );

  it('n’interdit pas /_next — un moteur doit charger le CSS et le JS', () => {
    expect(interdits).not.toContain('/_next');
  });

  it('n’interdit AUCUN chemin public, préfixé de langue ou non', () => {
    for (const public_ of ['/', '/fr', '/en/properties', '/wo/agencies/x', '/playground']) {
      const bloquant = interdits.find((i) => public_.startsWith(i));
      expect(bloquant, `« ${public_} » serait bloqué par « ${bloquant} »`).toBeUndefined();
    }
  });

  describe('les deux fichiers survivent au proxy — TCK-434', () => {
    /*
     * ⚠️ **La famille de défauts la plus coûteuse de ce lot : une URL perdue par le proxy, sans
     * qu'aucune garde ne rougisse.** Next sert ses fichiers de métadonnées sur des URL RACINE ;
     * celles qui ne portent pas d'extension (`/opengraph-image`, `/icon`) sont redirigées vers
     * `/fr/…`, où aucune route ne les sert — 404 silencieux.
     *
     * `/sitemap.xml` et `/robots.txt` y échappent parce qu'ils portent une extension, et
     * `estCheminLocalisable` l'exclut sur le DERNIER segment. Ce n'est pas une propriété qu'on
     * peut supposer : elle vit dans `src/i18n/routing.ts`, hors de ce ticket, et la resserrer
     * casserait les deux fichiers d'un coup. On l'éprouve donc sur la RÈGLE, pas sur une lecture.
     *
     * Mesuré en plus par HTTP sur `next start` le 2026-08-27 : `/sitemap.xml` → 200
     * `application/xml`, `/robots.txt` → 200 `text/plain`, sans redirection.
     */
    it.each(['/sitemap.xml', '/robots.txt'])('%s n’est pas un chemin localisable', (chemin) => {
      expect(estCheminLocalisable(chemin)).toBe(false);
    });

    it('le proxy ne les redirige pas', async () => {
      const { proxy } = await import('@/proxy');
      const { NextRequest } = await import('next/server');
      for (const chemin of ['/sitemap.xml', '/robots.txt']) {
        const reponse = await proxy(new NextRequest(new URL(`${origineSite()}${chemin}`)));
        expect(reponse.status, chemin).toBe(200);
        expect(reponse.headers.get('location'), chemin).toBeNull();
      }
    });

    it('l’URL que `robots.txt` ANNONCE n’est pas redirigée non plus', async () => {
      // La directive `Sitemap:` est le seul chemin d'entrée d'un moteur vers le sitemap. Une URL
      // annoncée qui redirigerait vaudrait une directive absente.
      const { proxy } = await import('@/proxy');
      const { NextRequest } = await import('next/server');
      const reponse = await proxy(new NextRequest(new URL(String(sortie.sitemap))));
      expect(reponse.status).toBe(200);
      expect(reponse.headers.get('location')).toBeNull();
    });
  });

  it('n’interdit pas /playground — sinon son `noindex` ne serait jamais lu', () => {
    // Les deux mécanismes ne s'additionnent pas : un moteur qui a l'interdiction de charger l'URL
    // ne voit pas le `robots: { index: false }` qu'elle porte, et peut l'indexer sans description
    // depuis un lien externe.
    expect(interdits).not.toContain('/playground');
  });
});
