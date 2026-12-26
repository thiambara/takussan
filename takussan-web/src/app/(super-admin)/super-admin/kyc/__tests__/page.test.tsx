/**
 * TCK-3085 — la page KYC de la console : la file et la décision côte à côte, les pièces dans le panneau, « Vérifier »
 * qui dit sa conséquence avant d'agir, « Rejeter » qui déplie le motif, « Expirent sous 30 j » et « Prévenir
 * l'agence », la décision prise ailleurs, le téléphone (`?dossier=`), le niveau.
 *
 * Remplace l'ancien `page.test.tsx` (TCK-362) et absorbe, au harnais (ADR-0140), les cas du panneau de
 * `KycEcheance.tck-601.test.tsx` (échéances, identifiants partagés) et de `LienPieceKyc.tck-1519.test.tsx` (« file du
 * super-admin ») : ils vivent ici, une classe pour le module.
 *
 * Les assertions portent sur ce que l'opérateur VOIT et sur ce qui PART sur le réseau.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { FileKyc } from '@/components/admin/super/kyc/FileKyc';
import { KycDecisionPanel, REPLI_SUJET_TESTID } from '@/components/admin/super/kyc-queue';
import { FournisseurDEnTete, useDeclarationDEnTete } from '@/components/layout/en-tete-de-la-coque';
import { cleFileKyc, type DossierKyc } from '@/lib/queries/file-kyc';
import { queueCountQueryOptions } from '@/lib/queries/super-admin-queues';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { ApiError } from '@/lib/api';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/kyc' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

const SIGNEE = (id: number) => `http://localhost:8002/api/kyc/documents/${id}?expires=1796292446&signature=abc${id}`;
const RELAIS = (id: number) => `/api/kyc/documents/${id}?expires=1796292446&signature=abc${id}`;

const ilYa = (heures: number) => new Date(Date.now() - heures * 3_600_000).toISOString();
/** `YYYY-MM-DD` local, à `n` jours d'aujourd'hui. */
function dansJours(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function piece(id: number, type: string, surcharge: Record<string, unknown> = {}) {
  return {
    id,
    file_name: `${type}.pdf`,
    mime_type: 'application/pdf',
    size: 1000,
    document_type: type,
    document_number: null,
    // Le LIEN expire dans quinze minutes — c'est toujours « bientôt », et ce n'est pas la pièce.
    signed_url: SIGNEE(id),
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    document_expires_at: null,
    ...surcharge,
  };
}

function dossier(surcharge: Partial<DossierKyc> & Record<string, unknown> = {}): DossierKyc {
  return {
    id: 41,
    subject_type: 'Agency',
    subject_id: 12,
    subject: { id: 12, type: 'Agency', name: 'Keur Immo Mbour', slug: 'keur-immo' },
    status: 'submitted',
    submitted_at: ilYa(72),
    reviewed_at: null,
    reviewed_by: null,
    rejection_reason: null,
    metadata: {},
    expires_at: null,
    renewal: null,
    documents: [
      piece(1, 'rccm', { document_number: 'SN-MBR-2024-B-0418' }),
      piece(2, 'ninea', { document_number: '0071 8820 2G3' }),
      piece(3, 'director_id', { mime_type: 'image/jpeg', file_name: 'cni.jpg', document_expires_at: dansJours(400) }),
    ],
    created_at: ilYa(80),
    updated_at: ilYa(72),
    waiting_since: ilYa(72),
    documents_count: 3,
    documents_required: 3,
    ...surcharge,
  } as DossierKyc;
}

const KEUR = dossier();
const TERANGA = dossier({ id: 42, subject_id: 13, subject: { id: 13, type: 'Agency', name: 'Teranga Résidences', slug: 'teranga' }, waiting_since: ilYa(5), submitted_at: ilYa(5) });
const THIES = dossier({
  id: 50,
  subject_id: 14,
  subject: { id: 14, type: 'Agency', name: 'Thiès Properties', slug: 'thies' },
  status: 'verified',
  reviewed_at: ilYa(24 * 360),
  waiting_since: null,
  expires_at: `${dansJours(12)}T00:00:00+00:00`,
  metadata: { expiry_reminders: [30] },
  documents: [piece(7, 'rccm'), piece(8, 'ninea'), piece(9, 'director_id', { document_expires_at: dansJours(12) })],
});

const COMPTES = { submitted: 2, expiring_30: 1, pending: 1, decided: 4 };

function page(data: DossierKyc[], meta: Record<string, unknown> = {}) {
  return { data, meta: { total: data.length, current_page: 1, last_page: 1, per_page: 20, counts: COMPTES, ...meta } };
}

const api = doublerLApi();

/** La file, selon l'onglet ; le compte « À instruire » de la coque (`per_page=1`). */
api.sur('GET', '/api/admin/kyc', ({ requete }) => {
  if (requete.get('per_page') === '1') return { data: [KEUR], meta: { total: 2, current_page: 1, last_page: 2, per_page: 1 } };
  if (requete.get('filter[expiring_within]')) return page([THIES]);
  if (requete.get('filter[status]') === 'submitted') return page([KEUR, TERANGA]);
  return page([]);
});
api.sur('GET', /^\/api\/admin\/agencies\/\d+$/, ({ chemin }) => ({
  data: { id: Number(chemin.split('/').pop()), name: 'Agence', status: 'active', address: { city: 'Mbour' } },
}));

function monter(url = '', gestes: PlatformAbilities = SUPER) {
  return rendre(<FileKyc />, { compte: COMPTE, gestes, url });
}

const panneau = () => screen.getByTestId('kyc-decision-panel');
const postes = (action?: string) => api.appels().filter((a) => a.methode === 'POST' && (!action || a.chemin.endsWith(`/${action}`)));

describe('KYC — la file', () => {
  it('nomme l’agence, compte les pièces, et met « attend depuis » en ocre au-delà de 48 h (AC5)', async () => {
    monter();
    const keur = await screen.findByTestId('kyc-dossier-41');
    expect(keur).toHaveTextContent('Keur Immo Mbour');
    expect(keur).toHaveTextContent('3/3 pièces · attend depuis 3 j');
    expect(within(keur).getByTestId('kyc-attente')).toHaveClass('text-warning');

    const teranga = screen.getByTestId('kyc-dossier-42');
    expect(teranga).toHaveTextContent('attend depuis 5 h');
    expect(within(teranga).getByTestId('kyc-attente')).not.toHaveClass('text-warning');
  });

  it('demande le sujet en UN include, plus ancien d’abord, et ouvre le premier dossier au bureau', async () => {
    monter();
    await screen.findByTestId('kyc-dossier-41');
    const file = api.appels('/api/admin/kyc').find((a) => a.requete.get('per_page') === '20');
    expect(file?.requete.get('include')).toBe('subject');
    expect(file?.requete.get('filter[status]')).toBe('submitted');
    expect(file?.requete.get('sort')).toBe('submitted_at');
    expect(within(panneau()).getAllByRole('heading', { level: 2, name: 'Keur Immo Mbour' }).length).toBeGreaterThan(0);
  });

  it('les onglets portent leurs comptes ; « À instruire » est le compte de la coque, une seule entrée de cache (AC8)', async () => {
    const { client } = monter();
    const onglets = await screen.findByTestId('kyc-onglets');
    await waitFor(() => expect(within(onglets).getByTestId('kyc-compte-a-instruire')).toHaveTextContent('2'));
    expect(within(onglets).getByTestId('kyc-compte-expirent')).toHaveTextContent('1');
    expect(within(onglets).getByTestId('kyc-compte-a-completer')).toHaveTextContent('1');
    expect(within(onglets).queryByTestId('kyc-compte-decides')).not.toBeInTheDocument();
    expect(within(onglets).getByRole('link', { name: 'Décidés' })).toHaveAttribute('href', '?file=decides');
    expect(client.getQueryData(queueCountQueryOptions('kyc-pending').queryKey)).toBe(2);
    expect(api.appels('/api/admin/kyc').filter((a) => a.requete.get('per_page') === '1')).toHaveLength(1);
  });

  it('l’onglet et la page vivent dans l’URL, et une URL les rejoue (AC8)', async () => {
    monter('file=decides&page=2');
    await api.auRepos();
    const file = api.appels('/api/admin/kyc').find((a) => a.requete.get('per_page') === '20');
    expect(file?.requete.get('filter[status]')).toBe('verified,rejected');
    expect(file?.requete.get('sort')).toBe('-reviewed_at');
    expect(file?.requete.get('page')).toBe('2');
  });

  it('les liens signés sont relus avant leur expiration de 15 min (AC8, TCK-1024)', async () => {
    const { client } = monter();
    await screen.findByTestId('kyc-dossier-41');
    const requete = client.getQueryCache().find({ queryKey: cleFileKyc('a-instruire', 1) });
    const intervalle = (requete?.observers[0]?.options as { refetchInterval?: number }).refetchInterval;
    expect(intervalle).toBeGreaterThan(0);
    expect(intervalle).toBeLessThan(15 * 60_000);
  });

  it('vide : « Rien à instruire » et le lien vers les dossiers qui expirent', async () => {
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1' ? { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 1 } } : page([]),
    );
    monter();
    expect(await screen.findByText('Rien à instruire')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /1 dossier expire sous 30 jours/ })).toHaveAttribute('href', '?file=expirent');
  });

  it('panne de la file : gris, « Réessayer », jamais le message serveur (AC6)', async () => {
    api.refuser('GET', '/api/admin/kyc', 500, { message: 'SQLSTATE boom' });
    monter();
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/SQLSTATE/)).not.toBeInTheDocument();
  });

  it('repli du sujet : « Agence supprimée (#12) », signalé comme repli (AC8)', async () => {
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1' ? { data: [], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } } : page([dossier({ subject: null })]),
    );
    monter();
    const ligne = await screen.findByTestId('kyc-dossier-41');
    expect(within(ligne).getByTestId(REPLI_SUJET_TESTID)).toHaveTextContent('Agence supprimée (#12)');
  });
});

