/**
 * TCK-3089 — « Demandes de droits » : la file à échéance (jours restants, ocre sous 7 jours, rouge dépassée), le
 * bandeau et `?echeance=7` (la file de l'accueil), le panneau par type (export, effacement, fiche), la preuve, la
 * saisie avec recherche de compte, le téléphone sans saisie, et la page réservée au `super_admin`.
 *
 * Remplace `__tests__/PrivacyRequestsConsole.test.tsx` (TCK-601) et en reprend, au harnais (ADR-0140), les cas de
 * non-régression : tri par échéance, « En retard » côté serveur, preuve nommée, POST de la saisie, réponse multipart
 * avec preuve, preuve de 11 Mo refusée au choix, PATCH JSON sans fichier.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { PrivacyRequestsConsole } from '@/components/admin/super/PrivacyRequestsConsole';
import { ToastProvider } from '@/components/ui/toast';
import { useComptesDeLaConsole } from '@/components/layout/console/donnees-de-la-coque';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { FAMILLES_DE_CONSOLE } from '@/lib/navigation/inventaire-console';
import { decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { rendre, rendreLeHook } from '@/test/rendu';
import type { PrivacyRequest } from '@/types/privacy-request';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/privacy-requests' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageDesDroits } = await import('@/app/(super-admin)/super-admin/privacy-requests/page');
// Le formulaire de saisie se charge à l'ouverture (`next/dynamic`, TCK-1198) : chargé ici, le dialogue s'ouvre sans attendre.
await import('@/components/admin/super/CreatePrivacyRequestForm');

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

function demande(id: number, attributs: Partial<PrivacyRequest>): PrivacyRequest {
  return {
    id, user_id: null, requester_name: 'X', requester_contact: null, type: 'access', channel: 'email', status: 'received',
    received_at: '2026-11-02T10:00:00+00:00', due_at: '2026-12-02T10:00:00+00:00', answered_at: null, response_summary: null,
    handled_by: null, data_export_id: null, account_deletion_request_id: null, is_overdue: false, proof: null,
    created_at: '2026-11-02T10:00:00+00:00', days_left: 9, user: null, handler: null, data_export: null, erasure: null,
    ...attributs,
  };
}

/** Les lignes du panneau, sans celle des pièces comptables, toujours dite. */
const lignesDObligations = (panneau: HTMLElement) =>
  within(within(panneau).getByTestId('obligations')).getAllByRole('listitem').map((li) => li.textContent).filter((l) => !l?.startsWith('Les pièces comptables'));
const AUCUNE_OBLIGATION = { open_leases: 0, payments_due: 0, payouts_due: 0, open_bookings: 0 };

const COUMBA = demande(1, { requester_name: 'Coumba Diouf', type: 'rectification', channel: 'postal', days_left: -2, due_at: '2026-11-21T10:00:00+00:00', is_overdue: true });
const AMINATA = demande(2, {
  requester_name: 'Aminata Ba', type: 'erasure', channel: 'in_app', days_left: 4, due_at: '2026-11-27T10:00:00+00:00', received_at: '2026-10-28T10:00:00+00:00',
  user_id: 21, user: { id: 21, name: 'Aminata Ba', who: [{ kind: 'tenant', agency: { id: 4, name: 'Saint-Louis Habitat' } }] },
  erasure: { scheduled_for: '2026-12-06T10:00:00+00:00', cancellable_until: '2026-12-06T10:00:00+00:00', obligations: AUCUNE_OBLIGATION },
});
const MAMADOU = demande(3, {
  requester_name: 'Mamadou Kane', requester_contact: 'mamadou@exemple.sn', days_left: 12, due_at: '2026-12-15T10:00:00+00:00',
  user_id: 22, user: { id: 22, name: 'Mamadou Kane', who: [{ kind: 'owner', agency: { id: 3, name: 'Dakar Immo' } }] },
});
const AWA = demande(5, { requester_name: 'Awa Sarr', days_left: 20, due_at: '2026-12-23T10:00:00+00:00' });
const FATOU = demande(4, {
  requester_name: 'Fatou Sow', status: 'answered', answered_at: '2026-10-18T10:00:00+00:00', days_left: -30,
  proof: { file_name: 'reponse.pdf', size: 151_552 },
});
const TOUTES = [COUMBA, AMINATA, MAMADOU, AWA, FATOU];

