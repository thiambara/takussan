import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { cibleDeLigne } from '@/lib/focus-de-ligne';
import { rendreLeHook } from '@/test/rendu';

import { useFocusFinal } from '../useFocusFinal';

/** P306.02 — la réponse de l'écriture peut précéder la peinture de la relecture : la ligne retirée est encore à l'écran. */
it.each(['declencheur', 'ligne'] as const)('une ligne retirée mais encore peinte ne reprend pas le focus (%s)', (retour) => {
  render(
    <>
      <button {...cibleDeLigne('essai', 1)}>Un</button>
      <button {...cibleDeLigne('essai', 2)} disabled>Deux</button>
      <button {...cibleDeLigne('essai', 3)}>Trois</button>
    </>,
  );
  const { result } = rendreLeHook(() => useFocusFinal('essai', retour));
  result.current.retenir(1);
  expect(result.current.finalFocus()).toBe(retour === 'ligne' ? screen.getByText('Un') : true);

  result.current.marquerPartie();
  // « Deux » est désactivée : elle se saute.
  expect(result.current.finalFocus()).toBe(screen.getByText('Trois'));
});
