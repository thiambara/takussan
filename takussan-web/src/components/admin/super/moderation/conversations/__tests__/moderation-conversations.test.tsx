/**
 * TCK-3059 — l'onglet Conversations de la modération, au `super_admin` : la liste par fil, le dossier (AC1), « Marquer
 * traité » (AC3, AC4), le 409 (AC6), la bascule et le filtre, l'état vide et l'erreur.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import { clesDesConversationsSignalees, type FilSignale } from '@/lib/queries/conversation-reports';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { COMPTE, SUPER } from '../../__tests__/donnees';
import { FileDesConversations } from '../FileDesConversations';
import { GROUPE_TRAITE, pageDeFils, SACRE_COEUR, SALY } from './donnees';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/moderation/conversations' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const api = doublerLApi();
api.sur('GET', '/api/admin/moderation/dossiers', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 1, counts: { property: 410, review: 112 } } });

const CHEMIN = '/api/admin/conversation-reports';

/** La base simulée : les fils et leur état ; la décision les fait passer de « à traiter » à « traités ». */
function servirLesFils(depart: readonly FilSignale[] = [SACRE_COEUR, SALY, GROUPE_TRAITE]) {
  let fils = [...depart];
  api.sur('GET', CHEMIN, ({ requete }) => {
    const etat = requete.get('filter[status]') ?? 'open';
    const motif = requete.get('filter[reason]');
    const lignes = fils.filter((f) => f.status === etat && (!motif || f.reports.some((r) => r.reason === motif)));
    const counts = { open: fils.filter((f) => f.status === 'open').length, handled: fils.filter((f) => f.status === 'handled').length };
    return pageDeFils(requete.get('per_page') === '1' ? lignes.slice(0, 1) : lignes, counts);
  });
  api.sur('POST', /^\/api\/admin\/conversation-reports\/conversations\/\d+\/handle$/, ({ chemin, corps }) => {
    const id = Number(/conversations\/(\d+)\//.exec(chemin)?.[1]);
    const { outcome, note } = corps as { outcome: string; note?: string };
    fils = fils.map((f) =>
      f.conversation.id === id
        ? { ...f, status: 'handled' as const, handled: { by: { id: 1, name: 'Awa Sarr' }, at: '2026-12-03T09:00:00Z', outcome, note: note ?? null } }
        : f,
    );
    return { data: fils.find((f) => f.conversation.id === id) };
  });
}

const listeDesFils = () => api.appels(CHEMIN).filter((a) => a.requete.get('per_page') !== '1');
const ongletConversations = () => within(screen.getByTestId('sous-navigation')).getByRole('link', { name: /Conversations/ });

describe('la liste par fil et le dossier (AC1)', () => {
  it('un fil à deux signalements tient en une ligne ; son dossier nomme signalants, motifs, commentaires, participants, agence, bien, antécédents', async () => {
    servirLesFils();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    const dossier = await screen.findByTestId('conversations-dossier');

    const liste = screen.getByRole('list', { name: 'Conversations signalées' });
    expect(within(liste).getAllByRole('listitem')).toHaveLength(2);
    const ligne = within(liste).getByTestId('fil-11');
    expect(ligne).toHaveTextContent('Appartement F3 Sacré-Cœur');
    expect(ligne).toHaveTextContent('×2');
    expect(ligne).toHaveTextContent('Harcèlement');
    expect(ligne).toHaveTextContent('Dakar Immo');

    expect(dossier).toHaveTextContent('2 signalements sur ce fil');
    const signalements = within(dossier).getByTestId('conversations-signalements');
    expect(within(signalements).getAllByRole('listitem')).toHaveLength(2);
    expect(signalements).toHaveTextContent('Aïssatou Ba');
    expect(signalements).toHaveTextContent('« Il m’écrit tous les soirs après 23 h pour que je baisse le prix. »');
    expect(signalements).toHaveTextContent('Fatou Sow');
    expect(signalements).toHaveTextContent('Propos inappropriés');
    expect(signalements).toHaveTextContent('Sans commentaire.');
    expect(signalements).toHaveTextContent('il y a 1 heure');

    const participants = within(dossier).getByTestId('conversations-participants');
    expect(participants).toHaveTextContent('Aïssatou BaClient');
    expect(participants).toHaveTextContent('Mamadou FallAgent · Dakar Immo');
    expect(dossier).toHaveTextContent('Fil direct · 2 participants');
    expect(within(dossier).getByRole('link', { name: 'Dakar Immo' })).toHaveAttribute('href', '/super-admin/agencies/3');
    expect(within(dossier).getByRole('link', { name: 'Appartement F3 Sacré-Cœur ↗' })).toHaveAttribute('href', '/super-admin/properties?filter[search]=PR-20');
    expect(within(dossier).getByTestId('conversations-antecedents')).toHaveTextContent('Mamadou Fall : 1 autre fil, le dernier signalé le 8 nov., traité · sans suite.');
    expect(within(dossier).getByRole('button', { name: 'Marquer traité…' })).toBeInTheDocument();
    expect(within(dossier).getByRole('link', { name: 'Fiche de Mamadou Fall ↗' })).toHaveAttribute('href', '/super-admin/users/42');
  });

  it('sans antécédent : « Aucun autre signalement sur ces participants. » ; un signalement : « Un signalement sur ce fil »', async () => {
    servirLesFils();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: 'fil=12' });
    const dossier = await screen.findByTestId('conversations-dossier');
    expect(dossier).toHaveTextContent('Un signalement sur ce fil');
    expect(dossier).toHaveTextContent('Aucun autre signalement sur ces participants.');
  });

  it('la bascule « Traités » relit `filter[status]=handled` ; le fil traité dit son issue, qui et quand', async () => {
    const user = userEvent.setup();
    servirLesFils();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('conversations-dossier');
    await user.click(screen.getByRole('button', { name: /Traités/ }));
    expect(navigationDeTest.requete()).toBe('filter%5Bstatus%5D=handled');
    const dossier = await screen.findByTestId('conversations-traite');
    expect(dossier).toHaveTextContent('Traité · sans suite');
    expect(dossier).toHaveTextContent('Par Mariama Diallo, le 20 nov.');
    expect(screen.getByTestId('conversations-pagination')).toHaveTextContent('1 fil traité');
    expect(screen.queryByRole('button', { name: 'Marquer traité…' })).toBeNull();
    expect(listeDesFils().at(-1)?.requete.get('filter[status]')).toBe('handled');
  });

  it('le filtre « Motif » part en `filter[reason]`', async () => {
    servirLesFils();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: 'filter%5Breason%5D=fraud' });
    await screen.findByTestId('conversations-dossier');
    expect(listeDesFils()[0]?.requete.get('filter[reason]')).toBe('fraud');
    expect(screen.getAllByRole('listitem').filter((li) => li.dataset.testid?.startsWith('fil-'))).toHaveLength(1);
  });
});

