/** TCK-4081 — à grande police, la mention passe sous l'émetteur ou la marque : jamais dessus, jamais à sa place. */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { withIntl } from '@/test/intl';
import { EnTeteDeLien } from '../EnTeteDeLien';

describe('EnTeteDeLien à grande police', () => {
  it('le nom de l’agence garde 7 rem, et la ligne se replie dans un en-tête sans hauteur fixe', () => {
    render(withIntl(<EnTeteDeLien emetteur="Dakar Immo" mention="Paiement sécurisé" />));
    const nom = screen.getByText('Dakar Immo');
    expect(nom).toHaveClass('min-w-28');
    expect(nom.parentElement).toHaveClass('flex-wrap');
    expect(screen.getByRole('banner')).toHaveClass('min-h-14');
    expect(screen.getByRole('banner')).not.toHaveClass('h-14');
  });

  it('la marque garde sa largeur à côté de la mention', () => {
    render(withIntl(<EnTeteDeLien mention="Lien personnel" />));
    expect(screen.getByText('Lien personnel').previousElementSibling).toHaveClass('min-w-fit');
  });
});
