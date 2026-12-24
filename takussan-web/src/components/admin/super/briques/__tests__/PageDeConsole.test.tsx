/** Les briques de lecture de la console (`PageDeConsole`, `EtatDeLecture`) : ce qu'une erreur fait du contenu. */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { rendre } from '@/test/rendu';

import { EtatDeLecture, PageDeConsole } from '../PageDeConsole';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/settings',
}));

const LU = { data: [] };
const reserve = new ApiError(403, { code: 'platform.ability_missing', message: 'Forbidden' });

describe('une lecture en erreur, une réponse déjà lue (P284.04, TCK-3372)', () => {
  it.each([
    ['une panne garde le contenu', new ApiError(503, null), LU, true],
    ['un 429 aussi', new ApiError(429, null), LU, true],
    ['un refus de niveau le remplace', reserve, LU, false],
    ['un autre refus le remplace', new ApiError(403, null), LU, false],
    ['une absence le remplace', new ApiError(404, null), LU, false],
    ['un premier chargement en panne n’a rien à garder', new ApiError(503, null), undefined, false],
  ])('%s', (_nom, erreur, donnee, garde) => {
    rendre(
      <EtatDeLecture chargement={false} erreur={erreur} donnee={donnee}>
        <p>contenu</p>
      </EtatDeLecture>,
    );
    expect(screen.queryAllByText('contenu')).toHaveLength(garde ? 1 : 0);
  });

  it('la page suit la même règle, et un refus de niveau la remplace entière', () => {
    const page = (erreur: unknown) => (
      <PageDeConsole title="Paramètres" lecture={{ chargement: false, erreur, donnee: LU }}>
        <p>contenu</p>
      </PageDeConsole>
    );
    const { rerender } = rendre(page(new ApiError(503, null)));
    expect(screen.getByText('contenu')).toBeInTheDocument();

    rerender(page(reserve));
    expect(screen.queryByText('contenu')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1, name: 'Paramètres' })).toBeNull();
  });
});
