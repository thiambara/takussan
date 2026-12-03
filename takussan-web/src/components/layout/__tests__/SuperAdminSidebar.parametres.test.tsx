import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { SuperAdminSidebar } from '../SuperAdminSidebar';
import { servirLesFiles, SUPPORT } from './niveaux-de-console';

vi.mock('next/navigation', () => ({ usePathname: () => '/super-admin/settings' }));

const api = doublerLApi();

function colonne(gestes = SUPER_ADMIN) {
  servirLesFiles(api);
  rendre(<SuperAdminSidebar />, { gestes });
  return within(screen.getByRole('navigation'));
}

/**
 * TCK-651 (ADR-0065) puis TCK-3035 (ADR-0142 § 4) — « Paramètres » a trois onglets : Plateforme (le catalogue, seul
 * lieu de la portée `global`), Fonctions activables, Intégrations. L'éditeur brut `/super-admin/settings/global`
 * (TCK-648) a disparu : aucun lien n'y mène, pour aucun niveau.
 */
describe('SuperAdminSidebar — Paramètres', () => {
  it.each([['super_admin', SUPER_ADMIN], ['support', SUPPORT]] as const)(
    'un %s ne trouve aucun lien vers l’éditeur brut supprimé',
    async (_niveau, gestes) => {
      const nav = colonne(gestes);
      const cibles = nav.queryAllByRole('link').map((lien) => lien.getAttribute('href'));
      expect(cibles.length).toBeGreaterThan(0);
      expect(cibles).not.toContain('/super-admin/settings/global');
      expect(nav.queryByRole('link', { name: 'Paramètres globaux' })).not.toBeInTheDocument();
      await api.auRepos();
    },
  );

  it('un super_admin trouve « Paramètres » et ses trois onglets, « Plateforme » courant sur /settings', async () => {
    const nav = colonne();

    const parametres = nav.getByRole('link', { name: 'Paramètres' });
    expect(parametres).toHaveAttribute('href', '/super-admin/settings');
    const bloc = within(parametres.parentElement as HTMLElement);
    expect(bloc.getAllByRole('link').slice(1).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Plateforme', '/super-admin/settings'],
      ['Fonctions activables', '/super-admin/feature-flags'],
      ['Intégrations', '/super-admin/integrations'],
    ]);
    // La page courante est portée par l'onglet, pas par l'entrée (deux liens vers le même `href`).
    expect(bloc.getByRole('link', { name: 'Plateforme' })).toHaveAttribute('aria-current', 'page');
    expect(parametres).not.toHaveAttribute('aria-current');
    expect(parametres.className).toContain('bg-sidebar-primary');
    await api.auRepos();
  });

  it('un support ne voit pas « Paramètres » : `admin/settings` ne déclare aucun geste', async () => {
    expect(colonne(SUPPORT).queryByRole('link', { name: 'Paramètres' })).not.toBeInTheDocument();
    await api.auRepos();
  });
});
