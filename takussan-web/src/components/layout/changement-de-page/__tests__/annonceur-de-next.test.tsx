/**
 * ADR-0156 — la coque se tait quand Next vient de dire le titre : elle lit pour cela la région INTERNE de Next. Ce test
 * monte le vrai composant ; rouge après une montée de version, il dit que cette région a changé de forme.
 */
import { act, render } from '@testing-library/react';
import { AppRouterAnnouncer } from 'next/dist/client/components/app-router-announcer';
import { expect, it } from 'vitest';

import { annonceurDeNext } from '../useAnnonceDeLaPage';

const arbre = (segment: string) => [segment, {}] as unknown as Parameters<typeof AppRouterAnnouncer>[0]['tree'];

it('la région de Next se lit, et porte le titre de la page neuve', async () => {
  expect(annonceurDeNext()).toBeNull();
  document.title = 'Clients';
  const vue = render(<AppRouterAnnouncer tree={arbre('customers')} />);
  document.title = 'Awa Diop';
  await act(async () => vue.rerender(<AppRouterAnnouncer tree={arbre('fiche')} />));
  expect(annonceurDeNext()?.textContent).toBe('Awa Diop');
});
