/**
 * TCK-4078 (angle 378) — ce qu'on tape pendant qu'un envoi est en route n'est ni envoyé ni effacé.
 *
 * Deux réponses, selon ce qui suit l'envoi : le champ reste ouvert, et il garde ce qui a été tapé depuis ; ou il se
 * ferme avec la réponse, et il ne se modifie plus pendant l'envoi. Les formulaires qui passent par une action serveur
 * ont leur cas dans leur propre fichier.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomerTasksPanel } from '@/components/crm/CustomerTasksPanel';
import { InventoryDetail } from '@/components/inventory/InventoryDetail';
import { MaintenanceCompleteForm } from '@/components/maintenance/MaintenanceCompleteForm';
import { MaintenanceForm } from '@/components/maintenance/MaintenanceForm';
import { MaintenanceResolutionResponse } from '@/components/maintenance/MaintenanceResolutionResponse';
import { QuoteSubmitForm } from '@/components/maintenance/QuoteSubmitForm';
import { PropertyCalendarPanel } from '@/components/property-dashboard/PropertyCalendarPanel';
import { FicheDeTache } from '@/components/taches/FicheDeTache';
import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { MaintenanceRequest } from '@/types/maintenance';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
// Le calendrier ne se pilote pas au clavier dans jsdom : un champ simple tient sa place.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ id, value, onValueChange, placeholder }: { id?: string; value?: string; onValueChange: (v: string) => void; placeholder?: string }) => (
    <input id={id} aria-label={placeholder} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));

const api = doublerLApi();
const rien = () => {};
let repondre: () => void;

/** L'écriture reste en route jusqu'à `repondre()`. */
function retenir(chemin: string | RegExp, corps: object = { data: { id: 1 } }) {
  const attente = new Promise<void>((r) => {
    repondre = r;
  });
  api.sur('POST', chemin, async () => {
    await attente;
    return corps;
  });
}
const champ = (nom: string | RegExp) => screen.getByLabelText(nom) as HTMLInputElement;
const taper = (nom: string | RegExp, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } });
const presser = (nom: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name: nom })));
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET');
const finir = async () => {
  await act(async () => repondre());
  await act(async () => api.auRepos());
};

beforeEach(() => {
  api.parDefaut({ data: [], meta: { total: 0 } });
});

interface Suite {
  readonly nom: string;
  readonly ui: ReactNode;
  readonly chemin: RegExp;
  /** Champ → [ce qui part, ce qui est tapé pendant l'envoi]. */
  readonly champs: Readonly<Record<string, readonly [string, string]>>;
  readonly envoyer: string;
}

const RESTENT: readonly Suite[] = [
  {
    nom: 'ajouter une tâche à un client (P378.04)',
    ui: <CustomerTasksPanel customerId={7} />,
    chemin: /\/api\/tasks$/,
    champs: { 'Titre de la tâche': ['Rappeler', 'Envoyer le devis'] },
    envoyer: 'Ajouter une tâche',
  },
  {
    nom: 'bloquer des nuits (P378.04)',
    ui: <PropertyCalendarPanel propertyId={7} />,
    chemin: /unavailabilities$/,
    champs: {
      'Première nuit': ['2027-01-01', '2027-02-01'],
      'Jour de reprise': ['2027-01-04', '2027-02-04'],
      'Motif (facultatif, visible de vous seul)': ['Travaux', 'Famille'],
    },
    envoyer: 'Bloquer',
  },
  {
    nom: 'importer un calendrier (P378.04)',
    ui: <PropertyCalendarPanel propertyId={7} />,
    chemin: /calendar-feeds$/,
    champs: { 'Lien iCal (https)': ['https://a.test/1.ics', 'https://b.test/2.ics'], 'Nom (facultatif)': ['Un', 'Deux'] },
    envoyer: 'Importer',
  },
];

describe('le champ reste ouvert : il garde ce qui a été tapé pendant l’envoi', () => {
  it.each(RESTENT)('$nom', async ({ ui, chemin, champs, envoyer }) => {
    retenir(chemin);
    rendre(ui);
    await act(async () => api.auRepos());
    for (const [nom, [parti]] of Object.entries(champs)) taper(nom, parti);
    await presser(envoyer);
    await waitFor(() => expect(ecritures().map((e) => e.chemin)).toEqual([expect.stringMatching(chemin)]));
    for (const [nom, [, suivant]] of Object.entries(champs)) taper(nom, suivant);
    await finir();
    for (const [nom, [, suivant]] of Object.entries(champs)) expect(champ(nom)).toHaveValue(suivant);
  });

  it.each(RESTENT)('$nom — sans rien retaper, il se vide', async ({ ui, chemin, champs, envoyer }) => {
    retenir(chemin);
    rendre(ui);
    await act(async () => api.auRepos());
    for (const [nom, [parti]] of Object.entries(champs)) taper(nom, parti);
    await presser(envoyer);
    await finir();
    for (const nom of Object.keys(champs)) expect(champ(nom)).toHaveValue('');
  });
});

