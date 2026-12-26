import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { AgencyRoleEditor } from '../AgencyRoleEditor';
import { useChangeRoleCapabilities, useUpdateAgencyRole } from '@/lib/queries/agency-roles';
import { useCapabilityCatalogue } from '@/lib/queries/capabilities';
import type { AgencyRole, CapabilityCatalogue } from '@/types/agency-role';

vi.mock('@/lib/queries/agency-roles', () => ({
  useUpdateAgencyRole: vi.fn(),
  useChangeRoleCapabilities: vi.fn(),
}));
vi.mock('@/lib/queries/capabilities', () => ({
  useCapabilityCatalogue: vi.fn(),
}));

const CATALOGUE: CapabilityCatalogue = {
  domains: [
    { domain: 'properties', capabilities: ['properties.create', 'properties.publish'] },
    { domain: 'team', capabilities: ['team.invite'] },
  ],
  total: 3,
  platform_reserved: [],
};

const CUSTOM_ROLE: AgencyRole = {
  id: 7,
  agency_id: 1,
  name: 'Agent senior',
  base_profile_type: 'agent',
  description: 'Les agents confirmés',
  is_system: false,
  is_clonable: true,
  capabilities: ['properties.create'],
  profiles_count: 2,
};

let updateMutate: ReturnType<typeof vi.fn>;
let changeMutate: ReturnType<typeof vi.fn>;

