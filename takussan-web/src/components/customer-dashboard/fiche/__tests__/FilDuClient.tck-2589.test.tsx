/**
 * TCK-2589 (lot C) — le fil de la fiche client :
 *  · AC2 — « Demande reçue » (avec le message), « Réponse WhatsApp (Sokhna) », « Visite confirmée »,
 *    « Compte rendu : Intéressé », dans cet ordre de lecture (du plus ancien au plus récent) ;
 *  · 1a — un geste sur la demande est une « Réponse », sur la fiche un « Appel » / « WhatsApp » ;
 *  · 4a — le filtre vit dans l'URL (`?fil=…`) et part au serveur ;
 *  · 2b — les épinglées en tête ET à leur date, sous des clés distinctes, sans aucun nombre ;
 *  · 3a — la saisie crée une note (épinglée ou non) ou une tâche ; un refus se dit sur place, le
 *    texte reste, et un double toucher n'envoie qu'une fois ;
 *  · 6a — chaque visite mène à sa fiche.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import type { EntreeDuFil } from '@/lib/queries/customer-timeline';
import { relecturesDUneTache } from '@/lib/queries/relectures-des-taches';
import { withIntl } from '@/test/intl';
import type { CustomerDetail, CustomerNote } from '@/types/customer';

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), params: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: nav.refresh }),
  useSearchParams: () => nav.params,
  usePathname: () => '/app/customers/7',
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'jeton', user: { id: 1 }, isLoading: false }) }));

const api = vi.hoisted(() => ({ fil: vi.fn(), note: vi.fn(), tache: vi.fn() }));
vi.mock('@/lib/queries/customer-timeline', async (original) => ({
  ...(await original<typeof import('@/lib/queries/customer-timeline')>()),
  fetchCustomerTimeline: (...a: unknown[]) => api.fil(...a),
}));
vi.mock('@/lib/queries/customers', async (original) => ({
  ...(await original<typeof import('@/lib/queries/customers')>()),
  createCustomerNote: (...a: unknown[]) => api.note(...a),
}));
vi.mock('@/lib/queries/pipeline', async (original) => ({
  ...(await original<typeof import('@/lib/queries/pipeline')>()),
  createCustomerTask: (...a: unknown[]) => api.tache(...a),
}));

import { FilDuClient } from '../FilDuClient';

const CLIENT = { id: 7, first_name: 'Mouhamed', last_name: 'Dieng' } as CustomerDetail;
const SOKHNA = { id: 4, name: 'Sokhna Ba' };

/** Le fil d'AC2, tel que l'API le rend : du plus récent au plus ancien. */
const AC2: EntreeDuFil[] = [
  { type: 'note', id: 30, at: '2026-11-07T11:30:00+00:00', kind: 'visit_report', body: 'A aimé la terrasse', pinned: false, property_visit_id: 9, author: SOKHNA, report: { visit_id: 9, outcome: 'interested', objections: ['price'], follow_up: null } },
  { type: 'visit', id: 9, at: '2026-11-04T09:00:00+00:00', milestone: 'confirmed', status: 'confirmed', scheduled_at: '2026-11-08T10:00:00+00:00', property: { id: 3, title: 'Studio meublé · Mermoz' } },
  { type: 'contact', id: 21, at: '2026-11-03T15:02:00+00:00', channel: 'whatsapp', on: 'lead', causer: SOKHNA },
  { type: 'visit', id: 9, at: '2026-11-03T14:40:00+00:00', milestone: 'created', status: 'confirmed', scheduled_at: '2026-11-08T10:00:00+00:00', property: { id: 3, title: 'Studio meublé · Mermoz' } },
  { type: 'note', id: 29, at: '2026-11-03T14:31:00+00:00', kind: 'lead_message', body: 'Une visite samedi est-elle possible ?', pinned: false, property_visit_id: null, author: null },
];

