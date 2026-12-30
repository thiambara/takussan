import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AnnouncementsConsole } from '@/components/admin/super/announcements';
import { SuperAdminShell } from '@/components/layout/SuperAdminShell';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { Announcement, AnnouncementServerState } from '@/types/super-admin';
import type { User } from '@/types/user';

/**
 * TCK-3055 (audit 11 § 7 ; maquette `console-annonces` a) — Console › Annonces, de bout en bout contre l'API simulée :
 * brouillon par défaut (AC1), fin à 7 jours (AC2), wolof facultatif (AC3), l'audience de l'API dans la confirmation
 * (AC4), panne ≠ vide (AC6), arrêter / relancer / dupliquer (AC8), « Fermée par » (AC9), le point de la colonne (AC11).
 *
 * Absorbe `admin/super/__tests__/AnnouncementsConsole.test.tsx` (ciblage réémis à l'identique, retrait du ciblage,
 * recherche d'agence au serveur, champ fautif désigné, sévérité traduite), le cas « annonces » de
 * `gestes-refuses.p228-04.test.tsx` (un refus d'arrêt se dit) et la pagination de TCK-1751.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/announcements',
}));

const api = doublerLApi();

/** L'état, comme `Announcement::state()` (TCK-3054). */
function etatDe(a: Announcement, maintenant = Date.now()): AnnouncementServerState {
  if (a.stopped_at) return 'stopped';
  if (!a.is_active) return 'draft';
  if (new Date(a.starts_at).getTime() > maintenant) return 'scheduled';
  if (a.ends_at && new Date(a.ends_at).getTime() <= maintenant) return 'ended';
  return 'live';
}

function annonce(id: number, extra: Partial<Announcement> = {}): Announcement {
  return {
    id,
    title: { fr: `Annonce ${id}`, en: `Notice ${id}`, wo: null },
    body: { fr: 'Corps', en: 'Body', wo: null },
    severity: 'info',
    segment: {},
    starts_at: '2026-11-01T08:00:00.000Z',
    ends_at: null,
    is_active: false,
    stopped_at: null,
    created_by: 1,
    created_at: null,
    updated_at: null,
    ...extra,
  };
}

let base: Announcement[] = [];
let prochainId = 100;
let audience = { count: 3412, public_count: 3412, exact: true, computed_at: '2026-12-03T10:00:00Z' };

const servie = (a: Announcement) => ({ ...a, state: etatDe(a) });

api.sur('GET', '/api/admin/announcements', ({ requete }) => {
  const page = Number(requete.get('page') ?? 1);
  const parPage = Number(requete.get('per_page') ?? 20);
  const actives = requete.get('filter[is_active]') === '1';
  const lignes = base.filter((a) => !actives || a.is_active).map(servie);
  return {
    data: lignes.slice((page - 1) * parPage, page * parPage),
    meta: { total: lignes.length, current_page: page, last_page: Math.max(1, Math.ceil(lignes.length / parPage)), per_page: parPage },
  };
});
api.sur('POST', '/api/admin/announcements', ({ corps }) => {
  const nouvelle = annonce(prochainId++, { ...(corps as Partial<Announcement>), is_active: (corps as { is_active?: boolean }).is_active ?? false });
  base = [nouvelle, ...base];
  return { data: servie(nouvelle) };
}, 201);
api.sur('PATCH', /^\/api\/admin\/announcements\/\d+$/, ({ chemin, corps }) => {
  const id = Number(chemin.split('/').pop());
  base = base.map((a) => (a.id === id ? { ...a, ...(corps as Partial<Announcement>) } : a));
  return { data: servie(base.find((a) => a.id === id)!) };
});
api.sur('POST', /^\/api\/admin\/announcements\/\d+\/deactivate$/, ({ chemin }) => {
  const id = Number(chemin.split('/')[4]);
  base = base.map((a) => (a.id === id ? { ...a, is_active: false, stopped_at: '2026-12-03T09:00:00.000Z' } : a));
  return { data: servie(base.find((a) => a.id === id)!) };
});
api.sur('POST', /^\/api\/admin\/announcements\/\d+\/resume$/, ({ chemin }) => {
  const id = Number(chemin.split('/')[4]);
  base = base.map((a) => (a.id === id ? { ...a, is_active: true, stopped_at: null } : a));
  return { data: servie(base.find((a) => a.id === id)!) };
});
api.sur('POST', '/api/admin/announcements/audience', () => ({ data: audience }));
api.sur('GET', '/api/admin/agencies', ({ requete }) => {
  const toutes = [{ id: 12, name: 'Thiès Properties' }, { id: 14, name: 'Keur Immo Mbour' }];
  const terme = (requete.get('filter[search]') ?? '').toLowerCase();
  const data = toutes.filter((a) => a.name.toLowerCase().includes(terme));
  return { data, meta: { total: data.length, current_page: 1, last_page: 1, per_page: 20 } };
});

