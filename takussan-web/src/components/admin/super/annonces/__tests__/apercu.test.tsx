import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BandeauDAnnonce } from '@/components/announcements/GlobalAnnouncementBanner';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';

import { ComposeurDAnnonce } from '../ComposeurDAnnonce';

/**
 * TCK-3055 (AC5) — l'aperçu du composeur rend le bandeau RÉEL (`BandeauDAnnonce`, la pièce de présentation de
 * `GlobalAnnouncementBanner`), à la sévérité choisie, au bureau et au téléphone ; rien avant que le titre soit écrit.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/announcements',
}));

const api = doublerLApi();
api.sur('POST', '/api/admin/announcements/audience', { data: { count: 10, public_count: 10, exact: true, computed_at: '2026-12-03T10:00:00Z' } });
api.sur('GET', '/api/admin/agencies', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });

describe('AC5 — l’aperçu', () => {
  it('rien avant le titre ; puis le bandeau réel, « Critique », au bureau ET au téléphone', async () => {
    const u = userEvent.setup();
    rendre(<ComposeurDAnnonce ouverture={{ mode: 'nouvelle' }} surFermer={() => {}} />, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
    const apercu = await screen.findByTestId('apercu-de-l-annonce');
    expect(apercu).toHaveTextContent('L’aperçu apparaît dès que le titre est écrit.');
    expect(apercu.querySelector('[data-bandeau]')).toBeNull();

    await u.type(screen.getByLabelText('Titre · français'), 'Incident Orange Money');
    await u.type(screen.getByLabelText('Texte · français'), 'Paiements retardés.');
    await u.click(within(screen.getByRole('group', { name: 'Sévérité' })).getByRole('button', { name: 'Critique' }));

    const bureau = within(screen.getByTestId('apercu-bureau')).getByText('Incident Orange Money').closest('[data-bandeau]')!;
    const telephone = within(screen.getByTestId('apercu-telephone')).getByText('Incident Orange Money').closest('[data-bandeau]')!;
    for (const bandeau of [bureau, telephone]) {
      expect(bandeau).toHaveAttribute('data-bandeau', 'apercu');
      expect(bandeau).toHaveAttribute('data-severite', 'critical');
    }
    expect(bureau).toHaveTextContent('Paiements retardés.');

    // La même pièce que le bandeau de l'application : la couleur d'une sévérité y est décidée une fois.
    const { container } = rendre(<BandeauDAnnonce severity="critical" title="t" body="b" />);
    const reel = container.querySelector('[data-bandeau="annonce"]')!;
    const fond = [...reel.classList].find((c) => c.startsWith('bg-'));
    expect(fond).toBe('bg-destructive');
    expect(bureau).toHaveClass(fond!);
  });
});
