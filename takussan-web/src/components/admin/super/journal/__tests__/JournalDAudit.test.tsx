import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ActiviteNommee } from '@/lib/audit-events';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ActionsDeLEquipe } from '../../accueil/ActionsDeLEquipe';
import { PhraseDAction } from '../../PhraseDAction';
import { JournalDAudit } from '../JournalDAudit';

/**
 * TCK-3077 — le journal d'audit en phrases : les trois phrases de la maquette mot pour mot, la même phrase à l'accueil
 * et au journal, les filtres (famille, objet, auteur, événement — sans aucun champ libre de clé ni d'identifiant), le
 * panneau (avant → après, consultation d'un compte), l'export (filtres affichés, refus de 25 000 lignes dit en clair),
 * et la page « Réservé » au support et à la lecture, sans aucune lecture du journal. Remplace
 * `CrossTenantAuditTable.test.tsx` (ADR-0140).
 */
let chemin = '/super-admin/audit';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));
const toastAdd = vi.hoisted(() => vi.fn());
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));

const { default: PageDuJournal } = await import('@/app/(super-admin)/super-admin/audit/page');

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const COMPTE = { utilisateur: { id: 3, roles: [] } };
const aujourdhui = new Date().toISOString().slice(0, 10);

const DEBLOCAGE: ActiviteNommee = {
  id: 1,
  event: 'super_admin_account_unlocked',
  log_name: 'UserSupport',
  family: 'accounts',
  at: `${aujourdhui}T13:40:00Z`,
  causer: { id: 3, name: 'Pape Ndiaye' },
  subject: { type: 'user', id: 12, label: 'Awa Ndiaye' },
  impersonator: null,
  changes: [],
  properties: { reason: 'Bloquée par erreur' },
};
const REGLAGE: ActiviteNommee = {
  id: 2,
  event: 'super_admin_setting_updated',
  log_name: 'Admin',
  family: 'settings',
  at: `${aujourdhui}T13:02:00Z`,
  causer: { id: 5, name: 'Mariama Diallo' },
  subject: { type: 'platform_setting', id: 9, label: 'lease.late_fee_percent' },
  impersonator: null,
  changes: [{ field: 'lease.late_fee_percent', before: 5, after: 3 }],
  properties: { key: 'lease.late_fee_percent', old_value: 5, new_value: 3 },
};
const CONSULTATION: ActiviteNommee = {
  id: 3,
  event: 'personal_data_viewed',
  log_name: 'PersonalDataAccess',
  family: 'account_consultation',
  at: `${aujourdhui}T11:15:00Z`,
  causer: { id: 20, name: 'Fatou Sow' },
  subject: { type: 'lease', id: 84, label: 'Studio Point E' },
  impersonator: { id: 4, name: 'Ibrahima Fall' },
  changes: [],
  properties: {},
};
const SYSTEME: ActiviteNommee = {
  id: 4,
  event: 'kyc_expired',
  log_name: 'KYC',
  family: 'accounts',
  at: '2026-11-21T10:02:00Z',
  causer: null,
  subject: { type: 'agency', id: 7, label: null },
  impersonator: null,
  changes: [],
  properties: null,
};
const JEU = [DEBLOCAGE, REGLAGE, CONSULTATION, SYSTEME];
const PAGE = {
  data: JEU,
  meta: {
    total: 4,
    current_page: 1,
    last_page: 1,
    per_page: 50,
    journal_total: 11612,
    events_by_family: { accounts: ['super_admin_account_unlocked', 'kyc_expired'], settings: ['super_admin_setting_updated'] },
  },
};

const api = doublerLApi();

/** Le texte, espaces insécables du format des nombres ramenés à des espaces. */
const texte = (el: Element) => (el.textContent ?? '').replace(/[  ]/g, ' ');

function monterLeJournal(data: readonly ActiviteNommee[] = JEU) {
  api.sur('GET', '/api/admin/audit', { ...PAGE, data });
  api.sur('GET', '/api/admin/super-admins', { data: { super_admins: [{ id: 5, level: 'super_admin', first_name: 'Mariama', last_name: 'Diallo', email: 'm@takussan.sn' }], pending_invitations: [] } });
  return rendre(<JournalDAudit />, { compte: COMPTE, gestes: SUPER });
}