let deadlineDays = 30;
const api = doublerLApi();
api.sur('GET', '/api/admin/privacy-requests', ({ requete }) => {
  const statuts = requete.get('filter[status]')?.split(',');
  let lignes = TOUTES.filter((d) => !statuts || statuts.includes(d.status));
  if (requete.get('filter[overdue]') === '1') lignes = lignes.filter((d) => d.is_overdue);
  if (requete.get('filter[due_within]')) lignes = lignes.filter((d) => (d.days_left ?? 99) <= Number(requete.get('filter[due_within]')));
  const type = requete.get('filter[type]');
  if (type) lignes = lignes.filter((d) => d.type === type);
  return {
    data: lignes,
    meta: { total: lignes.length, per_page: 25, current_page: 1, last_page: 1, counts: { open: 4, urgent_7: 2, overdue: 1 }, deadline_days: deadlineDays },
  };
});
api.sur('GET', /^\/api\/admin\/privacy-requests\/\d+\/activity$/, { data: [], meta: { total: 0, per_page: 50, current_page: 1, last_page: 1 } });

const lectures = () => api.appels().filter((a) => a.methode === 'GET' && a.chemin === '/api/admin/privacy-requests');
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET');

function monter(url = '', gestes: PlatformAbilities = SUPER) {
  return rendre(<ToastProvider><PrivacyRequestsConsole /></ToastProvider>, { compte: COMPTE, gestes, url });
}

async function ouvrirLePanneau(nom: string, type: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: `Ouvrir la demande « ${type} » de ${nom}` }));
  return { user, panneau: await screen.findByTestId('panneau-demande') };
}

const auTelephone = () => onTestFinished(simulerLaFenetre(390));

afterEach(() => {
  vi.restoreAllMocks();
  deadlineDays = 30;
});

