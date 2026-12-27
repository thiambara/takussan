/**
 * TCK-3795 (P331.01, ADR-0154 § 1) — un brouillon par conversation : ce qui se prépare dans un fil (texte, note
 * d'équipe, pièce, échec d'envoi) n'apparaît pas dans un autre et se retrouve au retour ; un envoi ne vide que le sien.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withIntl } from '@/test/intl';
import { ChatView } from '../ChatView';
import { useBrouillonsParFil } from '../composeur/brouillonsParFil';

let compte = 1;
const envoyerTexte = vi.fn();
const envoyerPiece = vi.fn();

const participants = [
  { user_id: 1, left_at: null, user: { id: 1, full_name: 'Sokhna Sène' } },
  { user_id: 8, left_at: null, user: { id: 8, full_name: 'Awa Diop' } },
  { user_id: 9, left_at: null, user: { id: 9, full_name: 'Ousmane Ndiaye' } },
];

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: compte, roles: ['agent'] }, token: 't' }) }));
vi.mock('@/lib/queries/conversations', () => ({
  useConversation: (id: number) => ({ data: { data: { id, type: 'direct', participants } } }),
  useMessagesInfinite: () => ({
    data: { pages: [{ data: [] }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useNewMessagesPolling: vi.fn(),
  useMarkConversationRead: vi.fn(),
  useSendMessage: (fil: number) => ({ mutateAsync: (corps: unknown) => envoyerTexte(fil, corps), isPending: false }),
  useSendAttachment: (fil: number) => ({ mutateAsync: (corps: unknown) => envoyerPiece(fil, corps), isPending: false }),
  useConversationContext: () => ({
    data: {
      data: {
        team_note_reader_ids: [1, 8],
        can_write_team_note: true,
        participants: [
          { user_id: 1, relation: 'agent', reads_team_notes: true },
          { user_id: 8, relation: 'agent', reads_team_notes: true },
          { user_id: 9, relation: 'locataire', reads_team_notes: false },
        ],
      },
    },
  }),
  useConsignerGesteDuClient: () => ({ mutateAsync: vi.fn(() => Promise.resolve()) }),
  useToggleMute: () => ({ mutate: vi.fn() }),
}));
vi.mock('../VoiceNoteRecorder', () => ({ VoiceNoteRecorder: () => null }));
vi.mock('../ConversationInfoSheet', () => ({ ConversationInfoSheet: () => null }));
vi.mock('../poser/PoserDansLeFil', () => ({ usePoserDansLeFil: () => ({ entrees: null, feuilles: null }) }));

/** L'hôte : comme `MessagesPage`, il tient les brouillons, et `null` est la liste (aucun fil monté). */
function Hote({ fil }: { readonly fil: number | null }) {
  const brouillons = useBrouillonsParFil();
  return fil === null ? <p>liste</p> : <ChatView conversationId={fil} brouillons={brouillons} />;
}
const monter = (fil: number | null = 7) => {
  const { rerender } = render(withIntl(<Hote fil={fil} />));
  return (suivant: number | null) => rerender(withIntl(<Hote fil={suivant} />));
};

const champ = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const interrupteur = () => screen.getByRole('switch', { name: 'Équipe' });
const taper = (valeur: string) =>
  fireEvent.change(champ(), { target: { value: valeur, selectionStart: valeur.length, selectionEnd: valeur.length } });
const soumettre = () => act(async () => void fireEvent.submit(champ().closest('form')!));
const choisirUnPdf = (nom: string) =>
  act(async () => void fireEvent.change(screen.getByTestId('champ-pdf'), { target: { files: [new File(['x'], nom, { type: 'application/pdf' })] } }));