describe('« Marquer traité » (AC3, AC4)', () => {
  it('« compte bloqué » exige une précision ; avec elle, POST {outcome, note}, le fil passe dans « traités », le compte baisse de 1 et l’accueil est invalidé', async () => {
    const user = userEvent.setup();
    servirLesFils();
    const { client } = rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('conversations-dossier');
    await waitFor(() => expect(ongletConversations()).toHaveTextContent('Conversations2'));
    const espion = vi.spyOn(client, 'invalidateQueries');

    await user.click(screen.getByRole('button', { name: 'Marquer traité…' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Marquer le signalement traité' });
    expect(dialogue).toHaveTextContent('Ce qui a été fait');
    expect(dialogue).toHaveTextContent('Rien à reprocher, ou pas assez pour agir.');
    expect(within(dialogue).getByRole('link', { name: 'Par la fiche de Mamadou Fall ↗' })).toHaveAttribute('href', '/super-admin/users/42');
    expect(within(dialogue).getByRole('link', { name: 'Fiche de l’agence ↗' })).toHaveAttribute('href', '/super-admin/agencies/3');
    expect(dialogue).toHaveTextContent('Les 2 signalements de ce fil passent ensemble à « Traité ». Le fil n’est ni gelé ni restreint.');

    const confirmer = within(dialogue).getByRole('button', { name: 'Marquer traité' });
    expect(confirmer).toBeDisabled();
    await user.click(within(dialogue).getByRole('radio', { name: 'Traité : compte bloqué' }));
    expect(confirmer).toBeDisabled();
    expect(within(dialogue).getByTestId('conversations-precision-requise')).toHaveTextContent('Une précision est requise, sauf pour « Sans suite ».');

    await user.type(within(dialogue).getByRole('textbox', { name: /^Précision \(gardée avec le signalement\)/ }), 'Compte bloqué après relecture.');
    expect(confirmer).toBeEnabled();
    await user.click(confirmer);

    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    const [post] = api.appels().filter((a) => a.methode === 'POST');
    expect(post.chemin).toBe('/api/admin/conversation-reports/conversations/11/handle');
    expect(post.corps).toEqual({ outcome: 'account_blocked', note: 'Compte bloqué après relecture.' });
    expect(espion).toHaveBeenCalledWith({ queryKey: clesDesConversationsSignalees.tout });
    expect(espion).toHaveBeenCalledWith({ queryKey: CLE_ACCUEIL_CONSOLE });

    expect(await screen.findByTestId('conversations-annonce')).toHaveTextContent('« Appartement F3 Sacré-Cœur » : marqué traité · compte bloqué.');
    await waitFor(() => expect(ongletConversations()).toHaveTextContent('Conversations1'));
    await waitFor(() => expect(screen.queryByTestId('fil-11')).toBeNull());

    const user2 = userEvent.setup();
    await user2.click(screen.getByRole('button', { name: /Traités/ }));
    await waitFor(() => expect(screen.getByTestId('fil-11')).toHaveTextContent('Traité · compte bloqué'));
  });

  it('« Sans suite » se valide sans précision (AC4)', async () => {
    const user = userEvent.setup();
    servirLesFils();
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('conversations-dossier');
    await user.click(screen.getByRole('button', { name: 'Marquer traité…' }));
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('radio', { name: 'Sans suite' }));
    expect(within(dialogue).queryByTestId('conversations-precision-requise')).toBeNull();
    await user.click(within(dialogue).getByRole('button', { name: 'Marquer traité' }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')[0]?.corps).toEqual({ outcome: 'dismissed' }));
  });

  it('409 : « Ce fil vient d’être traité par un autre opérateur. », la liste est relue, jamais le message de l’API (AC6)', async () => {
    const user = userEvent.setup();
    servirLesFils();
    api.refuser('POST', /\/handle$/, 409, { code: 'conversation_report.already_handled', message: 'Already handled (raw API prose).' });
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('conversations-dossier');
    const lecturesAvant = listeDesFils().length;
    await user.click(screen.getByRole('button', { name: 'Marquer traité…' }));
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('radio', { name: 'Sans suite' }));
    await user.click(within(dialogue).getByRole('button', { name: 'Marquer traité' }));
    expect(await screen.findByTestId('conversations-annonce')).toHaveTextContent('Ce fil vient d’être traité par un autre opérateur.');
    await waitFor(() => expect(listeDesFils().length).toBeGreaterThan(lecturesAvant));
    expect(screen.queryByText(/raw API prose/)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('états : vide, erreur, page serveur', () => {
  it('aucun fil : l’encadré et « Aucun signalement de conversation. », sans pastille à zéro', async () => {
    servirLesFils([]);
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    const vide = await screen.findByTestId('conversations-vide');
    expect(vide).toHaveTextContent('Aucun signalement de conversation.');
    expect(vide).toHaveTextContent('Un fil signalé depuis Le Fil arrive ici, avec ses participants, son agence et son bien.');
    expect(screen.getAllByTestId('conversations-encadre').length).toBeGreaterThan(0);
    expect(ongletConversations()).toHaveTextContent(/^Conversations$/);
  });

  it('une panne de lecture n’est pas une file vide', async () => {
    api.refuser('GET', CHEMIN, 500, { message: 'boom' });
    rendre(<FileDesConversations />, { compte: COMPTE, gestes: SUPER, url: '' });
    await waitFor(() => expect(screen.queryByTestId('conversations-chargement')).toBeNull());
    expect(screen.queryByTestId('conversations-vide')).toBeNull();
    expect(await screen.findByRole('button', { name: /Réessayer/ })).toBeInTheDocument();
  });

  it('la page serveur garde avant toute lecture, et porte le titre « Conversations · Modération · Console Takussan »', async () => {
    const page = await import('@/app/(super-admin)/super-admin/moderation/conversations/page');
    garde.reponse = <p>Réservé</p>;
    expect(((await page.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await page.default()) as { type: unknown }).type).toBe(FileDesConversations);
    expect((await page.generateMetadata()).title).toBe('Conversations · Modération · Console Takussan');
  });
});