describe('Demandes de droits — la file à échéance', () => {
  it('jours restants : -2 « en retard de 2 j » rouge, 4 « dans 4 j » ocre, 12 « dans 12 j » sans couleur ; ordre de l\'API par échéance (AC1)', async () => {
    monter();
    const coumba = await screen.findByTestId('privacy-request-1');
    expect(within(coumba).getByText('en retard de 2 j')).toHaveClass('text-destructive');
    expect(within(screen.getByTestId('privacy-request-2')).getByText('dans 4 j')).toHaveClass('text-warning');
    const douze = within(screen.getByTestId('privacy-request-3')).getByText('dans 12 j');
    expect(douze).not.toHaveClass('text-warning');
    expect(douze).not.toHaveClass('text-destructive');
    const lecture = lectures().at(-1)!;
    expect(lecture.requete.get('sort')).toBe('due_at');
    expect(lecture.requete.get('filter[status]')).toBe('received,in_progress');
    const ids = screen.getAllByRole('row').map((r) => r.dataset.testid).filter(Boolean);
    expect(ids).toEqual(['privacy-request-1', 'privacy-request-2', 'privacy-request-3', 'privacy-request-5']);
    // Le demandeur se lit avec « qui » ; le canal de réception, et une entrée créée par l'application, listée.
    expect(screen.getByTestId('privacy-request-3')).toHaveTextContent('Bailleur · Dakar Immo');
    expect(screen.getByTestId('privacy-request-2')).toHaveTextContent('Depuis l\'application');
  });

  it('le bandeau des urgences (meta.counts) mène à ?echeance=7, qui lit filter[due_within]=7 — la file de l\'accueil (AC2)', async () => {
    monter();
    const bandeau = await screen.findByTestId('droits-urgences');
    expect(bandeau).toHaveTextContent('1 demande en retard · 1 à échéance sous 7 jours');
    expect(within(bandeau).getByRole('link', { name: 'Voir les urgentes' }).getAttribute('href')).toContain('echeance=7');
    // Clôture finale (2026-12-04) — sous le compte, qui est en retard ou proche, dans l'ordre des lignes (maquette a-0).
    await waitFor(() =>
      expect(within(bandeau).getByTestId('droits-urgences-detail')).toHaveTextContent(
        'Rectification de Coumba Diouf, échue depuis 2 jours ; effacement d’Aminata Ba, échéance le 27 nov.',
      ),
    );
    expect(screen.getByTestId('droits-compte-ouvertes')).toHaveTextContent('4');
    expect(screen.getByTestId('droits-compte-retard')).toHaveTextContent('1');
  });

  it('sous un filtre qui ne montre qu’une partie des urgentes, le bandeau garde son compte et ne nomme personne', async () => {
    monter('type=rectification');
    await screen.findByTestId('privacy-request-1');
    expect(screen.getByTestId('droits-urgences')).toHaveTextContent('1 demande en retard · 1 à échéance sous 7 jours');
    expect(screen.queryByTestId('droits-urgences-detail')).toBeNull();
  });

  it('?echeance=7 liste exactement les deux urgentes (AC2)', async () => {
    monter('echeance=7');
    await screen.findByTestId('privacy-request-1');
    expect(lectures().at(-1)!.requete.get('filter[due_within]')).toBe('7');
    expect(screen.getAllByRole('row').filter((r) => r.dataset.testid?.startsWith('privacy-request-'))).toHaveLength(2);
    expect(screen.getByText('Échéance sous 7 jours')).toBeInTheDocument();
  });

  it('« En retard », les répondues, le type et le statut se filtrent côté serveur (AC8)', async () => {
    monter('vue=retard');
    await screen.findByTestId('privacy-request-1');
    expect(lectures().at(-1)!.requete.get('filter[overdue]')).toBe('1');
  });

  it('« Toutes » : statut et type côté serveur ; la preuve d\'une demande répondue se lit par son nom (AC8)', async () => {
    monter('vue=toutes&statut=answered&type=access');
    const fatou = await screen.findByTestId('privacy-request-4');
    const lecture = lectures().at(-1)!;
    expect(lecture.requete.get('filter[status]')).toBe('answered');
    expect(lecture.requete.get('filter[type]')).toBe('access');
    expect(fatou).toHaveTextContent('reponse.pdf');
    expect(fatou).toHaveTextContent('Répondue le 18 oct.');
  });

  it('vide : l\'état explicatif dit d\'où viennent les demandes (AC8)', async () => {
    api.sur('GET', '/api/admin/privacy-requests', { data: [], meta: { total: 0, per_page: 25, current_page: 1, last_page: 1, counts: { open: 0, urgent_7: 0, overdue: 0 }, deadline_days: 30 } });
    monter('vue=toutes');
    expect(await screen.findByText('Aucune demande de droits')).toBeInTheDocument();
    expect(screen.getByText(/s'inscrivent ici d'elles-mêmes/)).toBeInTheDocument();
  });

  it('« Exporter le registre (CSV) » lit l\'export du registre (AC8)', async () => {
    api.sur('GET', '/api/admin/privacy-requests/export', { ok: true });
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Exporter le registre (CSV)' }));
    await waitFor(() => expect(api.appels('/api/admin/privacy-requests/export')).toHaveLength(1));
  });
});

