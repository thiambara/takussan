import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AvisDAgenceSuspendue } from '@/components/agency/AvisDAgenceSuspendue';
import { withIntl } from '@/test/intl';

describe('AvisDAgenceSuspendue (TCK-3617)', () => {
  it('ne rend rien sans suspension', () => {
    const { container } = render(withIntl(<AvisDAgenceSuspendue suspension={null} />));
    expect(container).toBeEmptyDOMElement();
  });

  it('dit ce qui reste possible, sans coordonnée quand le réglage est vide', () => {
    render(withIntl(<AvisDAgenceSuspendue suspension={{ phone: null, email: null }} />));
    expect(screen.getByRole('status')).toHaveTextContent(/suspendue.*consulter.*payer en ligne.*annuler.*préavis/);
    expect(screen.queryByText(/panne urgente/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('donne le contact de l’assistance pour une panne urgente', () => {
    render(withIntl(<AvisDAgenceSuspendue suspension={{ phone: '+221 33 800 00 00', email: 'aide@example.test' }} />));
    expect(screen.getByText(/panne urgente/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+221 33 800 00 00' })).toHaveAttribute('href', 'tel:+221338000000');
    expect(screen.getByRole('link', { name: 'aide@example.test' })).toHaveAttribute('href', 'mailto:aide@example.test');
  });
});
