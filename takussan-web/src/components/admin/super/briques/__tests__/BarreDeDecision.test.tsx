import { act, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { rendre } from '@/test/rendu';

import { BarreDeDecision } from '../BarreDeDecision';

/**
 * Lot fidélité 5 — au téléphone, au repos, la phrase de la barre n'est lue qu'aux lecteurs d'écran (`max-md:sr-only`)
 * QUE si tous les verbes sont actifs : c'est l'écran que dessine la maquette. Dès qu'un verbe est désactivé, ou que
 * la phrase porte une raison, elle reste visible — un bouton grisé sans raison lisible est une régression d'usage.
 */
const phrase = () => screen.getByText(/l’approbation attend|Dossier complet/u).closest('[data-phrase-de-la-barre]') as HTMLElement;

describe('BarreDeDecision — la phrase au téléphone (lot fidélité 5)', () => {
  it('au repos, deux verbes actifs : la phrase passe en sr-only au téléphone (la maquette)', () => {
    rendre(
      <BarreDeDecision
        message="Dossier complet : 3 pièces sur 3."
        actions={
          <>
            <button type="button">Rejeter…</button>
            <button type="button">Vérifier…</button>
          </>
        }
      />,
    );
    expect(phrase()).toHaveClass('max-md:sr-only');
    expect(phrase()).not.toHaveAttribute('data-visible-au-telephone');
  });

  it('un verbe désactivé : la phrase reste visible, et redevient sr-only quand il se réactive', () => {
    function Barre() {
      const [bloque, setBloque] = useState(true);
      return (
        <>
          <BarreDeDecision
            message="KYC non vérifié : l’approbation attend."
            actions={
              <>
                <button type="button">Refuser…</button>
                {/* Enveloppé, comme sous `<Geste>` : la barre lit le DOM, pas ses props. */}
                <span>
                  <button type="button" disabled={bloque}>
                    Approuver…
                  </button>
                </span>
              </>
            }
          />
          <button type="button" onClick={() => setBloque(false)}>
            débloquer
          </button>
        </>
      );
    }
    rendre(<Barre />);
    expect(phrase()).not.toHaveClass('max-md:sr-only');
    expect(phrase()).toHaveAttribute('data-visible-au-telephone');

    act(() => screen.getByRole('button', { name: 'débloquer' }).click());
    expect(phrase()).toHaveClass('max-md:sr-only');
  });

  it('une phrase qui porte une raison (`raison`) reste visible, même verbes actifs', () => {
    rendre(
      <BarreDeDecision
        raison
        message="KYC non vérifié : l’approbation attend."
        actions={<button type="button">Refuser…</button>}
      />,
    );
    expect(phrase()).not.toHaveClass('max-md:sr-only');
  });

  it('hors du repos (confirmer), la phrase est toujours visible', () => {
    rendre(<BarreDeDecision mode="confirmer" message="Dossier complet : la conséquence." actions={<button type="button">Vérifier</button>} />);
    expect(phrase()).not.toHaveClass('max-md:sr-only');
  });
});