describe('Demandes de droits — le panneau par type', () => {
  it('Accès : « Préparer l\'export de ses données » envoie un POST avec privacy_request_id, puis montre l\'export préparé (AC3)', async () => {
    api.sur('POST', '/api/admin/users/22/data-exports', { data: { id: 90, status: 'queued' } }, 202);
    monter();
    const { user, panneau } = await ouvrirLePanneau('Mamadou Kane', 'Accès');
    expect(panneau).toHaveTextContent('Bailleur · Dakar Immo');
    expect(within(panneau).getByRole('link', { name: /Ouvrir sa fiche/ })).toHaveAttribute('href', '/super-admin/users/22');
    // Après la préparation, l'API rend la demande liée à son export.
    api.sur('GET', '/api/admin/privacy-requests', {
      data: [{ ...MAMADOU, data_export_id: 90, data_export: { id: 90, status: 'queued', created_at: '2026-11-23T10:00:00+00:00', expires_at: null } }],
      meta: { total: 1, per_page: 25, current_page: 1, last_page: 1, counts: { open: 4, urgent_7: 2, overdue: 1 }, deadline_days: 30 },
    });
    await user.click(within(panneau).getByRole('button', { name: 'Préparer l\'export de ses données' }));
    await waitFor(() => expect(api.appels('/api/admin/users/22/data-exports')).toHaveLength(1));
    expect(api.appels('/api/admin/users/22/data-exports')[0].corps).toEqual({ reason: 'legal_request', privacy_request_id: 3 });
    expect(await within(screen.getByTestId('panneau-demande')).findByText('Export préparé le 23 nov.')).toBeInTheDocument();
    expect(within(screen.getByTestId('panneau-demande')).queryByRole('button', { name: 'Préparer l\'export de ses données' })).toBeNull();
    expect(screen.getByTestId('panneau-issue')).toHaveTextContent('Passera « Répondue » d\'elle-même quand l\'export sera prêt.');
  });

  it('Accès sans compte : pas d\'export, « Rattacher un compte » cherche la personne et envoie son user_id (AC3)', async () => {
    api.sur('GET', '/api/admin/users', { data: [{ id: 31, first_name: 'Awa', last_name: 'Ndiaye', email: 'awa@exemple.sn', phone: null, who: [] }], meta: { total: 1 } });
    api.sur('PATCH', '/api/admin/privacy-requests/5', { data: { ...AWA, user_id: 31, user: { id: 31, name: 'Awa Ndiaye', who: [] } } });
    monter();
    const { user, panneau } = await ouvrirLePanneau('Awa Sarr', 'Accès');
    expect(within(panneau).queryByRole('button', { name: 'Préparer l\'export de ses données' })).toBeNull();
    await user.click(within(panneau).getByRole('button', { name: 'Rattacher un compte' }));
    await user.type(within(panneau).getByLabelText('Compte concerné'), 'Awa');
    await user.click(await within(panneau).findByRole('button', { name: /Awa Ndiaye/ }));
    await user.click(within(panneau).getByRole('button', { name: 'Rattacher' }));
    await waitFor(() => expect(api.appels('/api/admin/privacy-requests/5')).toHaveLength(1));
    expect(api.appels('/api/admin/privacy-requests/5')[0].corps).toEqual({ user_id: 31 });
    expect(api.appels('/api/admin/users').at(-1)!.requete.get('filter[search]')).toBe('Awa');
  });

  it('Effacement : la date planifiée, les obligations, et l\'alerte quand elle dépasse l\'échéance (AC4)', async () => {
    monter();
    const { panneau } = await ouvrirLePanneau('Aminata Ba', 'Effacement');
    const reponse = within(panneau).getByTestId('reponse-effacement');
    expect(reponse).toHaveTextContent('Effacement planifié le 6 déc.');
    expect(within(panneau).getByTestId('effacement-depasse')).toHaveTextContent('Le 6 déc. dépasse l\'échéance du 27 nov.');
    // P345.07 — sans obligation, aucune ligne : seul reste ce que devient la comptabilité.
    expect(lignesDObligations(panneau)).toEqual([]);
    expect(screen.getByTestId('panneau-issue')).toHaveTextContent('Passera « Répondue » d\'elle-même à l\'effacement.');
    expect(within(panneau).queryByRole('button', { name: 'Marquer répondue' })).toBeNull();
  });

  it.each([
    [{ open_bookings: 1 }, ['1 réservation ouverte']],
    [{ payouts_due: 1 }, ['1 reversement à faire, à la personne ou à un tiers']],
    [{ open_leases: 2, payments_due: 3 }, ['2 baux ouverts', '3 sommes dues par la personne']],
  ])('Effacement : une ligne par famille d’obligations non vide (P345.07) %#', async (obligations, attendues) => {
    api.sur('GET', '/api/admin/privacy-requests', {
      data: [{ ...AMINATA, erasure: { ...AMINATA.erasure!, obligations: { ...AUCUNE_OBLIGATION, ...obligations } } }],
      meta: { total: 1, per_page: 25, current_page: 1, last_page: 1, counts: { open: 1, urgent_7: 1, overdue: 0 }, deadline_days: 30 },
    });
    monter();
    const { panneau } = await ouvrirLePanneau('Aminata Ba', 'Effacement');
    expect(lignesDObligations(panneau)).toEqual(attendues);
  });

  it('Effacement planifié AVANT l\'échéance : pas d\'alerte (AC4)', async () => {
    api.sur('GET', '/api/admin/privacy-requests', {
      data: [{ ...AMINATA, erasure: { ...AMINATA.erasure!, scheduled_for: '2026-11-25T10:00:00+00:00' } }],
      meta: { total: 1, per_page: 25, current_page: 1, last_page: 1, counts: { open: 1, urgent_7: 1, overdue: 0 }, deadline_days: 30 },
    });
    monter();
    const { panneau } = await ouvrirLePanneau('Aminata Ba', 'Effacement');
    expect(within(panneau).queryByTestId('effacement-depasse')).toBeNull();
  });

  it('« Marquer répondue » avec preuve : multipart, _method=PATCH, statut et fichier (AC8)', async () => {
    api.sur('POST', '/api/admin/privacy-requests/1', { data: { ...COUMBA, status: 'answered', answered_at: '2026-12-03T10:00:00+00:00' } });
    monter();
    const { user, panneau } = await ouvrirLePanneau('Coumba Diouf', 'Rectification');
    await user.type(within(panneau).getByLabelText('Résumé de la réponse'), 'Nom corrigé sur les quittances.');
    await user.upload(within(panneau).getByLabelText('Joindre la preuve'), new File(['%PDF-1.4'], 'reponse.pdf', { type: 'application/pdf' }));
    await user.click(within(panneau).getByRole('button', { name: 'Marquer répondue' }));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    const form = ecritures()[0].corps as FormData;
    expect(form.get('_method')).toBe('PATCH');
    expect(form.get('status')).toBe('answered');
    expect(form.get('response_summary')).toBe('Nom corrigé sur les quittances.');
    expect((form.get('proof') as File).name).toBe('reponse.pdf');
  });

  it('une preuve de 11 Mo est refusée au choix, nommée, et ne part pas ; sans fichier, un PATCH JSON (AC8)', async () => {
    api.sur('PATCH', '/api/admin/privacy-requests/1', { data: { ...COUMBA, response_summary: 'En cours.' } });
    monter();
    const { user, panneau } = await ouvrirLePanneau('Coumba Diouf', 'Rectification');
    const lourde = new File(['%PDF-1.4'], 'preuve-lourde.pdf', { type: 'application/pdf' });
    Object.defineProperty(lourde, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(within(panneau).getByLabelText('Joindre la preuve'), lourde);
    expect(within(panneau).getByText('Fichier trop lourd (10 Mo au plus) : preuve-lourde.pdf')).toBeInTheDocument();
    await user.type(within(panneau).getByLabelText('Résumé de la réponse'), 'En cours.');
    await user.click(within(panneau).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].methode).toBe('PATCH');
    expect(ecritures()[0].corps).toEqual({ response_summary: 'En cours.' });
  });
});

