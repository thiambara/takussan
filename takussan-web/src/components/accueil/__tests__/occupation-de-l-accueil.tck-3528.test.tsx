/** TCK-3528 (P300.05) — à l'accueil de l'agence, la ligne sous le taux d'occupation dit la base du taux. */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

import { chiffresDuMois } from '@/lib/accueil/chiffres-du-mois';
import { withIntl, type LocaleDeTest } from '@/test/intl';

import { CeMois } from '../CeMois';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

/** Un bien « Disponible » sous bail actif : aucun bien au statut « Loué », et pourtant 100 % d'occupation. */
const UN_BAIL_SUR_UN_BIEN_DISPONIBLE = {
  properties_total: 1,
  properties_rented: 0,
  properties_available: 1,
  leases_active: 1,
  occupancy_rate_percent: 100,
  occupancy_occupied_count: 1,
  occupancy_eligible_count: 1,
};

const rendre = (metrics: Record<string, unknown>, kpis: Parameters<typeof chiffresDuMois>[0]['kpis'] = [], locale: LocaleDeTest = 'fr') => {
  const { container } = render(
    withIntl(<CeMois chiffres={chiffresDuMois({ persona: 'admin-agence', role: 'agency_admin', metrics, kpis, agenceStandard: true })} rapport={null} />, locale),
  );
  return container.textContent?.replace(/\s/g, ' ') ?? '';
};

describe('TCK-3528 — l’occupation de l’accueil', () => {
  it('un bien « Disponible » sous bail actif : 100 % et « 1 bien loué sur 1 en location », jamais « aucun bien loué »', () => {
    const dit = rendre(UN_BAIL_SUR_UN_BIEN_DISPONIBLE);
    expect(dit).toMatch(/100 ?%/);
    expect(dit).toContain('1 bien loué sur 1 en location');
    expect(dit).not.toContain('aucun bien loué');
  });

  it('l’indicateur « Biens loués » choisi par l’agence garde son compte', () => {
    const dit = rendre({ ...UN_BAIL_SUR_UN_BIEN_DISPONIBLE, properties_rented: 7 }, [{ metric: 'properties_rented', label: 'Biens loués', format: 'number' }]);
    expect(dit).toContain('7');
    expect(dit).not.toContain('en location');
  });

  it('l’anglais reprend la phrase du rapport, et le wolof garde le texte français', () => {
    expect(rendre(UN_BAIL_SUR_UN_BIEN_DISPONIBLE, [], 'en')).toContain('1 property let out of 1 for rent');
    // Le wolof n'a pas de catégorie `one` (CLDR) : le même texte y rend « 1 biens loués », comme au rapport.
    expect(rendre(UN_BAIL_SUR_UN_BIEN_DISPONIBLE, [], 'wo')).toMatch(/loués? sur 1 en location/);
  });
});
