import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (cle: string) => cle,
}));

/**
 * TCK-926 (P34.05) — un passage interdit aux robots déclare AUSSI `noindex`.
 *
 * `Disallow` empêche l'exploration, pas l'indexation : une URL interdite mais liée de l'extérieur
 * peut rester dans un index, sans description (en-tête de `src/app/robots.ts`). `/app` et `/auth`
 * portaient déjà `noindex` ; ces cinq-là non, et `/publish` n'avait ni l'un ni l'autre sur
 * `master`. Le test lit la métadonnée que Next sert, pas le texte du fichier.
 */
type Module = { metadata?: Metadata; generateMetadata?: () => Promise<Metadata> };

const PASSAGES: Record<string, () => Promise<Module>> = {
  '/publish': () => import('../publish/layout'),
  '/onboarding': () => import('../onboarding/layout'),
  '/invitations': () => import('../invitations/layout'),
  '/maintenance': () => import('../maintenance/page'),
  '/super-admin': () => import('../(super-admin)/super-admin/layout'),
};

describe('noindex des passages interdits — TCK-926', () => {
  it.each(Object.keys(PASSAGES))('%s déclare robots: { index: false, follow: false }', async (passage) => {
    const charge = await PASSAGES[passage]!();
    const metadonnees = charge.generateMetadata ? await charge.generateMetadata() : charge.metadata;
    expect(metadonnees?.robots).toEqual({ index: false, follow: false });
  });
});

/**
 * TCK-3028 (ADR-0141 § 1) — l'envers de la garde : les pages de lieu ne sont PAS des passages interdits. Fermées aux
 * robots par `robots.txt`, elles ne pourraient être ni lues ni désindexées sous le seuil (le `noindex` d'une page
 * interdite n'est jamais vu) : `/places` et `/properties` restent hors de `CHEMINS_INTERDITS_AUX_ROBOTS`.
 */
describe('les pages de lieu restent ouvertes aux robots — TCK-3028', () => {
  it('ni /places ni /properties ne sont des chemins interdits', async () => {
    const { CHEMINS_INTERDITS_AUX_ROBOTS } = await import('@/lib/sitemap');
    expect(CHEMINS_INTERDITS_AUX_ROBOTS.some((c) => /^\/(places|properties)(\/|$)/.test(c))).toBe(false);
  });
});