describe('Demandes de droits — enregistrer une demande reçue', () => {
  it('aucun identifiant numérique : « Awa Ndiaye » cherchée envoie son user_id ; l\'échéance annoncée = réception + meta.deadline_days (AC5)', async () => {
    deadlineDays = 45; // ni 30 ni écrit dans le front : la valeur de l'API
    api.sur('GET', '/api/admin/users', { data: [{ id: 31, first_name: 'Awa', last_name: 'Ndiaye', email: 'awa@exemple.sn', phone: '77 301 44 09', who: [{ kind: 'tenant', agency: { id: 4, name: 'Saint-Louis Habitat' } }] }], meta: { total: 1 } });
    api.sur('POST', '/api/admin/privacy-requests', { data: { ...AWA, id: 9 } }, 201);
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Enregistrer une demande' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).queryByText(/Identifiant/)).toBeNull();
    expect(dialogue.querySelector('input[inputmode="numeric"]')).toBeNull();

    await user.type(within(dialogue).getByLabelText('Compte concerné'), 'Awa');
    await user.click(await within(dialogue).findByRole('button', { name: /Awa Ndiaye.*Locataire chez Saint-Louis Habitat · 77 301 44 09/ }));
    expect(within(dialogue).getByLabelText('Nom du demandeur')).toHaveValue('Awa Ndiaye');

    const { result } = rendreLeHook(() => useFormatteurs());
    const attendue = result.current.date(decalerJour(jourDeLApi(), 45), { day: 'numeric', month: 'short' });
    const enregistrer = within(dialogue).getByTestId('enregistrer-la-demande');
    expect(enregistrer).toHaveTextContent(`Enregistrer · échéance le ${attendue}`);
    await user.click(enregistrer);
    await waitFor(() => expect(api.appels('/api/admin/privacy-requests').filter((a) => a.methode === 'POST')).toHaveLength(1));
    const corps = api.appels('/api/admin/privacy-requests').find((a) => a.methode === 'POST')!.corps as Record<string, unknown>;
    expect(corps).toMatchObject({ type: 'access', channel: 'email', requester_name: 'Awa Ndiaye', requester_contact: 'awa@exemple.sn', user_id: 31 });
    expect(corps.received_at).toBe(jourDeLApi());
  });

  it('le type se choisit comme dans la maquette : un groupe de boutons radio à rond peint, pas des puces (fidélité TCK-3089)', async () => {
    api.sur('POST', '/api/admin/privacy-requests', { data: { ...AWA, id: 9 } }, 201);
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Enregistrer une demande' }));
    const dialogue = await screen.findByRole('dialog');
    const groupe = within(dialogue).getByRole('radiogroup', { name: 'Type de demande' });
    const rectification = within(groupe).getByRole('radio', { name: 'Rectification' });
    // Le rond de la maquette (`Radio` de f10-pieces) : le radio de la partie connectée, dans un cadre libellé.
    expect(within(groupe).getAllByRole('radio').every((r) => r.getAttribute('data-slot') === 'radio')).toBe(true);
    await user.click(rectification);
    expect(rectification).toHaveAttribute('aria-checked', 'true');
    await user.type(within(dialogue).getByLabelText('Nom du demandeur'), 'Ousmane Sarr');
    await user.click(within(dialogue).getByTestId('enregistrer-la-demande'));
    await waitFor(() => expect(api.appels('/api/admin/privacy-requests').filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels('/api/admin/privacy-requests').find((a) => a.methode === 'POST')!.corps).toMatchObject({ type: 'rectification', requester_name: 'Ousmane Sarr' });
  });
});

describe('Demandes de droits — niveau et téléphone', () => {
  it.each([
    ['support', SUPPORT, 'Support'],
    ['viewer', VIEWER, 'Lecture'],
  ])('%s par l\'URL : « Réservé », ni « Enregistrer » ni « Exporter », zéro appel à admin/privacy-requests (AC6)', async (_n, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });
    rendre(await PageDesDroits(), { compte: { utilisateur: { id: 179, roles: [] } }, gestes });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent(`Votre niveau : ${niveau}`);
    expect(screen.queryByRole('button', { name: /Enregistrer une demande|Exporter le registre/ })).toBeNull();
    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.startsWith('/api/admin/privacy-requests'))).toEqual([]);
  });

  it('au téléphone : la file en lignes, aucun bouton d\'écriture, aucun panneau (AC7)', async () => {
    auTelephone();
    monter();
    const liste = await screen.findByTestId('droits-telephone');
    expect(liste).toHaveTextContent('Rectification · Coumba Diouf');
    expect(liste).toHaveTextContent('en retard de 2 j');
    expect(screen.queryByRole('button', { name: /Enregistrer une demande|Exporter le registre/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ouvrir la demande/ })).toBeNull();
    expect(screen.queryByTestId('droits-onglets')).toBeNull();
  });
});