describe('KYC — « Vérifier » dit sa conséquence avant d’agir (AC1)', () => {
  it('le récapitulatif nomme l’agence AVANT tout appel ; le verbe appelle `verify` une fois, même cliqué deux fois', async () => {
    api.sur('POST', '/api/admin/kyc/41/verify', { data: { ...KEUR, status: 'verified' } });
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));

    const recap = await screen.findByTestId('kyc-recapitulatif');
    await waitFor(() => expect(recap).toHaveTextContent('Keur Immo Mbour deviendra vérifiée : elle pourra publier et être reversée.'));
    await api.auRepos();
    expect(postes()).toHaveLength(0);

    const verbe = within(panneau()).getByRole('button', { name: 'Vérifier' });
    await user.dblClick(verbe);
    await api.auRepos();
    expect(postes('verify')).toHaveLength(1);
  });

  it('agence suspendue : « sa suspension reste en place »', async () => {
    api.sur('GET', '/api/admin/agencies/12', { data: { id: 12, name: 'Keur Immo Mbour', status: 'suspended', address: null } });
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));
    await waitFor(() => expect(screen.getByTestId('kyc-recapitulatif')).toHaveTextContent('Keur Immo Mbour deviendra vérifiée ; sa suspension reste en place.'));
  });

  it('un identifiant partagé se rappelle dans le récapitulatif', async () => {
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1' ? { data: [], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } } : page([dossier({ shared_identifiers: { ninea: [{ id: 13, name: 'Teranga Résidences' }], rib_pro: [] } })]),
    );
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));
    expect(screen.getByTestId('kyc-recapitulatif')).toHaveTextContent('⚠ NINEA déjà porté par Teranga Résidences : vous avez vérifié ce point.');
  });
});

