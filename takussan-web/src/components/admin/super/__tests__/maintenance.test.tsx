/**
 * TCK-3074 — la page Maintenance de la console : la carte d'état (aucune · programmée, par qui · en cours), l'historique
 * et ses issues, l'assistant en trois temps (quand · ce qui s'arrête · le message et son aperçu), le récapitulatif de
 * l'effet AVANT tout envoi, puis le second facteur ; « Annuler » confirmé au bureau comme au téléphone ; le niveau.
 *
 * Remplace, au harnais (ADR-0140), `MaintenanceScheduler.test.tsx` et `maintenance.double-facteur.test.tsx` (TCK-3070 :
 * le rejeu après le step-up vit ici) et le cas « annulation refusée » de `gestes-refuses.p228-04.test.tsx` (l'erreur
 * se lit désormais DANS le récapitulatif). Les bornes du sélecteur de date gardent leur fichier (vrai sélecteur).
 */
process.env.TZ = 'Africa/Dakar';

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { MaintenanceCourante, MaintenanceDeLaConsole, MaintenancePassee } from '@/types/super-admin';

import { MaintenanceConsole } from '../maintenance';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/system/maintenance' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
// La primitive de date (bouton + popover) ramenée à un champ natif ; ses bornes ont leur propre fichier.
vi.mock('@/components/ui/date-time-picker', () => ({
  DateTimePicker: ({ id, value, onValueChange }: { id?: string; value?: string; onValueChange: (v: string) => void }) => (
    <input id={id} type="datetime-local" value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));

const api = doublerLApi();

const GESTE = '/api/admin/maintenance';
const STEP_UP = '/api/auth/two-factor/step-up';
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

const MARIAMA = { id: 7, name: 'Mariama Diallo' };
const IBRAHIMA = { id: 8, name: 'Ibrahima Sarr' };

const HISTOIRE: MaintenancePassee[] = [
  { id: 3, starts_at: '2026-11-12T22:00:00+00:00', ends_at: '2026-11-12T22:40:00+00:00', mode: 'read_only', created_by: IBRAHIMA, outcome: 'completed', cancelled_by: null, cancelled_at: null },
  { id: 2, starts_at: '2026-10-28T23:00:00+00:00', ends_at: '2026-10-28T23:30:00+00:00', mode: 'banner', created_by: MARIAMA, outcome: 'cancelled', cancelled_by: IBRAHIMA, cancelled_at: '2026-10-28T23:15:00+00:00' },
  { id: 1, starts_at: '2026-10-03T01:00:00+00:00', ends_at: '2026-10-03T01:05:00+00:00', mode: 'down', created_by: IBRAHIMA, outcome: 'cancelled_before_start', cancelled_by: MARIAMA, cancelled_at: '2026-10-02T10:00:00+00:00' },
];

const PROGRAMMEE: MaintenanceCourante = {
  id: 9,
  state: 'scheduled',
  starts_at: '2026-11-26T22:00:00+00:00',
  ends_at: '2026-11-26T23:00:00+00:00',
  mode: 'down',
  severity: 'interruption',
  banner_lead_minutes: 30,
  banner_from: '2026-11-26T21:30:00+00:00',
  messages: { fr: 'Takussan sera fermé jeudi soir.', en: null },
  created_by: MARIAMA,
  created_at: '2026-11-23T09:00:00+00:00',
};

function etat(current: MaintenanceCourante | null, history: MaintenancePassee[] = HISTOIRE): MaintenanceDeLaConsole {
  return {
    active: current?.state === 'active',
    show_banner: false,
    window: null,
    generated_at: '2026-11-23T10:00:00+00:00',
    current,
    history,
  };
}

function servir(donnees: MaintenanceDeLaConsole) {
  api.sur('GET', GESTE, { data: donnees });
}

function monter(gestes: PlatformAbilities = SUPER) {
  return rendre(
    <GardeDoubleFacteur>
      <MaintenanceConsole />
    </GardeDoubleFacteur>,
    { compte: COMPTE, gestes },
  );
}

/** Au téléphone : la requête `(width < 48rem)` répond vrai. */
function auTelephone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('48rem'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

const ecritures = () => api.appels(GESTE).filter((a) => a.methode !== 'GET');

/** Les trois étapes jusqu'au récapitulatif. */
async function programmer(
  user: ReturnType<typeof userEvent.setup>,
  { mode = 'Hors ligne', debut = '2026-11-26T22:00', fin = '2026-11-26T23:00' }: { mode?: string; debut?: string; fin?: string } = {},
) {
  await user.click(await screen.findByRole('button', { name: 'Programmer une maintenance' }));
  const assistant = await screen.findByTestId('assistant-maintenance');
  await user.type(within(assistant).getByLabelText('Début'), debut);
  await user.type(within(assistant).getByLabelText('Fin'), fin);
  await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
  await user.click(within(assistant).getByRole('radio', { name: new RegExp(mode) }));
  await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
  return assistant;
}

describe('Maintenance — la carte d’état et l’historique', () => {
  it('aucune fenêtre : « Aucune maintenance en cours ni programmée », la dernière, l’historique et ses trois issues ; rien à annuler', async () => {
    servir(etat(null));
    monter();

    expect(await screen.findByText('Aucune maintenance en cours ni programmée')).toBeInTheDocument();
    expect(screen.getByText(/Dernière maintenance : 12 nov\.( 2026)?, lecture seule, 40 min\./)).toBeInTheDocument();
    const lignes = within(screen.getByTestId('historique')).getAllByRole('row').slice(1);
    expect(lignes.map((l) => within(l).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      [expect.stringMatching(/^12 nov\.( 2026)? 22:00-22:40$/), 'Lecture seule', 'Ibrahima Sarr', 'Terminée'],
      [expect.stringMatching(/^28 oct\.( 2026)? 23:00-23:30$/), 'Bandeau', 'Mariama Diallo', 'Annulée par Ibrahima Sarr'],
      [expect.stringMatching(/^3 oct\.( 2026)? 01:00-01:05$/), 'Hors ligne', 'Ibrahima Sarr', 'Annulée avant le début'],
    ]);
    expect(screen.queryByRole('button', { name: /Annuler la maintenance/ })).not.toBeInTheDocument();
  });

  it('programmée : le mode, le créneau, le bandeau, l’auteur et la date', async () => {
    servir(etat(PROGRAMMEE));
    monter();

    const carte = await screen.findByTestId('carte-etat');
    expect(carte).toHaveAttribute('data-etat', 'scheduled');
    expect(carte).toHaveTextContent('Programmée');
    expect(carte).toHaveTextContent('Hors ligne · jeudi 26 nov. 22:00 → 23:00');
    expect(carte).toHaveTextContent(/Bandeau dès 21:30 · programmée par Mariama Diallo le 23 nov\./);
    expect(within(carte).getByRole('button', { name: 'Annuler la maintenance…' })).toBeInTheDocument();
  });

  it('en cours : « depuis 22:00, fin prévue 23:00 », et « Terminer maintenant… »', async () => {
    servir(etat({ ...PROGRAMMEE, state: 'active' }));
    monter();

    const carte = await screen.findByTestId('carte-etat');
    expect(carte).toHaveTextContent('En cours');
    expect(carte).toHaveTextContent('Hors ligne · depuis 22:00, fin prévue 23:00');
    expect(carte).toHaveTextContent('Le site et l’application sont fermés ; la console reste ouverte');
    expect(within(carte).getByRole('button', { name: 'Terminer maintenant…' })).toBeInTheDocument();
  });

  it('« Voir ce que verront les visiteurs » montre l’aperçu de la fenêtre courante', async () => {
    servir(etat(PROGRAMMEE));
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Voir ce que verront les visiteurs' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Ce que verront les visiteurs' });
    expect(within(dialogue).getByTestId('apercu-bandeau')).toHaveTextContent('Takussan sera fermé jeudi soir.');
    expect(within(dialogue).getByTestId('apercu-fermeture')).toHaveTextContent('Retour prévu à 23:00.');
  });

  it('AC7 — lecture en 500 : état gris et « Réessayer », jamais « Aucune maintenance »', async () => {
    api.refuser('GET', GESTE, 500, { message: 'Server Error' });
    monter();

    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/Aucune maintenance/)).not.toBeInTheDocument();
    expect(screen.queryByText('Server Error')).not.toBeInTheDocument();
  });
});

