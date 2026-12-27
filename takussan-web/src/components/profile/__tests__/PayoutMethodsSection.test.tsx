/**
 * TCK-594 (ADR-0039 §6) — le titulaire déclare où il veut être payé.
 *
 * Le numéro ne se relit jamais en clair : même quand l'API le rend au titulaire, la liste ne montre
 * que la forme masquée. L'état « vérifiée / en attente » se lit, et la première destination devient
 * celle par défaut.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { ApiError } from '@/lib/api';
import { PayoutMethodsSection } from '../PayoutMethodsSection';

const CREATE = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const AUTRE = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const LISTE = vi.hoisted(() => ({ current: { isLoading: false, data: { data: [] as unknown[] } } }));
vi.mock('@/lib/queries/payments', () => ({
  useMyPayoutMethods: () => LISTE.current,
  useCreateMyPayoutMethod: () => CREATE,
  useSetDefaultPayoutMethod: () => AUTRE,
  useDeleteMyPayoutMethod: () => AUTRE,
  // TCK-2864 — l'envoi du RIB (couvert par `PayoutMethodsSection.rib.tck-2864.test.tsx`).
  useSendPayoutBankStatement: () => AUTRE,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

// Le vrai `AuthProvider` de `rendre` lit les favoris du compte ; le reste passe par les hooks doublés ci-dessus.
doublerLApi().parDefaut({ data: [], meta: { total: 0 } });

describe('PayoutMethodsSection — où recevoir ses versements (TCK-594)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    LISTE.current = { isLoading: false, data: { data: [] } };
  });

  it('ne relit que le numéro masqué, et dit si la destination est vérifiée', () => {
    LISTE.current = {
      isLoading: false,
      data: {
        data: [
          { id: 1, kind: 'wave', masked_identifier: '•••• 4567', account_identifier: '+221771234567', is_default: true, verified: true },
          { id: 2, kind: 'bank_transfer', masked_identifier: '•••• 0189', account_identifier: 'SN0120100100123456789', is_default: false, verified: false },
        ],
      },
    };
    render(withIntl(<PayoutMethodsSection />));

    expect(screen.getByText('•••• 4567')).toBeInTheDocument();
    expect(screen.queryByText(/771234567/)).not.toBeInTheDocument();
    expect(screen.queryByText(/SN0120100100123456789/)).not.toBeInTheDocument();
    expect(screen.getByText(/^Vérifiée/)).toBeInTheDocument();
    expect(screen.getByText('En attente de vérification')).toBeInTheDocument();
  });

  it('enregistre la première destination, sans décider du défaut : l’API le lui donne', async () => {
    CREATE.mutateAsync.mockResolvedValue({ data: { id: 3 } });
    render(withIntl(<PayoutMethodsSection />));

    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: ' +221 77 123 45 67 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

    await waitFor(() => expect(CREATE.mutateAsync).toHaveBeenCalledTimes(1));
    expect(CREATE.mutateAsync.mock.calls[0][0]).toEqual({
      kind: 'wave',
      account_identifier: '+221 77 123 45 67',
      account_holder_name: null,
    });
  });

  it('dit pourquoi le serveur refuse', async () => {
    CREATE.mutateAsync.mockRejectedValue(new ApiError(422, { message: 'Le numéro est invalide.' }));
    render(withIntl(<PayoutMethodsSection />));

    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Le numéro est invalide.');
  });

  // TCK-2635 — avec une destination, le formulaire se déplie sous « Ajouter un moyen de versement »,
  // et envoie la même requête qu'avant (AC4). P269.02 (TCK-3267) — jamais d'`is_default` : l'API le décide.
  it('déplie le formulaire d’ajout quand une destination existe déjà', async () => {
    LISTE.current = {
      isLoading: false,
      data: { data: [{ id: 1, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true }] },
    };
    CREATE.mutateAsync.mockResolvedValue({ data: { id: 3 } });
    render(withIntl(<PayoutMethodsSection />));

    expect(screen.queryByLabelText('Numéro de téléphone')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un moyen de versement' }));
    fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value: '+221 76 000 00 00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

    await waitFor(() => expect(CREATE.mutateAsync).toHaveBeenCalledTimes(1));
    expect(CREATE.mutateAsync.mock.calls[0][0]).toEqual({
      kind: 'wave',
      account_identifier: '+221 76 000 00 00',
      account_holder_name: null,
    });
    await waitFor(() => expect(screen.queryByLabelText('Numéro de téléphone')).toBeNull());
  });

  // P269.02 (TCK-3267) — une liste non lue n'est pas une liste vide.
  it('liste en échec : l’erreur et « Réessayer », ni « Aucune destination », ni ajout possible', () => {
    const refetch = vi.fn();
    LISTE.current = { isLoading: false, isError: true, error: new ApiError(500, {}), data: undefined, refetch } as unknown as typeof LISTE.current;
    render(withIntl(<PayoutMethodsSection />));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Aucune destination enregistrée.')).toBeNull();
    expect(screen.queryByLabelText('Numéro de téléphone')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajouter un moyen de versement' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('liste en cours de lecture : aucun ajout possible non plus', () => {
    LISTE.current = { isLoading: true, data: undefined } as unknown as typeof LISTE.current;
    render(withIntl(<PayoutMethodsSection />));

    expect(screen.queryByRole('button', { name: 'Ajouter un moyen de versement' })).toBeNull();
    expect(screen.queryByLabelText('Numéro de téléphone')).toBeNull();
  });

  // TCK-3679 (P317.08) — l'ajout exige un second facteur : le formulaire le dit avant d'être rempli.
  const ANNONCE = "Pour protéger vos versements, nous vous demanderons d'activer la double authentification.";
  const monterPour = (compte: Record<string, unknown>) =>
    rendre(<PayoutMethodsSection />, { compte: { utilisateur: { id: 7, roles: ['owner'], ...compte } } });

  it('compte sans second facteur : l’annonce se lit avant le premier champ', () => {
    monterPour({ two_factor_enabled: false });

    const annonce = screen.getByText(ANNONCE);
    expect(
      annonce.compareDocumentPosition(screen.getByLabelText('Moyen')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    ['second facteur actif', { two_factor_enabled: true }],
    ['information absente', {}],
  ])('%s : le formulaire est là, sans l’annonce', (_cas, compte) => {
    monterPour(compte);

    expect(screen.getByLabelText('Numéro de téléphone')).toBeInTheDocument();
    expect(screen.queryByText(ANNONCE)).toBeNull();
  });

  it('formulaire replié : l’annonce attend son ouverture', () => {
    LISTE.current = {
      isLoading: false,
      data: { data: [{ id: 1, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true }] },
    };
    monterPour({ two_factor_enabled: false });

    expect(screen.queryByText(ANNONCE)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un moyen de versement' }));
    expect(screen.getByText(ANNONCE)).toBeInTheDocument();
  });
});