const demande = (surcharges: object) => ({ id: 7, ...surcharges }) as unknown as MaintenanceRequest;

interface Ferme {
  readonly nom: string;
  readonly ui: ReactNode;
  readonly chemin: RegExp;
  readonly methode?: 'PATCH';
  readonly preparer?: () => Promise<void>;
  readonly saisir: Readonly<Record<string, string>>;
  readonly envoyer: string;
  /** Les photos ou pièces, qui partent avec. */
  readonly fichiers?: string;
}

const FERMENT: readonly Ferme[] = [
  {
    nom: 'demander une intervention',
    ui: <MaintenanceForm propertyId={4} />,
    chemin: /maintenance-requests$/,
    saisir: { 'Titre*': 'Fuite', 'Description*': 'Sous l’évier de la cuisine' },
    envoyer: 'Signaler le problème',
    fichiers: "Photos (optionnel)",
  },
  {
    nom: 'terminer une intervention',
    ui: <MaintenanceCompleteForm id={7} onClose={rien} />,
    chemin: /complete$/,
    saisir: { "Rapport d'intervention": 'Joint changé' },
    envoyer: 'Marquer terminé',
    fichiers: 'Photos après intervention',
  },
  {
    nom: 'dire que le problème persiste',
    ui: <MaintenanceResolutionResponse request={demande({ status: 'resolved', abilities: { can_contest_resolution: true } })} />,
    chemin: /contest-resolution$/,
    preparer: () => presser('Le problème persiste'),
    saisir: { "Qu'est-ce qui ne va pas ?": 'Fuite encore' },
    envoyer: 'Envoyer',
    fichiers: 'Photos (facultatif)',
  },
  {
    nom: 'envoyer un devis',
    ui: <QuoteSubmitForm request={demande({ status: 'quote_requested' })} />,
    chemin: /quote\/submit$/,
    saisir: { Désignation: 'Joint', 'Prix unitaire': '7500', "Valable jusqu'au": '2027-06-01' },
    envoyer: 'Envoyer le devis',
    fichiers: 'Pièces jointes (PDF ou images)',
  },
  {
    nom: 'contester un état des lieux',
    ui: <InventoryDetail id={9} />,
    chemin: /dispute$/,
    preparer: () => presser('Contester'),
    saisir: { 'Motif du litige': 'La porte était déjà rayée' },
    envoyer: 'Envoyer le litige',
  },
];

describe('le champ se ferme avec la réponse : il ne se modifie plus pendant l’envoi (P378.07)', () => {
  it.each(FERMENT)('$nom', async ({ ui, chemin, preparer, saisir, envoyer, fichiers }) => {
    api.sur('GET', '/api/inventories/9', {
      data: {
        id: 9, lease_id: 3, property_id: 2, type: 'move_in', status: 'pending_signature', conducted_at: '2026-10-01T09:00:00Z',
        general_condition: 'good', rooms: [], notes: null, room_photos: [], can_sign_as: [], sign_on_behalf_of: null,
        created_at: '2026-10-01T09:00:00Z', abilities: { dispute: true },
      },
    });
    retenir(chemin);
    rendre(<ToastProvider>{ui}</ToastProvider>);
    await act(async () => api.auRepos());
    await preparer?.();
    for (const [nom, valeur] of Object.entries(saisir)) taper(nom, valeur);
    const champs = Object.keys(saisir).map(champ);
    for (const c of champs) expect(c).not.toHaveAttribute('readonly');
    await presser(envoyer);
    await waitFor(() => expect(ecritures().map((e) => e.chemin)).toEqual([expect.stringMatching(chemin)]));
    for (const c of champs) expect(c.readOnly || c.matches(':disabled')).toBe(true);
    if (fichiers) expect(champ(fichiers)).toBeDisabled();
    await finir();
  });

  it('corriger le titre d’une tâche', async () => {
    let finie = () => {};
    const attente = new Promise<void>((r) => {
      finie = r;
    });
    api.sur('PATCH', '/api/tasks/2', async () => {
      await attente;
      return { data: { id: 2, title: 'Rappeler demain' } };
    });
    const tache = { id: 2, title: 'Rappeler', status: 'open', due_at: null, assignee: null, taskable: null, abilities: { update: true } };
    rendre(<FicheDeTache tache={tache as never} maintenant={new Date('2026-12-27T10:00:00Z')} moi={1} membres={[]} onModifiee={rien} onSupprimee={rien} enEdition />);
    const titre = champ('Titre de la tâche');
    fireEvent.change(titre, { target: { value: 'Rappeler demain' } });
    await presser('Enregistrer');
    expect(titre).toHaveAttribute('readonly');
    await act(async () => finie());
    await waitFor(() => expect(screen.queryByLabelText('Titre de la tâche')).toBeNull());
  });
});