function derniereLecture() {
  return api.appels('/api/admin/audit').at(-1)!.requete;
}

describe('AC4 — les phrases de la maquette, mot pour mot', () => {
  it('déblocage, réglage avant → après, consultation d’un compte, le système ; ni « User # » ni « App\\ »', async () => {
    monterLeJournal();
    const phrases = await screen.findAllByTestId('phrase-d-action');
    expect(phrases.map(texte)).toEqual([
      'Pape Ndiaye a débloqué le compte d’Awa Ndiaye',
      'Mariama Diallo a modifié « Pénalité de retard d’un bail neuf » : 5 % → 3 %',
      'Ibrahima Fall, en consultant le compte de Fatou Sow, a ouvert le bail de Studio Point E',
      'Le système — Pièce justificative expirée · une agence supprimée',
    ]);
    // L'auteur (ou l'opérateur) en gras.
    expect(within(phrases[2]).getByText('Ibrahima Fall').tagName).toBe('STRONG');
    expect(document.body.textContent).not.toMatch(/User #|App\\/);
    expect(screen.getByTestId('compte-du-journal')).toHaveTextContent('4 entrées');
    expect(screen.getByRole('region', { name: /^Aujourd’hui, / })).toBeInTheDocument();
    // Plus d'`include=causer` : l'API nomme par lot.
    expect(derniereLecture().has('include')).toBe(false);
  });

  // TCK-4028 (P348.06) — le motif se lit en clair ; la phrase de bas de panneau dit ce que fait la purge.
  it.each([
    ['écrit en mots', { reason: 'Bloquée par erreur' }, 'Bloquée par erreur'],
    ['choisi et précisé', { reason: 'Insulte.', reason_code: 'offensive' }, 'Propos injurieux — Insulte.'],
    ['d’un refus de bien', { rejection_reason: 'Photos floues.', rejection_reason_code: 'other' }, 'Photos floues.'],
    ['absent', { amount: 5 }, null],
    ['une cause technique, sans libellé', { reason: 'property_deleted' }, null, 'maintenance.cancelled_property_deleted'],
  ])('le panneau : un motif %s', async (_cas, properties, attendu, event = 'super_admin_account_unlocked') => {
    monterLeJournal([{ ...DEBLOCAGE, event, properties }]);
    await userEvent.click(within(await screen.findByTestId('entree-1')).getByRole('button'));
    const panneau = await screen.findByTestId('panneau-entree');
    const motif = within(panneau).queryByText('Motif', { selector: 'dt' });
    if (attendu === null) expect(motif).toBeNull();
    else expect(motif?.nextElementSibling).toHaveTextContent(attendu);
    expect(panneau.querySelector('details pre')).toHaveTextContent(Object.keys(properties)[0]);
    expect(panneau).toHaveTextContent('Une entrée du journal ne se modifie pas à la main ; elle s’efface au terme de sa durée de conservation.');
  });

  it('le panneau : la phrase entière, l’avant → après, « Fait en consultant le compte de … » avec l’opérateur', async () => {
    const user = userEvent.setup();
    monterLeJournal();
    await user.click(within(await screen.findByTestId('entree-2')).getByRole('button'));
    const panneau = await screen.findByTestId('panneau-entree');
    expect(within(panneau).getByTestId('avant-apres')).toHaveTextContent(/Pénalité de retard d’un bail neuf\s*:\s*avant\s*5\s%\s*après\s*3\s%/);

    // Sous `xl` (jsdom), le panneau est modal : on le ferme avant d'ouvrir l'entrée suivante.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('panneau-entree')).toBeNull());
    await user.click(within(screen.getByTestId('entree-3')).getByRole('button'));
    const consultation = await screen.findByTestId('fait-en-consultation');
    expect(texte(consultation)).toBe('Fait en consultant le compte de Fatou Sow, par Ibrahima Fall');
    expect(document.body.textContent).not.toMatch(/[Ii]mpersonation/);
  });
});

describe('TCK-3379 — un réglage qu’une agence change pour elle-même', () => {
  it('la phrase porte le libellé et l’agence ; le panneau nomme le réglage, avant → après, jamais sa clé', async () => {
    const user = userEvent.setup();
    const activite: ActiviteNommee = {
      ...REGLAGE,
      id: 5,
      event: 'agency_setting_updated',
      log_name: 'Agency',
      subject: { type: 'agency', id: 7, label: 'Dakar Immo' },
    };
    api.sur('GET', '/api/admin/audit', { ...PAGE, data: [activite] });
    api.sur('GET', '/api/admin/super-admins', { data: { super_admins: [], pending_invitations: [] } });
    rendre(<JournalDAudit />, { compte: COMPTE, gestes: SUPER });

    const entree = await screen.findByTestId('entree-5');
    expect(texte(within(entree).getByTestId('phrase-d-action'))).toBe("Mariama Diallo — Réglage de l'agence modifié · Dakar Immo");
    await user.click(within(entree).getByRole('button'));
    const change = within(await screen.findByTestId('panneau-entree')).getByTestId('avant-apres');
    expect(change).toHaveTextContent(/Pénalité de retard d’un bail neuf\s*:\s*avant\s*5\s%\s*après\s*3\s%/);
    expect(change).not.toHaveTextContent('lease.late_fee_percent');
  });
});

describe('AC5 — une seule phrase pour une action', () => {
  it('la même activité rend le même texte au journal et dans « Dernières actions de l’équipe »', async () => {
    for (const activite of JEU) {
      const { unmount } = rendre(<PhraseDAction activite={activite} />, { compte: COMPTE, gestes: SUPER });
      const auJournal = texte(screen.getByTestId('phrase-d-action'));
      unmount();
      const { unmount: demonter } = rendre(<ActionsDeLEquipe actions={[activite]} />, { compte: COMPTE, gestes: SUPER });
      expect(texte(within(screen.getByTestId('action-equipe')).getByTestId('phrase-d-action'))).toBe(auJournal);
      demonter();
    }
  });
});

describe('AC6 — les filtres', () => {
  it('Famille « Réglages » → filter[family]=settings ; « Plus de filtres » → filter[event] par libellé ; aucun champ libre de clé ni d’id', async () => {
    const user = userEvent.setup();
    monterLeJournal();
    await screen.findAllByTestId('phrase-d-action');
    expect(screen.queryByPlaceholderText(/ID de l’auteur|ID de l'auteur|super_admin_/)).toBeNull();
    expect(document.querySelector('input[type="number"], input[inputmode="numeric"]')).toBeNull();

    await user.click(screen.getByRole('combobox', { name: 'Famille' }));
    await user.click(await screen.findByRole('option', { name: 'Réglages' }));
    await waitFor(() => expect(derniereLecture().get('filter[family]')).toBe('settings'));

    await user.click(screen.getByRole('button', { name: 'Plus de filtres' }));
    await user.click(screen.getByRole('combobox', { name: 'Événement' }));
    await user.click(await screen.findByRole('option', { name: 'Compte débloqué' }));
    await waitFor(() => expect(derniereLecture().get('filter[event]')).toBe('super_admin_account_unlocked'));
    expect(screen.getByTestId('compte-du-journal')).toHaveTextContent(/4 entrées sur 11\s612/);
  });

  it('Objet « Dakar Immo » → filter[subject_type]=agency&filter[subject_id]=<id> ; Auteur hors de l’équipe → filter[causer_id]', async () => {
    const user = userEvent.setup();
    api.sur('GET', '/api/admin/search', (appel) => ({
      data: appel.requete.get('q')?.startsWith('Dakar')
        ? [{ type: 'agency', id: 41, label: 'Dakar Immo', sublabel: 'Dakar', agency: null, url: null }]
        : [{ type: 'user', id: 77, label: 'Ousmane Sarr', sublabel: 'ousmane@exemple.sn', agency: null, url: null }],
    }));
    monterLeJournal();
    await screen.findAllByTestId('phrase-d-action');

    await user.type(screen.getByRole('combobox', { name: 'Objet' }), 'Dakar');
    await user.click(await screen.findByRole('option', { name: /Dakar Immo/ }));
    await waitFor(() => {
      expect(derniereLecture().get('filter[subject_type]')).toBe('agency');
      expect(derniereLecture().get('filter[subject_id]')).toBe('41');
    });

    await user.type(screen.getByRole('combobox', { name: 'Auteur' }), 'Ousmane');
    await user.click(await screen.findByRole('option', { name: /Ousmane Sarr/ }));
    await waitFor(() => expect(derniereLecture().get('filter[causer_id]')).toBe('77'));

    // Effacer : la page sans filtre est déjà en cache (même clé), resservie sans rappel — on juge l'état affiché.
    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Objet' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Auteur' })).toHaveValue('');
  });
});