const EN_DIFFUSION = annonce(1, {
  title: { fr: 'Nouveau : payez votre loyer par Wave', en: 'Pay your rent with Wave', wo: null },
  is_active: true,
  segment: { audiences: ['tenants'], agency_ids: [12, 99], rollout_percentage: 50 },
  ends_at: '2027-11-30T23:59:00.000Z',
  dismissals_count: 312,
});

/**
 * L'heure est figée : la fin proposée se calcule à l'ouverture, tronquée à la minute, et le début part à l'instant de
 * l'envoi. Sous l'horloge réelle, l'écart à 7 jours dépassait la minute dès que la saisie franchissait un changement
 * de minute (run 51384771930 : 60 571 ms). Les secondes non nulles gardent la troncature visible.
 */
const MAINTENANT = new Date('2026-12-03T10:00:42.000Z');

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  base = [EN_DIFFUSION, annonce(2, { title: { fr: 'Formation agents', en: 'Agent training', wo: null }, severity: 'warning' })];
  prochainId = 100;
  audience = { count: 3412, public_count: 3412, exact: true, computed_at: '2026-12-03T10:00:00Z' };
});

const monter = () => rendre(<AnnouncementsConsole />, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
// La table et ses cartes du téléphone sont toutes deux dans le DOM (`carteMobile`) : on lit la table.
const table = () => screen.getByRole('table');
const ligne = (titre: string) => within(table()).getByText(titre).closest('tr')!;
const trouver = async (titre: string) => within(await screen.findByRole('table')).findByText(titre);
const corpsDe = (methode: string, chemin: string | RegExp) =>
  api.appels().filter((a) => a.methode === methode && (typeof chemin === 'string' ? a.chemin === chemin : chemin.test(a.chemin))).map((a) => a.corps as Record<string, unknown>);

async function nouvelle() {
  const u = userEvent.setup();
  monter();
  await u.click(await screen.findByRole('button', { name: 'Nouvelle annonce' }));
  const tiroir = await screen.findByTestId('composeur-d-annonce');
  await u.type(within(tiroir).getByLabelText('Titre · français'), 'Incident Orange Money');
  await u.type(within(tiroir).getByLabelText('Texte · français'), 'Paiements retardés.');
  await u.type(within(tiroir).getByLabelText('Titre · anglais'), 'Orange Money incident');
  await u.type(within(tiroir).getByLabelText('Texte · anglais'), 'Delayed payments.');
  return { u, tiroir };
}

describe('La table', () => {
  it('état depuis `state`, public, période, « Fermée par » = dismissals_count (AC9), sévérité traduite', async () => {
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    const live = ligne('Nouveau : payez votre loyer par Wave');
    expect(live).toHaveTextContent('En diffusion');
    expect(live).toHaveTextContent('Locataires · 2 agences · 50 %');
    expect(live).toHaveTextContent('312 personnes');
    expect(live).toHaveTextContent('Info');
    const brouillon = ligne('Formation agents');
    expect(brouillon).toHaveTextContent('Brouillon');
    expect(brouillon).toHaveTextContent('Tous');
    expect(brouillon).toHaveTextContent('Alerte');
    expect(within(brouillon).queryByRole('button', { name: /Arrêter|Relancer/ })).toBeNull();
    const lecture = api.appels('/api/admin/announcements')[0]!.requete;
    expect(lecture.get('fields[announcements]')).toContain('stopped_at');
    expect(lecture.get('include')).toBe('dismissalsCount');
  });

  it('TCK-1751 — la 31ᵉ annonce se rend en page 2', async () => {
    base = Array.from({ length: 31 }, (_, i) => annonce(i + 1));
    const u = userEvent.setup();
    monter();
    await trouver('Annonce 1');
    expect(within(table()).queryByText('Annonce 31')).toBeNull();
    await u.click(screen.getByRole('button', { name: /Suivant/ }));
    await waitFor(() => expect(within(table()).getByText('Annonce 31')).toBeInTheDocument());
  });

  it('vide : « Aucune annonce. » et « Nouvelle annonce »', async () => {
    base = [];
    monter();
    expect(await screen.findByTestId('annonces-vides')).toHaveTextContent('Aucune annonce.');
    expect(screen.getAllByRole('button', { name: 'Nouvelle annonce' }).length).toBeGreaterThan(0);
  });

  it('AC6 — une lecture en 500 : la panne grise, jamais « Aucune annonce », ni « Nouvelle annonce », ni le composeur', async () => {
    api.refuser('GET', '/api/admin/announcements', 500, { message: 'Server Error' });
    monter();
    const panne = await screen.findByTestId('annonces-en-panne');
    expect(panne).toHaveTextContent('Lecture des annonces momentanément indisponible.');
    expect(panne).toHaveTextContent('Un bandeau est peut-être en diffusion : ce n’est pas une liste vide.');
    expect(screen.queryByText(/Aucune annonce/)).toBeNull();
    expect(screen.queryByText('Server Error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nouvelle annonce' })).toBeNull();
    expect(screen.queryByTestId('composeur-d-annonce')).toBeNull();
  });
});