describe('Maintenance — programmer en trois temps, puis le récapitulatif', () => {
  it('AC2 — « Hors ligne », jeudi 22:00 → 23:00, 30 min : le récapitulatif dit l’effet AVANT tout POST, puis le POST attendu', async () => {
    servir(etat(null));
    api.sur('POST', GESTE, { data: etat(null) }, 201);
    const user = userEvent.setup();
    const { client } = monter();
    const invalidations = vi.spyOn(client, 'invalidateQueries');

    const assistant = await programmer(user);
    // Messages préremplis dans la langue de chaque champ (TCK-292) ; plus de champ wolof.
    expect(within(assistant).getByLabelText('Message en français')).toHaveValue('Maintenance planifiée. Certaines actions peuvent être indisponibles.');
    expect(within(assistant).getByLabelText('Message en anglais')).toHaveValue('Scheduled maintenance. Some actions may be unavailable.');
    expect(within(assistant).queryByLabelText(/wolof/i)).not.toBeInTheDocument();
    await user.click(within(assistant).getByRole('button', { name: 'Vérifier et programmer…' }));

    const recap = await screen.findByTestId('recapitulatif-du-geste');
    const effet = within(recap).getByTestId('effet-programmer');
    // TCK-3070 : une phrase grasse (l'effet et sa fenêtre), puis trois puces, comme la maquette.
    expect(within(effet).getByText('Fermer Takussan jeudi 26 nov. de 22:00 à 23:00.').tagName).toBe('STRONG');
    expect(effet).toHaveTextContent('Les visiteurs et les agences verront un bandeau dès 21:30');
    expect(within(effet).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '· Les paiements et les publications s’arrêtent pendant la fermeture.',
      '· La console reste ouverte ; les tâches planifiées continuent.',
      '· Vous pourrez l’annuler jusqu’à 22:00, et la terminer plus tôt ensuite.',
    ]);
    const verbe = within(recap).getByTestId('recapitulatif-confirmer');
    expect(verbe).toHaveTextContent('Fermer Takussan jeudi de 22:00 à 23:00');
    expect(verbe).not.toHaveTextContent(/^Confirmer$/);
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);

    await user.click(verbe);
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    const corps = ecritures()[0].corps as Record<string, unknown>;
    expect(corps).toMatchObject({
      starts_at: '2026-11-26T22:00:00.000Z',
      ends_at: '2026-11-26T23:00:00.000Z',
      mode: 'down',
      severity: 'interruption',
      banner_lead_minutes: 30,
    });
    expect(corps.messages).toEqual({
      fr: 'Maintenance planifiée. Certaines actions peuvent être indisponibles.',
      en: 'Scheduled maintenance. Some actions may be unavailable.',
    });
    // Le statut public est relu après le geste.
    await waitFor(() => expect(screen.queryByTestId('recapitulatif-du-geste')).not.toBeInTheDocument());
    expect(invalidations).toHaveBeenCalledWith({ queryKey: ['maintenance-status'] });
  });

  it('AC6 — les trois phrases de mode, conformes à shouldBlock() ; l’aperçu suit le mode', async () => {
    servir(etat(null));
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Programmer une maintenance' }));
    const assistant = await screen.findByTestId('assistant-maintenance');
    await user.type(within(assistant).getByLabelText('Début'), '2026-11-26T22:00');
    await user.type(within(assistant).getByLabelText('Fin'), '2026-11-26T23:00');
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    expect(within(assistant).getByTestId('phrase-banner')).toHaveTextContent('Tout fonctionne ; un message s’affiche en haut de chaque page.');
    expect(within(assistant).getByTestId('phrase-read_only')).toHaveTextContent('On consulte ; aucune écriture — ni paiement, ni publication, ni message.');
    expect(within(assistant).getByTestId('phrase-down')).toHaveTextContent('Le site et l’application sont fermés ; la console reste ouverte.');

    // Bandeau : un bandeau seul.
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    expect(within(assistant).getByTestId('apercu-bandeau')).toBeInTheDocument();
    expect(within(assistant).queryByTestId('apercu-fermeture')).not.toBeInTheDocument();
    // Lecture seule : le site reste ouvert, un bandeau.
    await user.click(within(assistant).getByRole('button', { name: 'Retour' }));
    await user.click(within(assistant).getByRole('radio', { name: /Lecture seule/ }));
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    expect(within(assistant).getByTestId('apercu-bandeau')).toBeInTheDocument();
    expect(within(assistant).queryByTestId('apercu-fermeture')).not.toBeInTheDocument();
    // Hors ligne : le bandeau avant, la page de fermeture pendant.
    await user.click(within(assistant).getByRole('button', { name: 'Retour' }));
    await user.click(within(assistant).getByRole('radio', { name: /Hors ligne/ }));
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    expect(within(assistant).getByTestId('apercu-bandeau')).toBeInTheDocument();
    expect(within(assistant).getByTestId('apercu-fermeture')).toHaveTextContent('Retour prévu à 23:00.');
  });

  it('les gardes de saisie : « Continuer » inactif sans dates ou fin ≤ début ; « Vérifier » inactif sans message français', async () => {
    servir(etat(null));
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Programmer une maintenance' }));
    const assistant = await screen.findByTestId('assistant-maintenance');
    expect(within(assistant).getByRole('button', { name: 'Continuer' })).toBeDisabled();
    await user.type(within(assistant).getByLabelText('Début'), '2026-11-26T22:00');
    await user.type(within(assistant).getByLabelText('Fin'), '2026-11-26T21:00');
    expect(within(assistant).getByRole('button', { name: 'Continuer' })).toBeDisabled();
    expect(within(assistant).getByText('La fin doit suivre le début.')).toBeInTheDocument();
    await user.clear(within(assistant).getByLabelText('Fin'));
    await user.type(within(assistant).getByLabelText('Fin'), '2026-11-26T23:30');
    expect(within(assistant).getByText('Durée : 1 h 30')).toBeInTheDocument();
    expect(within(assistant).getByText(/dès 21:30 sur le site/)).toBeInTheDocument();
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    await user.click(within(assistant).getByRole('button', { name: 'Continuer' }));
    await user.clear(within(assistant).getByLabelText('Message en français'));
    expect(within(assistant).getByRole('button', { name: 'Vérifier et programmer…' })).toBeDisabled();
  });

  it('« Retour » depuis le récapitulatif rouvre la troisième étape, saisie intacte ; rien n’est parti', async () => {
    servir(etat(null));
    const user = userEvent.setup();
    monter();

    const assistant = await programmer(user, { mode: 'Bandeau' });
    await user.clear(within(assistant).getByLabelText('Message en anglais'));
    await user.type(within(assistant).getByLabelText('Message en français'), ' Merci.');
    await user.click(within(assistant).getByRole('button', { name: 'Vérifier et programmer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByTestId('recapitulatif-confirmer')).toHaveTextContent('Afficher le bandeau jeudi de 22:00 à 23:00');
    await user.click(within(recap).getByRole('button', { name: 'Retour' }));

    const rouvert = await screen.findByTestId('assistant-maintenance');
    expect(within(rouvert).getByLabelText('Message en français')).toHaveValue('Maintenance planifiée. Certaines actions peuvent être indisponibles. Merci.');
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);
  });

  it('une fenêtre existe : le récapitulatif dit qu’elle sera remplacée ; sans message anglais, aucun `en` ni `wo`', async () => {
    servir(etat(PROGRAMMEE));
    api.sur('POST', GESTE, { data: etat(null) }, 201);
    const user = userEvent.setup();
    monter();

    const assistant = await programmer(user, { mode: 'Lecture seule', debut: '2026-11-27T22:00', fin: '2026-11-28T01:00' });
    await user.clear(within(assistant).getByLabelText('Message en anglais'));
    await user.click(within(assistant).getByRole('button', { name: 'Vérifier et programmer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByTestId('fenetre-remplacee')).toHaveTextContent(
      'La maintenance déjà programmée (jeudi 26 nov. de 22:00 à 23:00) sera remplacée.',
    );
    expect(within(recap).getByTestId('effet-programmer')).toHaveTextContent('du vendredi 27 nov. 22:00 au samedi 28 nov. 01:00');
    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toMatchObject({ mode: 'read_only', severity: 'interruption', messages: { fr: expect.any(String) } });
    expect((ecritures()[0].corps as { messages: object }).messages).not.toHaveProperty('en');
    expect((ecritures()[0].corps as { messages: object }).messages).not.toHaveProperty('wo');
  });

  it('TCK-3070 — « Programmer » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    servir(etat(null));
    let n = 0;
    api
      .sur('POST', GESTE, () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: etat(null) };
      }, 201)
      .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter();

    const assistant = await programmer(user);
    await user.click(within(assistant).getByRole('button', { name: 'Vérifier et programmer…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByTestId('recapitulatif-confirmer'));
    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));

    await waitFor(() => expect(ecritures()).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Maintenance — annuler, au bureau comme au téléphone', () => {
  it.each([
    ['au bureau', false],
    ['à 390', true],
  ])('AC3 — %s : premier clic → récapitulatif et AUCUN DELETE ; le verbe → un DELETE', async (_, tel) => {
    if (tel) auTelephone();
    servir(etat(PROGRAMMEE));
    api.sur('DELETE', GESTE, { data: etat(null) });
    const user = userEvent.setup();
    const { client } = monter();
    const invalidations = vi.spyOn(client, 'invalidateQueries');

    await user.click(await screen.findByRole('button', { name: 'Annuler la maintenance…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    if (tel) {
      // TCK-3074 a-7 : la feuille du téléphone nomme la fermeture avec son heure, et dit « Garder ».
      expect(within(recap).getByRole('heading', { name: 'Annuler la fermeture de jeudi 26 nov. 22:00 ?' })).toBeInTheDocument();
      expect(recap).toHaveTextContent('Le bandeau disparaîtra et le site restera ouvert jeudi 26 nov. à 22:00.');
      expect(within(recap).getByRole('button', { name: 'Garder' })).toBeInTheDocument();
    } else {
      expect(within(recap).getByRole('heading', { name: /Annuler la maintenance de jeudi 26 nov\. \?/ })).toBeInTheDocument();
      expect(recap).toHaveTextContent('La maintenance de jeudi 26 nov. à 22:00 n’aura pas lieu');
      expect(within(recap).getByRole('button', { name: 'Garder la maintenance' })).toBeInTheDocument();
    }
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);

    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].methode).toBe('DELETE');
    await waitFor(() => expect(invalidations).toHaveBeenCalledWith({ queryKey: ['maintenance-status'] }));
  });

  it('« Garder la maintenance » ne supprime rien', async () => {
    servir(etat(PROGRAMMEE));
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Annuler la maintenance…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Garder la maintenance' }));
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);
  });

  it('en cours : « Terminer maintenant… » passe aussi par le récapitulatif', async () => {
    servir(etat({ ...PROGRAMMEE, state: 'active' }));
    api.sur('DELETE', GESTE, { data: etat(null) });
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Terminer maintenant…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Takussan rouvre tout de suite');
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);
    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
  });

  it('P228.04 — une annulation refusée se lit DANS le récapitulatif, jamais en silence', async () => {
    servir(etat(PROGRAMMEE));
    api.refuser('DELETE', GESTE, 422, { message: 'Refusé par l’API' });
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Annuler la maintenance…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    expect(await within(recap).findByRole('alert')).toHaveTextContent('Refusé par l’API');
  });

  it('TCK-3070 — « Annuler » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    servir(etat(PROGRAMMEE));
    let n = 0;
    api
      .sur('DELETE', GESTE, () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: etat(null) };
      })
      .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Annuler la maintenance…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByTestId('recapitulatif-confirmer'));
    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));

    await waitFor(() => expect(ecritures()).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });

  it('AC4 — à 390 : « Programmer une maintenance » absent du DOM ; la page reste lisible', async () => {
    auTelephone();
    servir(etat(PROGRAMMEE));
    monter();

    expect(await screen.findByRole('button', { name: 'Annuler la maintenance…' })).toBeInTheDocument();
    expect(screen.queryByText('Programmer une maintenance')).not.toBeInTheDocument();
    expect(screen.getByText('Programmer une maintenance se fait depuis le bureau.')).toBeInTheDocument();
    expect(within(screen.getByTestId('historique')).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('Maintenance — le niveau (AC5)', () => {
  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('%s : « Réservé », zéro lecture de `admin/maintenance`', async (_, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <MaintenanceConsole />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/maintenance'))).toHaveLength(0);
  });

  it('sans le niveau `super_admin` (page montée sans sa garde) : ni « Programmer », ni « Annuler », ni « Terminer »', async () => {
    servir(etat(PROGRAMMEE));
    monter(SUPPORT);
    expect(await screen.findByTestId('carte-etat')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Programmer une maintenance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Annuler la maintenance|Terminer maintenant/ })).not.toBeInTheDocument();
  });

  it('page serveur : la garde passe AVANT toute lecture ; « Maintenance · Console Takussan »', async () => {
    const page = await import('@/app/(super-admin)/super-admin/system/maintenance/page');
    garde.reponse = <p>Réservé</p>;
    expect(((await page.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await page.default()) as { type: unknown }).type).toBe(MaintenanceConsole);
    expect((await page.generateMetadata()).title).toBe('Maintenance · Console Takussan');
  });

  it('H1 « Maintenance » (jamais « Mode maintenance »)', async () => {
    servir(etat(null));
    monter();
    expect(await screen.findByRole('heading', { level: 1, name: 'Maintenance' })).toBeInTheDocument();
  });
});