describe('KYC — « Rejeter » déplie le motif (AC2)', () => {
  it('le champ n’existe pas avant « Rejeter » ; un jeton le préremplit ; sous 5 caractères rien ne part', async () => {
    api.sur('POST', '/api/admin/kyc/41/reject', { data: { ...KEUR, status: 'rejected' } });
    const user = userEvent.setup();
    monter();
    const p = await screen.findByTestId('kyc-decision-panel');
    await within(p).findByRole('button', { name: 'Rejeter…' });
    expect(within(p).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(p).getByRole('button', { name: 'Rejeter…' }));
    const champ = within(panneau()).getByRole('textbox', { name: /Motif \(5 caractères au moins\)/ });
    await user.click(within(panneau()).getByRole('button', { name: 'Pièce illisible' }));
    expect(champ).toHaveValue('Pièce illisible');

    await user.clear(champ);
    await user.type(champ, '  abc   ');
    await user.click(within(panneau()).getByRole('button', { name: 'Envoyer le rejet' }));
    expect(within(panneau()).getByRole('alert')).toHaveTextContent('Un rejet demande un motif d’au moins 5 caractères.');
    await api.auRepos();
    expect(postes()).toHaveLength(0);

    await user.clear(champ);
    await user.type(champ, '  Le NINEA est celui d’une autre agence.  ');
    await user.click(within(panneau()).getByRole('button', { name: 'Envoyer le rejet' }));
    await api.auRepos();
    expect(postes('reject')).toHaveLength(1);
    expect(postes('reject')[0].corps).toEqual({ reason: 'Le NINEA est celui d’une autre agence.' });
  });

  it('P284.04 (TCK-3372) — la file relue en panne garde le motif, et un refus la remplace', async () => {
    const user = userEvent.setup();
    const { client } = monter();
    const relire = () =>
      act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      });
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Rejeter…' }));
    await user.type(within(panneau()).getByRole('textbox'), 'NINEA illisible');

    api.refuser('GET', '/api/admin/kyc', 503, { message: 'Erreur' });
    await relire();
    expect(within(panneau()).getByRole('textbox')).toHaveValue('NINEA illisible');

    api.refuser('GET', '/api/admin/kyc', 403, { code: 'platform.ability_missing', message: 'Erreur' });
    await relire();
    expect(screen.queryByTestId('kyc-decision-panel')).toBeNull();
  });

  it('changer de dossier VIDE le motif saisi — il ne part jamais avec la décision d’un autre', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Rejeter…' }));
    await user.type(within(panneau()).getByRole('textbox'), 'Motif pour Keur Immo');
    await user.click(screen.getByTestId('kyc-dossier-42'));
    await waitFor(() => expect(within(panneau()).getAllByRole('heading', { level: 2, name: 'Teranga Résidences' }).length).toBeGreaterThan(0));
    await user.click(within(panneau()).getByRole('button', { name: 'Rejeter…' }));
    expect(within(panneau()).getByRole('textbox')).toHaveValue('');
  });

  it('le motif précédent se reprend d’un jeton', async () => {
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1' ? { data: [], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } } : page([dossier({ rejection_reason: 'RCCM illisible' })]),
    );
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Rejeter…' }));
    await user.click(within(panneau()).getByRole('button', { name: 'Motif précédent : RCCM illisible' }));
    expect(within(panneau()).getByRole('textbox')).toHaveValue('RCCM illisible');
  });
});