describe('AC8 — arrêter, relancer, dupliquer', () => {
  it('« Arrêter » → « Arrêtée » et « Relancer » ; « Relancer » → « En diffusion », sans ouvrir le tiroir', async () => {
    const u = userEvent.setup();
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    await u.click(within(table()).getByRole('button', { name: 'Arrêter « Nouveau : payez votre loyer par Wave »' }));
    await waitFor(() => expect(ligne('Nouveau : payez votre loyer par Wave')).toHaveTextContent('Arrêtée'));
    expect(ligne('Nouveau : payez votre loyer par Wave')).toHaveTextContent(/arrêtée le 3 déc\./);
    await u.click(within(table()).getByRole('button', { name: 'Relancer « Nouveau : payez votre loyer par Wave »' }));
    await waitFor(() => expect(ligne('Nouveau : payez votre loyer par Wave')).toHaveTextContent('En diffusion'));
    expect(api.appels('/api/admin/announcements/1/resume')).toHaveLength(1);
    expect(screen.queryByTestId('composeur-d-annonce')).toBeNull();
  });

  it('P228.04 — un arrêt refusé se dit sous la ligne', async () => {
    api.refuser('POST', '/api/admin/announcements/1/deactivate', 422, { message: 'Refusé par l’API' });
    const u = userEvent.setup();
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    await u.click(within(table()).getByRole('button', { name: 'Arrêter « Nouveau : payez votre loyer par Wave »' }));
    expect(await within(ligne('Nouveau : payez votre loyer par Wave')).findByRole('alert')).toHaveTextContent('Refusé par l’API');
  });

  it('« Dupliquer » ouvre un BROUILLON prérempli, sans dates ; enregistré, il part `is_active: false`, `ends_at: null`', async () => {
    const u = userEvent.setup();
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    await u.click(within(table()).getByRole('button', { name: 'Dupliquer « Nouveau : payez votre loyer par Wave »' }));
    const tiroir = await screen.findByTestId('composeur-d-annonce');
    expect(within(tiroir).getByLabelText('Titre · français')).toHaveValue('Nouveau : payez votre loyer par Wave');
    expect(screen.getByRole('dialog', { name: /Nouvelle annonce/ })).toHaveTextContent('Brouillon');
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer le brouillon' }));
    await waitFor(() => expect(corpsDe('POST', '/api/admin/announcements')).toHaveLength(1));
    const [corps] = corpsDe('POST', '/api/admin/announcements');
    expect(corps).toMatchObject({ is_active: false, starts_at: MAINTENANT.toISOString(), ends_at: null, segment: EN_DIFFUSION.segment });
  });
});