describe('Demandes de droits — la pastille de la colonne', () => {
  const familles = FAMILLES_DE_CONSOLE.filter((f) => f.entrees.some((e) => e.id === 'droits')).map((f) => ({ ...f, entrees: f.entrees.filter((e) => e.id === 'droits') }));

  it('lit le compte de la file `privacy_requests` de l\'accueil, du même cache (AC2)', async () => {
    api.sur('GET', '/api/admin/console/home', { data: { generated_at: '2026-12-03T10:00:00+00:00', queues: [{ key: 'privacy_requests', count: 2, oldest_at: null, due_at: null, amount: null, urgency: 'deadline', detail: null, unavailable: false }] } });
    const { result } = rendreLeHook(() => useComptesDeLaConsole(familles), { compte: COMPTE, gestes: SUPER });
    await waitFor(() => expect(result.current.get('droits')).toBe(2));
    expect(api.appels('/api/admin/console/home')).toHaveLength(1);
  });

  it('sans le geste du `super_admin`, aucune lecture', async () => {
    const { result } = rendreLeHook(() => useComptesDeLaConsole(familles), { compte: COMPTE, gestes: SUPPORT });
    await api.auRepos();
    expect(result.current.get('droits')).toBeUndefined();
    expect(api.appels('/api/admin/console/home')).toHaveLength(0);
  });
});
