import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { fetchRadarAdvertiser, settleRadarReply } from '@/lib/queries/radar';
import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { RadarAdvertiserDetail, RadarConsent } from '@/types/radar';
import { RadarAdvertiserCard } from '../RadarAdvertiserCard';
import { reponseRecueEnAttente, reponsesApresIssue } from '../reponses';
import { annonce, annonceur, messageEnvoye, prise, reponse, verdict } from './mocks';

/**
 * TCK-3191 (P255.02, ADR-0143 amendé le 2026-12-23) — une réponse reçue après l'issue finale de son message se tranche dans
 * « À faire » : « Lue, sans suite » rouvre les envois, « STOP » révoque l'annonceur.
 */
vi.mock('@/lib/queries/radar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/radar')>()),
  fetchRadarAdvertiser: vi.fn(),
  settleRadarReply: vi.fn(),
  fetchRadarClaimReminder: vi.fn(async () => ({ data: (await import('./mocks')).apercuRelance() })),
  fetchRadarActivationReminder: vi.fn(async () => ({ data: (await import('./mocks')).SANS_RELANCE })),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const ACCORD = reponse({ id: 31, confirmed_at: '2026-10-21T10:00:00+00:00', settled_at: '2026-10-21T10:00:00+00:00' });

const tardive = (partiel: Partial<RadarConsent> = {}) => reponse({
  id: 40,
  proof: 'provider_message',
  captures: [],
  transcript: 'Annonceur : Je regarde ce soir',
  verdict: verdict({ classification: 'question', reply_text: 'Je regarde ce soir' }),
  created_at: '2026-10-28T11:00:00+00:00',
  ...partiel,
});

const clos = (...reponses: RadarConsent[]) => messageEnvoye({
  status: 'closed', outcome: 'consented', outcome_at: '2026-10-21T10:00:00+00:00', follow_up: null, consents: [ACCORD, ...reponses],
});

async function rendre(reponses: RadarConsent[], partiel: Partial<RadarAdvertiserDetail> = {}) {
  const detail = annonceur({
    listings: [annonce(12, { stage: 'consented', covered_by_consent: true })],
    outreaches: [clos(...reponses)],
    state: { key: 'reply_to_read', since: '2026-10-28T11:00:00+00:00', next_action: 'decide_reply', queue: null },
    ...partiel,
  });
  vi.mocked(fetchRadarAdvertiser).mockResolvedValue({ data: detail });
  render(withIntl(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      {avecGestes(<RadarAdvertiserCard id={detail.id} />)}
    </QueryClientProvider>,
  ));
  await screen.findByTestId('radar-annonceur');
  return userEvent.setup();
}

beforeEach(() => {
  vi.mocked(fetchRadarAdvertiser).mockReset();
  vi.mocked(settleRadarReply).mockReset().mockResolvedValue({ data: clos(tardive({ settled_at: '2026-10-28T12:00:00+00:00' })) });
});

describe('La réponse se juge sur elle-même', () => {
  it('une réponse reçue après l’accord retient tout envoi, jusqu’à ce qu’elle soit tranchée', () => {
    expect(reponseRecueEnAttente([clos()])).toBe(false);
    expect(reponseRecueEnAttente([clos(tardive())])).toBe(true);
    expect(reponseRecueEnAttente([clos(tardive({ settled_at: '2026-10-28T12:00:00+00:00' }))])).toBe(false);
  });

  it('seul un message clos se tranche réponse par réponse ; un message ouvert garde son issue', () => {
    expect(reponsesApresIssue([clos(tardive())]).map(({ reponse: r }) => r.id)).toEqual([40]);
    expect(reponsesApresIssue([messageEnvoye({ consents: [tardive()] })])).toEqual([]);
  });
});

describe('Trancher la réponse dans « À faire »', () => {
  it('« Lue, sans suite » tranche la réponse en un geste', async () => {
    const utilisateur = await rendre([tardive()]);
    const bloc = screen.getByTestId('radar-reponse-apres-issue');
    expect(within(bloc).getAllByText(/Je regarde ce soir/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('radar-annonceur-prochain-geste')).not.toBeInTheDocument();

    await utilisateur.click(within(bloc).getByRole('button', { name: 'Lue, sans suite' }));

    await waitFor(() => expect(settleRadarReply).toHaveBeenCalledWith(40, { decision: 'read' }));
  });

  it('STOP est définitif : un second geste le confirme', async () => {
    const utilisateur = await rendre([tardive()]);
    const bloc = screen.getByTestId('radar-reponse-apres-issue');

    await utilisateur.click(within(bloc).getByRole('button', { name: 'STOP' }));
    expect(settleRadarReply).not.toHaveBeenCalled();
    expect(within(bloc).getByRole('alert')).toHaveTextContent('STOP est définitif');
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Oui, c’est définitif' }));

    await waitFor(() => expect(settleRadarReply).toHaveBeenCalledWith(40, { decision: 'stop' }));
  });

  it('un refus clair vaut STOP : « Lue, sans suite » demande un motif écrit', async () => {
    const utilisateur = await rendre([tardive({ verdict: verdict({ classification: 'refusal', reply_text: 'Non merci' }) })]);
    const bloc = screen.getByTestId('radar-reponse-apres-issue');
    expect(within(bloc).getByText(/L’IA a lu un refus/)).toBeInTheDocument();
    expect(within(bloc).getByRole('button', { name: 'Lue, sans suite' })).toBeDisabled();
    expect(within(bloc).getByRole('button', { name: 'STOP' })).toBeEnabled();

    await utilisateur.type(within(bloc).getByRole('textbox'), ' Il parle du rendez-vous ');
    await utilisateur.click(within(bloc).getByRole('button', { name: 'Lue, sans suite' }));

    await waitFor(() => expect(settleRadarReply).toHaveBeenCalledWith(40, { decision: 'read', reason: 'Il parle du rendez-vous' }));
  });

  it('un refus de l’API se dit dans le bloc, et la fiche se relit', async () => {
    vi.mocked(settleRadarReply).mockRejectedValue(new ApiError(409, { code: 'radar.consent.already_settled' }));
    const utilisateur = await rendre([tardive()]);
    await utilisateur.click(screen.getByRole('button', { name: 'Lue, sans suite' }));

    expect(await screen.findByText('Cette réponse est déjà tranchée.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(fetchRadarAdvertiser).mock.calls.length).toBeGreaterThan(1));
  });

  it('sans la prise en charge, rien ne se tranche ; une réponse tranchée ne s’y montre plus', async () => {
    await rendre([tardive(), tardive({ id: 41, settled_at: '2026-10-28T12:00:00+00:00' })], { claim: prise({ mine: false }) });
    expect(screen.getAllByTestId('radar-reponse-apres-issue')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Lue, sans suite' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'STOP' })).toBeDisabled();
  });
});