describe('KYC — décision prise ailleurs, refus (AC6)', () => {
  it('422 `kyc.not_transitionable` : un avis d’information (pas rouge), la file redemandée, rien d’autre envoyé', async () => {
    // La file relue n'a plus le dossier décidé ailleurs : le panneau ne doit ni basculer sur le suivant ni perdre l'avis.
    let decide = false;
    api.sur('GET', '/api/admin/kyc', ({ requete }) => {
      if (requete.get('per_page') === '1') return { data: [], meta: { total: decide ? 1 : 2, current_page: 1, last_page: 1, per_page: 1 } };
      return page(decide ? [TERANGA] : [KEUR, TERANGA]);
    });
    api.sur('POST', '/api/admin/kyc/41/verify', () => {
      decide = true;
      throw new ApiError(422, { code: 'kyc.not_transitionable', message: 'Only submitted KYC dossiers can be reviewed.' });
    });
    api.sur('GET', '/api/admin/kyc/41', { data: { ...KEUR, status: 'verified', reviewed_at: '2026-12-03T14:05:00+00:00' } });
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));
    await waitFor(() => expect(screen.getByTestId('kyc-recapitulatif')).toHaveTextContent('deviendra vérifiée'));
    const avant = api.appels('/api/admin/kyc').length;
    await user.click(within(panneau()).getByRole('button', { name: 'Vérifier' }));

    const avis = await screen.findByTestId('kyc-decide-ailleurs');
    expect(avis).toHaveTextContent(/Ce dossier vient d’être décidé à \d\d:\d\d : vérifié\./);
    expect(avis).toHaveAttribute('data-ton', 'info');
    expect(avis).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/Only submitted/)).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/kyc').length).toBeGreaterThan(avant);
    expect(screen.queryByTestId('kyc-dossier-41')).not.toBeInTheDocument();
    expect(screen.getByTestId('kyc-decide-ailleurs')).toBeInTheDocument();
    expect(within(panneau()).getAllByRole('heading', { level: 2, name: 'Keur Immo Mbour' }).length).toBeGreaterThan(0);
    expect(within(panneau()).queryByRole('button', { name: /Vérifier/ })).not.toBeInTheDocument();
  });

  it('pièce obligatoire manquante : le refus est dit en français', async () => {
    api.refuser('POST', '/api/admin/kyc/41/verify', 422, { code: 'kyc.documents_missing', message: 'Missing documents.' });
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));
    await waitFor(() => expect(within(panneau()).getByRole('button', { name: 'Vérifier' })).toBeEnabled());
    await user.click(within(panneau()).getByRole('button', { name: 'Vérifier' }));
    expect(await within(panneau()).findByRole('alert')).toHaveTextContent('Une pièce obligatoire manque à ce dossier.');
  });

  it('« Seul un dossier soumis peut être instruit. » sur un dossier décidé, sans aucun verbe (AC8)', () => {
    rendre(<KycDecisionPanel dossier={dossier({ status: 'rejected', reviewed_at: ilYa(10) })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    expect(screen.getByText('Seul un dossier soumis peut être instruit.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vérifier|Rejeter/ })).not.toBeInTheDocument();
  });
});

describe('KYC — « Expirent sous 30 j » et « Prévenir l’agence » (AC5)', () => {
  it('l’onglet envoie `filter[expiring_within]=30` ; « Prévenir l’agence » appelle `remind` une fois, puis « Agence prévenue »', async () => {
    api.sur('POST', '/api/admin/kyc/50/remind', { data: { last_reminded_at: new Date().toISOString() } });
    const user = userEvent.setup();
    monter('file=expirent');
    const ligne = await screen.findByTestId('kyc-dossier-50');
    expect(ligne).toHaveTextContent('Pièce dirigeant expire dans 12 j');
    const file = api.appels('/api/admin/kyc').find((a) => a.requete.get('per_page') === '20');
    expect(file?.requete.get('filter[expiring_within]')).toBe('30');
    expect(file?.requete.get('sort')).toBe('expires_at');

    expect(within(panneau()).getByTestId('kyc-echeance-proche')).toHaveTextContent(/Pièce dirigeant expire le .+, dans 12 jours\./);
    expect(within(panneau()).getByTestId('kyc-rappels')).toHaveTextContent('Par e-mail et dans l’espace de l’agence · dernier rappel automatique : à 30 jours de l’échéance');
    await user.click(within(panneau()).getByRole('button', { name: 'Prévenir l’agence' }));
    expect(await within(panneau()).findByText('Agence prévenue')).toBeInTheDocument();
    await api.auRepos();
    expect(postes('remind')).toHaveLength(1);
  });

  it('un rappel trop tôt est dit en français', async () => {
    api.refuser('POST', '/api/admin/kyc/50/remind', 422, { code: 'kyc.remind_too_soon', message: 'Too soon.' });
    const user = userEvent.setup();
    monter('file=expirent');
    await screen.findByTestId('kyc-dossier-50');
    await user.click(within(panneau()).getByRole('button', { name: 'Prévenir l’agence' }));
    expect(await within(panneau()).findByRole('alert')).toHaveTextContent('L’agence a déjà été prévenue il y a moins de 24 heures.');
  });
});

describe('KYC — « Rouvrir le dossier » (TCK-3714, P314.04)', () => {
  it('sur un dossier vérifié : la conséquence, un motif obligatoire, puis `reopen` une fois avec le motif', async () => {
    api.sur('POST', '/api/admin/kyc/50/reopen', { data: { ...THIES, status: 'pending' } });
    const user = userEvent.setup();
    monter('file=expirent');
    await screen.findByTestId('kyc-dossier-50');
    await user.click(within(panneau()).getByRole('button', { name: 'Rouvrir le dossier…' }));
    const feuille = await screen.findByRole('dialog', { name: 'Rouvrir le dossier' });
    expect(feuille).toHaveTextContent('Thiès Properties perdra sa vérification et ses reversements seront bloqués');
    const envoyer = within(feuille).getByRole('button', { name: 'Retirer la vérification' });
    expect(envoyer).toBeDisabled();

    await user.type(within(feuille).getByRole('textbox'), 'RCCM d’une autre société');
    await user.click(envoyer);
    await waitFor(() => expect(postes('reopen')).toHaveLength(1));
    expect(postes('reopen')[0]?.corps).toEqual({ reason: 'RCCM d’une autre société' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rouvrir le dossier' })).toBeNull());
  });

  it('ni sur un dossier soumis, ni sur un dossier rejeté', () => {
    for (const status of ['submitted', 'rejected', 'pending'] as const) {
      const { unmount } = rendre(<KycDecisionPanel dossier={dossier({ status })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
      expect(screen.queryByRole('button', { name: 'Rouvrir le dossier…' })).toBeNull();
      unmount();
    }
  });
});

describe('KYC — les pièces dans le panneau (AC4, AC8)', () => {
  it('côte à côte : RCCM et pièce du dirigeant, par le relais du front ; aucun lien vers un nouvel onglet', async () => {
    monter();
    const cote = await screen.findByTestId('kyc-cote-a-cote');
    expect(within(cote).getByTestId('apercu-rccm').querySelector('object')).toHaveAttribute('data', RELAIS(1));
    expect(within(cote).getByTestId('apercu-director_id')).toHaveAttribute('src', RELAIS(3));
    expect(panneau().querySelectorAll('a[target="_blank"]')).toHaveLength(0);
  });

  it('les vignettes ouvrent la visionneuse plein écran, « 1 / 3 », et se parcourent', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Agrandir la pièce : RCCM' }));
    const visionneuse = await screen.findByTestId('kyc-visionneuse');
    expect(within(visionneuse).getByTestId('kyc-visionneuse-position')).toHaveTextContent('1 / 3');
    expect(visionneuse).toHaveTextContent('SN-MBR-2024-B-0418 · Sans échéance');
    await user.click(within(visionneuse).getByRole('button', { name: 'Pièce suivante' }));
    expect(within(visionneuse).getByTestId('kyc-visionneuse-position')).toHaveTextContent('2 / 3');
    await user.click(within(visionneuse).getByRole('button', { name: 'Fermer la visionneuse' }));
    await waitFor(() => expect(screen.queryByTestId('kyc-visionneuse')).not.toBeInTheDocument());
  });

  it('P289.07 (TCK-3433) — une image qui ne se charge pas laisse place au texte, partout ; un lien renouvelé la réessaie', async () => {
    const ILLISIBLE = "Cette pièce ne s'affiche pas.";
    const user = userEvent.setup();
    const { client } = monter();
    const cote = await screen.findByTestId('kyc-cote-a-cote');
    const vignette = screen.getByTestId('vignette-director_id');
    const enEchec = (zone: HTMLElement) => {
      fireEvent.error(zone.querySelector('img')!);
      expect(zone.querySelector('img')).toBeNull();
      expect(within(zone).getByText(ILLISIBLE)).toBeInTheDocument();
    };
    expect(screen.queryByText(ILLISIBLE)).not.toBeInTheDocument();
    enEchec(cote);
    enEchec(vignette);

    // La vignette ouvre toujours la visionneuse, qui a le même repli.
    await user.click(within(vignette).getByRole('button', { name: 'Agrandir la pièce : Pièce dirigeant' }));
    const visionneuse = await screen.findByTestId('kyc-visionneuse');
    expect(visionneuse.querySelector('img')).toHaveAttribute('src', RELAIS(3));
    enEchec(visionneuse);

    // La file relue rend un lien neuf : l'image est réessayée.
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1'
        ? { data: [], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } }
        : page([dossier({ documents: [piece(1, 'rccm'), piece(2, 'ninea'), piece(3, 'director_id', { mime_type: 'image/jpeg', signed_url: SIGNEE(30) })] })]),
    );
    await act(async () => {
      await client.refetchQueries({ type: 'active' });
      await api.auRepos();
    });
    for (const zone of [cote, vignette, visionneuse]) expect(zone.querySelector('img')).toHaveAttribute('src', RELAIS(30));
    expect(screen.queryByText(ILLISIBLE)).not.toBeInTheDocument();
  });

  it('une pièce absente est « Manquante », et le dossier se dit incomplet', async () => {
    api.sur('GET', '/api/admin/kyc', ({ requete }) =>
      requete.get('per_page') === '1' ? { data: [], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } } : page([dossier({ documents: [piece(1, 'rccm')], documents_count: 1 })]),
    );
    monter();
    const p = await screen.findByTestId('kyc-decision-panel');
    await waitFor(() => expect(within(p).getByTestId('vignette-ninea')).toHaveTextContent('Manquante'));
    expect(p).toHaveTextContent('Dossier incomplet : 1 pièce sur 3.');
  });

  it.each([
    ['lointaine, sans pastille', 200, 'kyc-echeance-valid'],
    ['sous trente jours, signalée sans alarmer', 10, 'kyc-echeance-soon'],
    ['échue : « à renouveler »', -3, 'kyc-echeance-expired'],
  ])('échéance de la pièce du dirigeant %s (TCK-601)', (_, jours, testid) => {
    rendre(<KycDecisionPanel dossier={dossier({ documents: [piece(1, 'rccm'), piece(2, 'ninea'), piece(3, 'director_id', { document_expires_at: dansJours(jours) })] })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    const vignette = screen.getByTestId('vignette-director_id');
    expect(within(vignette).getByTestId(testid)).toBeInTheDocument();
    if (jours < 0) expect(within(vignette).getByTestId(testid)).toHaveTextContent('à renouveler');
  });

  it('l’expiration du LIEN signé n’est jamais lue comme celle de la pièce (TCK-601)', () => {
    rendre(<KycDecisionPanel dossier={dossier({ documents: [piece(1, 'rccm'), piece(2, 'ninea'), piece(3, 'director_id')] })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    expect(within(panneau()).queryByTestId(/kyc-echeance-/)).not.toBeInTheDocument();
    expect(within(screen.getByTestId('vignette-director_id')).getByText('Sans échéance')).toBeInTheDocument();
  });

  it('TCK-3708 — un dossier décidé dit par qui ; un dossier soumis, non', () => {
    const reviewer = { id: 5, name: 'Moussa Fall' };
    const { unmount } = rendre(<KycDecisionPanel dossier={dossier({ status: 'rejected', reviewed_at: ilYa(2), reviewer })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    expect(within(panneau()).getByText(/Décidé par Moussa Fall/)).toBeInTheDocument();
    unmount();
    rendre(<KycDecisionPanel dossier={dossier({ reviewer })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    expect(within(panneau()).queryByText(/Décidé par/)).not.toBeInTheDocument();
  });

  it('un dossier vérifié dit jusqu’à quand (TCK-601)', () => {
    rendre(<KycDecisionPanel dossier={dossier({ status: 'verified', expires_at: `${dansJours(120)}T00:00:00Z` })} onDone={() => {}} />, { compte: COMPTE, gestes: SUPER });
    expect(screen.getByText(/^Vérification valable jusqu'au /)).toBeInTheDocument();
  });

  it('identifiants partagés : un avis nomme les agences et mène à leur fiche, sans bloquer la décision (TCK-601)', () => {
    rendre(
      <KycDecisionPanel dossier={dossier({ shared_identifiers: { ninea: [{ id: 31, name: 'Thiès Habitat' }, { id: 32, name: 'Saly Location' }], rib_pro: [] } })} onDone={() => {}} />,
      { compte: COMPTE, gestes: SUPER },
    );
    const avis = screen.getByTestId('kyc-shared-identifiers');
    expect(avis).toHaveTextContent('NINEA déjà porté par Thiès Habitat, Saly Location');
    expect(within(avis).getByRole('link', { name: 'Voir Thiès Habitat' })).toHaveAttribute('href', '/super-admin/agencies/31');
    expect(avis).not.toHaveTextContent('RIB');
    expect(screen.getByRole('button', { name: 'Vérifier…' })).toBeEnabled();
  });
});

/** La barre du haut de la coque, lue dans ce que l'écran lui déclare. */
function BarreDeLaCoque() {
  const { titre, repli, actions } = useDeclarationDEnTete();
  return (
    <div data-testid="barre-de-la-coque">
      <a href={repli}>{titre}</a>
      {actions}
    </div>
  );
}

describe('P338.01 (TCK-3926) — un dossier ouvert nomme son agence et offre un retour, police agrandie comprise', () => {
  const ouvrir = async (largeur: number, police: number) => {
    onTestFinished(simulerLaFenetre(largeur, { police }));
    rendre(
      <FournisseurDEnTete>
        <BarreDeLaCoque />
        <FileKyc />
      </FournisseurDEnTete>,
      { compte: COMPTE, gestes: SUPER, url: 'dossier=41' },
    );
    await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' });
    return within(screen.getByTestId('barre-de-la-coque'));
  };

  // Sous `md` du CSS (48 rem), la barre du panneau est masquée : seule celle de la coque peut les porter.
  it.each([
    [700, 16],
    [800, 20],
    [1000, 24],
    [1151, 24],
  ])('%i px, police %i : la barre de la coque porte le nom, le retour et « Ouvrir la fiche »', async (largeur, police) => {
    const barre = await ouvrir(largeur, police);
    expect(barre.getByRole('link', { name: 'Keur Immo Mbour' })).toHaveAttribute('href', '/super-admin/kyc?');
    expect(barre.getByRole('link', { name: 'Ouvrir la fiche' })).toHaveAttribute('href', '/super-admin/agencies/12');
  });

  it.each([
    [768, 16],
    [1152, 24],
  ])('%i px, police %i : dès `md`, rien n’est déclaré, la barre du panneau suffit', async (largeur, police) => {
    const barre = await ouvrir(largeur, police);
    expect(barre.queryByText('Keur Immo Mbour')).toBeNull();
    expect(within(panneau()).getByRole('button', { name: 'Retour à la file' })).toBeInTheDocument();
  });
});

describe('KYC — au téléphone, la décision est une feuille du bas (lot fidélité 5, maquette a-3 et a-4)', () => {
  it('« Vérifier… » ouvre la feuille « Vérifier Keur Immo Mbour ? » ; rien ne part avant le verbe, une fois même cliqué deux fois', async () => {
    onTestFinished(simulerLaFenetre(390));
    api.sur('POST', '/api/admin/kyc/41/verify', { data: { ...KEUR, status: 'verified' } });
    const user = userEvent.setup();
    monter('dossier=41');
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Vérifier…' }));

    const feuille = await screen.findByRole('dialog', { name: 'Vérifier Keur Immo Mbour ?' });
    await waitFor(() => expect(within(feuille).getByTestId('kyc-recapitulatif')).toHaveTextContent('Keur Immo Mbour deviendra vérifiée'));
    // La barre reste au repos derrière la feuille : elle ne se déplie pas.
    expect(within(panneau()).getByRole('button', { name: 'Vérifier…', hidden: true })).toBeInTheDocument();
    await api.auRepos();
    expect(postes()).toHaveLength(0);

    await user.dblClick(within(feuille).getByRole('button', { name: 'Vérifier' }));
    await api.auRepos();
    expect(postes('verify')).toHaveLength(1);
  });

  it('« Rejeter… » ouvre la feuille « Rejeter le KYC » ; le motif reste obligatoire ; « Annuler » la ferme sans rien envoyer', async () => {
    onTestFinished(simulerLaFenetre(390));
    api.sur('POST', '/api/admin/kyc/41/reject', { data: { ...KEUR, status: 'rejected' } });
    const user = userEvent.setup();
    monter('dossier=41');
    await user.click(await within(await screen.findByTestId('kyc-decision-panel')).findByRole('button', { name: 'Rejeter…' }));

    let feuille = await screen.findByRole('dialog', { name: 'Rejeter le KYC' });
    await user.click(within(feuille).getByRole('button', { name: 'Envoyer le rejet' }));
    expect(within(feuille).getByRole('alert')).toHaveTextContent('Un rejet demande un motif d’au moins 5 caractères.');
    await user.click(within(feuille).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rejeter le KYC' })).toBeNull());
    await api.auRepos();
    expect(postes()).toHaveLength(0);

    await user.click(within(panneau()).getByRole('button', { name: 'Rejeter…' }));
    feuille = await screen.findByRole('dialog', { name: 'Rejeter le KYC' });
    await user.click(within(feuille).getByRole('button', { name: 'NINEA incohérent' }));
    await user.click(within(feuille).getByRole('button', { name: 'Envoyer le rejet' }));
    await api.auRepos();
    expect(postes('reject')).toHaveLength(1);
    expect(postes('reject')[0].corps).toEqual({ reason: 'NINEA incohérent' });
  });
});

describe('KYC — téléphone et `?dossier=` (AC3, AC7)', () => {
  it('`?dossier=<id>` hors de la page courante se lit par `show`, et ouvre l’écran du dossier (liste masquée sous xl)', async () => {
    api.sur('GET', '/api/admin/kyc/99', { data: dossier({ id: 99, subject: { id: 20, type: 'Agency', name: 'Saly Location', slug: 'saly' } }) });
    monter('dossier=99');
    await waitFor(() => expect(within(panneau()).getAllByText('Saly Location').length).toBeGreaterThan(0));
    expect(api.appels('/api/admin/kyc/99')).toHaveLength(1);
    expect(screen.getByTestId('kyc-dossier-41').closest('ul')?.parentElement?.parentElement).toHaveClass('max-xl:hidden');
  });

  it('`?dossier=<id>` introuvable : il le dit, et ne montre JAMAIS un autre dossier à sa place', async () => {
    api.refuser('GET', '/api/admin/kyc/404', 404, { code: 'not_found', message: 'Not found' });
    monter('dossier=404');
    expect(await screen.findByTestId('kyc-dossier-introuvable')).toHaveTextContent('Ce dossier est introuvable.');
    expect(screen.queryByTestId('kyc-decision-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vérifier…' })).not.toBeInTheDocument();
  });

  it('P269.11 (TCK-3285) — `?dossier=<id>` en panne : l’échec et « Réessayer », jamais « introuvable », même file vide', async () => {
    api.sur('GET', '/api/admin/kyc', page([]));
    api.refuser('GET', '/api/admin/kyc/99', 500, { message: 'panne' });
    monter('dossier=99');
    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByTestId('kyc-dossier-introuvable')).not.toBeInTheDocument();
    api.sur('GET', '/api/admin/kyc/99', { data: dossier({ id: 99, subject: { id: 20, type: 'Agency', name: 'Saly Location', slug: 'saly' } }) });
    await userEvent.setup().click(reessayer);
    await waitFor(() => expect(within(panneau()).getAllByText('Saly Location').length).toBeGreaterThan(0));
  });

  it('`?dossier=<id>` en cours de lecture : un squelette, pas le premier dossier de la file', async () => {
    api.sur('GET', '/api/admin/kyc/99', () => new Promise(() => {}));
    monter('dossier=99');
    expect(await screen.findByTestId('kyc-dossier-en-lecture')).toBeInTheDocument();
    expect(screen.queryByTestId('kyc-decision-panel')).not.toBeInTheDocument();
  });

  it('liste → dossier → retour : l’URL porte `?dossier=`, jamais `window.open`', async () => {
    const ouvrir = vi.spyOn(window, 'open');
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByTestId('kyc-dossier-42'));
    expect(navigationDeTest.requete()).toBe('dossier=42');
    await user.click(within(panneau()).getByRole('button', { name: 'Retour à la file' }));
    expect(navigationDeTest.requete()).toBe('');
    expect(ouvrir).not.toHaveBeenCalled();
    ouvrir.mockRestore();
  });
});

describe('KYC — le niveau (AC6)', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ])('%s par URL : « Réservé », ni tuile ni « Réessayer », zéro appel à `admin/kyc`', async (_, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <FileKyc />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/kyc'))).toHaveLength(0);
  });

  it('page serveur : la garde passe AVANT toute lecture ; refusée, elle rend « Réservé » et pas la file', async () => {
    const pageServeur = await import('../page');
    garde.reponse = <p>Réservé</p>;
    const rendu = (await pageServeur.default()) as { type: unknown };
    expect(rendu.type).toBe('p');
    garde.reponse = null;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe(FileKyc);
    expect((await pageServeur.generateMetadata()).title).toBe('KYC · Console Takussan');
  });

  it('les trois écritures passent par `<Geste>` : sans le niveau, ni « Vérifier », ni « Rejeter », ni « Prévenir »', () => {
    const { unmount } = rendre(<KycDecisionPanel dossier={KEUR} onDone={() => {}} />, { compte: COMPTE, gestes: SUPPORT });
    expect(screen.queryByRole('button', { name: /Vérifier|Rejeter/ })).not.toBeInTheDocument();
    unmount();
    rendre(<KycDecisionPanel dossier={THIES} onDone={() => {}} />, { compte: COMPTE, gestes: SUPPORT });
    expect(screen.queryByRole('button', { name: 'Prévenir l’agence' })).not.toBeInTheDocument();
  });
});
