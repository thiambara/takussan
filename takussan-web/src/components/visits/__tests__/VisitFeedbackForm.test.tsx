import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { withIntl } from '@/test/intl';
import { VisitFeedbackForm } from '../VisitFeedbackForm';

// ─── Mocks ───────────────────────────────────────────────────────────────────
const mutateAsync = vi.fn();

vi.mock('@/lib/queries/visits', () => ({
  useSubmitVisitFeedback: () => ({
    mutateAsync,
    isPending: false,
  }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // TCK-292 : `messages={{}}` rendrait la CLÉ et non le libellé — `withIntl` charge le VRAI
  // `fr.json`, ce qui laisse les assertions françaises de ce fichier inchangées.
  return withIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('<VisitFeedbackForm>', () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue({ data: {} });
  });

  it('renders a 5-star rating selector and a textarea', () => {
    render(wrap(<VisitFeedbackForm visitId={1} role="customer" />));

    expect(screen.getByText(/votre retour visiteur/i)).toBeInTheDocument();
    for (let n = 1; n <= 5; n++) {
      expect(screen.getByRole('button', { name: n === 1 ? '1 étoile' : `${n} étoiles` })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeInTheDocument();
  });

  it('submits the selected rating + comment with the role', async () => {
    const user = userEvent.setup();
    const onSubmitted = vi.fn();
    render(
      wrap(<VisitFeedbackForm visitId={42} role="customer" onSubmitted={onSubmitted} />),
    );

    await user.click(screen.getByRole('button', { name: /3 étoiles/i }));
    await user.type(screen.getByRole('textbox'), 'Tout nickel.');
    await user.click(screen.getByRole('button', { name: /envoyer/i }));

    expect(mutateAsync).toHaveBeenCalledWith({
      role: 'customer',
      rating: 3,
      comment: 'Tout nickel.',
    });
    expect(onSubmitted).toHaveBeenCalled();
    expect(await screen.findByText(/bien été enregistré/i)).toBeInTheDocument();
  });

  // TCK-3999 (P347.05) — une note non donnée n'est pas un cinq sur cinq (comme `AvisDuClient`).
  it.each(['customer', 'agent'] as const)('sans étoile choisie, rien ne part (%s)', async (role) => {
    const user = userEvent.setup();
    render(wrap(<VisitFeedbackForm visitId={3} role={role} />));

    for (const etoile of screen.getAllByRole('button', { name: /étoile/ })) {
      expect(etoile).toHaveAttribute('aria-pressed', 'false');
      expect(etoile).not.toHaveClass('text-warning');
    }
    await user.type(screen.getByRole('textbox'), 'Agent en retard, bien sale');
    expect(screen.getByRole('button', { name: /envoyer/i })).toBeDisabled();
    fireEvent.submit(document.querySelector('form')!);
    expect(mutateAsync).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '1 étoile' }));
    await user.click(screen.getByRole('button', { name: /envoyer/i }));
    expect(mutateAsync).toHaveBeenCalledWith({ role, rating: 1, comment: 'Agent en retard, bien sale' });
  });

  it('labels the form differently when role=agent', () => {
    render(wrap(<VisitFeedbackForm visitId={1} role="agent" />));
    expect(screen.getByText(/retour agent/i)).toBeInTheDocument();
  });

  it('shows the API error message when submission fails', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValueOnce(new Error('Feedback window has closed for this visit.'));
    render(wrap(<VisitFeedbackForm visitId={1} role="customer" />));

    await user.click(screen.getByRole('button', { name: '4 étoiles' }));
    await user.click(screen.getByRole('button', { name: /envoyer/i }));

    expect(await screen.findByText(/feedback window has closed/i)).toBeInTheDocument();
  });
});

/** TCK-1491 (P145.03) — le commentaire de retour de visite porte la borne de l'API (2000). */
describe('<VisitFeedbackForm> — bornes de l’API (TCK-1491)', () => {
  it('commentaire : maxLength 2000', () => {
    render(wrap(<VisitFeedbackForm visitId={1} role="customer" />));
    expect((document.querySelector('textarea') as HTMLTextAreaElement).maxLength).toBe(2000);
  });
});
