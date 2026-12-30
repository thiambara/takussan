import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { AgencyRole } from '@/types/agency-role';

import { AgencyRolesConsole } from '../AgencyRolesConsole';

/** P331.06 (TCK-3803, ADR-0154) — choisir un autre rôle, quand celui qui est ouvert est modifié. */
describe('<AgencyRolesConsole> — un rôle modifié, puis un autre choisi', () => {
  const api = doublerLApi();
  const role = (id: number, name: string): AgencyRole => ({
    id,
    agency_id: 1,
    name,
    base_profile_type: 'agent',
    description: null,
    is_system: false,
    is_clonable: true,
    capabilities: ['properties.view'],
    profiles_count: 0,
  });

  async function ouvrir() {
    api.sur('GET', '/api/capabilities', { data: { domains: [{ domain: 'properties', capabilities: ['properties.view'] }], total: 1, platform_reserved: [] } });
    api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: ['roles.edit_custom'] } });
    api.sur('GET', '/api/agencies/1/roles', { data: [role(1, 'Comptable'), role(2, 'Négociateur')] });
    rendre(<AgencyRolesConsole agencyId={1} />);
    await waitFor(() => expect(nom()).toBeEnabled());
    await screen.findByRole('checkbox');
    return userEvent.setup();
  }
  const nom = () => screen.getByLabelText<HTMLInputElement>('Nom du rôle');
  const choisir = (r: string) => screen.getByRole('button', { name: new RegExp(`^Sélectionner le rôle ${r}`) });
  const fermetureRetenue = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  it('nom changé : le dialogue s’ouvre, et « Rester » garde le rôle et la saisie', async () => {
    const user = await ouvrir();
    await user.type(nom(), ' principal');
    await user.click(choisir('Négociateur'));

    expect(await screen.findByRole('dialog', { name: 'Quitter sans enregistrer ?' })).toHaveTextContent(/Votre modification n’est pas enregistrée/);
    await user.click(screen.getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nom()).toHaveValue('Comptable principal');
    expect(choisir('Comptable')).toHaveAttribute('aria-current', 'true');
    expect(fermetureRetenue()).toBe(true);
  });

  it('une seule capacité décochée : le dialogue s’ouvre, et « Abandonner » ouvre l’autre rôle', async () => {
    const user = await ouvrir();
    await user.click(screen.getByRole('checkbox'));
    await user.click(choisir('Négociateur'));

    await user.click(await screen.findByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(nom()).toHaveValue('Négociateur'));
    expect(fermetureRetenue()).toBe(false);

    await user.click(choisir('Comptable'));
    expect(nom()).toHaveValue('Comptable');
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('rien de modifié : l’autre rôle s’ouvre directement, et la page se ferme sans rien demander', async () => {
    const user = await ouvrir();
    expect(fermetureRetenue()).toBe(false);
    await user.click(choisir('Négociateur'));
    expect(nom()).toHaveValue('Négociateur');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('modifié, le rôle déjà ouvert se choisit sans rien demander', async () => {
    const user = await ouvrir();
    await user.type(nom(), ' principal');
    await user.click(choisir('Comptable'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(nom()).toHaveValue('Comptable principal');
  });
});
