/**
 * TCK-3057 (audit 11 § 5) — Référentiels › Valeurs métier : la valeur se lit par le libellé du dictionnaire du front
 * (« Appartement », jamais `apartment` ni « Apartment »), la clé technique en infobulle, le nombre d'annonces ; la liste
 * vit dans le code et la console le dit, sans aucun bouton d'écriture.
 *
 * Remplace, au harnais (ADR-0140) :
 *  · `app/(super-admin)/super-admin/enums/__tests__/page.test.tsx` (P66.01-03 : ni ajouter, ni désactiver, ni éditer)
 *    → « en lecture seule… »
 *  · `__tests__/EnumValueDialog.test.tsx` (« aucun bouton », « le module n'exporte plus de dialogue de valeur ») → idem
 *  · `__tests__/business-enums.libelles.p06-12.test.tsx` (le nom et la description du dictionnaire, repli de l'API)
 *    → « en anglais… » et « une liste inconnue… »
 *  · `__tests__/business-enums.contraste.test.tsx` (TCK-1033, 4,5:1 sur l'entrée choisie) → « le compte de l'entrée
 *    choisie tient 4,5:1 » (la sélection n'est plus un bouton plein : fond `primary` à 7 % sur la carte).
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import * as module from '@/components/admin/super/business-enums';
import { ValeursMetier } from '@/components/admin/super/business-enums';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { JETONS_CLAIR, SEUIL_AA_TEXTE, composer, contraste, fmt, resoudreCouleur, versRvb } from '@/test/contraste-wcag';
import { rendre } from '@/test/rendu';
import type { BusinessEnum } from '@/types/super-admin';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/enums',
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

const TYPES: BusinessEnum = {
  key: 'property_type',
  name: 'Types de biens',
  description: 'Catégories visibles dans les formulaires et les filtres de biens.',
  values: [
    { value: 'apartment', labels: { fr: 'Appartement', en: 'Apartment', wo: 'Appartement' }, is_active: true, is_custom: false, usage_count: 128 },
    { value: 'villa', labels: { fr: 'Villa', en: 'Villa', wo: 'Villa' }, is_active: false, is_custom: false, usage_count: 2 },
  ],
};
const FUTUR: BusinessEnum = {
  key: 'enum_de_demain',
  name: 'Énum de demain',
  description: 'Décrite par l’API seule.',
  values: [{ value: 'x_1', labels: { fr: 'Valeur une', en: 'Value one', wo: 'Valeur une' }, is_active: true, is_custom: false, usage_count: 0 }],
};

let enums: BusinessEnum[] = [TYPES, FUTUR];
const api = doublerLApi();
api.sur('GET', '/api/admin/enums', () => ({ data: enums }));
api.sur('GET', '/api/admin/console/home', { data: { queues: [] } });

function monter(locale: 'fr' | 'en' = 'fr', listes: BusinessEnum[] = [TYPES, FUTUR]) {
  enums = listes;
  return rendre(<ValeursMetier />, { compte: COMPTE, gestes: SUPER, locale });
}

describe('Valeurs métier — le libellé du dictionnaire', () => {
  it('« Appartement » (dictionnaire du front), la clé en infobulle, le nombre d’annonces (AC5)', async () => {
    monter();

    const ligne = await screen.findByTestId('valeur-apartment');
    expect(within(ligne).getByText('Appartement')).toHaveAttribute('title', 'Clé technique : apartment');
    expect(within(ligne).getByText('128')).toBeInTheDocument();
    expect(screen.queryByText('apartment')).toBeNull();
    expect(screen.queryByText('Apartment')).toBeNull();
    // Une valeur inactive se dit, atténuée.
    expect(within(screen.getByTestId('valeur-villa')).getByText('Inactive')).toBeInTheDocument();
  });

  it('en anglais, la liste et la table rendent le dictionnaire, pas le français de l’API (P06.12)', async () => {
    monter('en');

    expect(await screen.findByRole('button', { name: /Property types/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Property types — Categories shown in property forms and filters\./ })).toBeInTheDocument();
    expect(screen.queryByText(/Types de biens|Catégories visibles/)).toBeNull();
  });

  it('une liste inconnue du dictionnaire garde le nom, la description et le libellé FRANÇAIS de l’API', async () => {
    const user = userEvent.setup();
    monter('en');

    await user.click(await screen.findByRole('button', { name: /Énum de demain/ }));

    expect(screen.getByRole('table', { name: /Énum de demain — Décrite par l’API seule\./ })).toBeInTheDocument();
    expect(within(screen.getByTestId('valeur-x_1')).getByText('Valeur une')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Énum de demain/ })).toHaveAttribute('aria-current', 'true');
  });
});

describe('Valeurs métier — en lecture seule (angle 66, ADR-0007)', () => {
  it('ni ajouter, ni désactiver, ni modifier : la console dit que la liste vit dans le code (P66.01-03)', async () => {
    monter();

    const table = await screen.findByRole('table');
    expect(within(table).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /ajouter|désactiver|modifier/i })).toBeNull();
    expect(screen.getByText('Ces listes vivent dans le code : en ajouter une valeur demande un déploiement.')).toBeInTheDocument();
    expect(screen.queryByText(/Gérez les libellés/)).toBeNull();
    await api.auRepos();
    expect(api.appels().filter((a) => a.methode !== 'GET')).toHaveLength(0);
  });

  it('le module n’exporte aucun dialogue de valeur', () => {
    expect(Object.keys(module).sort()).toEqual(['EnumList', 'EnumValueTable', 'ValeursMetier']);
  });
});

describe('Valeurs métier — contraste (TCK-1033)', () => {
  it('le compte de l’entrée choisie tient 4,5:1 sur son fond', async () => {
    monter();

    const choisie = await screen.findByRole('button', { name: /Types de biens/ });
    expect(choisie.className).toContain('bg-primary/[0.07]');
    const compte = within(choisie).getByText('2');
    expect(compte.className).toContain('text-muted-foreground');

    const fond = composer(versRvb(resoudreCouleur('primary', JETONS_CLAIR)), versRvb(resoudreCouleur('card', JETONS_CLAIR)), 0.07);
    const ratio = contraste(resoudreCouleur('muted-foreground', JETONS_CLAIR), fond);
    expect(ratio, `compte à ${fmt(ratio)} sur la sélection`).toBeGreaterThanOrEqual(SEUIL_AA_TEXTE);
  });
});
