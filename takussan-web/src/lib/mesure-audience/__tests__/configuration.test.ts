import { afterEach, describe, expect, it, vi } from 'vitest';

import { analyserConfigurationMesureAudience, configurationMesureAudience } from '../configuration';

/** TCK-3024 — sans configuration, aucun script ; une configuration mal formée n'est jamais devinée. */
const SCRIPT = 'https://stats.takussan.com/script.js';
const SITE = '6F1C2A3B-4D5E-4F60-8A7B-9C0D1E2F3A4B';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('analyserConfigurationMesureAudience', () => {
  it('rend la configuration quand les deux clés sont bien formées', () => {
    expect(analyserConfigurationMesureAudience({ scriptUrl: ` ${SCRIPT} `, siteId: SITE })).toEqual({
      configuration: { src: SCRIPT, siteId: SITE.toLowerCase() },
      refus: null,
    });
  });

  it('absentes ou vides : rien, et sans bruit (développement, CI)', () => {
    expect(analyserConfigurationMesureAudience({ scriptUrl: undefined, siteId: undefined })).toEqual({ configuration: null, refus: null });
    expect(analyserConfigurationMesureAudience({ scriptUrl: '', siteId: '  ' })).toEqual({ configuration: null, refus: null });
  });

  it.each([
    ['une seule clé', { scriptUrl: SCRIPT, siteId: '' }],
    ['http:// hors de la boucle locale', { scriptUrl: 'http://stats.takussan.com/script.js', siteId: SITE }],
    ['pas un .js', { scriptUrl: 'https://stats.takussan.com/', siteId: SITE }],
    ['des identifiants dans l’URL', { scriptUrl: 'https://a:b@stats.takussan.com/script.js', siteId: SITE }],
    ['une requête', { scriptUrl: 'https://stats.takussan.com/script.js?x=1', siteId: SITE }],
    ['pas une URL', { scriptUrl: 'stats.takussan.com/script.js', siteId: SITE }],
    ['un identifiant qui n’est pas un UUID', { scriptUrl: SCRIPT, siteId: 'takussan' }],
  ])('refuse %s', (_cas, sources) => {
    const { configuration, refus } = analyserConfigurationMesureAudience(sources);
    expect(configuration).toBeNull();
    expect(refus).toMatch(/UMAMI_(SCRIPT_URL|WEBSITE_ID)/);
  });

  it('admet http:// vers la boucle locale (essai sur le poste)', () => {
    expect(analyserConfigurationMesureAudience({ scriptUrl: 'http://127.0.0.1:3911/script.js', siteId: SITE }).configuration).not.toBeNull();
  });
});

describe('configurationMesureAudience', () => {
  it('lit UMAMI_SCRIPT_URL et UMAMI_WEBSITE_ID à l’appel', () => {
    vi.stubEnv('UMAMI_SCRIPT_URL', SCRIPT);
    vi.stubEnv('UMAMI_WEBSITE_ID', SITE);
    expect(configurationMesureAudience()).toEqual({ src: SCRIPT, siteId: SITE.toLowerCase() });
    vi.stubEnv('UMAMI_SCRIPT_URL', '');
    expect(configurationMesureAudience()).toBeNull();
  });

  it('journalise un refus en nommant la clé, sans lever', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('UMAMI_SCRIPT_URL', 'http://stats.takussan.com/script.js');
    vi.stubEnv('UMAMI_WEBSITE_ID', SITE);
    expect(configurationMesureAudience()).toBeNull();
    expect(String(erreur.mock.calls[0]?.[0])).toContain('UMAMI_SCRIPT_URL');
  });
});