beforeEach(() => {
  compte = 1;
  envoyerTexte.mockReset().mockResolvedValue({ data: {} });
  envoyerPiece.mockReset().mockResolvedValue({ data: {} });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

describe('changer de fil n’emporte rien, y revenir retrouve tout', () => {
  it('une note d’équipe : rien dans l’autre fil ; au retour, elle est là et reste une note', async () => {
    const aller = monter();
    fireEvent.click(interrupteur());
    taper('Mauvais payeur, prudence');

    aller(8);
    expect(champ().value).toBe('');
    expect(interrupteur()).toHaveAttribute('aria-checked', 'false');

    aller(7);
    expect(champ().value).toBe('Mauvais payeur, prudence');
    // Les quatre signes de TCK-2968 : l'interrupteur, le champ, la ligne des lecteurs, le bouton.
    expect(interrupteur()).toHaveAttribute('aria-checked', 'true');
    expect(champ()).toHaveAttribute('data-destination', 'equipe');
    expect(screen.getByTestId('lu-par')).toHaveTextContent('Lu par l’équipe seulement');
    expect(screen.getByTestId('bouton-noter')).toBeInTheDocument();

    await soumettre();
    expect(envoyerTexte).toHaveBeenCalledExactlyOnceWith(7, { content: 'Mauvais payeur, prudence', visibility: 'team' });
  });

  it('une mention choisie part encore en identifiant au retour', async () => {
    const aller = monter();
    fireEvent.click(interrupteur());
    taper('@Aw');
    fireEvent.keyDown(champ(), { key: 'Enter' });
    expect(champ().value).toBe('@Awa Diop ');
    aller(8);
    aller(7);
    await soumettre();
    expect(envoyerTexte).toHaveBeenCalledWith(7, { content: '@Awa Diop', visibility: 'team', mentions: [8] });
  });

  it('un PDF choisi : absent de l’autre fil, prêt à partir au retour', async () => {
    const aller = monter();
    await choisirUnPdf('bail.pdf');
    aller(8);
    expect(screen.queryByText('bail.pdf')).toBeNull();
    aller(7);
    expect(screen.getByText('bail.pdf')).toBeInTheDocument();
  });

  it('par la liste aussi (téléphone), qui démonte le fil', () => {
    const aller = monter();
    taper('Bonjour M. Ndiaye');
    aller(null);
    aller(8);
    expect(champ().value).toBe('');
    aller(null);
    aller(7);
    expect(champ().value).toBe('Bonjour M. Ndiaye');
  });

  it('un autre compte ne retrouve pas les brouillons du précédent', () => {
    const aller = monter();
    taper('Bonjour M. Ndiaye');
    compte = 8;
    aller(7);
    expect(champ().value).toBe('');
  });
});

it('un message de plus de 4 000 caractères ne part pas, et le dit', async () => {
  monter();
  taper('a'.repeat(4001));
  await soumettre();
  expect(envoyerTexte).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent(/4\s?000/);
});

describe('un envoi en cours ne touche que son fil', () => {
  function envoiSuspendu(double: typeof envoyerTexte) {
    let finir!: () => void;
    let echouer!: () => void;
    double.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          finir = () => resolve({ data: {} });
          echouer = () => reject(new Error('réseau'));
        }),
    );
    return { finir: () => act(async () => finir()), echouer: () => act(async () => echouer()) };
  }

  it('envoi lancé en A, passage en B : la saisie de B reste, celle de A est vidée', async () => {
    const envoi = envoiSuspendu(envoyerTexte);
    const aller = monter();
    taper('Message de A');
    await soumettre();
    aller(8);
    taper('Message de B');
    await envoi.finir();
    expect(champ().value).toBe('Message de B');
    aller(7);
    expect(champ().value).toBe('');
  });

  it('de même pour une pièce', async () => {
    const envoi = envoiSuspendu(envoyerPiece);
    const aller = monter();
    await choisirUnPdf('bail.pdf');
    await soumettre();
    aller(8);
    await choisirUnPdf('plan.pdf');
    await envoi.finir();
    expect(screen.getByText('plan.pdf')).toBeInTheDocument();
    aller(7);
    expect(screen.queryByText('bail.pdf')).toBeNull();
  });

  it('refusé pendant qu’on lit B : A garde sa saisie et dit l’échec, B n’en dit rien', async () => {
    const envoi = envoiSuspendu(envoyerTexte);
    const aller = monter();
    taper('Message de A');
    await soumettre();
    aller(8);
    await envoi.echouer();
    expect(screen.queryByRole('alert')).toBeNull();
    aller(7);
    expect(champ().value).toBe('Message de A');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });

  it('au retour pendant l’envoi, le même message ne repart pas', async () => {
    const envoi = envoiSuspendu(envoyerTexte);
    const aller = monter();
    taper('Message de A');
    await soumettre();
    aller(8);
    aller(7);
    await soumettre();
    expect(envoyerTexte).toHaveBeenCalledTimes(1);
    await envoi.finir();
    expect(champ().value).toBe('');
  });
});
