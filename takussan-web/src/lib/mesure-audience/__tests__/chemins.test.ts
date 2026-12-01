import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

import { cheminMesurable, referentExterne, SECTIONS_NON_MESUREES, urlMesuree } from '../chemins';

/** TCK-3024 — ce que la mesure d'audience a le droit de compter (ADR-0141 § 6). */
describe('cheminMesurable', () => {
  it.each(['/fr', '/fr/', '/en', '/wo/properties', '/fr/properties/villa-almadies', '/fr/agencies/dakar-immo', '/en/legal/privacy'])(
    '%s est mesuré',
    (chemin) => expect(cheminMesurable(chemin)).toBe(true),
  );

  it.each([
    '/app',
    '/app/properties',
    '/super-admin',
    '/auth/login',
    '/onboarding',
    '/publish',
    '/invitations/abc',
    '/api/auth/me',
    '/fr/share/jeton',
    '/fr/pay/jeton',
    '/en/claim/jeton',
    '/fr/fil/a/jeton',
    '/fr/account',
    '/fr/bookings',
    '/fr/favorites/shared',
    '/fr/notifications/unsubscribe',
    '/fr/search-alerts/confirm',
    '/fr/compare',
    '/fr/playground',
    '/zz/properties',
    '',
    'fr',
  ])("%s n'est pas mesuré", (chemin) => expect(cheminMesurable(chemin)).toBe(false));

  it("n'est jamais vrai sans chemin", () => {
    expect(cheminMesurable(null)).toBe(false);
    expect(cheminMesurable(undefined)).toBe(false);
  });

  const PUBLIC = join(process.cwd(), 'src', 'app', '[locale]', '(public)');

  /** Les dossiers de route sous le groupe public, `__tests__` exclus. */
  function dossiers(racine: string): string[] {
    return readdirSync(racine, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== '__tests__')
      .flatMap((e) => [join(racine, e.name), ...dossiers(join(racine, e.name))]);
  }

  /** Le chemin d'URL d'un dossier : sans groupes `(…)`, un segment dynamique remplacé par une valeur. */
  function url(dossier: string): string {
    const segments = relative(PUBLIC, dossier)
      .split(sep)
      .filter((s) => !/^\(.*\)$/.test(s))
      .map((s) => (s.startsWith('[') ? 'valeur' : s));
    return `/fr/${segments.join('/')}`;
  }

  it('toute page à jeton du groupe public (segment [token]) est écartée — une page neuve aussi', () => {
    const aJeton = dossiers(PUBLIC).filter((d) => /\[token\]$/.test(d));
    // Non-vacuité : les quatre d'aujourd'hui (share, pay, claim, fil/a) au moins.
    expect(aJeton.length).toBeGreaterThanOrEqual(4);
    for (const d of aJeton) expect(cheminMesurable(url(d)), url(d)).toBe(false);
  });

  it('chaque section écartée existe encore (une liste périmée ne garde rien)', () => {
    for (const s of SECTIONS_NON_MESUREES) expect(existsSync(join(PUBLIC, s)), s).toBe(true);
  });
});

describe('urlMesuree', () => {
  it('garde le chemin seul sans campagne', () => {
    expect(urlMesuree('/fr/properties', '?city=dakar&token=abc')).toBe('/fr/properties');
  });

  it('garde les seuls utm_*', () => {
    expect(urlMesuree('/fr', '?utm_source=whatsapp&email=a%40b.sn&utm_campaign=lancement')).toBe(
      '/fr?utm_source=whatsapp&utm_campaign=lancement',
    );
  });
});

describe('referentExterne', () => {
  const SITE = 'https://www.takussan.com';

  it("réduit un site extérieur à son origine", () => {
    expect(referentExterne('https://www.google.com/search?q=villa+dakar', SITE)).toBe('https://www.google.com');
  });

  it('écarte le même site, une adresse vide ou illisible, un schéma exotique', () => {
    expect(referentExterne(`${SITE}/fr/pay/jeton`, SITE)).toBe('');
    expect(referentExterne('', SITE)).toBe('');
    expect(referentExterne('pas une url', SITE)).toBe('');
    expect(referentExterne('android-app://com.google.android.gm/', SITE)).toBe('');
  });
});
