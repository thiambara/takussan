import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { rendre } from '@/test/rendu';

import { SousTitreDeLaSante } from '../EnTeteDeLaSante';

/**
 * TCK-3072 (passe de fidélité du 2026-12-03) — la maquette `console-f13-sante` (écrans 2 et 12) pose la pastille du
 * niveau à la suite du sous-titre quand l'opérateur n'est pas `super_admin`.
 */
const TEXTE = 'Ce qui fonctionne, ce qui ne fonctionne pas, et depuis quand.';
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.health.view'] };
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

describe('SousTitreDeLaSante', () => {
  it('niveau Lecture : le sous-titre, puis la pastille « Lecture »', () => {
    rendre(<SousTitreDeLaSante texte={TEXTE} />, { gestes: VIEWER });
    expect(screen.getByText(TEXTE, { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Lecture')).toHaveAttribute('data-niveau', 'viewer');
  });

  it('super_admin : le sous-titre seul, sans pastille', () => {
    const { container } = rendre(<SousTitreDeLaSante texte={TEXTE} />, { gestes: SUPER });
    expect(screen.getByText(TEXTE, { exact: false })).toBeInTheDocument();
    expect(container.querySelector('[data-niveau]')).toBeNull();
  });
});
