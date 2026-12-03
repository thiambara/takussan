import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { SuperAdminSidebar } from '../SuperAdminSidebar';
import { servirLesFiles, SUPPORT } from './niveaux-de-console';

vi.mock('next/navigation', () => ({ usePathname: () => '/super-admin/tags/proposals' }));

const api = doublerLApi();

function colonne(gestes = SUPER_ADMIN) {
  servirLesFiles(api);
  rendre(<SuperAdminSidebar />, { gestes });
  return within(screen.getByRole('navigation'));
}

/**
 * TCK-633 (AC5) puis TCK-3035 (ADR-0142 § 4) — les files de propositions vivent dans « Référentiels », famille
 * Confiance, à quatre onglets : Équipements et tags · Quartiers · Propositions · Valeurs métier.
 */
describe('SuperAdminSidebar — Référentiels', () => {
  it('un super_admin les trouve sous « Référentiels » ; « Propositions » courant sur /tags/proposals', async () => {
    const nav = colonne();

    const referentiels = nav.getByRole('link', { name: 'Référentiels' });
    expect(referentiels).toHaveAttribute('href', '/super-admin/tags');
    const bloc = within(referentiels.parentElement as HTMLElement);
    expect(bloc.getAllByRole('link').slice(1).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Équipements et tags', '/super-admin/tags'],
      ['Quartiers', '/super-admin/geo'],
      ['Propositions', '/super-admin/tags/proposals'],
      ['Valeurs métier', '/super-admin/enums'],
    ]);
    // L'onglet actif est le seul : « Équipements et tags » (`/tags`) n'est pas allumé par préfixe.
    expect(nav.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual([
      'Propositions',
    ]);
    expect(referentiels.className).toContain('bg-sidebar-primary');
    await api.auRepos();
  });

  it('un support ne les voit pas : les routes `admin/geo`, `admin/tags` et `admin/enums` ne déclarent aucun geste', async () => {
    const nav = colonne(SUPPORT);

    for (const nom of ['Référentiels', 'Quartiers', 'Propositions', 'Valeurs métier']) {
      expect(nav.queryByRole('link', { name: nom })).not.toBeInTheDocument();
    }
    await api.auRepos();
  });
});