describe('Le composeur', () => {
  it('AC1, AC3 — rempli en FR et EN seulement : le seul envoi est un brouillon, sans wolof ; l’API répond 201', async () => {
    const { u, tiroir } = await nouvelle();
    expect(within(tiroir).getByText('Wolof · facultatif')).toBeInTheDocument();
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer le brouillon' }));
    await waitFor(() => expect(screen.queryByTestId('composeur-d-annonce')).toBeNull());
    const [corps] = corpsDe('POST', '/api/admin/announcements');
    expect(corps!.is_active).toBe(false);
    expect(corps!.title).toEqual({ fr: 'Incident Orange Money', en: 'Orange Money incident' });
    expect(corps!.body).toEqual({ fr: 'Paiements retardés.', en: 'Delayed payments.' });
    expect(corpsDe('PATCH', /announcements\/\d+$/)).toEqual([]);
  });

  it('AC1, AC2, AC4 — « Publier maintenant… » : brouillon, puis la confirmation (public, audience de l’API, fin à 7 jours) ; seul son verbe publie', async () => {
    const { u, tiroir } = await nouvelle();
    await u.click(within(tiroir).getByRole('button', { name: 'Locataires' }));
    await waitFor(() =>
      expect(corpsDe('POST', '/api/admin/announcements/audience').some((c) => JSON.stringify(c.segment) === '{"audiences":["tenants"]}')).toBe(true),
    );
    await waitFor(() => expect(within(tiroir).getByTestId('audience-du-composeur')).toHaveTextContent(/3\s412 personnes verront le bandeau/));
    expect(within(tiroir).getByText(/Locataires : les personnes qui ont un bail actif/)).toBeInTheDocument();

    await u.click(within(tiroir).getByRole('button', { name: 'Publier maintenant…' }));
    const confirmation = await screen.findByTestId('confirmation-de-publication');
    const [brouillon] = corpsDe('POST', '/api/admin/announcements');
    expect(brouillon).toMatchObject({ is_active: false, segment: { audiences: ['tenants'] } });
    expect(brouillon).toMatchObject({ starts_at: MAINTENANT.toISOString(), ends_at: '2026-12-10T10:00:00.000Z' });
    // L'audience de la confirmation est celle de l'annonce ENREGISTRÉE (`announcement_id`).
    await waitFor(() => expect(corpsDe('POST', '/api/admin/announcements/audience').some((c) => c.announcement_id === 100)).toBe(true));
    expect(confirmation).toHaveTextContent('Locataires (bail actif) · toutes les agences · 100 %');
    expect(screen.getByRole('dialog', { name: /Publier pour 3\s412 personnes, jusqu’au/ })).toBeInTheDocument();
    expect(corpsDe('PATCH', /announcements\/\d+$/)).toEqual([]);

    await u.click(screen.getByRole('button', { name: 'Publier maintenant' }));
    await waitFor(() => expect(corpsDe('PATCH', '/api/admin/announcements/100')).toHaveLength(1));
    expect(corpsDe('PATCH', '/api/admin/announcements/100')[0]).toMatchObject({ is_active: true });
  });

  it('AC2 — la fin effacée : la confirmation dit « sans date de fin »', async () => {
    const { u, tiroir } = await nouvelle();
    await u.click(within(tiroir).getByRole('button', { name: 'Effacer la fin' }));
    await u.click(within(tiroir).getByRole('button', { name: 'Publier maintenant…' }));
    await screen.findByTestId('confirmation-de-publication');
    expect(screen.getByRole('dialog', { name: /sans date de fin/ })).toBeInTheDocument();
    expect(corpsDe('POST', '/api/admin/announcements')[0]!.ends_at).toBeNull();
  });

  it('AC4 — sans réponse d’audience, aucun chiffre : « ce public »', async () => {
    api.refuser('POST', '/api/admin/announcements/audience', 500, { message: 'boom' });
    const { u, tiroir } = await nouvelle();
    await waitFor(() => expect(within(tiroir).getByTestId('audience-du-composeur')).toHaveTextContent('Compte du public momentanément indisponible.'));
    await u.click(within(tiroir).getByRole('button', { name: 'Publier maintenant…' }));
    await screen.findByTestId('confirmation-de-publication');
    expect(screen.getByRole('dialog', { name: /Publier pour ce public/ })).toBeInTheDocument();
    expect(screen.getByTestId('confirmation-de-publication')).not.toHaveTextContent(/\d\s?\d{3} personnes/);
  });

  it('une part restrictive sans annonce enregistrée : l’estimation est dite (« ≈ »)', async () => {
    audience = { count: 1706, public_count: 3412, exact: false, computed_at: '2026-12-03T10:00:00Z' };
    const { u, tiroir } = await nouvelle();
    await u.type(within(tiroir).getByLabelText('Part progressive'), '50');
    await waitFor(() => expect(within(tiroir).getByTestId('audience-du-composeur')).toHaveTextContent(/≈ 1\s706 personnes/));
    expect(within(tiroir).getByText('50 % des comptes, toujours les mêmes.')).toBeInTheDocument();
  });

  it('les champs requis vides sont DÉSIGNÉS, et rien ne part', async () => {
    const u = userEvent.setup();
    monter();
    await u.click(await screen.findByRole('button', { name: 'Nouvelle annonce' }));
    const tiroir = await screen.findByTestId('composeur-d-annonce');
    await u.type(within(tiroir).getByLabelText('Titre · français'), 'Seul');
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer le brouillon' }));
    expect(within(tiroir).getByLabelText('Texte · français')).toHaveAttribute('aria-invalid', 'true');
    expect(within(tiroir).getByLabelText('Titre · anglais')).toHaveAttribute('aria-invalid', 'true');
    expect(within(tiroir).getByLabelText('Titre · français')).not.toHaveAttribute('aria-invalid');
    expect(corpsDe('POST', '/api/admin/announcements')).toEqual([]);
  });

  it('en diffusion, en modification : la notice, « Enregistrer la correction », le public réémis à l’identique', async () => {
    const u = userEvent.setup();
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    await u.click(within(table()).getByRole('button', { name: 'Modifier « Nouveau : payez votre loyer par Wave »' }));
    const tiroir = await screen.findByTestId('composeur-d-annonce');
    expect(tiroir).toHaveTextContent(/la correction s’applique immédiatement/);
    expect(within(tiroir).queryByRole('button', { name: 'Publier maintenant…' })).toBeNull();
    await u.clear(within(tiroir).getByLabelText('Titre · français'));
    await u.type(within(tiroir).getByLabelText('Titre · français'), 'Payez par Wave');
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer la correction' }));
    await waitFor(() => expect(corpsDe('PATCH', '/api/admin/announcements/1')).toHaveLength(1));
    expect(corpsDe('PATCH', '/api/admin/announcements/1')[0]).toMatchObject({ is_active: true, segment: EN_DIFFUSION.segment });
  });

  // P331.07 (TCK-3805, ADR-0154) — arrêter une annonce fausse pour la corriger est l'usage attendu.
  describe('« Arrêter la diffusion » depuis le tiroir', () => {
    async function ouvrirLaCorrection(titre?: string) {
      const u = userEvent.setup();
      monter();
      await trouver('Nouveau : payez votre loyer par Wave');
      await u.click(within(table()).getByRole('button', { name: 'Modifier « Nouveau : payez votre loyer par Wave »' }));
      const tiroir = await screen.findByTestId('composeur-d-annonce');
      if (titre) await u.type(within(tiroir).getByLabelText('Titre · français'), titre);
      return { u, tiroir };
    }

    it('corrigée : le tiroir garde la saisie et dit « Arrêtée » ; « Enregistrer » ne relance pas l’annonce', async () => {
      const { u, tiroir } = await ouvrirLaCorrection(' ou Orange Money');
      await u.click(within(tiroir).getByRole('button', { name: 'Arrêter la diffusion' }));

      expect(await within(tiroir).findByText('Arrêtée')).toBeInTheDocument();
      expect(within(tiroir).getByLabelText('Titre · français')).toHaveValue('Nouveau : payez votre loyer par Wave ou Orange Money');
      expect(tiroir).not.toHaveTextContent(/la correction s’applique immédiatement/);
      expect(within(tiroir).queryByRole('button', { name: 'Arrêter la diffusion' })).toBeNull();
      const enregistrer = within(tiroir).getByRole('button', { name: 'Enregistrer les modifications' });
      await waitFor(() => expect(enregistrer).toHaveFocus());

      await u.click(enregistrer);
      await waitFor(() => expect(screen.queryByTestId('composeur-d-annonce')).toBeNull());
      const [corps] = corpsDe('PATCH', '/api/admin/announcements/1');
      expect(corps).toMatchObject({ is_active: false, title: { fr: 'Nouveau : payez votre loyer par Wave ou Orange Money' } });
      expect(ligne('Nouveau : payez votre loyer par Wave ou Orange Money')).toHaveTextContent('Arrêtée');
    });

    it('rien de modifié : le tiroir se ferme', async () => {
      const { u, tiroir } = await ouvrirLaCorrection();
      await u.click(within(tiroir).getByRole('button', { name: 'Arrêter la diffusion' }));
      await waitFor(() => expect(screen.queryByTestId('composeur-d-annonce')).toBeNull());
      expect(corpsDe('PATCH', '/api/admin/announcements/1')).toHaveLength(0);
    });
  });

  it('retirer tout le public d’une annonce ciblée le DIT à l’API (`segment: {}`)', async () => {
    const u = userEvent.setup();
    monter();
    await trouver('Nouveau : payez votre loyer par Wave');
    await u.click(within(table()).getByRole('button', { name: 'Modifier « Nouveau : payez votre loyer par Wave »' }));
    const tiroir = await screen.findByTestId('composeur-d-annonce');
    await u.click(within(tiroir).getByRole('button', { name: 'Tous' }));
    await u.click(within(tiroir).getByRole('button', { name: /Retirer Thiès Properties du public/ }));
    await u.click(within(tiroir).getByRole('button', { name: /Retirer 99 du public/ }));
    await u.clear(within(tiroir).getByLabelText('Part progressive'));
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer la correction' }));
    await waitFor(() => expect(corpsDe('PATCH', '/api/admin/announcements/1')).toHaveLength(1));
    expect(corpsDe('PATCH', '/api/admin/announcements/1')[0]!.segment).toEqual({});
  });

  it('une agence se cherche AU SERVEUR, se coche par son nom, et part dans le public', async () => {
    const { u, tiroir } = await nouvelle();
    await u.type(within(tiroir).getByLabelText('Agences'), 'keur');
    await waitFor(() => expect(api.appels('/api/admin/agencies').some((a) => a.requete.get('filter[search]') === 'keur')).toBe(true));
    await u.click(await within(tiroir).findByRole('checkbox', { name: 'Keur Immo Mbour' }));
    await u.click(within(tiroir).getByRole('button', { name: 'Enregistrer le brouillon' }));
    await waitFor(() => expect(corpsDe('POST', '/api/admin/announcements')).toHaveLength(1));
    expect(corpsDe('POST', '/api/admin/announcements')[0]!.segment).toEqual({ agency_ids: [14] });
  });
});

