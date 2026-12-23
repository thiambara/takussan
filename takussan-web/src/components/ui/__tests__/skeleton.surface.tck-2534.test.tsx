/**
 * TCK-2534 — un squelette se distingue de la surface sur laquelle il est posé.
 *
 * Relevé de la revue de TCK-2520 : sur `/super-admin/*`, les squelettes de `DataState` étaient
 * `bg-muted` sur le `<main>` `bg-muted` de la coque — rgb(241, 236, 224) sur rgb(241, 236, 224).
 *
 * ⚠ jsdom ne calcule ni Tailwind ni `color-mix()` : ce test garde le BRANCHEMENT (le squelette lit
 * `--skeleton`, rien ne le pose depuis TCK-3036), et la différence des couleurs
 * calculées est relevée au navigateur (Notes d'implémentation du ticket, AC1 et AC2).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { SUPER_ADMIN } from '@/test/habilitations';
import type { User } from '@/types/user';
import { SuperAdminShell } from '@/components/layout/SuperAdminShell';
import { Skeleton } from '../skeleton';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/boosts/agences',
}));

const api = doublerLApi();

const user = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.test', roles: ['super_admin'] } as unknown as User;

/** La déclaration `[--skeleton:…]` portée par un élément, ou `null`. */
function declarationSkeleton(el: Element): string | null {
  return [...el.classList].find((c) => c.startsWith('[--skeleton:')) ?? null;
}

describe('Skeleton — contraste sur sa surface (TCK-2534)', () => {
  it('lit `--skeleton`, avec `--muted` pour repli : hors de la console, la couleur ne change pas', () => {
    render(<Skeleton data-testid="squelette" />);
    const squelette = screen.getByTestId('squelette');
    expect(squelette).toHaveClass('bg-[var(--skeleton,var(--muted))]', 'animate-pulse');
    // Un `bg-muted` resté à côté gagnerait ou perdrait selon l'ordre des feuilles : il n'y en a pas.
    expect(squelette).not.toHaveClass('bg-muted');
  });

  // TCK-3036 — la coque de la console a quitté `bg-muted` : son contenu est sur `background`, comme `/app`. Le
  // squelette y garde donc sa couleur de repli (`--muted`), qui se distingue de `background` ; la coque ne pose plus
  // `--skeleton`, et aucun ancêtre de la page ne le pose.
  it('la zone `main` de la console, fond `background`, ne pose aucun `--skeleton` : le squelette lit `--muted`', () => {
    api.parDefaut({ data: [], meta: { total: 0 } });
    rendre(
      <SuperAdminShell user={user} abilities={SUPER_ADMIN}>
        <Skeleton data-testid="squelette" />
      </SuperAdminShell>,
      { compte: { utilisateur: user as never }, gestes: SUPER_ADMIN },
    );

    const main = screen.getByRole('main');
    expect(main).toHaveClass('bg-background');
    expect(main).not.toHaveClass('bg-muted');
    let ancetre: Element | null = screen.getByTestId('squelette');
    while (ancetre !== null) {
      expect(declarationSkeleton(ancetre)).toBeNull();
      ancetre = ancetre.parentElement;
    }
  });
});