describe('AC8 — non-régression : préréglage, export', () => {
  it('« Gestes sensibles » part en filter[sensitive]=1 avec sa phrase d’aide ; l’export envoie les filtres affichés et dit « N entrées »', async () => {
    const clics: string[] = [];
    const origine = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function clic(this: HTMLAnchorElement) {
      clics.push(this.download);
    };
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:audit'), revokeObjectURL: vi.fn() }));
    api.sur('GET', '/api/admin/audit/export', { data: { url: '/api/admin/audit/export/download?expires=1&file=f.csv&signature=x&user=3', expires_at: '2026-12-03T12:00:00Z', count: 12 } });
    api.sur('GET', '/api/admin/audit/export/download', 'id,logged_at\n');
    try {
      const user = userEvent.setup();
      monterLeJournal();
      await screen.findAllByTestId('phrase-d-action');
      await user.click(screen.getByRole('button', { name: 'Gestes sensibles' }));
      await waitFor(() => expect(derniereLecture().get('filter[sensitive]')).toBe('1'));
      expect(screen.getByText(/Consultations de données personnelles/)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Exporter…' }));
      await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Export prêt : 12 entrées', type: 'success' })));
      const exporte = api.appels('/api/admin/audit/export')[0].requete;
      expect(exporte.get('filter[sensitive]')).toBe('1');
      expect(exporte.has('page')).toBe(false);
      expect(clics).toHaveLength(1);
    } finally {
      HTMLAnchorElement.prototype.click = origine;
      vi.unstubAllGlobals();
    }
  });

  it('au-delà de 25 000 lignes, le refus est dit en clair', async () => {
    toastAdd.mockReset();
    api.refuser('GET', '/api/admin/audit/export', 422, { code: 'activity_log.export_too_large', message: 'Too large' });
    const user = userEvent.setup();
    monterLeJournal();
    await screen.findAllByTestId('phrase-d-action');
    await user.click(screen.getByRole('button', { name: 'Exporter…' }));
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', description: 'Plus de 25 000 lignes : resserrez les filtres.' })),
    );
  });
});

describe('AC7 — support et lecture : « Réservé », rien de rendu, rien de lu', () => {
  const MINIMAUX: PlatformAbilities['minimum_levels'] = { 'platform.console.access': 'viewer' };
  const VIEWER: PlatformAbilities = {
    level: 'viewer',
    abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
    minimum_levels: MINIMAUX,
  };
  const SUPPORT: PlatformAbilities = {
    level: 'support',
    abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view'],
    minimum_levels: MINIMAUX,
  };

  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('%s sur /super-admin/audit', async (_niveau, gestes) => {
    chemin = '/super-admin/audit';
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });

    rendre(await PageDuJournal(), { compte: COMPTE, gestes });

    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    for (const absent of [/Exporter/, /Gestes sensibles/, /Tout le journal/, /Famille/, /Plus de filtres/]) {
      expect(screen.queryByText(absent)).toBeNull();
    }
    await api.auRepos();
    expect(api.appels('/api/admin/audit')).toEqual([]);
    expect(api.appels().map((a) => a.chemin)).toEqual(['/api/admin/me/abilities']);
  });
});
