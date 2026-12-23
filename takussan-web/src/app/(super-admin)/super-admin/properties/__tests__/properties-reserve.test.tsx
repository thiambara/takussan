/**
 * TCK-3053 (AC1, AC9) — « Biens » est réservée au `super_admin`. Un `support` ou un `viewer` lit « Réservé », et AUCUNE
 * lecture ne part — ni `/api/properties` (l'espace d'agence), ni `/api/admin/properties` — ; jamais « Aucun bien à
 * afficher ». La page serveur passe la garde avant de rendre le catalogue.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { CatalogueDesBiens } from '@/components/admin/super/biens/CatalogueDesBiens';
import { COMPTE, SUPPORT, VIEWER } from '@/components/admin/super/moderation/__tests__/donnees';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/properties' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown, motifs: [] as string[] }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({
  garderPageDeConsole: async (motif: string) => {
    garde.motifs.push(motif);
    return garde.reponse;
  },
}));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });

const lecturesDesBiens = () => api.appels().filter((a) => a.chemin.startsWith('/api/properties') || a.chemin.startsWith('/api/admin/properties'));

describe('AC1 — support et viewer : « Réservé », aucune lecture des biens', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ] as const)('%s', async (_nom, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <CatalogueDesBiens />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes, url: 'filter%5Bpublic%5D=1' },
    );
    expect(screen.getByText(/Cette page est réservée/)).toBeInTheDocument();
    await api.auRepos();
    expect(lecturesDesBiens()).toEqual([]);
    expect(screen.queryByText(/Aucun bien/)).toBeNull();
  });
});

describe('AC1, AC9 — la page serveur se garde avant toute lecture', () => {
  it('garde sous `/super-admin/properties`, puis le catalogue ; titre « Biens · Console Takussan »', async () => {
    const page = await import('../page');
    garde.reponse = <p>Réservé</p>;
    expect(((await page.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await page.default()) as { type: unknown }).type).toBe(CatalogueDesBiens);
    expect(garde.motifs).toEqual(['/super-admin/properties', '/super-admin/properties']);
    expect((await page.generateMetadata()).title).toBe('Biens · Console Takussan');
  });
});