function mockMutations() {
  updateMutate = vi.fn().mockResolvedValue({ data: CUSTOM_ROLE });
  changeMutate = vi.fn().mockResolvedValue({ data: CUSTOM_ROLE });
  vi.mocked(useUpdateAgencyRole).mockReturnValue({
    mutateAsync: updateMutate,
    isPending: false,
    error: null,
  } as unknown as ReturnType<typeof useUpdateAgencyRole>);
  vi.mocked(useChangeRoleCapabilities).mockReturnValue({
    mutateAsync: changeMutate,
    isPending: false,
    error: null,
  } as unknown as ReturnType<typeof useChangeRoleCapabilities>);
  vi.mocked(useCapabilityCatalogue).mockReturnValue({
    data: { data: CATALOGUE },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useCapabilityCatalogue>);
}

/** La case d'une capacité par son code — TCK-2676 : le code n'est plus qu'au survol de la ligne. */
function box(capability: string): HTMLInputElement {
  const label = document.querySelector<HTMLElement>(`label[data-capability="${capability}"]`)!;
  return within(label).getByRole('checkbox') as HTMLInputElement;
}

describe('<AgencyRoleEditor>', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMutations();
  });

  it("n'appelle QUE PATCH quand seule l'identité change", async () => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    await user.clear(screen.getByLabelText('Nom du rôle'));
    await user.type(screen.getByLabelText('Nom du rôle'), 'Agent confirmé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(updateMutate).toHaveBeenCalledWith({
        name: 'Agent confirmé',
        description: 'Les agents confirmés',
      }),
    );
    // L'écriture purge le cache du rôle et réécrit le pivot pour tous les
    // profils attachés : le déclencher sur une faute de frappe ferait payer
    // à des tiers un geste qui ne les concerne pas.
    expect(changeMutate).not.toHaveBeenCalled();
  });

  it("n'appelle QUE PUT capabilities quand seules les capacités changent", async () => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    await user.click(box('properties.publish'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(changeMutate).toHaveBeenCalledWith({ add_capabilities: ['properties.publish'], remove_capabilities: [] }),
    );
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it('appelle les deux quand les deux ont changé', async () => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    await user.clear(screen.getByLabelText('Nom du rôle'));
    await user.type(screen.getByLabelText('Nom du rôle'), 'Agent confirmé');
    await user.click(box('team.invite'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
    expect(changeMutate).toHaveBeenCalledTimes(1);
  });

  it("n'active « Enregistrer » que sur une modification réelle", async () => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    const save = screen.getByRole('button', { name: 'Enregistrer' });
    expect(save).toBeDisabled();

    await user.click(box('team.invite'));
    expect(save).toBeEnabled();

    // Revenir à l'état d'origine par un second clic : l'ensemble est le
    // même, donc rien à enregistrer — c'est bien un ensemble qu'on compare,
    // pas une suite de gestes.
    await user.click(box('team.invite'));
    expect(save).toBeDisabled();
  });

  // TCK-3707 (P311.03) — ces deux types ne se créent plus, mais un rôle existant se modifie toujours.
  it.each(['owner', 'service_provider'] as const)('un rôle existant de type %s reste modifiable', async (base_profile_type) => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={{ ...CUSTOM_ROLE, base_profile_type }} canEdit />));

    await user.click(box('properties.publish'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(changeMutate).toHaveBeenCalledTimes(1));
  });

  it("n'invite pas à cloner un rôle système que l'éditeur ne clone pas", () => {
    render(withIntl(<AgencyRoleEditor agencyId={1} role={{ ...CUSTOM_ROLE, base_profile_type: 'owner', is_system: true }} canEdit />));

    expect(screen.getByTestId('agency-role-system-notice')).not.toHaveTextContent(/clone/i);
  });

  it('affiche un rôle système en lecture seule, sans bouton d’enregistrement', () => {
    render(
      withIntl(
        <AgencyRoleEditor
          agencyId={1}
          role={{ ...CUSTOM_ROLE, name: 'Agent', is_system: true }}
          canEdit
        />,
      ),
    );

    expect(screen.getByTestId('agency-role-system-notice')).toBeInTheDocument();
    expect(screen.getByLabelText('Nom du rôle')).toBeDisabled();
    expect(box('properties.create')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    // P164.04 (TCK-1808) — le nom affiché du rôle système, pas son défaut français rangé.
    expect(screen.getByLabelText('Nom du rôle')).toHaveValue('Agent immobilier');
    // TCK-2676 — un champ désactivé n'invite pas à écrire.
    expect(screen.getByLabelText('Description')).not.toHaveAttribute('placeholder');
  });

  it('reste en lecture seule sans roles.edit_custom, même sur un rôle personnalisé', () => {
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit={false} />));

    expect(screen.queryByTestId('agency-role-system-notice')).toBeNull();
    expect(screen.getByLabelText('Nom du rôle')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });

  // TCK-3507 (P291.05)
  it('le rôle que porte le lecteur se lit sans se changer, et l’écran dit pourquoi', () => {
    render(withIntl(<AgencyRoleEditor agencyId={1} role={{ ...CUSTOM_ROLE, own_role_locked: true }} canEdit />));

    expect(screen.getByTestId('agency-role-lecture-seule')).toHaveTextContent("C'est votre propre rôle");
    expect(screen.getByLabelText('Nom du rôle')).toBeDisabled();
    expect(box('properties.create')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });

  it('annule les modifications et revient à l’état serveur', async () => {
    const user = userEvent.setup();
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    await user.click(box('properties.publish'));
    expect(box('properties.publish')).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Annuler les modifications' }));

    expect(box('properties.publish')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  it('repart du bon rôle quand la sélection change sans démontage', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />),
    );

    await user.click(box('team.invite'));
    expect(box('team.invite')).toBeChecked();

    const other: AgencyRole = {
      ...CUSTOM_ROLE,
      id: 9,
      name: 'Agent junior',
      description: null,
      capabilities: ['properties.publish'],
    };
    rerender(withIntl(<AgencyRoleEditor agencyId={1} role={other} canEdit />));

    // Sans resynchronisation, l'écran porterait le brouillon du rôle
    // PRÉCÉDENT sous le nom du nouveau — et « Enregistrer » l'y écrirait.
    expect(screen.getByLabelText('Nom du rôle')).toHaveValue('Agent junior');
    expect(box('team.invite')).not.toBeChecked();
    expect(box('properties.publish')).toBeChecked();
  });

  describe('TCK-3569 (P303.02) — le même rôle relu, changé par un autre admin', () => {
    const AVEC = { ...CUSTOM_ROLE, capabilities: ['properties.create', 'team.invite'] } as AgencyRole;
    const RELU: AgencyRole = { ...CUSTOM_ROLE, description: 'Relue', capabilities: ['properties.create'] };
    const editeur = (role: AgencyRole) => withIntl(<AgencyRoleEditor agencyId={1} role={role} canEdit />);
    const nom = () => screen.getByLabelText('Nom du rôle');
    const enregistrer = () => screen.getByRole('button', { name: 'Enregistrer' });

    it('sans saisie : les champs suivent, rien à enregistrer', () => {
      const { rerender } = render(editeur(AVEC));
      rerender(editeur({ ...RELU, name: 'Agent relu' }));
      expect(box('team.invite')).not.toBeChecked();
      expect(nom()).toHaveValue('Agent relu');
      expect(screen.getByLabelText('Description')).toHaveValue('Relue');
      expect(enregistrer()).toBeDisabled();
    });

    it.each(['avant', 'après'])('nom changé %s la relecture : aucune capacité ne part, ni l’ancienne description', async (quand) => {
      const user = userEvent.setup();
      const { rerender } = render(editeur(AVEC));
      const renommer = async () => {
        await user.clear(nom());
        await user.type(nom(), 'Agent confirmé');
      };
      if (quand === 'avant') await renommer();
      rerender(editeur(RELU));
      if (quand === 'après') await renommer();
      expect(nom()).toHaveValue('Agent confirmé');
      await user.click(enregistrer());
      await waitFor(() => expect(updateMutate).toHaveBeenCalledWith({ name: 'Agent confirmé', description: 'Relue' }));
      expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
      expect(changeMutate).not.toHaveBeenCalled();
    });

    it('P330.07 — une capacité retirée ailleurs quitte l’écran et ne repart pas avec l’ajout d’une autre', async () => {
      const user = userEvent.setup();
      const { rerender } = render(editeur(AVEC));
      await user.click(box('properties.publish'));
      rerender(editeur({ ...AVEC, capabilities: ['properties.create'] } as AgencyRole));
      expect(box('team.invite')).not.toBeChecked();
      expect(box('properties.publish')).toBeChecked();
      expect(screen.queryByText(/La valeur enregistrée a changé/)).toBeNull();
      await user.click(enregistrer());
      await waitFor(() => expect(changeMutate).toHaveBeenCalledWith({ add_capabilities: ['properties.publish'], remove_capabilities: [] }));
    });

    it('P330.07 — elle revient quand la personne la coche elle-même, et une capacité ajoutée ailleurs reste', async () => {
      const user = userEvent.setup();
      const { rerender } = render(editeur(AVEC));
      await user.click(box('properties.create'));
      rerender(editeur({ ...AVEC, capabilities: ['properties.create', 'properties.publish'] } as AgencyRole));
      expect(box('properties.create')).not.toBeChecked();
      expect(box('properties.publish')).toBeChecked();
      await user.click(box('team.invite'));
      await user.click(enregistrer());
      await waitFor(() => expect(changeMutate).toHaveBeenCalledWith({ add_capabilities: ['team.invite'], remove_capabilities: ['properties.create'] }));
    });

    it('P330.07 — un geste enregistré ne se garde pas : retirée ensuite par un autre, la capacité ne revient pas', async () => {
      const user = userEvent.setup();
      const { rerender } = render(editeur(CUSTOM_ROLE));
      await user.click(box('properties.publish'));
      rerender(editeur({ ...CUSTOM_ROLE, capabilities: ['properties.create', 'properties.publish'] } as AgencyRole));
      expect(enregistrer()).toBeDisabled();
      rerender(editeur(CUSTOM_ROLE));
      expect(box('properties.publish')).not.toBeChecked();
      expect(enregistrer()).toBeDisabled();
    });

    it('des capacités touchées gardent la saisie', async () => {
      const user = userEvent.setup();
      const { rerender } = render(editeur(CUSTOM_ROLE));
      await user.click(box('properties.publish'));
      rerender(editeur({ ...CUSTOM_ROLE, name: 'Agent relu' }));
      expect(box('properties.publish')).toBeChecked();
      expect(nom()).toHaveValue('Agent relu');
      await user.click(enregistrer());
      await waitFor(() => expect(changeMutate).toHaveBeenCalledWith({ add_capabilities: ['properties.publish'], remove_capabilities: [] }));
      expect(updateMutate).not.toHaveBeenCalled();
    });
  });

  /** P291.08 (TCK-3445) — la matrice juge ses cases pour le type de profil DU RÔLE. */
  it('désactive ce qui est sans effet pour le type de profil du rôle', () => {
    vi.mocked(useCapabilityCatalogue).mockReturnValue({
      data: {
        data: {
          ...CATALOGUE,
          effects: [{ capability: 'team.invite', requires: [], effective_for: ['agency_admin'] }],
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useCapabilityCatalogue>);
    render(withIntl(<AgencyRoleEditor agencyId={1} role={CUSTOM_ROLE} canEdit />));

    expect(box('team.invite')).toBeDisabled();
    expect(box('properties.publish')).toBeEnabled();
  });
});
