/**
 * P262.06 (TCK-3162) — les cartes du devis et de la tournée tirent leurs gestes et l'adresse de la FICHE. Quand
 * elle devient interdite (403) ou introuvable (404), ils partent avec elle et la liste est relue, d'où la ligne
 * sort ; une panne les laisse. Vraies requêtes, réseau simulé.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import type { InterventionEnFile } from '@/lib/maintenance/files';
import { maintenanceKeys } from '@/lib/queries/maintenance';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { DecisionDuDevis } from '../DecisionDuDevis';
import { InterventionsDuBailleur } from '../InterventionsDuBailleur';
import { InterventionsDuPrestataire } from '../InterventionsDuPrestataire';

const api = doublerLApi();
const LISTE = '/api/maintenance-requests';
const page = (data: readonly object[]) => ({ data, meta: { total: data.length, per_page: 20, current_page: 1, last_page: 1 } });

/** Les listes qui rendent `ligne` tant que la fiche se lit, et la fiche au statut voulu. */
function servir(ligne: { id: number }, fiche: object, estLaListe: (requete: URLSearchParams) => boolean) {
  const etat = { statut: 200 };
  api.parDefaut(page([]));
  api.sur('GET', LISTE, ({ requete }) => page(estLaListe(requete) && ![403, 404].includes(etat.statut) ? [ligne] : []));
  api.sur('GET', `${LISTE}/${ligne.id}`, () => {
    if (etat.statut !== 200) throw new ApiError(etat.statut, { message: 'Erreur' });
    return { data: { ...ligne, ...fiche } };
  });
  return etat;
}

function monter(ui: ReactElement, id: number) {
  const { client } = rendre(ui, { compte: { utilisateur: { id: 18, roles: [] } } });
  return () =>
    act(async () => {
      await client.refetchQueries({ queryKey: maintenanceKeys.detail(id) });
      await api.auRepos();
    });
}

const DEVIS = {
  id: 42, title: 'Étanchéité de la terrasse', status: 'awaiting_owner', quote_amount: 485000, quote_currency: 'XOF', assignee: { id: 12, name: 'Ibrahima Fall' },
};
const FICHE_DU_DEVIS = { quote_lines: [], abilities: { can_decide_quote: true, can_view_quote_pdf: true } };

describe('la décision du devis', () => {
  it.each([403, 404])('fiche relue en %i : ni « Approuver », ni « Refuser », ni PDF', async (statut) => {
    const etat = servir(DEVIS, FICHE_DU_DEVIS, () => false);
    const relire = monter(<DecisionDuDevis ligne={DEVIS as unknown as InterventionEnFile} />, 42);
    await screen.findByRole('button', { name: /^Approuver/ });

    etat.statut = statut;
    await relire();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('fiche relue en 503 : la décision reste', async () => {
    const etat = servir(DEVIS, FICHE_DU_DEVIS, () => false);
    const relire = monter(<DecisionDuDevis ligne={DEVIS as unknown as InterventionEnFile} />, 42);
    await screen.findByRole('button', { name: /^Approuver/ });

    etat.statut = 503;
    api.oublierLesAppels();
    await relire();
    expect(screen.getByRole('button', { name: /^Approuver/ })).toBeInTheDocument();
    expect(api.appels(LISTE)).toHaveLength(0);
  });

  it('chez le bailleur, la liste est relue une fois et le devis en sort', async () => {
    const etat = servir(DEVIS, FICHE_DU_DEVIS, (r) => r.get('filter[status]') === 'awaiting_owner');
    api.sur('GET', '/api/owner/maintenance-summary', { data: { total: 0, by_property: [] } });
    const relire = monter(<InterventionsDuBailleur />, 42);
    await screen.findByRole('button', { name: /^Approuver/ });

    etat.statut = 403;
    api.oublierLesAppels();
    await relire();
    await waitFor(() => expect(screen.queryByText(DEVIS.title)).toBeNull());
    expect(api.appels(`${LISTE}/42`)).toHaveLength(1);
  });
});

describe('le prestataire', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T08:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const PASSAGE = {
    id: 60, title: 'Volet roulant', status: 'assigned', accepted_at: '2026-11-09T08:00:00Z', scheduled_at: '2026-11-11T09:00:00Z',
    property: { id: 7, title: 'Villa', location: { quarter: 'Mermoz' } },
  };
  const ACCES = { access: { street: '12 rue MZ-81', quarter: 'Mermoz', city: 'Dakar', instructions: null } };

  it('l’intervention retirée : la rue disparaît, et le passage sort de la semaine relue', async () => {
    const etat = servir(PASSAGE, ACCES, (r) => r.has('filter[scheduled_from]'));
    const relire = monter(<InterventionsDuPrestataire />, 60);
    expect((await screen.findAllByText('12 rue MZ-81')).length).toBeGreaterThan(0);

    etat.statut = 403;
    await relire();
    expect(screen.queryAllByText('12 rue MZ-81')).toHaveLength(0);
    await waitFor(() => expect(screen.queryAllByText('Volet roulant')).toHaveLength(0));
  });

  it('la liste rend encore la ligne : ni adresse ni itinéraire, et la liste n’est pas relue en boucle', async () => {
    const etat = servir(PASSAGE, ACCES, () => false);
    api.sur('GET', LISTE, ({ requete }) => page(requete.has('filter[scheduled_from]') ? [PASSAGE] : []));
    const relire = monter(<InterventionsDuPrestataire />, 60);
    await screen.findAllByText('12 rue MZ-81');

    etat.statut = 403;
    api.oublierLesAppels();
    await relire();
    expect(screen.queryAllByText('12 rue MZ-81')).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: 'Itinéraire' })).toHaveLength(0);
    const semaines = api.appels(LISTE).filter((a) => a.requete.has('filter[scheduled_from]'));
    expect(semaines.length).toBeGreaterThan(0);
    // Le passage est monté deux fois (« Cette semaine » et « Prochaines ») : une relecture chacun, au plus.
    expect(semaines.length).toBeLessThanOrEqual(2);
  });

  it('« À accepter » : un refus en cours de saisie part avec la fiche', async () => {
    const aAccepter = { id: 52, title: 'Fuite sous l’évier', status: 'assigned', accepted_at: null, file: 'a_accepter', scheduled_at: null, property: PASSAGE.property };
    const etat = servir(aAccepter, { abilities: { can_accept: true, can_decline: true } }, () => false);
    api.sur('GET', LISTE, ({ requete }) => page(requete.get('filter[file]') === 'a_accepter' ? [aAccepter] : []));
    const relire = monter(<InterventionsDuPrestataire />, 52);
    fireEvent.click(await screen.findByRole('button', { name: 'Je refuse' }));
    expect(screen.getByRole('button', { name: 'Confirmer le refus' })).toBeInTheDocument();

    etat.statut = 403;
    await relire();
    expect(screen.getByText('Fuite sous l’évier')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmer le refus' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^J.accepte$/ })).toBeNull();
  });
});
