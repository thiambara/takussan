/**
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : le prochain geste du `support` sur un accord confirmé, le bouton
 * du bloc « Accord confirmé » au `super_admin`, le geste de la ligne d'« Accord reçu » ; le dialogue montre le texte fixe
 * mot pour mot, « Ouvrir WhatsApp », puis « J'ai envoyé » ; ce qui bloque se lit sans texte ni lien ; les phrases
 * « relancée le … · prochaine possible le … » et « épuisées » viennent de l'API ; la relance est dans l'historique.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { RadarAdvertiserDetail, RadarAdvertiserRow, RadarClaimReminderPreview } from '@/types/radar';

import { RadarAdvertiserCard } from '../RadarAdvertiserCard';
import { RadarAdvertiserList } from '../RadarAdvertiserList';
import { vueDesFiles } from '../files';
import { annonce, annonceur, apercuRelance, SANS_RELANCE } from './mocks';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/advertisers',
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] };
const COMPTE = { utilisateur: { id: 179, roles: [] } };

const FICHE = '/api/admin/radar/advertisers/7';
const RELANCE = '/api/admin/radar/advertisers/7/claim-reminder';

const api = doublerLApi();
let apercu: RadarClaimReminderPreview;

const DANS_27_JOURS = new Date(Date.now() + 27 * 86_400_000).toISOString();

function accord(partiel: Partial<RadarAdvertiserDetail> = {}): RadarAdvertiserDetail {
  return annonceur({
    listings: [annonce(28, { stage: 'consented', covered_by_consent: true })],
    state: { key: 'consented', since: DANS_27_JOURS, next_action: 'remind_claim', queue: 'consented', claim_expires_at: DANS_27_JOURS },
    publication_readiness: { ready: 1, total: 1, listings: [{ id: 28, ready: true, missing: [] }] },
    ...partiel,
  });
}

beforeEach(() => {
  apercu = apercuRelance();
  api
    .sur('GET', '/api/admin/radar/advertisers/7/activation-reminder', { data: SANS_RELANCE })
    .sur('GET', RELANCE, () => ({ data: apercu }))
    .sur('GET', '/api/admin/radar/advertisers', { data: [], meta: { total: 0, per_page: 25, current_page: 1, last_page: 1 } });
});

async function monter(detail: RadarAdvertiserDetail, gestes: PlatformAbilities = SUPPORT) {
  api.sur('GET', FICHE, { data: detail });
  rendre(<RadarAdvertiserCard id={detail.id} vue={vueDesFiles(new URLSearchParams(''))} />, { compte: COMPTE, gestes });
  await screen.findByTestId('radar-annonceur');
  return userEvent.setup();
}

describe('le geste, à chaque niveau', () => {
  it('support : « Relancer la réclamation » est le prochain geste, et le bloc dit ce qu’il fait', async () => {
    await monter(accord());
    expect(screen.getByTestId('radar-annonceur-prochain-geste')).toHaveAccessibleName(/^Relancer la réclamation/);
    expect(screen.getByTestId('radar-annonceur-relance-explication')).toHaveTextContent(
      '« Relancer la réclamation » renvoie le lien par WhatsApp, avec un rappel de l’échéance. Aucun message à préparer.',
    );
    expect(screen.queryByRole('link', { name: /Publier pour lui/ })).toBeNull();
  });

  it('super_admin : « Publier pour lui » en tête, « Relancer la réclamation » dans le bloc de l’accord', async () => {
    await monter(accord({ state: { key: 'consented', since: null, next_action: 'publish', queue: 'consented', claim_expires_at: DANS_27_JOURS } }), SUPER);
    const bloc = screen.getByTestId('radar-annonceur-accord');
    expect(within(bloc).getByRole('button', { name: /^Relancer la réclamation/ })).toBeEnabled();
    expect(screen.queryByTestId('radar-annonceur-relance-explication')).toBeNull();
  });

  it('sans la prise en charge, le geste est fermé et le dit', async () => {
    await monter(accord({ claim: null }));
    expect(screen.getByTestId('radar-annonceur-prochain-geste')).toBeDisabled();
    expect(screen.getByText('Prenez l’annonceur en charge pour relancer.')).toBeInTheDocument();
  });
});

describe('le dialogue', () => {
  it('montre le texte fixe mot pour mot, « Ouvrir WhatsApp », puis « J’ai envoyé » envoie le canal manuel', async () => {
    const envois: unknown[] = [];
    api.sur('POST', RELANCE, (appel: AppelSimule) => {
      envois.push(appel.corps);
      return { data: apercuRelance({ blocking: ['radar.claim_reminder.too_soon'], text: null, wa_me: null }) };
    });
    const utilisateur = await monter(accord());

    await utilisateur.click(screen.getByTestId('radar-annonceur-prochain-geste'));
    const dialogue = await screen.findByRole('dialog');
    expect(await within(dialogue).findByTestId('radar-relance-reclamation-texte')).toHaveTextContent(/ouvrez votre lien personnel : https:\/\/front\.test\/fr\/claim\/7\.1\.abc/);
    expect(within(dialogue).getByText(/valable jusqu’au 20 déc/)).toBeInTheDocument();
    expect(within(dialogue).getByRole('link', { name: /Ouvrir WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/221771234567?text=Takussan');

    await utilisateur.click(within(dialogue).getByRole('button', { name: 'J’ai envoyé' }));
    await waitFor(() => expect(envois).toEqual([{ channel: 'manual' }]));
  });

  it('un blocage se lit, sans texte ni lien, et « J’ai envoyé » reste fermé', async () => {
    apercu = apercuRelance({ blocking: ['radar.claim_reminder.reply_pending'], text: null, wa_me: null });
    const utilisateur = await monter(accord());

    await utilisateur.click(screen.getByTestId('radar-annonceur-prochain-geste'));
    const dialogue = await screen.findByRole('dialog');
    expect(await within(dialogue).findByTestId('radar-relance-reclamation-blocage')).toHaveTextContent('Une réponse de cet annonceur attend d’être tranchée');
    expect(within(dialogue).queryByTestId('radar-relance-reclamation-texte')).toBeNull();
    expect(within(dialogue).queryByRole('link', { name: /Ouvrir WhatsApp/ })).toBeNull();
    expect(within(dialogue).getByRole('button', { name: 'J’ai envoyé' })).toBeDisabled();
  });
});

describe('les phrases et l’historique', () => {
  it('après une relance : « Réclamation relancée le … · prochaine possible le … »', async () => {
    apercu = apercuRelance({ reminders: { sent: 1, max: 2, last_sent_at: '2026-11-30T10:00:00+00:00', next_possible_at: '2026-12-07T10:00:00+00:00' } });
    await monter(accord());
    expect(await screen.findByTestId('radar-relance-reclamation-phrase')).toHaveTextContent(/^Réclamation relancée le 30 nov\.? 2026 · prochaine possible le 7 déc\.? 2026$/);
  });

  it('à la limite : « Les relances de réclamation sont épuisées : un super-administrateur peut publier pour lui. »', async () => {
    apercu = apercuRelance({ reminders: { sent: 2, max: 2, last_sent_at: '2026-12-07T10:00:00+00:00', next_possible_at: null } });
    await monter(accord());
    expect(await screen.findByTestId('radar-relance-reclamation-phrase')).toHaveTextContent(
      'Les relances de réclamation sont épuisées : un super-administrateur peut publier pour lui.',
    );
  });

  it('la relance est dans l’historique, distincte des messages, avec son texte et sa version', async () => {
    await monter(accord({
      claim_reminders: [{
        id: 3, outreach_id: 5, version: 'reclamation.v1', locale: 'fr', message: 'Takussan — Bonjour, le texte exact.',
        channel: 'whatsapp_manual', provider_status: null, provider_error_code: null, sent_at: '2026-11-30T10:00:00+00:00', sent_by: { id: 2, name: 'Pape Ndiaye' },
      }],
    }));
    const relance = screen.getByTestId('radar-annonceur-historique-relance');
    expect(within(relance).getByText('Relance de réclamation')).toBeInTheDocument();
    expect(within(relance).getByText('reclamation.v1')).toBeInTheDocument();
    expect(within(relance).getByText('Pape Ndiaye')).toBeInTheDocument();
    expect(within(relance).getByTestId('radar-annonceur-historique-relance-texte')).toHaveTextContent('Takussan — Bonjour, le texte exact.');
  });

  // TCK-3119 — les libellés de remise des messages : l'état, et le motif d'un code de Meta connu.
  it.each([
    ['whatsapp_cloud', 'failed', 131026, 'Non remis', 'Destinataire injoignable sur WhatsApp'],
    ['whatsapp_cloud', 'failed', 131000, 'Non remis', null],
    ['whatsapp_cloud', 'delivered', null, 'Remis', null],
    ['whatsapp_cloud', 'ambiguous', null, null, null],
    ['whatsapp_manual', null, null, null, null],
  ] as const)('la remise d’une relance (%s, %s, %s) se lit « %s », motif « %s »', async (channel, provider_status, provider_error_code, etat, motif) => {
    await monter(accord({
      claim_reminders: [{
        id: 3, outreach_id: 5, version: 'reclamation.v1', locale: 'fr', message: 'Le texte exact.',
        channel, provider_status, provider_error_code, sent_at: '2026-11-30T10:00:00+00:00', sent_by: null,
      }],
    }));
    const relance = within(screen.getByTestId('radar-annonceur-historique-relance'));
    expect(relance.queryByTestId('radar-message-remise')?.textContent ?? null).toBe(etat);
    expect(relance.queryByTestId('radar-message-motif-echec')?.textContent ?? null).toBe(motif);
  });
});

describe('la ligne d’« Accord reçu »', () => {
  function ligne(): RadarAdvertiserRow {
    return {
      id: 7, phone: '+221771234567', display_name: 'Ibrahima Fall', nature: 'probable_owner', do_not_contact_at: null, claim: null,
      consent: { confirmed_at: '2026-11-20T10:00:00+00:00', claim_expires_at: DANS_27_JOURS, consented_count: 1 },
      claim_reminders: { sent: 0, max: 2, last_sent_at: null, next_possible_at: null },
    };
  }

  it('support : le geste prend l’annonceur en charge, puis ouvre le dialogue', async () => {
    const prises: string[] = [];
    api
      .sur('GET', '/api/admin/radar/advertisers/queue-counts', { data: { replied: 0, to_contact: 0, follow_up: 0, consented: 1, left_to_operator: 0, awaiting: 0 } })
      .sur('GET', '/api/admin/radar/dashboard', { data: { follow_ups_due: 0, replies_to_read: 0, stages: {} } })
      .sur('GET', '/api/admin/radar/advertisers', { data: [ligne()], meta: { total: 1, per_page: 25, current_page: 1, last_page: 1 } })
      .sur('POST', '/api/admin/radar/advertisers/7/claim', (appel: AppelSimule) => {
        prises.push(appel.chemin);
        return { data: { claim: { by: { id: 179, name: 'Moi' }, until: DANS_27_JOURS, mine: true } } };
      });
    rendre(<RadarAdvertiserList />, { compte: COMPTE, gestes: SUPPORT, url: 'queue=consented' });
    const rangee = await screen.findByTestId('radar-annonceur-7');
    const utilisateur = userEvent.setup();

    await utilisateur.click(within(rangee).getByRole('button', { name: /^Relancer la réclamation/ }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(prises).toEqual(['/api/admin/radar/advertisers/7/claim']);
    expect(screen.queryByRole('link', { name: /Publier pour lui/ })).toBeNull();
  });

  it('à la limite : la ligne dit « épuisées » et le geste est fermé', async () => {
    api
      .sur('GET', '/api/admin/radar/advertisers/queue-counts', { data: { replied: 0, to_contact: 0, follow_up: 0, consented: 1, left_to_operator: 0, awaiting: 0 } })
      .sur('GET', '/api/admin/radar/dashboard', { data: { follow_ups_due: 0, replies_to_read: 0, stages: {} } })
      .sur('GET', '/api/admin/radar/advertisers', {
        data: [{ ...ligne(), claim_reminders: { sent: 2, max: 2, last_sent_at: '2026-12-07T10:00:00+00:00', next_possible_at: null } }],
        meta: { total: 1, per_page: 25, current_page: 1, last_page: 1 },
      });
    rendre(<RadarAdvertiserList />, { compte: COMPTE, gestes: SUPPORT, url: 'queue=consented' });
    const rangee = await screen.findByTestId('radar-annonceur-7');
    expect(within(rangee).getByTestId('radar-relance-reclamation-phrase')).toHaveTextContent(/épuisées/);
    expect(within(rangee).getByRole('button', { name: /^Relancer la réclamation/ })).toBeDisabled();
  });
});
