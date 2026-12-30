import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { TexteDeLieu, TexteDuLieuLu } from '@/lib/queries/super-admin-textes-de-lieu';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { TextesDuLieu } from '../TextesDuLieu';

/**
 * TCK-3027 (ADR-0141 § 5) — la section « Textes » d'un quartier dans la console : FR / EN (pas de wolof), le
 * brouillon de l'IA, la publication qui fait signer l'appelant, la dépublication, et « Publier » indisponible tant
 * que l'éditeur porte des changements non enregistrés.
 */
const api = doublerLApi();
const BASE = '/api/admin/places/neighborhood/41/texts';

// TCK-3057 — les écritures sont sous le geste du `super_admin` (`<Geste>`) : le test monte en `super_admin`.
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.users.view'] };

const PLACE = { type: 'neighborhood', id: 41, name: 'Mermoz', city: 'Dakar', public_path: '/places/dakar/mermoz' } as const;

function texte(surcharge: Partial<TexteDeLieu> = {}): TexteDeLieu {
  return {
    locale: 'fr',
    intro: 'Mermoz, quartier de Dakar.',
    body: '## Les annonces\n\nUn paragraphe.',
    author_name: 'Rédaction Takussan',
    status: 'draft',
    reviewed_by: null,
    reviewed_at: null,
    published_at: null,
    updated_at: '2026-11-28T10:00:00+00:00',
    ...surcharge,
  };
}

function lu(t: TexteDeLieu | null, locale: 'fr' | 'en' = 'fr'): { data: TexteDuLieuLu } {
  return { data: { place: PLACE, locale, text: t } };
}

function monter(fr: TexteDeLieu | null, gestes: PlatformAbilities = SUPER) {
  api.sur('GET', `${BASE}/fr`, lu(fr));
  api.sur('GET', `${BASE}/en`, lu(null, 'en'));
  return rendre(<TextesDuLieu type="neighborhood" id={41} nom="Mermoz" />, { gestes });
}

