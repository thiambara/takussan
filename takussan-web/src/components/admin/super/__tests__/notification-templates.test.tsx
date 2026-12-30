/**
 * TCK-3058 — les modèles de notification : l'aperçu rend la saisie (AC1), la portée vient de `meta` (AC5), « Modifié »
 * et « Quitter sans enregistrer ? » (AC6), « Enregistré à » et « Revenir au texte par défaut » (AC7), aucune
 * `IntlError` (AC8), l'alerte du SMS et son remplacement (AC4), et les gestes du `super_admin` seul.
 *
 * Remplace `TemplateEditor.test.tsx` (ADR-0140) : l'éditeur et son dialogue de prévisualisation n'existent plus.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { NotificationTemplateDetail } from '@/types/super-admin';

import { ModelesDeNotification } from '../notification-templates';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const SUPER_ADMIN: PlatformAbilities = { level: 'super_admin', abilities: ['platform.console.access'] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.users.view'] };
const COMPTE = { utilisateur: { id: 1, roles: [] } };
const LISTE = '/api/admin/notification-templates';

function modele(event: string, channel: 'email' | 'sms', name: string, domain: string, body: string, extra: Partial<NotificationTemplateDetail> = {}): NotificationTemplateDetail {
  return {
    event,
    channel,
    name,
    domain,
    placeholders: ['user.first_name', 'booking.code', 'property.title'],
    sample_data: { user: { first_name: 'Awa' }, booking: { code: 'BK-2026-001' }, property: { title: 'Villa Almadies' } },
    is_active: true,
    customized: false,
    templates: {
      fr: { subject: channel === 'email' ? 'Réservation {{ booking.code }}' : null, body },
      en: { subject: channel === 'email' ? 'Booking {{ booking.code }}' : null, body: 'Hello {{ user.first_name }}' },
      wo: { subject: channel === 'email' ? 'Réservation {{ booking.code }}' : null, body },
    },
    ...extra,
  };
}

const MODELES = [
  modele('booking_confirmed', 'email', 'Réservation confirmée', 'Réservation', 'Bonjuor {{ user.first_name }}', { customized: true }),
  modele('booking_confirmed', 'sms', 'Réservation confirmée', 'Réservation', 'Takussan : votre réservation {{ booking.code }} est confirmée. L’arrivée se fait à partir de 14 h, {{ property.title }}.'),
  modele('payment_received', 'email', 'Paiement reçu', 'Paiement', 'Paiement reçu'),
  modele('maintenance_created', 'email', 'Maintenance créée', 'Maintenance', 'Maintenance'),
];

/** Le rendu de l'API : les variables remplacées par les données d'exemple. */
function rendreGabarit(texte: string, d: NotificationTemplateDetail): string {
  return texte.replace(/{{\s*([a-z_.]+)\s*}}/g, (_, cle: string) => {
    const [a, b] = cle.split('.');
    return String((d.sample_data as Record<string, Record<string, unknown>>)[a]?.[b] ?? '');
  });
}

const api = doublerLApi();

/** Une API à état : un PATCH déclaré par le test réécrit la ligne que la liste relue rendra. */
function servir({ meta = { editable: 3, total: 139 }, modeles: depart = MODELES } = {}) {
  const modeles = [...depart];
  api.sur('GET', LISTE, () => ({ data: modeles, meta }));
  api.sur('PATCH', /^\/api\/admin\/notification-templates\/[a-z_]+\/(email|sms)$/, (appel: AppelSimule) => {
    const [, , , , event, channel] = appel.chemin.split('/');
    const i = modeles.findIndex((m) => m.event === event && m.channel === channel);
    // Comme l'API : une langue absente du corps garde son texte, un `is_active` absent garde l'état (TCK-748, TCK-2114).
    const corps = appel.corps as { is_active?: boolean; templates: Partial<NotificationTemplateDetail['templates']> };
    const actif = corps.is_active ?? modeles[i].is_active;
    modeles[i] = { ...modeles[i], is_active: actif, customized: actif, templates: { ...modeles[i].templates, ...corps.templates } };
    return { data: modeles[i] };
  });
  api.sur('POST', /\/preview$/, (appel: AppelSimule) => {
    const [, , , , event, channel] = appel.chemin.split('/');
    const d = modeles.find((m) => m.event === event && m.channel === channel) as NotificationTemplateDetail;
    const corps = appel.corps as { locale: 'fr'; subject?: string; body?: string };
    return {
      data: {
        event,
        channel,
        locale: corps.locale,
        subject: rendreGabarit(corps.subject ?? d.templates.fr.subject ?? '', d),
        body: rendreGabarit(corps.body ?? d.templates.fr.body, d),
      },
    };
  });
}

