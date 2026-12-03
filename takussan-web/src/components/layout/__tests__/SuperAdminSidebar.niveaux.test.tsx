import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities, PlatformAbility } from '@/lib/platform-abilities';
import {
  FAMILLES_DE_CONSOLE,
  autorisationDepuis,
  type GesteDeConsole,
} from '@/lib/navigation/inventaire-console';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import { rendre } from '@/test/rendu';
import { SuperAdminSidebar } from '../SuperAdminSidebar';
import { servirLesFiles, SUPPORT, VIEWER } from './niveaux-de-console';

vi.mock('next/navigation', () => ({ usePathname: () => '/super-admin' }));

const api = doublerLApi();

/** Ce que la colonne rend pour un niveau : titres de famille et liens, dans l'ordre. */
function colonne(gestes: PlatformAbilities) {
  servirLesFiles(api);
  const { unmount } = rendre(<SuperAdminSidebar />, { gestes });
  const nav = screen.getByRole('navigation');
  const familles = [...nav.querySelectorAll(':scope > div > p')].map((p) => p.textContent);
  const liens = within(nav).queryAllByRole('link').map((a) => ({ href: a.getAttribute('href')!, nom: a.textContent }));
  unmount();
  return { familles, liens };
}

/** Le geste de chaque `href` de l'inventaire (entrées et onglets). */
const GESTE_DU_LIEN = new Map<string, GesteDeConsole>(
  FAMILLES_DE_CONSOLE.flatMap((f) =>
    f.entrees.flatMap((e) => [[e.href, e.geste] as const, ...(e.onglets ?? []).map((o) => [o.href, o.geste] as const)]),
  ),
);

function peut(gestes: PlatformAbilities) {
  const porte = new Set(gestes.abilities);
  return autorisationDepuis((g?: PlatformAbility) => (g === undefined ? gestes.level === 'super_admin' : porte.has(g)));
}

/** TCK-600 puis TCK-3035 (AC2, AC5) — la colonne ne montre à un opérateur que les familles et entrées de son niveau. */
describe('SuperAdminSidebar — filtrée par niveau', () => {
  it('un viewer : Accueil, Comptes, Plateforme ; Accueil, Rapports, Agences, Santé (État, Planificateur)', async () => {
    const { familles, liens } = colonne(VIEWER);
    expect(familles).toEqual(['Accueil', 'Comptes', 'Plateforme']);
    expect(liens.map((l) => l.nom)).toEqual([
      'Accueil',
      'Rapports',
      'Rapports',
      'Vitesse du site',
      'Agences',
      'Santé',
      'État',
      'Planificateur',
    ]);
    await api.auRepos();
  });

  it('un support : en plus Utilisateurs, Modération et les quatre entrées du Radar, jamais les alertes', async () => {
    const { familles, liens } = colonne(SUPPORT);
    const hrefs = liens.map((l) => l.href);
    expect(familles).toEqual(['Accueil', 'Comptes', 'Confiance', 'Radar', 'Plateforme']);
    for (const ouvert of ['/super-admin/users', '/super-admin/moderation', '/super-admin/radar', '/super-admin/radar/advertisers', '/super-admin/radar/collecte', '/super-admin/radar/targets', '/super-admin/radar/targets/revisions', '/super-admin/radar/observatory']) {
      expect(hrefs).toContain(ouvert);
    }
    for (const reserve of ['/super-admin/alerts', '/super-admin/settings', '/super-admin/super-admins', '/super-admin/kyc', '/super-admin/system/jobs', '/super-admin/tags/proposals']) {
      expect(hrefs).not.toContain(reserve);
    }
    await api.auRepos();
  });

  it('un super_admin voit les six familles et chaque entrée et onglet de l’inventaire, dans son ordre', async () => {
    const { familles, liens } = colonne(SUPER_ADMIN);
    expect(familles).toEqual(['Accueil', 'Comptes', 'Argent', 'Confiance', 'Radar', 'Plateforme']);
    expect(liens.map((l) => l.href)).toEqual(
      FAMILLES_DE_CONSOLE.flatMap((f) => f.entrees.flatMap((e) => [e.href, ...(e.onglets ?? []).map((o) => o.href)])),
    );
    await api.auRepos();
  });

  it.each([['viewer', VIEWER], ['support', SUPPORT], ['super_admin', SUPER_ADMIN]] as const)(
    'chaque lien rendu pour un %s mène à une page dont il porte le geste (dérivé de l’inventaire)',
    async (_niveau, gestes) => {
      const juge = peut(gestes);
      for (const { href } of colonne(gestes).liens) {
        expect(GESTE_DU_LIEN.has(href), href).toBe(true);
        expect(juge(GESTE_DU_LIEN.get(href)!), href).toBe(true);
      }
      await api.auRepos();
    },
  );

  it('« Alertes » reste au super_admin jusqu’à TCK-3039 (AC5)', async () => {
    expect(colonne(VIEWER).liens.map((l) => l.href)).not.toContain('/super-admin/alerts');
    expect(colonne(SUPPORT).liens.map((l) => l.href)).not.toContain('/super-admin/alerts');
    expect(colonne(SUPER_ADMIN).liens.map((l) => l.href)).toContain('/super-admin/alerts');
    await api.auRepos();
  });

  it('hors fournisseur de gestes, rien : le refus est le défaut', () => {
    const { unmount } = render(withIntl(<SuperAdminSidebar />));
    expect(within(screen.getByRole('navigation')).queryAllByRole('link')).toEqual([]);
    unmount();
  });
});
