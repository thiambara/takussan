/**
 * TCK-359, refait par TCK-3036 — l'accessibilité de la coque de la console : lien d'évitement en PREMIER focalisable,
 * cible focalisable, anneau de focus sur chaque type de commande de la coque (rail, colonne, « Aller à », pied,
 * onglets, en-tête du téléphone), et ce qui a quitté la coque (surface sombre, `UserMenu`).
 *
 * ⚠ jsdom n'implémente aucune navigation par fragment : un `click()` sur `href="#super-admin-main"` n'y déplace jamais
 * le focus. Le déplacement est assuré par le `onClick` du lien (qui existe aussi pour Safari), et c'est lui que ce test
 * exécute ; le `href` est vérifié à part.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';
import { SUPER_ADMIN_MAIN_ID, SuperAdminShell } from '../SuperAdminShell';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/kyc',
}));

const user = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.test', roles: ['super_admin'] } as unknown as User;

const api = doublerLApi();

function rendreLaCoque() {
  // Les lectures de la coque (comptes, santé, profils, bandeaux) : leur contenu n'est pas jugé ici.
  api.parDefaut({ data: [], meta: { total: 0 } });
  return rendre(
    <SuperAdminShell user={user} abilities={SUPER_ADMIN}>
      <p>contenu de la page</p>
    </SuperAdminShell>,
    { compte: { utilisateur: user as never }, gestes: SUPER_ADMIN },
  );
}

const lienDEvitement = () => screen.getByRole('link', { name: 'Aller au contenu principal' });

describe('SuperAdminShell — lien d’évitement (TCK-359)', () => {
  it('rend le lien d’évitement en PREMIER élément focalisable de la coque', () => {
    const { container } = rendreLaCoque();
    // L'ordre du DOM plutôt que `userEvent.tab()`, dont l'ordre dépend d'un calcul de visibilité que jsdom ne fait pas.
    const focalisables = Array.from(container.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, [tabindex]')).filter(
      (el) => el.getAttribute('tabindex') !== '-1',
    );
    expect(focalisables[0]).toBe(lienDEvitement());
  });

  it('pointe vers l’id porté par <main>, focalisable par programme, et y déplace le focus', async () => {
    const { container } = rendreLaCoque();
    const main = container.querySelector('main');
    expect(lienDEvitement()).toHaveAttribute('href', `#${SUPER_ADMIN_MAIN_ID}`);
    expect(main).toHaveAttribute('id', SUPER_ADMIN_MAIN_ID);
    expect(main).toHaveAttribute('tabindex', '-1');
    await userEvent.setup().click(lienDEvitement());
    expect(document.activeElement).toBe(main);
  });

  /**
   * Revue adverse de TCK-359 : sans ces classes, deux ablations (l'anneau entier, le positionnement entier) restaient
   * vertes. (a) l'anneau, sur le jeton ; (b) le retrait du flux — sans `focus:absolute`, la première tabulation
   * pousse toute la coque ; sans `focus:z-50`, il passe sous le bandeau d'impersonation.
   */
  it('reste masqué hors focus, garde son anneau ET son positionnement flottant', () => {
    rendreLaCoque();
    const classes = lienDEvitement().className.split(/\s+/);
    for (const classe of ['sr-only', 'focus:not-sr-only', 'focus:outline-none', 'focus:ring-2', 'focus:ring-ring']) {
      expect(classes).toContain(classe);
    }
    for (const classe of ['focus:absolute', 'focus:left-4', 'focus:top-4', 'focus:z-50']) expect(classes).toContain(classe);
  });
});

describe('TCK-3036 — chaque commande de la coque porte un anneau de focus sur le jeton', () => {
  it('rail, ligne de la colonne, marque, « Aller à », pied du compte, onglets et en-tête du téléphone', () => {
    const { container } = rendreLaCoque();
    const cibles = [
      screen.getByRole('button', { name: 'Comptes' }),
      container.querySelector<HTMLElement>('[data-entree="kyc"]')!,
      container.querySelector<HTMLElement>('[data-onglet="kyc"]')!,
      screen.getByRole('link', { name: 'Takussan · Console' }),
      ...screen.getAllByRole('button', { name: 'Aller à' }),
      screen.getByRole('button', { name: 'Menu du compte de Awa Diop' }),
      screen.getByRole('button', { name: 'Plus d’actions' }),
      screen.getByRole('button', { name: 'Menu' }),
    ];
    for (const cible of cibles) {
      const classes = cible.className.split(/\s+/);
      expect(classes, cible.outerHTML.slice(0, 120)).toContain('focus-visible:ring-2');
      // Le jeton, jamais un hex : `--ring` suit le thème.
      expect(classes, cible.outerHTML.slice(0, 120)).toContain('focus-visible:ring-ring');
    }
  });
});

describe('TCK-3036 AC8 — au téléphone, des cibles d’au moins 44 px', () => {
  it('« Aller à » et « Plus d’actions » : `size-11` ; chaque onglet occupe la hauteur de la barre (4 rem)', () => {
    const { container } = rendreLaCoque();
    const enTete = container.querySelector<HTMLElement>('[data-slot="en-tete-de-la-console"]')!;
    for (const nom of ['Aller à', 'Plus d’actions']) {
      const bouton = Array.from(enTete.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === nom)!;
      expect(bouton, nom).toHaveClass('size-11');
    }
    const barre = container.querySelector<HTMLElement>('[data-slot="onglets-de-la-console"]')!;
    expect(barre.className).toContain('h-[var(--barre-onglets-hauteur)]');
    const cases = barre.querySelectorAll<HTMLElement>('[data-onglet]');
    expect(cases.length).toBe(5);
    for (const c of cases) expect(c, c.dataset.onglet).toHaveClass('h-full');
  });
});

describe('TCK-3036 — ce que la coque n’est plus', () => {
  it('aucune surface sombre : ni la classe `dark`, ni une variante `dark:` dans la coque', () => {
    const { container } = rendreLaCoque();
    expect(container.querySelector('.dark')).toBeNull();
    expect(container.innerHTML).not.toMatch(/\bdark:/);
  });

  it('pose la portée de densité de /app et la barre d’onglets, et le contenu sur `background`', () => {
    const { container } = rendreLaCoque();
    const coque = container.firstElementChild!;
    expect(coque).toHaveAttribute('data-portee-app', '');
    expect(coque).toHaveAttribute('data-barre-onglets', '');
    expect(screen.getByRole('main')).toHaveClass('bg-background');
    expect(screen.getByRole('main')).not.toHaveClass('bg-muted');
  });

  it('ne monte ni `UserMenu`, ni « Retour à l’espace perso », ni la recherche « Rechercher »', () => {
    rendreLaCoque();
    expect(screen.queryByText('Retour à l’espace perso')).toBeNull();
    expect(screen.queryByText("Retour à l'espace perso")).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rechercher/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Menu utilisateur/ })).toBeNull();
  });
});