const apercus = () => api.appels().filter((a) => a.chemin.endsWith('/preview'));
const corpsDe = () => screen.getByRole('textbox', { name: /^(Corps|Texte du SMS)$/ });

afterEach(() => vi.restoreAllMocks());

describe('Modèles de notification — TCK-3058', () => {
  it('AC5 — « 136 autres · texte fixe » vient de meta, et suit la donnée', async () => {
    servir();
    const premier = rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    expect(await screen.findByText('136 autres · texte fixe')).toBeInTheDocument();
    expect(screen.getByText(/3 sur 139 sont modifiables ici/)).toBeInTheDocument();
    await api.auRepos();
    premier.unmount();

    servir({ meta: { editable: 3, total: 140 } });
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    expect(await screen.findByText('137 autres · texte fixe')).toBeInTheDocument();
    await api.auRepos();
  });

  it('les événements sont groupés par domaine, chacun « Texte par défaut » ou « Texte personnalisé » ; la clé passe en infobulle', async () => {
    servir();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    const nav = await screen.findByRole('navigation', { name: 'Événements' });
    expect(within(nav).getByRole('button', { name: /Réservation confirmée.*Texte personnalisé · E-mail · SMS/ })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /Paiement reçu.*Texte par défaut · E-mail/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Réservation confirmée' })).toHaveAttribute('title', 'Clé : booking_confirmed');
    expect(screen.queryByText('booking_confirmed')).toBeNull();
    await api.auRepos();
  });

  it('AC1 — l’aperçu rend la SAISIE : « Bonjour » corrigé sans enregistrer, la requête porte le corps', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    expect(await screen.findByText('Bonjuor Awa')).toBeInTheDocument();

    await user.clear(corpsDe());
    await user.type(corpsDe(), 'Bonjour {{{{ user.first_name }}');

    await waitFor(() => expect(screen.getByTestId('apercu-corps')).toHaveTextContent('Bonjour Awa'));
    expect(apercus().at(-1)?.corps).toMatchObject({ locale: 'fr', body: 'Bonjour {{ user.first_name }}' });
    expect(screen.getByTestId('etat-du-modele')).toHaveTextContent('Modifié · non enregistré');
    await api.auRepos();
  });

  it('les variables s’insèrent au curseur', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    const corps = corpsDe() as HTMLTextAreaElement;
    await user.click(corps);
    corps.setSelectionRange(7, 7);
    await user.click(screen.getByRole('button', { name: 'Insérer property.title' }));
    expect(corps.value).toBe('Bonjuor{{ property.title }} {{ user.first_name }}');
    await api.auRepos();
  });

  it('AC6 — une saisie non enregistrée : changer d’événement demande ; « Rester » garde, « Abandonner » change ; fermer la page prévient', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    const nav = screen.getByRole('navigation', { name: 'Événements' });

    // Sans modification : aucun dialogue.
    await user.click(within(nav).getByRole('button', { name: /Paiement reçu/ }));
    expect(screen.getByRole('heading', { name: 'Paiement reçu' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(within(nav).getByRole('button', { name: /Réservation confirmée/ }));

    await user.type(corpsDe(), ' !');
    await user.click(within(nav).getByRole('button', { name: /Paiement reçu/ }));
    const dialogue = await screen.findByRole('dialog', { name: 'Quitter sans enregistrer ?' });
    expect(dialogue).toHaveTextContent('Votre modification n’est pas enregistrée.');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    await user.click(within(dialogue).getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(corpsDe()).toHaveValue('Bonjuor {{ user.first_name }} !');

    // Changer de canal demande aussi.
    await user.click(screen.getByRole('button', { name: 'SMS' }));
    const dialogueDuCanal = await screen.findByRole('dialog');
    await user.click(within(dialogueDuCanal).getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(within(nav).getByRole('button', { name: /Paiement reçu/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Abandonner les modifications' }));
    expect(await screen.findByRole('heading', { name: 'Paiement reçu' })).toBeInTheDocument();
    await api.auRepos();
  });

  it('AC7 — « Enregistrer » : « Enregistré à HH:MM », l’événement passe « Texte personnalisé »', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    const nav = await screen.findByRole('navigation', { name: 'Événements' });
    await user.click(within(nav).getByRole('button', { name: /Paiement reçu/ }));
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    await user.type(corpsDe(), ' merci');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByText(/^Enregistré à \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(api.appels(`${LISTE}/payment_received/email`)[0]?.corps).toEqual({ templates: { fr: { subject: 'Réservation {{ booking.code }}', body: 'Paiement reçu merci' } } });
    expect(within(nav).getByRole('button', { name: /Paiement reçu.*Texte personnalisé/ })).toBeInTheDocument();
    expect(screen.getByTestId('etat-du-modele')).toHaveTextContent('Texte personnalisé');
    await api.auRepos();
  });

  it('AC7 — « Revenir au texte par défaut » désactive (is_active = false) la version ENREGISTRÉE, après confirmation', async () => {
    const reservation = MODELES[0];
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');

    await user.click(screen.getByRole('button', { name: 'Revenir au texte par défaut' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Revenir au texte par défaut ?' });
    expect(api.appels(`${LISTE}/booking_confirmed/email`)).toHaveLength(0);
    await user.click(within(dialogue).getByRole('button', { name: 'Revenir au texte par défaut' }));

    await waitFor(() => expect(screen.getByTestId('etat-du-modele')).toHaveTextContent('Texte par défaut'));
    expect(api.appels(`${LISTE}/booking_confirmed/email`)[0]?.corps).toEqual({ is_active: false, templates: reservation.templates });
    expect(screen.queryByRole('button', { name: 'Revenir au texte par défaut' })).toBeNull();
    await api.auRepos();
  });

  describe('TCK-3573 (P303.07) — le modèle changé par un autre pendant la saisie', () => {
    const D = MODELES[0];
    const CHEMIN = `${LISTE}/booking_confirmed/email`;
    type Partiel = Partial<Omit<NotificationTemplateDetail, 'templates'>> & { templates?: Partial<NotificationTemplateDetail['templates']> };

    /** Monte la page, joue la saisie, puis relit la liste changée par un autre. */
    async function saisirPuisRelire(saisir: (user: ReturnType<typeof userEvent.setup>) => Promise<void>, change: Partiel, depart = D) {
      const modeles = [depart, ...MODELES.slice(1)];
      servir({ modeles });
      const user = userEvent.setup();
      const { client } = rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
      await screen.findByText('Bonjuor Awa');
      await saisir(user);
      servir({ modeles: [{ ...depart, ...change, templates: { ...depart.templates, ...change.templates } }, ...MODELES.slice(1)] });
      await act(() => client.refetchQueries({ queryKey: ['super-admin', 'notification-templates'], exact: true }));
      return user;
    }
    const enregistrer = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
      await screen.findByText(/^Enregistré à /);
      await api.auRepos();
      return api.appels(CHEMIN)[0]?.corps;
    };

    it('français corrigé, anglais changé par un autre : seul le français part', async () => {
      const user = await saisirPuisRelire((u) => u.type(corpsDe(), ' !'), { templates: { en: { subject: 'New', body: 'Dear {{ user.first_name }}' } } });
      expect(await enregistrer(user)).toEqual({ templates: { fr: { subject: D.templates.fr.subject, body: 'Bonjuor {{ user.first_name }} !' } } });
    });

    it('anglais corrigé, français changé par un autre : le français part tel que relu, que l’API exige', async () => {
      const relu = { subject: 'Sujet relu', body: 'Bonjour {{ user.first_name }}' };
      const user = await saisirPuisRelire(async (u) => {
        await u.click(screen.getByRole('button', { name: 'Anglais' }));
        await u.type(corpsDe(), ' !');
      }, { templates: { fr: relu } });
      expect(await enregistrer(user)).toEqual({ templates: { fr: relu, en: { subject: D.templates.en.subject, body: 'Hello {{ user.first_name }} !' } } });
    });

    it('corps corrigé, objet de la même langue changé par un autre : l’objet relu part', async () => {
      const user = await saisirPuisRelire((u) => u.type(corpsDe(), ' !'), { templates: { fr: { subject: 'Objet relu', body: D.templates.fr.body } } });
      expect(await enregistrer(user)).toEqual({ templates: { fr: { subject: 'Objet relu', body: 'Bonjuor {{ user.first_name }} !' } } });
    });

    it('une saisie effacée n’en est plus une : le champ suit la relecture', async () => {
      await saisirPuisRelire(async (u) => {
        await u.type(corpsDe(), '!');
        await u.type(corpsDe(), '{Backspace}');
      }, { templates: { fr: { subject: null, body: 'Relu' } } });
      await waitFor(() => expect(corpsDe()).toHaveValue('Relu'));
      expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
      await api.auRepos();
    });

    it('la bascule seule : `is_active` et le français, rien d’autre', async () => {
      const user = await saisirPuisRelire((u) => u.click(screen.getByRole('switch')), {});
      expect(await enregistrer(user)).toEqual({ is_active: false, templates: { fr: D.templates.fr } });
    });

    it('écrire dans un modèle mis de côté le rallume : `is_active` part', async () => {
      const user = await saisirPuisRelire((u) => u.type(corpsDe(), ' !'), {}, { ...D, is_active: false, customized: false });
      expect(await enregistrer(user)).toMatchObject({ is_active: true, templates: { fr: { body: 'Bonjuor {{ user.first_name }} !' } } });
    });
  });

  it("AC4 — le SMS au-delà d’un segment nomme « ’ », et « Remplacer par « ' » » le ramène à un segment", async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    await user.click(screen.getByRole('button', { name: 'SMS' }));

    const alerte = await screen.findByTestId('alerte-sms');
    expect(alerte).toHaveTextContent('107 caractères · 2 segments.');
    expect(alerte).toHaveTextContent('L’apostrophe « ’ » fait passer le SMS en caractères étendus (70 par segment).');
    expect(screen.getByTestId('apercu-segments')).toHaveTextContent('2 segments');

    await user.click(within(alerte).getByRole('button', { name: "Remplacer par « ' » : 1 segment" }));
    expect(corpsDe()).toHaveValue('Takussan : votre réservation {{ booking.code }} est confirmée. L\'arrivée se fait à partir de 14 h, {{ property.title }}.');
    await waitFor(() => expect(screen.getByTestId('apercu-segments')).toHaveTextContent('107 caractères · 1 segment'));
    expect(screen.queryByTestId('alerte-sms')).toBeNull();
    await api.auRepos();
  });

  it('AC8 — aucune IntlError au rendu de l’éditeur', async () => {
    const erreurs = vi.spyOn(console, 'error');
    servir();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    expect(await screen.findByText('Bonjuor Awa')).toBeInTheDocument();
    expect(corpsDe()).toHaveAttribute('placeholder', 'Ex. : Bonjour {{ user.first_name }}, votre réservation est confirmée.');
    await api.auRepos();
    expect(erreurs.mock.calls.flat().map(String).filter((m) => /IntlError|INVALID_MESSAGE|MALFORMED/.test(m))).toEqual([]);
  });

  it('les gestes du super_admin seul : sans lui, ni « Enregistrer », ni la bascule, ni « Revenir au texte par défaut »', async () => {
    servir();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPPORT });
    await screen.findByText('Bonjuor Awa');
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Revenir au texte par défaut' })).toBeNull();
    await api.auRepos();
  });

  it('le super_admin les voit, la bascule dit « Utiliser ce texte à la place du texte par défaut »', async () => {
    servir();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    expect(screen.getByRole('switch', { name: 'Utiliser ce texte à la place du texte par défaut' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revenir au texte par défaut' })).toBeInTheDocument();
    await api.auRepos();
  });
});

describe('TCK-4078 (P378.06) — un texte retapé pendant l’envoi', () => {
  /** Le PATCH reste en route jusqu'à la réponse rendue ici. */
  async function enregistrerEnRoute(user: ReturnType<typeof userEvent.setup>) {
    let repondre = () => {};
    const attente = new Promise<void>((r) => (repondre = r));
    api.sur('PATCH', `${LISTE}/booking_confirmed/email`, async (appel: AppelSimule) => {
      await attente;
      return { data: { ...MODELES[0], templates: { ...MODELES[0].templates, ...(appel.corps as { templates: object }).templates } } };
    });
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.appels(`${LISTE}/booking_confirmed/email`)).toHaveLength(1));
    return () => act(async () => repondre());
  }

  it('reste à l’écran, encore « Modifié »', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    await user.type(corpsDe(), ' un');
    const repondre = await enregistrerEnRoute(user);
    await user.type(corpsDe(), ' deux');
    await repondre();
    expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeEnabled();
    expect(corpsDe()).toHaveValue('Bonjuor {{ user.first_name }} un deux');
    expect(screen.getByTestId('etat-du-modele')).toHaveTextContent('Modifié · non enregistré');
    await api.auRepos();
  });

  it('un autre modèle ouvert entre-temps garde sa saisie', async () => {
    servir();
    const user = userEvent.setup();
    rendre(<ModelesDeNotification />, { compte: COMPTE, gestes: SUPER_ADMIN });
    await screen.findByText('Bonjuor Awa');
    await user.type(corpsDe(), ' un');
    const repondre = await enregistrerEnRoute(user);
    await user.click(within(screen.getByRole('navigation', { name: 'Événements' })).getByRole('button', { name: /Paiement reçu/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Abandonner les modifications' }));
    await screen.findByRole('heading', { name: 'Paiement reçu' });
    await user.type(corpsDe(), ' merci');
    await repondre();
    await api.auRepos();
    expect(corpsDe()).toHaveValue('Paiement reçu merci');
    expect(screen.queryByText(/^Enregistré à/)).toBeNull();
  });
});