describe('<TextesDuLieu /> — TCK-3027', () => {
  it('ne propose que le français et l’anglais', async () => {
    monter(null);
    const onglets = await screen.findAllByRole('tab');
    expect(onglets.map((o) => o.textContent)).toEqual(['Français', 'Anglais']);
  });

  it('sans texte : « Rédiger un brouillon » écrit un brouillon, jamais publié, et rien ne se publie seul', async () => {
    const user = userEvent.setup();
    api.sur('POST', `${BASE}/fr/draft`, lu(texte()));
    monter(null);

    expect(await screen.findByText('Aucun texte dans cette langue.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publier' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Rédiger un brouillon' }));

    expect(await screen.findByText('Brouillon rédigé : relisez-le avant de publier.')).toBeInTheDocument();
    expect(screen.getByText('Brouillon')).toBeInTheDocument();
    expect(screen.getByLabelText('Chapeau')).toHaveValue('Mermoz, quartier de Dakar.');
    await api.auRepos();
    expect(api.appels().filter((a) => a.methode === 'POST').map((a) => a.chemin)).toEqual([`${BASE}/fr/draft`]);
  });

  it('« Publier » fait signer l’appelant, puis dit qui a relu', async () => {
    const user = userEvent.setup();
    api.sur('POST', `${BASE}/fr/publish`, lu(texte({
      status: 'published',
      reviewed_by: { id: 7, name: 'Awa Ndiaye' },
      reviewed_at: '2026-11-28T11:00:00+00:00',
      published_at: '2026-11-28T11:00:00+00:00',
      updated_at: '2026-11-28T11:00:00+00:00',
    })));
    monter(texte());

    await user.click(await screen.findByRole('button', { name: 'Publier' }));
    const confirmation = screen.getByRole('group', { name: 'Publier ce texte' });
    expect(within(confirmation).getByText(/Vous signez ce texte en tant que relecteur/)).toBeInTheDocument();
    expect(api.appels(`${BASE}/fr/publish`)).toHaveLength(0);

    await user.click(within(confirmation).getByRole('button', { name: 'Signer et publier' }));

    expect(await screen.findByText(/Relu et publié par Awa Ndiaye/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dépublier' })).toBeInTheDocument();
    // On signe la version lue : l'`updated_at` affiché part avec la publication.
    expect(api.appels(`${BASE}/fr/publish`).map((a) => a.corps)).toEqual([{ updated_at: '2026-11-28T10:00:00+00:00' }]);
  });

  it('un texte modifié et non enregistré ne se publie pas ; « Enregistrer » envoie la saisie', async () => {
    const user = userEvent.setup();
    api.sur('PUT', `${BASE}/fr`, (appel) => lu(texte({ ...(appel.corps as object), updated_at: '2026-11-28T12:00:00+00:00' })));
    monter(texte());

    const chapeau = await screen.findByLabelText('Chapeau');
    await user.clear(chapeau);
    await user.type(chapeau, 'Chapeau relu');

    expect(screen.getByRole('button', { name: 'Publier' })).toBeDisabled();
    expect(screen.getByText(/Enregistrez vos modifications avant de publier/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    expect(await screen.findByText('Brouillon enregistré.')).toBeInTheDocument();
    expect(api.appels(`${BASE}/fr`).find((a) => a.methode === 'PUT')?.corps).toEqual({
      intro: 'Chapeau relu',
      body: '## Les annonces\n\nUn paragraphe.',
      author_name: 'Rédaction Takussan',
      updated_at: '2026-11-28T10:00:00+00:00',
    });
    expect(screen.getByRole('button', { name: 'Publier' })).toBeEnabled();
  });

  it('un texte publié prévient qu’une modification le dépublie, et se dépublie', async () => {
    const user = userEvent.setup();
    const publie = texte({ status: 'published', reviewed_by: { id: 7, name: 'Awa Ndiaye' }, published_at: '2026-11-28T11:00:00+00:00' });
    api.sur('POST', `${BASE}/fr/unpublish`, lu(texte({ updated_at: '2026-11-28T13:00:00+00:00' })));
    monter(publie);

    await user.type(await screen.findByLabelText('Chapeau'), ' !');
    expect(screen.getByText(/l'enregistrer le repasse en brouillon/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dépublier' }));
    expect(await screen.findByText('Texte dépublié : il n\'est plus affiché sur le site.')).toBeInTheDocument();
  });

  it('remplacer un texte par un brouillon de l’IA se confirme', async () => {
    const user = userEvent.setup();
    monter(texte());

    await user.click(await screen.findByRole('button', { name: 'Rédiger un brouillon' }));

    expect(screen.getByRole('group', { name: 'Remplacer par un brouillon de l\'IA' })).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels(`${BASE}/fr/draft`)).toHaveLength(0);
  });

  it('traduit le refus du socle IA', async () => {
    const user = userEvent.setup();
    api.refuser('POST', `${BASE}/fr/draft`, 503, { code: 'place_text.draft_refused', message: 'refused' });
    monter(null);

    await user.click(await screen.findByRole('button', { name: 'Rédiger un brouillon' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La rédaction par l\'IA est indisponible pour le moment');
  });

  it('l’aperçu rend le Markdown restreint sans jamais injecter de HTML', async () => {
    const user = userEvent.setup();
    monter(texte({ body: '## Vivre ici\n\n<img src=x onerror=alert(1)>\n\n- un\n- deux' }));

    await user.click(await screen.findByRole('button', { name: 'Aperçu' }));

    const apercu = screen.getByLabelText('Aperçu du texte');
    expect(within(apercu).getByRole('heading', { level: 2, name: 'Vivre ici' })).toBeInTheDocument();
    expect(within(apercu).getAllByRole('listitem')).toHaveLength(2);
    expect(apercu.querySelector('img')).toBeNull();
    await waitFor(() => expect(within(apercu).getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument());
  });

  it('P284.04 (TCK-3372) — une relecture en panne garde le chapeau tapé, un refus le remplace', async () => {
    const { client } = monter(texte());
    const relire = () =>
      act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      });
    await userEvent.type(await screen.findByLabelText('Chapeau'), ' Au bord de la mer.');

    api.refuser('GET', `${BASE}/fr`, 503, { message: 'Erreur' });
    await relire();
    expect(screen.getByLabelText('Chapeau')).toHaveValue('Mermoz, quartier de Dakar. Au bord de la mer.');

    api.refuser('GET', `${BASE}/fr`, 403, { message: 'Erreur' });
    await relire();
    expect(screen.queryByLabelText('Chapeau')).toBeNull();
  });

  describe('TCK-3577 (P303.05) — la saisie en cours et l’état de publication', () => {
    const PUBLIE = texte({ status: 'published', reviewed_by: { id: 7, name: 'Awa Ndiaye' }, published_at: '2026-11-28T11:00:00+00:00' });
    const DEPUBLIE = texte({ updated_at: '2026-11-28T13:00:00+00:00' });
    const chapeau = () => screen.getByLabelText('Chapeau');

    async function reecrire() {
      const user = userEvent.setup();
      await user.clear(await screen.findByLabelText('Chapeau'));
      await user.type(chapeau(), 'Nouveau chapeau');
      return user;
    }

    it('« Dépublier » garde la saisie, et « Publier » attend l’enregistrement', async () => {
      api.sur('POST', `${BASE}/fr/unpublish`, lu(DEPUBLIE));
      monter(PUBLIE);
      const user = await reecrire();

      await user.click(screen.getByRole('button', { name: 'Dépublier' }));

      expect(await screen.findByText('Texte dépublié : il n\'est plus affiché sur le site.')).toBeInTheDocument();
      expect(await screen.findByText('Brouillon')).toBeInTheDocument();
      expect(chapeau()).toHaveValue('Nouveau chapeau');
      expect(screen.getByRole('button', { name: 'Publier' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Enregistrer le brouillon' })).toBeEnabled();
    });

    it('une relecture où seul l’état de publication a changé garde la saisie', async () => {
      const { client } = monter(PUBLIE);
      await reecrire();

      api.sur('GET', `${BASE}/fr`, lu(DEPUBLIE));
      await act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      });

      expect(await screen.findByText('Brouillon')).toBeInTheDocument();
      expect(chapeau()).toHaveValue('Nouveau chapeau');
    });

    it('un enregistrement que l’API ramène au texte d’avant ne laisse rien de modifié', async () => {
      // L'API rogne les espaces : le texte rendu est celui d'avant, l'éditeur repart quand même de la réponse.
      api.sur('PUT', `${BASE}/fr`, lu(DEPUBLIE));
      monter(texte());
      const user = userEvent.setup();
      await user.type(await screen.findByLabelText('Chapeau'), '  ');

      await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

      expect(await screen.findByText('Brouillon enregistré.')).toBeInTheDocument();
      expect(chapeau()).toHaveValue('Mermoz, quartier de Dakar.');
      expect(screen.getByRole('button', { name: 'Enregistrer le brouillon' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Publier' })).toBeEnabled();
    });

    it('un brouillon de l’IA remplace la saisie, même s’il redit le texte d’avant', async () => {
      api.sur('POST', `${BASE}/fr/draft`, lu(DEPUBLIE));
      monter(texte());
      const user = await reecrire();

      await user.click(screen.getByRole('button', { name: 'Rédiger un brouillon' }));
      const confirmation = screen.getByRole('group', { name: 'Remplacer par un brouillon de l\'IA' });
      await user.click(within(confirmation).getAllByRole('button')[0]);

      expect(await screen.findByText('Brouillon rédigé : relisez-le avant de publier.')).toBeInTheDocument();
      expect(chapeau()).toHaveValue('Mermoz, quartier de Dakar.');
    });
  });

  describe('P330.06 — un texte changé par quelqu’un d’autre', () => {
    const AUTRE = texte({ intro: 'Chapeau du collègue', author_name: 'Awa Ndiaye', updated_at: '2026-11-28T12:00:00+00:00' });
    const REFUS = 'Ce texte a été modifié entre-temps : votre saisie n\'est pas enregistrée.';

    /** Un serveur qui juge la version, comme l'API. */
    function serveurQuiJuge() {
      const etat = { texte: texte() };
      monter(texte());
      api.sur('GET', `${BASE}/fr`, () => lu(etat.texte));
      const juger = (appel: { corps: unknown }, suite: () => TexteDeLieu) => {
        if ((appel.corps as { updated_at: string }).updated_at !== etat.texte.updated_at) {
          throw new ApiError(409, { code: 'place_text.changed', message: 'changed' });
        }
        etat.texte = suite();
        return lu(etat.texte);
      };
      api.sur('PUT', `${BASE}/fr`, (appel) => juger(appel, () => texte({ ...(appel.corps as object), updated_at: '2026-11-28T13:00:00+00:00' })));
      api.sur('POST', `${BASE}/fr/draft`, (appel) => juger(appel, () => texte({ intro: 'Brouillon' })));
      return etat;
    }

    async function saisirPuisEnregistrer(user: ReturnType<typeof userEvent.setup>) {
      await user.clear(await screen.findByLabelText('Chapeau'));
      await user.type(screen.getByLabelText('Chapeau'), 'Le mien');
      return () => user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    }

    it('l’enregistrement refusé garde la saisie, montre la version enregistrée, et « Enregistrer la mienne » passe', async () => {
      const user = userEvent.setup();
      const serveur = serveurQuiJuge();
      const enregistrer = await saisirPuisEnregistrer(user);
      serveur.texte = AUTRE;
      await enregistrer();

      expect(await screen.findByRole('alert')).toHaveTextContent(REFUS);
      expect(screen.getByLabelText('Chapeau')).toHaveValue('Le mien');
      const version = screen.getByRole('group', { name: 'Version enregistrée' });
      expect(version).toHaveTextContent('Chapeau du collègue');
      expect(version).toHaveTextContent('Awa Ndiaye');
      expect(screen.getByRole('button', { name: 'Enregistrer le brouillon' })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Enregistrer la mienne' }));
      expect(await screen.findByText('Brouillon enregistré.')).toBeInTheDocument();
      expect(serveur.texte.intro).toBe('Le mien');
      expect(screen.queryByText(REFUS)).toBeNull();
    });

    it('« Repartir de la version enregistrée » remplace la saisie', async () => {
      const user = userEvent.setup();
      const serveur = serveurQuiJuge();
      const enregistrer = await saisirPuisEnregistrer(user);
      serveur.texte = AUTRE;
      await enregistrer();

      await user.click(await screen.findByRole('button', { name: 'Repartir de la version enregistrée' }));
      expect(screen.getByLabelText('Chapeau')).toHaveValue('Chapeau du collègue');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('un texte changé pendant la rédaction : rien n’est enregistré, l’écran le dit et montre le texte du collègue', async () => {
      const user = userEvent.setup();
      const serveur = serveurQuiJuge();
      await screen.findByLabelText('Chapeau');
      serveur.texte = AUTRE;
      await user.click(screen.getByRole('button', { name: 'Rédiger un brouillon' }));
      await user.click(within(screen.getByRole('group', { name: 'Remplacer par un brouillon de l\'IA' })).getAllByRole('button')[0]!);

      expect(await screen.findByText('Ce texte a été modifié pendant la rédaction : le brouillon de l\'IA n\'a pas été enregistré.')).toBeInTheDocument();
      expect(screen.getByLabelText('Chapeau')).toHaveValue('Chapeau du collègue');
      expect(screen.queryByRole('group', { name: /Remplacer par/ })).toBeNull();
    });

    it('une relecture qui trouve un autre texte garde la saisie et le dit avant l’envoi', async () => {
      const { client } = monter(texte());
      const user = userEvent.setup();
      await saisirPuisEnregistrer(user);
      api.sur('GET', `${BASE}/fr`, lu(AUTRE));
      await act(async () => {
        await client.refetchQueries({ type: 'active' });
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(REFUS);
      expect(screen.getByLabelText('Chapeau')).toHaveValue('Le mien');
    });
  });

  it('P369.01 — passer à l’autre langue ne perd pas la saisie non enregistrée', async () => {
    const user = userEvent.setup();
    monter(texte());
    await user.type(await screen.findByLabelText('Chapeau'), ' Au bord de la mer.');

    await user.click(screen.getByRole('tab', { name: 'Anglais' }));
    expect(await screen.findByText('Aucun texte dans cette langue.')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Français' }));

    expect(within(await screen.findByRole('tabpanel')).getByLabelText('Chapeau')).toHaveValue('Mermoz, quartier de Dakar. Au bord de la mer.');
  });

  it('TCK-3057 — sans le geste du super_admin, aucune écriture n’est rendue (le texte se lit)', async () => {
    monter(texte(), SUPPORT);

    expect(await screen.findByDisplayValue('Rédaction Takussan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enregistrer le brouillon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rédiger un brouillon/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publier' })).not.toBeInTheDocument();
  });
});
