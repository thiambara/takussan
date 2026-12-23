import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { origineSite } from '@/lib/alternates';
import { DonneesStructurees } from '@/lib/jsonld';
import {
  CHEMIN_DU_LOGO,
  analyserComptesSociaux,
  comptesSociaux,
  jsonLdOrganisation,
} from '@/lib/jsonld-site';

/**
 * TCK-3020 — l'`Organization` porte un logo SERVI et, par configuration seulement, ses comptes
 * sociaux (ADR-0141 § 7, dette D-74). AC1 : sans la variable, pas de `sameAs` ; avec deux URL,
 * les deux ; une troisième non `https://` est refusée — jamais émise.
 */

const INSTAGRAM = 'https://www.instagram.com/exemple-de-test';
const TIKTOK = 'https://www.tiktok.com/@exemple-de-test';

/** Le bloc tel que le layout public l'écrit dans le HTML. */
function htmlDuBloc(sameAs?: readonly string[]): string {
  return renderToStaticMarkup(
    <DonneesStructurees donnees={sameAs === undefined ? jsonLdOrganisation('fr') : jsonLdOrganisation('fr', sameAs)} />,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Organization — logo (TCK-3020)', () => {
  it('pointe un fichier qui EXISTE dans `public/`, en URL absolue sans langue', () => {
    const organisation = jsonLdOrganisation('fr', []);
    expect(organisation.logo).toBe(`${origineSite()}${CHEMIN_DU_LOGO}`);
    expect(existsSync(join(process.cwd(), 'public', CHEMIN_DU_LOGO))).toBe(true);
  });
});

describe('Organization — sameAs par configuration (AC1, D-74)', () => {
  it('sans la variable, le HTML ne contient pas `sameAs`', () => {
    vi.stubEnv('COMPTES_SOCIAUX', undefined);
    expect(htmlDuBloc()).not.toContain('sameAs');
  });

  it('variable VIDE ou faite de blancs : pas de `sameAs` non plus', () => {
    vi.stubEnv('COMPTES_SOCIAUX', '  ,  ');
    expect(htmlDuBloc()).not.toContain('sameAs');
  });

  it('avec deux URL https, le HTML les contient toutes les deux ; une troisième en http est refusée', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('COMPTES_SOCIAUX', `${INSTAGRAM}, ${TIKTOK},http://www.facebook.com/exemple-de-test`);

    const html = htmlDuBloc();
    const json = JSON.parse(html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')) as {
      sameAs: string[];
    };

    expect(json.sameAs).toEqual([INSTAGRAM, TIKTOK]);
    expect(html).not.toContain('facebook');
    // Rejetée BRUYAMMENT : le journal nomme la variable et la valeur.
    expect(erreur).toHaveBeenCalledTimes(1);
    expect(String(erreur.mock.calls[0]?.[0])).toContain('COMPTES_SOCIAUX');
    expect(String(erreur.mock.calls[0]?.[0])).toContain('http://www.facebook.com/exemple-de-test');
  });

  it.each([
    'http://www.instagram.com/x',
    'www.instagram.com/x',
    'instagram.com',
    'https:www.instagram.com/x',
    'HTTPS://www.instagram.com/x',
    'javascript:alert(1)',
    'ftp://exemple.test',
    'https://',
  ])('une valeur non `https://` n’est JAMAIS émise : « %s »', (valeur) => {
    expect(analyserComptesSociaux(`${INSTAGRAM} ${valeur}`)).toEqual({
      retenues: [INSTAGRAM],
      refusees: [valeur],
    });
  });

  it('une adresse répétée n’est émise qu’une fois', () => {
    expect(analyserComptesSociaux(`${INSTAGRAM},${INSTAGRAM}`).retenues).toEqual([INSTAGRAM]);
  });

  it('se lit À L’APPEL : changer la variable change la sortie sans recharger le module', () => {
    vi.stubEnv('COMPTES_SOCIAUX', INSTAGRAM);
    expect(comptesSociaux()).toEqual([INSTAGRAM]);
    vi.stubEnv('COMPTES_SOCIAUX', '');
    expect(comptesSociaux()).toEqual([]);
  });
});
