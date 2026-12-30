/** TCK-4071 (P371.01) — les consignes d'accès s'écrivent par le donneur d'ordre ; le prestataire les lit dans son kit. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { MaintenanceRequest } from '@/types/maintenance';
import { ConsignesDAcces } from '../ConsignesDAcces';

const api = doublerLApi();
const CHEMIN = '/api/maintenance-requests/8';
const demande = (extra: object) => ({ id: 8, access_instructions: null, abilities: { can_assign: true }, ...extra }) as unknown as MaintenanceRequest;

describe('<ConsignesDAcces>', () => {
  it('le donneur d’ordre ajoute des consignes', async () => {
    api.sur('PATCH', CHEMIN, { data: {} });
    rendre(<ConsignesDAcces request={demande({})} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await userEvent.type(screen.getByRole('textbox'), ' Clés chez le gardien ');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(1));
    expect(api.appels(CHEMIN)[0]).toMatchObject({ corps: { access_instructions: 'Clés chez le gardien' } });
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  });

  it('vider le champ retire les consignes, et un refus se lit sans perdre la saisie', async () => {
    api.refuser('PATCH', CHEMIN, 403, { message: 'Forbidden' });
    rendre(<ConsignesDAcces request={demande({ access_instructions: 'Code 1234' })} />);

    await userEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(api.appels(CHEMIN)[0]).toMatchObject({ corps: { access_instructions: null } });
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('rien pour qui n’assigne pas', () => {
    rendre(<ConsignesDAcces request={demande({ access_instructions: 'Code 1234', abilities: { can_assign: false } })} />);
    expect(screen.queryByText('Code 1234')).toBeNull();
  });
});
