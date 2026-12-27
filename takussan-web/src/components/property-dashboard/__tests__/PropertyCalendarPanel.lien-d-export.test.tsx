import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { PropertyCalendarPanel } from '../PropertyCalendarPanel';

/**
 * TCK-3291 (P271.06, ADR-0041, amendement du 2026-12-23) — le lien d'export iCal d'un bien : l'écran dit qu'un lien
 * est actif avant d'en générer un autre, et le coupe sur confirmation. L'adresse ne se relit jamais.
 */
const ROUTE = '/api/properties/7/ical-token';
const URL_DU_LIEN = 'https://api.exemple.test/ical/abc.ics';
const ACTIF = "Un lien est actif. En générer un nouveau coupe l'ancien.";

const api = doublerLApi();
let actif = false;

beforeEach(() => {
  actif = false;
  api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 100, total: 0 } });
  api.sur('GET', ROUTE, () => ({ data: { active: actif } }));
  api.sur('POST', ROUTE, () => {
    actif = true;
    return { data: { url: URL_DU_LIEN } };
  }, 201);
  api.sur('DELETE', ROUTE, () => {
    actif = false;
    return {};
  });
});

const bloc = () => within(screen.getByTestId('calendar-export'));
const generer = () => bloc().getByRole('button', { name: 'Générer un nouveau lien' });
const appels = (methode: string) => api.appels(ROUTE).filter((a) => a.methode === methode);

describe('PropertyCalendarPanel — le lien d’export (TCK-3291)', () => {
  it('sans lien : rien à couper ; généré, le lien se montre une fois et se copie', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    rendre(<PropertyCalendarPanel propertyId={7} />);
    await waitFor(() => expect(generer()).toBeEnabled());
    expect(bloc().queryByText(ACTIF)).toBeNull();
    expect(bloc().queryByRole('button', { name: 'Couper le lien' })).toBeNull();

    fireEvent.click(generer());
    expect(await bloc().findByLabelText("Lien d'export iCal")).toHaveValue(URL_DU_LIEN);
    fireEvent.click(bloc().getByRole('button', { name: 'Copier' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_DU_LIEN));
    expect(await bloc().findByRole('button', { name: 'Copié' })).toBeInTheDocument();
  });

  it('un lien actif : l’écran prévient avant de générer, et ne le coupe que confirmé', async () => {
    actif = true;
    rendre(<PropertyCalendarPanel propertyId={7} />);
    expect(await bloc().findByText(ACTIF)).toBeInTheDocument();
    expect(appels('POST')).toHaveLength(0);

    fireEvent.click(bloc().getByRole('button', { name: 'Couper le lien' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await api.auRepos();
    expect(appels('DELETE')).toHaveLength(0);

    fireEvent.click(bloc().getByRole('button', { name: 'Couper le lien' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Couper le lien' }));
    await waitFor(() => expect(bloc().queryByText(ACTIF)).toBeNull());
    expect(appels('DELETE')).toHaveLength(1);
    expect(bloc().queryByRole('button', { name: 'Couper le lien' })).toBeNull();
  });

  it('un lien tout juste généré se coupe aussi, et son adresse quitte l’écran', async () => {
    rendre(<PropertyCalendarPanel propertyId={7} />);
    await waitFor(() => expect(generer()).toBeEnabled());
    fireEvent.click(generer());
    await bloc().findByLabelText("Lien d'export iCal");

    fireEvent.click(bloc().getByRole('button', { name: 'Couper le lien' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Couper le lien' }));

    await waitFor(() => expect(bloc().queryByLabelText("Lien d'export iCal")).toBeNull());
    await waitFor(() => expect(bloc().queryByRole('button', { name: 'Couper le lien' })).toBeNull());
  });

  it('l’état du lien ne se lit pas : l’écran le dit, et « Générer » reste fermé jusqu’à la relecture', async () => {
    api.refuser('GET', ROUTE, 500, { message: 'panne' });
    rendre(<PropertyCalendarPanel propertyId={7} />);
    const reessayer = await bloc().findByRole('button', { name: 'Réessayer' });
    expect(generer()).toBeDisabled();

    actif = true;
    api.sur('GET', ROUTE, () => ({ data: { active: actif } }));
    fireEvent.click(reessayer);
    expect(await bloc().findByText(ACTIF)).toBeInTheDocument();
    expect(generer()).toBeEnabled();
  });
});
