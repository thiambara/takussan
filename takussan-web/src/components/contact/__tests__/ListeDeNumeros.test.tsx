import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import type { LocaleDeTest } from '@/test/intl';
import { rendre } from '@/test/rendu';

import { ListeDeNumeros } from '../ListeDeNumeros';
import type { NumeroDeContact } from '../numeros-du-bien';

/**
 * TCK-3464 (P280.02) — un contact sur place est servi sans vérification (TCK-633) : la liste le dit, comme le
 * guide « Vérifier une agence ». Le numéro de l'annonceur, lui, n'est servi que vérifié : rien à signaler.
 */
doublerLApi();

const NUMEROS: readonly NumeroDeContact[] = [
  { phone: '+221 77 000 09 01', whatsapp: true, label: null, kind: 'primary' },
  { phone: '+221 78 000 09 02', whatsapp: false, label: null, kind: 'secondary' },
  { phone: '+221 76 000 09 03', whatsapp: true, label: 'Gardien', kind: 'on_site' },
  { phone: '+221 70 000 09 04', whatsapp: false, label: null, kind: 'on_site' },
];

const lignes = (locale: LocaleDeTest) => {
  rendre(<ListeDeNumeros numeros={NUMEROS} />, { locale });
  return within(screen.getByTestId('numeros-de-contact')).getAllByRole('link');
};

describe('ListeDeNumeros — un contact sur place se dit non vérifié', () => {
  it.each([
    ['fr', 'Gardien · numéro non vérifié', 'Sur place · numéro non vérifié', /non vérifié/],
    ['en', 'Gardien · number not verified', 'On site · number not verified', /not verified/],
  ] as const)('%s : sur les contacts sur place seulement, et chacun reste composable', (locale, gardien, surPlace, mention) => {
    const [principal, second, premier, dernier] = lignes(locale);

    expect(principal).not.toHaveTextContent(mention);
    expect(second).not.toHaveTextContent(mention);
    expect(premier).toHaveTextContent(gardien);
    expect(dernier).toHaveTextContent(surPlace);
    expect(premier).toHaveAttribute('href', 'tel:+221760000903');
  });
});
