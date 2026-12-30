import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { rendre } from '@/test/rendu';
import { WhatsAppButton } from '../WhatsAppButton';

describe('<WhatsAppButton>', () => {
  // TCK-3310 (P278.09) — le numéro ouvert peut être celui de l'agent ou d'un contact sur place : le nom
  // accessible ne promet pas le propriétaire.
  it.each([
    ['fr', 'Contacter via WhatsApp à propos de Villa Ngor'],
    ['en', 'Contact on WhatsApp about Villa Ngor'],
  ] as const)('son nom accessible ne nomme personne (%s)', (locale, nom) => {
    rendre(
      <ToastProvider>
        <WhatsAppButton slug="villa" title="Villa Ngor" hasWhatsApp />
      </ToastProvider>,
      { locale },
    );
    expect(screen.getByRole('button')).toHaveAccessibleName(nom);
  });
});
