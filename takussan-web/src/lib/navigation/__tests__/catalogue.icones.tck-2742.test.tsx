import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LucideIcon } from 'lucide-react';
import { PAGES_ADMIN } from '@/lib/access/pages-admin';
import { USER_ROLES, type UserRole } from '@/types/user';
import { CATALOGUE, estOuverte, iconeDe } from '../catalogue';
import { composerMenu, entreesDuMenu } from '../composer-menu';
import { PERSONAS, resoudrePersona } from '../personas';
import { PROFILE_TYPES } from '@/types/profile';

/**
 * TCK-2742 — quatre entrées du menu portaient une icône qu'aucune maquette ne dessine. Toutes les
 * références gelées `app-*` leur donnent la même, et la décision du lead (2026-11-11) est de suivre
 * les maquettes. Le catalogue est la source unique : colonne, rail, tiroir, « Aller à… », récents et
 * barre d'onglets lisent `iconeDe()`.
 *
 * Le test épingle la classe lucide RENDUE (`lucide-receipt`…) et non le composant importé : c'est elle
 * que l'outil de fidélité compare, et deux noms d'export peuvent désigner la même icône.
 *
 * P288.06 (TCK-3506, ADR-0090 § 7 amendé le 2026-12-24) — « Crédits » et « Recherches sauvegardées » quittent
 * l'icône des maquettes : elle doublait celle d'« Abonnement » et de « Chercher un bien » dans le même menu. « Crédits »
 * prend les pièces, que la ligne du menu du compte porte déjà.
 */
const ATTENDUES: readonly { id: string; roles: UserRole[]; classe: string; ancienne: string }[] = [
  { id: 'commissions', roles: ['agent'], classe: 'lucide-receipt', ancienne: 'lucide-hand-coins' },
  { id: 'etats-des-lieux', roles: ['agent'], classe: 'lucide-clipboard-check', ancienne: 'lucide-clipboard-list' },
  { id: 'credits', roles: ['agency_admin'], classe: 'lucide-coins', ancienne: 'lucide-credit-card' },
  { id: 'recherches', roles: ['tenant'], classe: 'lucide-text-search', ancienne: 'lucide-search' },
];

const rendue = (icone: LucideIcon): string => /class="([^"]*)"/.exec(renderToStaticMarkup(createElement(icone)))?.[1] ?? '';

function classeRendue(id: string, roles: UserRole[]): string {
  const destination = CATALOGUE.find((d) => d.id === id);
  expect(destination, id).toBeDefined();
  const ctx = { roles, capacites: ['boost.spend'] };
  expect(estOuverte(destination!, ctx), `${id} ouverte à ${roles.join('+')}`).toBe(true);
  return rendue(iconeDe(destination!, ctx));
}

describe('TCK-2742 — les icônes du menu suivent les maquettes, sauf pour lever un doublon', () => {
  for (const { id, roles, classe, ancienne } of ATTENDUES) {
    it(`« ${id} » rend ${classe} (la persona qui la voit : ${roles.join('+')})`, () => {
      const classes = classeRendue(id, roles).split(/\s+/);
      expect(classes).toContain(classe);
      expect(classes).not.toContain(ancienne);
    });
  }
});

/**
 * P288.06 (TCK-3506) — au doigt, dans le rail, l'icône porte seule le nom de l'entrée. Le menu jugé est celui que la
 * barre rend : icônes propres au persona, action, carte, « Plus » et « Aussi … » compris, pour chaque combinaison de
 * rôles qui mène à ce persona, toutes capacités et pages d'agence ouvertes.
 */
describe('deux entrées d’un même menu ne partagent pas une icône (P288.06, TCK-3506)', () => {
  const chemins = PAGES_ADMIN.map((p) => p.chemin);
  const combinaisons = Array.from({ length: 1 << USER_ROLES.length }, (_, masque) => USER_ROLES.filter((_r, i) => masque & (1 << i)) as UserRole[]);
  /** Un persona ne se compose qu'avec les rôles d'où la coque le tire (`resoudrePersona`). */
  const mene = (roles: UserRole[], persona: string) =>
    [null, ...PROFILE_TYPES].some((typeProfilActif) =>
      [true, false].some((agenceIndividuelle) => resoudrePersona({ roles, typeProfilActif, agenceIndividuelle }) === persona),
    );

  it.each(PERSONAS)('%s', (persona) => {
    const doublons = new Set<string>();
    let menus = 0;
    for (const roles of combinaisons.filter((r) => mene(r, persona))) {
      for (const capacites of [null, ['properties.create', 'boost.spend']]) {
        const menu = composerMenu({ roles, capacites, cheminsAdmin: chemins }, persona);
        // Une destination peut être à la fois l'action et une ligne de son groupe : elle ne compte qu'une fois.
        const entrees = new Map([menu.action, menu.carte, ...entreesDuMenu(menu)].flatMap((e) => (e ? [[e.id, e.icon] as const] : [])));
        menus += 1;
        expect(entrees.size).toBeGreaterThan(3);
        const parIcone = new Map<LucideIcon, string>();
        for (const [id, icone] of entrees) {
          const autre = parIcone.get(icone);
          if (autre) doublons.add(`${autre} = ${id} (${rendue(icone)})`);
          else parIcone.set(icone, id);
        }
      }
    }
    expect(menus).toBeGreaterThan(0);
    expect([...doublons].sort()).toEqual([]);
  });
});
