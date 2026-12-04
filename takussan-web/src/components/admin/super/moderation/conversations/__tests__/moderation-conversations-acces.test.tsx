/**
 * TCK-3059 — le geste avant le lien.
 *
 * AC5 : le `support` ne voit pas l'onglet « Conversations », AUCUNE requête vers `admin/conversation-reports` ne part
 * pour lui (ni compte ni liste), et l'URL lui rend « Réservé » par la garde de la console, sans code propre à la page ;
 * le `super_admin` voit l'onglet avec son compte (`meta.counts.open`).
 * AC7 : « Fiche ↗ » mène à `/super-admin/users/{id}`, et n'est pas rendu quand l'inventaire ferme cette page au niveau.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { FileDeModeration } from '../../FileDeModeration';
import { COMPTE, SUPER, SUPPORT } from '../../__tests__/donnees';
import { DossierDuFil } from '../DossierDuFil';
import { FileDesConversations } from '../FileDesConversations';
import { pageDeFils, SACRE_COEUR } from './donnees';

const navigation = vi.hoisted(() => ({ chemin: '/super-admin/moderation' }));
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => navigation.chemin };
});

const api = doublerLApi();
api.sur('GET', '/api/admin/moderation/dossiers', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20, counts: { property: 410, review: 112 }, overdue: 0, last_decision: null } });
api.sur('GET', '/api/admin/conversation-reports', pageDeFils([SACRE_COEUR], { open: 2, handled: 1 }));

const versLesSignalements = () => api.appels().filter((a) => a.chemin.startsWith('/api/admin/conversation-reports'));

describe('AC5 — le support : ni onglet, ni compte, et « Réservé » par l’adresse', () => {
  it.each([
    ['Biens', '/super-admin/moderation', 'property'],
    ['Avis', '/super-admin/moderation/avis', 'review'],
  ] as const)('onglet %s : « Conversations » absent, aucune requête vers admin/conversation-reports', async (_nom, chemin, onglet) => {
    navigation.chemin = chemin;
    rendre(<FileDeModeration onglet={onglet} />, { compte: COMPTE, gestes: SUPPORT, url: '' });
    const onglets = await screen.findByTestId('sous-navigation');
    expect(within(onglets).getAllByRole('link').map((l) => l.textContent)).toEqual([expect.stringMatching(/^Biens/), expect.stringMatching(/^Avis/)]);
    await api.auRepos();
    expect(versLesSignalements()).toEqual([]);
  });

  it('`/super-admin/moderation/conversations` : « Réservé » par la garde de la console, rien de lu', async () => {
    navigation.chemin = '/super-admin/moderation/conversations';
    rendre(
      <GardeDePageDeConsole>
        <FileDesConversations />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: SUPPORT, url: '' },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    await api.auRepos();
    expect(versLesSignalements()).toEqual([]);
    expect(screen.queryByTestId('conversations-liste')).toBeNull();
  });

  it('le super-admin : l’onglet « Conversations » porte `meta.counts.open`, depuis Biens', async () => {
    navigation.chemin = '/super-admin/moderation';
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    const onglets = await screen.findByTestId('sous-navigation');
    const conversations = within(onglets).getByRole('link', { name: /Conversations/ });
    expect(conversations).toHaveAttribute('href', '/super-admin/moderation/conversations');
    await waitFor(() => expect(conversations).toHaveTextContent('Conversations2'));
    expect(versLesSignalements().map((a) => a.requete.get('per_page'))).toEqual(['1']);
  });
});

describe('AC7 — « Fiche ↗ » n’est rendu que si la page de l’utilisateur est ouverte au niveau', () => {
  const dossier = (gestes: PlatformAbilities) =>
    rendre(
      <DossierDuFil fil={SACRE_COEUR} lueA={Date.now()} position={{ n: 1, total: 1 }} onFermer={() => undefined} onMarquer={() => undefined} />,
      { compte: COMPTE, gestes },
    );

  it('ouverte : chaque participant mène à `/super-admin/users/{id}`', () => {
    dossier(SUPER);
    const participants = screen.getByTestId('conversations-participants');
    expect(within(participants).getByRole('link', { name: 'Fiche de Aïssatou Ba' })).toHaveAttribute('href', '/super-admin/users/41');
    expect(within(participants).getByRole('link', { name: 'Fiche de Mamadou Fall' })).toHaveAttribute('href', '/super-admin/users/42');
  });

  it('fermée (sans `platform.users.view`) : aucun lien vers une fiche, l’agence reste liée', () => {
    dossier({ level: 'super_admin', abilities: PLATFORM_ABILITIES.filter((g) => g !== 'platform.users.view') });
    expect(screen.queryAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/super-admin/users/'))).toEqual([]);
    expect(within(screen.getByTestId('conversations-participants')).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Dakar Immo' })).toHaveAttribute('href', '/super-admin/agencies/3');
  });
});
