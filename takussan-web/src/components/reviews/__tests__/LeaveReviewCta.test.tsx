import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
// `withIntl` charge le VRAI `fr.json` : depuis TCK-292 ce composant passe par next-intl, et
// `messages={{}}` (ou l'absence de provider) rendrait la CLÉ. Assertions inchangées.
import { withIntl } from '@/test/intl';
import { LeaveReviewCta } from '../LeaveReviewCta';

describe('<LeaveReviewCta>', () => {
  it('ouvre « Mes avis », onglet « à laisser » : la page publique d’un bien loué n’a pas de formulaire (TCK-4064)', () => {
    render(withIntl(<LeaveReviewCta propertyTitle="Villa Nord Dakar" />));

    const link = screen.getByRole('link', { name: /laisser un avis/i });
    expect(link).toHaveAttribute('href', '/app/profile/reviews?onglet=a-laisser');
    expect(screen.getByText(/Villa Nord Dakar/)).toBeInTheDocument();
  });

  it('falls back to the generic prompt when no context is provided', () => {
    render(withIntl(<LeaveReviewCta />));
    expect(
      screen.getByText(/aide les prochains locataires/i),
    ).toBeInTheDocument();
  });

  it('uses the caller-provided context when present', () => {
    render(withIntl(<LeaveReviewCta context="Votre séjour est terminé." />));
    expect(screen.getByText('Votre séjour est terminé.')).toBeInTheDocument();
  });
});