const page = (data: EntreeDuFil[], current_page = 1, last_page = 1) => ({ data, meta: { total: data.length, per_page: 20, current_page, last_page } });

function rendu(notes: readonly CustomerNote[] = [], demandeDeSaisie = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    withIntl(
      <QueryClientProvider client={client}>
        <FilDuClient customer={CLIENT} notes={notes} demandeDeSaisie={demandeDeSaisie} />
      </QueryClientProvider>,
    ),
  );
}

const lignes = () => Array.from(document.querySelectorAll('[data-slot="entrees-du-fil"] > li'));

beforeEach(() => {
  vi.clearAllMocks();
  nav.params = new URLSearchParams();
  api.fil.mockResolvedValue(page(AC2));
  api.note.mockResolvedValue({ id: 99 });
  api.tache.mockResolvedValue({ id: 98 });
});
afterEach(() => vi.restoreAllMocks());

describe('TCK-2589 — le fil de la fiche client', () => {
  it('AC2 — demande, réponse WhatsApp de Sokhna, visite confirmée, compte rendu, dans l’ordre de lecture', async () => {
    rendu();
    await screen.findByText('Compte rendu : Intéressé');
    const textes = lignes().map((l) => l.textContent ?? '');
    const lecture = [...textes].reverse();
    const rang = (motif: RegExp) => lecture.findIndex((t) => motif.test(t));
    expect(rang(/^Demande reçue/)).toBeLessThan(rang(/^Réponse WhatsApp.*Sokhna Ba/));
    expect(rang(/^Réponse WhatsApp.*Sokhna Ba/)).toBeLessThan(rang(/^Visite confirmée/));
    expect(rang(/^Visite confirmée/)).toBeLessThan(rang(/^Compte rendu : Intéressé/));
    expect(rang(/^Demande reçue/)).toBeGreaterThanOrEqual(0);
    expect(screen.getByText('« Une visite samedi est-elle possible ? »')).toBeInTheDocument();
    expect(screen.getByText('Objections : Prix')).toBeInTheDocument();
  });

  it('1a — un geste sur la fiche se dit par son canal, sans « Réponse »', async () => {
    api.fil.mockResolvedValue(page([
      { type: 'contact', id: 1, at: '2026-11-06T11:05:00+00:00', channel: 'call', on: 'customer', causer: SOKHNA },
      { type: 'contact', id: 2, at: '2026-11-05T11:05:00+00:00', channel: 'whatsapp', on: 'customer', causer: null },
    ]));
    rendu();
    expect(await screen.findByText('Appel')).toBeInTheDocument();
    expect(screen.getByText('WhatsApp')).toBeInTheDocument();
    expect(screen.queryByText(/^Réponse/)).toBeNull();
  });

  it('6a — chaque visite mène à sa fiche ; une visite encore demandée dit « à confirmer »', async () => {
    api.fil.mockResolvedValue(page([
      { type: 'visit', id: 12, at: '2026-11-10T09:12:00+00:00', milestone: 'created', status: 'scheduled', scheduled_at: '2026-11-12T10:00:00+00:00', property: { id: 3, title: 'Studio meublé · Mermoz' } },
    ]));
    rendu();
    const lien = await screen.findByRole('link', { name: /^Visite demandée pour / });
    expect(lien).toHaveAttribute('href', '/app/visits/12');
    expect(screen.getByText('Studio meublé · Mermoz · à confirmer')).toBeInTheDocument();
  });

  it('l’étape se dit de l’une à l’autre', async () => {
    api.fil.mockResolvedValue(page([{ type: 'stage', id: 5, at: '2026-11-04T18:02:00+00:00', from: 'lead', to: 'prospect', causer: SOKHNA }]));
    rendu();
    expect(await screen.findByText('Étape : Nouveau → Prospect')).toBeInTheDocument();
  });

  it('4a — le filtre se pose dans l’URL, et celui de l’URL part au serveur', async () => {
    rendu();
    await screen.findByText('Compte rendu : Intéressé');
    expect(api.fil).toHaveBeenLastCalledWith('jeton', 7, { types: null, page: 1 });
    expect(screen.getByRole('button', { name: 'Tout' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Visites' }));
    expect(nav.replace).toHaveBeenCalledWith('/app/customers/7?fil=visites', { scroll: false });
  });

  it('4a — ?fil=appels ne demande que les gestes de contact', async () => {
    nav.params = new URLSearchParams('fil=appels');
    rendu();
    await waitFor(() => expect(api.fil).toHaveBeenCalledWith('jeton', 7, { types: ['contact'], page: 1 }));
    expect(screen.getByRole('button', { name: 'Appels' })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    ['le lien de la ligne', { type: 'visit', id: 12, at: '2026-11-01T09:12:00+00:00', milestone: 'created', status: 'scheduled', scheduled_at: null, property: null }],
    ['la ligne, sans contrôle', { type: 'contact', id: 40, at: '2026-11-01T09:00:00+00:00', channel: 'call', on: 'customer', causer: null }],
  ] as [string, EntreeDuFil][])('P306.06 — « Voir plus » : le focus y reste, puis va à la première entrée ajoutée (%s)', async (_cas, ajoutee) => {
    const contact = (id: number): EntreeDuFil => ({ type: 'contact', id, at: '2026-11-02T09:00:00+00:00', channel: 'call', on: 'customer', causer: null });
    let repondre: () => void = () => {};
    api.fil.mockImplementation((_jeton: string, _id: number, { page: n }: { page: number }) =>
      n === 1
        ? Promise.resolve(page([contact(1)], 1, 3))
        : n === 2
          ? new Promise((r) => (repondre = () => r(page([contact(2)], 2, 3))))
          : Promise.resolve(page([ajoutee, contact(4)], 3, 3)),
    );
    rendu();
    const user = userEvent.setup();
    const voirPlus = await screen.findByRole('button', { name: 'Voir plus' });
    voirPlus.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(voirPlus).toHaveAttribute('aria-disabled', 'true'));
    expect(voirPlus).not.toBeDisabled();
    repondre();
    await waitFor(() => expect(lignes()).toHaveLength(2));
    expect(voirPlus).toHaveFocus();

    await user.keyboard('{Enter}');
    await waitFor(() => expect(lignes()).toHaveLength(4));
    const ligne = lignes()[2] as HTMLElement;
    await waitFor(() => expect(ajoutee.type === 'visit' ? within(ligne).getByRole('link') : ligne).toHaveFocus());
  });

  it('« Voir plus » lit la page suivante et l’ajoute à la suite', async () => {
    api.fil.mockImplementation(async (_t: string, _id: number, { page: p }: { page: number }) =>
      p === 1 ? page(AC2.slice(0, 2), 1, 2) : page(AC2.slice(2), 2, 2),
    );
    rendu();
    await screen.findByText('Compte rendu : Intéressé');
    expect(screen.queryByText('Demande reçue')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Voir plus' }));
    expect(await screen.findByText('Demande reçue')).toBeInTheDocument();
    expect(api.fil).toHaveBeenLastCalledWith('jeton', 7, { types: null, page: 2 });
    expect(screen.queryByRole('button', { name: 'Voir plus' })).toBeNull();
  });

  it('un fil illisible se dit, et se relit', async () => {
    api.fil.mockRejectedValueOnce(new ApiError(500, {}));
    rendu();
    expect(await screen.findByText('Le fil n’a pas pu être chargé.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Compte rendu : Intéressé')).toBeInTheDocument();
  });

  it('2b — une épinglée paraît en tête et à sa date, sous deux clés, sans aucun nombre', async () => {
    const erreurs = vi.spyOn(console, 'error');
    api.fil.mockResolvedValue(page([{ type: 'note', id: 40, at: '2026-11-08T16:40:00+00:00', kind: null, body: 'Budget ferme à 250 000', pinned: true, property_visit_id: null, author: SOKHNA }]));
    rendu([{ id: 40, customer_id: 7, author_id: 4, author_name: 'Sokhna Ba', body: 'Budget ferme à 250 000', pinned: true, kind: null, created_at: '2026-11-08T16:40:00+00:00', updated_at: '2026-11-08T16:40:00+00:00' }]);
    await waitFor(() => expect(document.querySelector('[data-slot="entrees-du-fil"]')).not.toBeNull());
    const tete = document.querySelector('[data-slot="epinglees-du-fil"]') as HTMLElement;
    expect(within(tete).getByText('Budget ferme à 250 000')).toBeInTheDocument();
    expect(screen.getAllByText('Budget ferme à 250 000')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Note épinglée' })).toBeInTheDocument();
    expect(document.querySelector('[data-slot="fil-de-la-fiche"]')?.textContent).not.toMatch(/\(\d+\)|\d+\s+(notes?|épinglées?)\b/i);
    expect(erreurs.mock.calls.flat().join(' ')).not.toMatch(/same key/);
  });

  it('3a — une note épinglée : envoyée une fois, le texte vidé, la page relue pour ses épinglées', async () => {
    let finir: () => void = () => {};
    api.note.mockReturnValue(new Promise<void>((r) => { finir = r; }));
    rendu();
    await userEvent.type(screen.getByRole('textbox', { name: 'Ajouter une note sur Mouhamed…' }), 'Rappeler samedi');
    await userEvent.click(screen.getByRole('button', { name: 'Épingler' }));
    const ajouter = screen.getByRole('button', { name: 'Ajouter' });
    await userEvent.click(ajouter);
    await userEvent.click(ajouter);
    expect(api.note).toHaveBeenCalledTimes(1);
    expect(api.note).toHaveBeenCalledWith('jeton', 7, 'Rappeler samedi', true, undefined, expect.any(String));
    finir();
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('3a — deux soumissions dans la même tâche (deux requestSubmit dos à dos) n’envoient qu’une fois', async () => {
    let finir: () => void = () => {};
    api.note.mockReturnValue(new Promise<void>((r) => { finir = r; }));
    rendu();
    await userEvent.type(screen.getByRole('textbox', { name: 'Ajouter une note sur Mouhamed…' }), 'Rappeler samedi');
    const formulaire = document.querySelector<HTMLFormElement>('form[data-slot="saisie-du-fil"]')!;
    // Hors d'act() : aucun rendu ne passe entre les deux, comme deux soumissions dans la même tâche du navigateur.
    formulaire.requestSubmit();
    formulaire.requestSubmit();
    await waitFor(() => expect(api.note).toHaveBeenCalled());
    expect(api.note).toHaveBeenCalledTimes(1);
    finir();
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  });

  it('3a — après un envoi refusé, la soumission suivante repart (le verrou se relâche)', async () => {
    api.note.mockRejectedValueOnce(new ApiError(503, { message: 'Le serveur est injoignable.' })).mockResolvedValueOnce({ id: 99 });
    rendu();
    await userEvent.type(screen.getByRole('textbox', { name: 'Ajouter une note sur Mouhamed…' }), 'Rappeler samedi');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/.+/);
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(api.note).toHaveBeenCalledTimes(2));
    // TCK-4097 — le même envoi garde sa clé ; une fois la note écrite, la suivante en prend une neuve.
    const cle = (n: number) => api.note.mock.calls[n]![5] as string;
    expect(cle(0)).toEqual(expect.any(String));
    expect(cle(1)).toBe(cle(0));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
    await userEvent.type(screen.getByRole('textbox'), 'Rappeler samedi');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(api.note).toHaveBeenCalledTimes(3));
    expect(cle(2)).not.toBe(cle(0));
  });

  it('3a — une tâche refusée : le refus se dit sur place, le texte reste', async () => {
    api.tache.mockRejectedValue(new ApiError(422, { message: 'Le titre ne peut dépasser 255 caractères.', errors: { title: ['Le titre ne peut dépasser 255 caractères.'] } }));
    rendu();
    await userEvent.click(screen.getByRole('button', { name: 'Tâche' }));
    const champ = screen.getByRole('textbox', { name: 'Une tâche pour Mouhamed…' });
    await userEvent.type(champ, 'Envoyer le bail');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(api.tache).toHaveBeenCalledWith('jeton', 7, { title: 'Envoyer le bail' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/.+/);
    expect(champ).toHaveValue('Envoyer le bail');
    expect(api.note).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Épingler' })).toBeNull();
  });

  it('TCK-3900 — une tâche créée depuis le fil relit aussi « Tâches » et l’agenda', async () => {
    const perimees = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    rendu();
    await userEvent.click(screen.getByRole('button', { name: 'Tâche' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Une tâche pour Mouhamed…' }), 'Envoyer le bail');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(perimees.mock.calls.map(([f]) => f?.queryKey)).toEqual(expect.arrayContaining(relecturesDUneTache(7))));
  });

  it('une saisie vide n’envoie rien et le dit', async () => {
    rendu();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    const alerte = screen.getByRole('alert');
    expect(alerte).toHaveTextContent('Écrivez d’abord la note.');
    // TCK-868 — le champ refusé dit pourquoi : il est relié à son message.
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', alerte.id);
    expect(api.note).not.toHaveBeenCalled();
  });

  it('au téléphone, la saisie n’est ouverte que par la barre, dans le mode touché', () => {
    const { rerender } = rendu();
    const saisie = document.querySelector('[data-slot="saisie-du-fil"]') as HTMLElement;
    expect(saisie.className).toMatch(/max-md:hidden/);
    const client = new QueryClient();
    rerender(
      withIntl(
        <QueryClientProvider client={client}>
          <FilDuClient customer={CLIENT} notes={[]} demandeDeSaisie={{ mode: 'tache', jeton: 1 }} />
        </QueryClientProvider>,
      ),
    );
    expect((document.querySelector('[data-slot="saisie-du-fil"]') as HTMLElement).className).not.toMatch(/max-md:hidden/);
    expect(screen.getByRole('button', { name: 'Tâche' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('lot E (maquette a-1) — la saisie tient sur une ligne au repos, sans poignée', () => {
    rendu();
    const champ = screen.getByRole('textbox', { name: 'Ajouter une note sur Mouhamed…' });
    expect(champ.className).toMatch(/(^|\s)min-h-0(\s|$)/);
    expect(champ.className).not.toMatch(/(^|\s)min-h-16(\s|$)/);
    expect(champ.className).toMatch(/(^|\s)resize-none(\s|$)/);
  });
});

describe('TCK-2589 (vérification C/C2, d1 a) — la vie de la fiche et de ses tâches au fil', () => {
  it('la création, la modification (les noms des champs), la tâche créée puis faite', async () => {
    api.fil.mockResolvedValue(page([
      { type: 'task', id: 63, at: '2026-11-06T11:00:00+00:00', milestone: 'done', task: { id: 8, title: 'Rappeler pour le F3' }, causer: SOKHNA },
      { type: 'task', id: 62, at: '2026-11-06T10:00:00+00:00', milestone: 'created', task: { id: 8, title: 'Rappeler pour le F3' }, causer: SOKHNA },
      { type: 'record', id: 61, at: '2026-11-06T09:00:00+00:00', milestone: 'updated', fields: ['first_name', 'phone', 'champ_inconnu'], causer: SOKHNA },
      { type: 'record', id: 60, at: '2026-11-05T09:00:00+00:00', milestone: 'created', fields: [], causer: null },
    ]));
    rendu();
    expect(await screen.findByText('Tâche faite : Rappeler pour le F3')).toBeInTheDocument();
    expect(lignes().map((l) => l.textContent ?? '')).toEqual([
      expect.stringContaining('Tâche faite : Rappeler pour le F3'),
      expect.stringContaining('Tâche créée : Rappeler pour le F3'),
      expect.stringContaining('Fiche modifiée : prénom, téléphone'),
      expect.stringContaining('Fiche créée'),
    ]);
    expect(lignes()[0]?.textContent).toContain('Sokhna Ba');
    expect(lignes()[2]?.textContent).not.toContain('champ_inconnu');
  });

  it('une tâche supprimée sans titre, une modification sans champ connu : la phrase courte', async () => {
    api.fil.mockResolvedValue(page([
      { type: 'task', id: 63, at: '2026-11-06T11:00:00+00:00', milestone: 'done', task: null, causer: null },
      { type: 'record', id: 61, at: '2026-11-06T09:00:00+00:00', milestone: 'updated', fields: ['champ_inconnu'], causer: null },
    ]));
    rendu();
    expect(await screen.findByText('Tâche faite')).toBeInTheDocument();
    expect(screen.getByText('Fiche modifiée')).toBeInTheDocument();
  });

  it('une même entrée du journal, étape ET fiche, paraît sous ses deux types', async () => {
    api.fil.mockResolvedValue(page([
      { type: 'stage', id: 70, at: '2026-11-06T09:00:00+00:00', from: 'lead', to: 'prospect', causer: SOKHNA },
      { type: 'record', id: 70, at: '2026-11-06T09:00:00+00:00', milestone: 'updated', fields: ['status'], causer: SOKHNA },
    ]));
    rendu();
    expect(await screen.findByText('Fiche modifiée : statut')).toBeInTheDocument();
    expect(screen.getByText('Étape : Nouveau → Prospect')).toBeInTheDocument();
  });

  it('« Tout » seul les montre : aucune puce de plus, ?fil=etapes ne demande que les étapes', async () => {
    nav.params = new URLSearchParams('fil=etapes');
    rendu();
    await waitFor(() => expect(api.fil).toHaveBeenCalledWith('jeton', 7, { types: ['stage'], page: 1 }));
    const puces = Array.from(document.querySelectorAll('button[aria-pressed]')).map((b) => b.textContent?.trim());
    expect(puces).toEqual(expect.arrayContaining(['Tout', 'Notes', 'Visites', 'Appels', 'Étapes']));
    expect(puces).not.toContain('Fiche');
    expect(puces).not.toContain('Tâches');
  });

  it('une tâche créée depuis la saisie relit le fil, où elle entre', async () => {
    rendu();
    await screen.findByText('Compte rendu : Intéressé');
    const lectures = api.fil.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Tâche' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Une tâche pour Mouhamed…' }), 'Envoyer le bail');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(api.fil.mock.calls.length).toBeGreaterThan(lectures));
  });
});

describe('TCK-4078 (P378.03) — la note suivante, commencée pendant l’envoi', () => {
  it('reste dans le champ ; sans rien retaper, il se vide', async () => {
    let repondre = () => {};
    api.note.mockImplementation(() => new Promise((r) => (repondre = () => r({ id: 99 }))));
    rendu();
    const champ = screen.getByRole('textbox');
    await userEvent.type(champ, 'Budget 300 000');
    const envoyer = champ.closest('form')!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await userEvent.click(envoyer);
    await waitFor(() => expect(api.note).toHaveBeenCalledOnce());
    await userEvent.clear(champ);
    await userEvent.type(champ, 'Préfère Mermoz');
    repondre();
    await waitFor(() => expect(envoyer).toBeEnabled());
    expect(champ).toHaveValue('Préfère Mermoz');

    await userEvent.click(envoyer);
    await waitFor(() => expect(api.note).toHaveBeenCalledTimes(2));
    repondre();
    await waitFor(() => expect(champ).toHaveValue(''));
  });
});