describe('AC11 — le point « en diffusion » d’« Annonces » dans la colonne', () => {
  const operateur = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@takussan.sn', roles: [] } as unknown as User;

  function monterDansLaCoque() {
    api.parDefaut({ data: [], meta: { total: 0 } });
    return rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <AnnouncementsConsole />
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
  }
  const entree = () => screen.getAllByRole('link', { name: /^Annonces/ }).find((l) => l.getAttribute('data-entree') === 'annonces')!;

  it('un point tant qu’une annonce est `live` ; arrêter la dernière le retire', async () => {
    const u = userEvent.setup();
    monterDansLaCoque();
    expect(await within(entree()).findByText('1 annonce en diffusion')).toBeInTheDocument();
    expect(entree().querySelector('[data-slot="point-des-annonces"]')).toHaveClass('bg-success');
    await u.click(await within(await screen.findByRole('table')).findByRole('button', { name: 'Arrêter « Nouveau : payez votre loyer par Wave »' }));
    await waitFor(() => expect(entree().querySelector('[data-slot="point-des-annonces"]')).toBeNull());
  });

  it('aucune annonce `live` : aucun point', async () => {
    base = [annonce(2)];
    monterDansLaCoque();
    await trouver('Annonce 2');
    await api.auRepos();
    expect(entree().querySelector('[data-slot="point-des-annonces"]')).toBeNull();
  });
});
