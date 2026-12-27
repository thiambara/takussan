import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { ServiceProviderProfileSummary } from '@/lib/queries/service-providers';
import type { MaintenanceRequest } from '@/types/maintenance';
import { MaintenanceAssignmentBlock } from '../MaintenanceAssignmentBlock';

let carnet: ServiceProviderProfileSummary[] = [];
let personnel: { id: number; first_name: string | null; last_name: string | null }[] = [];

vi.mock('@/components/service-providers/InviteServiceProviderSheet', () => ({
  InviteServiceProviderSheet: () => null,
}));
vi.mock('@/components/ui/date-time-picker', () => ({
  DateTimePicker: ({ id, value, onValueChange }: { id: string; value: string; onValueChange: (v: string) => void }) => (
    <input id={id} value={value} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));

const api = doublerLApi();
const DEMANDE = '/api/maintenance-requests/1';

beforeEach(() => {
  carnet = [];
  personnel = [];
  api.sur('GET', '/api/agencies/7/service-providers', () => ({ data: carnet, meta: { total: carnet.length } }));
  api.sur('GET', '/api/agencies/7/members', () => ({ data: personnel, meta: { total: personnel.length } }));
  api.sur('PATCH', DEMANDE, { data: {} });
});

function prestataire(overrides: Partial<ServiceProviderProfileSummary> = {}): ServiceProviderProfileSummary {
  return {
    id: 3, user_id: 103, status: 'active', specialties: ['plumbing'], service_areas: ['Dakar'],
    metadata: null, created_at: null,
    user: { id: 103, first_name: 'Fatou', last_name: 'Sarr', email: 'f@example.test' },
    ...overrides,
  };
}

function demande(scheduledAt: string | null): MaintenanceRequest {
  return {
    id: 1, assigned_to: 103, category: 'plumbing', scheduled_at: scheduledAt,
    property: null, assignee: { id: 103, name: 'Fatou Sarr', email: 'f@example.test' },
  } as unknown as MaintenanceRequest;
}

async function monter(p: ServiceProviderProfileSummary | null, scheduledAt: string | null = null) {
  carnet = p ? [p] : [];
  const rendu = rendre(<MaintenanceAssignmentBlock request={demande(scheduledAt)} />, { compte: { utilisateur: { id: 9, roles: ['agency_admin'], agency_id: 7 } } });
  await api.auRepos();
  return rendu;
}

describe('<MaintenanceAssignmentBlock> — TCK-1325 (P117.06), badge « Assuré »', () => {
  it('le prestataire retenu et assuré porte le badge', async () => {
    await monter(prestataire({ insured: true }));
    expect(screen.getByTestId('assignee-insured')).toHaveTextContent('Assuré');
  });

  it('un prestataire sans pièce vivante ne le porte pas', async () => {
    await monter(prestataire({ insured: false }));
    expect(screen.queryByTestId('assignee-insured')).not.toBeInTheDocument();
  });
});

describe('<MaintenanceAssignmentBlock> — P220.06 (TCK-2136), le nom saisi à l’invitation', () => {
  it('un prestataire au compte sans nom est proposé sous le nom de son invitation', async () => {
    await monter(prestataire({
      metadata: { first_name: 'Ibrahima', last_name: 'Fall' },
      user: { id: 103, first_name: '', last_name: '', email: 'f@example.test' },
    }));
    // La demande est assignée à ce prestataire : le déclencheur du sélecteur porte son libellé.
    expect(screen.getByText('Ibrahima Fall')).toBeInTheDocument();
  });
});

describe('<MaintenanceAssignmentBlock> — TCK-1327 (P117.07), la plage horaire', () => {
  const lundiMatin = { availability: [{ day: 'monday', from: '08:00', to: '12:00' }] } as never;
  const avertissement = /ne déclare pas travailler ce jour-là/;

  // 2026-10-19 est un lundi ; les heures sont locales (`toLocalValue`), d'où un ISO sans fuseau.
  it('lundi 18 h chez un prestataire disponible le lundi de 08:00 à 12:00 → avertissement', async () => {
    await monter(prestataire({ metadata: lundiMatin }), '2026-10-19T18:00:00');
    expect(screen.getByText(avertissement)).toBeInTheDocument();
  });

  it('lundi 10 h, dans la plage → aucun avertissement', async () => {
    await monter(prestataire({ metadata: lundiMatin }), '2026-10-19T10:00:00');
    expect(screen.queryByText(avertissement)).not.toBeInTheDocument();
  });

  it('un créneau sans heures garde la comparaison du seul jour', async () => {
    await monter(prestataire({ metadata: { availability: [{ day: 'monday' }] } as never }), '2026-10-19T18:00:00');
    expect(screen.queryByText(avertissement)).not.toBeInTheDocument();
  });
});

describe('<MaintenanceAssignmentBlock> — le jour, contrôle', () => {
  it('mardi chez un prestataire du seul lundi → avertissement (le motif cherché est bien le texte rendu)', async () => {
    await monter(prestataire({ metadata: { availability: [{ day: 'monday', from: '08:00', to: '12:00' }] } as never }), '2026-10-20T10:00:00');
    expect(screen.getByText(/ne déclare pas travailler ce jour-là/)).toBeInTheDocument();
  });
});

describe('<MaintenanceAssignmentBlock> — P120.03, le personnel de l\'agence', () => {
  it('propose le personnel joignable à la suite du carnet, sans doubler un prestataire', async () => {
    personnel = [
      { id: 201, first_name: 'Awa', last_name: 'Diop' },
      { id: 103, first_name: 'Fatou', last_name: 'Sarr' },
    ];
    await monter(prestataire());
    await userEvent.click(screen.getByRole('combobox'));

    expect(await screen.findByRole('option', { name: 'Awa Diop' })).toBeInTheDocument();
    expect(screen.getAllByRole('option', { name: 'Fatou Sarr' })).toHaveLength(1);
  });
});

describe('<MaintenanceAssignmentBlock> — P343.01 (TCK-3961), seul ce qui change part', () => {
  const enregistrer = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Enregistré');
    await api.auRepos();
    return api.appels(DEMANDE).map((a) => a.corps);
  };
  const creneau = () => screen.getByLabelText(/créneau/i);

  it('assigné absent du carnet (en pause, bloqué), créneau changé → le créneau seul', async () => {
    await monter(null, '2026-10-19T10:00:00');
    expect(screen.getByText('Fatou Sarr')).toBeInTheDocument();
    fireEvent.change(creneau(), { target: { value: '2026-10-20T11:30' } });

    expect(await enregistrer()).toEqual([{ scheduled_at: new Date('2026-10-20T11:30').toISOString() }]);
  });

  it('assigné changé → l’assigné seul, sans le créneau de la fiche', async () => {
    personnel = [{ id: 201, first_name: 'Awa', last_name: 'Diop' }];
    await monter(null, '2026-10-19T10:00:00');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'Awa Diop' }));

    expect(await enregistrer()).toEqual([{ assigned_to: 201 }]);
  });

  it('créneau vidé → `null`', async () => {
    await monter(null, '2026-10-19T10:00:00');
    fireEvent.change(creneau(), { target: { value: '' } });
    expect(await enregistrer()).toEqual([{ scheduled_at: null }]);
  });

  it('rien de touché → aucun envoi', async () => {
    await monter(null, '2026-10-19T10:00:00');
    expect(await enregistrer()).toEqual([]);
  });

  it('un champ non touché suit la fiche relue', async () => {
    const { rerender } = await monter(null, '2026-10-19T10:00:00');
    rerender(<MaintenanceAssignmentBlock request={demande('2026-10-21T09:00:00')} />);
    expect(creneau()).toHaveValue('2026-10-21T09:00');
  });
});
