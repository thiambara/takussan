/**
 * TCK-3059 (ADR-0142 § 5, ADR-0114 § 2 amendé) — AC2 : **jamais le contenu des messages**. L'encadré « Le contenu des
 * messages n'est pas consultable depuis la console. » est dans CHAQUE dossier (à traiter comme traité), et la page
 * n'émet aucune requête vers une route de messagerie (`/api/conversations/*`) : l'espion est le journal de l'API
 * simulée, au niveau de `fetch` (il voit `appelBff`, `apiRequest` et `apiFetch`).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { COMPTE, SUPER } from '../../__tests__/donnees';
import { FileDesConversations } from '../FileDesConversations';
import { GROUPE_TRAITE, pageDeFils, SACRE_COEUR, SALY } from './donnees';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/moderation/conversations' };
});

const api = doublerLApi();
api.sur('GET', '/api/admin/moderation/dossiers', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 1, counts: { property: 1, review: 1 } } });
api.sur('GET', '/api/admin/conversation-reports', ({ requete }) =>
  requete.get('filter[status]') === 'handled' ? pageDeFils([GROUPE_TRAITE]) : pageDeFils([SACRE_COEUR, SALY]),
);

const ENCADRE = 'Le contenu des messages n’est pas consultable depuis la console. Vous voyez le signalement, ses auteurs et le fil, jamais ce qui s’y est écrit.';
/** Les seules routes que la page a le droit de lire. */
const PERMISES = ['/api/admin/conversation-reports', '/api/admin/moderation/dossiers'];

describe('AC2 — aucun contenu de message n’atteint la console', () => {
  it('l’encadré est dans chaque dossier, et aucune requête ne vise une route de messagerie', async () => {
    const user = userEvent.setup();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });

    for (const id of [11, 12]) {
      await user.click(within(await screen.findByTestId(`fil-${id}`)).getByRole('button'));
      const dossier = await waitFor(() => {
        const d = screen.getByTestId('conversations-dossier');
        expect(d).toHaveAttribute('data-fil', String(id));
        return d;
      });
      expect(within(dossier).getByTestId('conversations-encadre')).toHaveTextContent(ENCADRE);
    }

    await user.click(screen.getByRole('button', { name: /Traités/ }));
    const traite = await screen.findByTestId('conversations-traite');
    expect(within(traite.closest('[data-testid="conversations-dossier"]') as HTMLElement).getByTestId('conversations-encadre')).toHaveTextContent(ENCADRE);

    await api.auRepos();
    const chemins = api.appels().map((a) => a.chemin);
    expect(chemins.length).toBeGreaterThan(0);
    expect(chemins.filter((c) => c.startsWith('/api/conversations'))).toEqual([]);
    expect(chemins.filter((c) => !PERMISES.some((p) => c.startsWith(p)))).toEqual([]);
  });
});
