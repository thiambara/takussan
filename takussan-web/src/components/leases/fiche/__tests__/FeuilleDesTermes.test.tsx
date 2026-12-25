/**
 * TCK-3578 (P304.03) — « Modifier les termes » d'un bail en brouillon : seules les clés changées partent au
 * `PATCH`, un terme vidé se refuse au champ, et le refus de l'API se dit dans la feuille.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { FeuilleDesTermes } from '../FeuilleDesTermes';

const toastAdd = vi.hoisted(() => vi.fn());
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));

const api = doublerLApi();
const onFermer = vi.fn();
const T = fr.lease.fiche.termes;

const BROUILLON = {
  id: 7,
  status: 'draft',
  type: 'residential_rent',
  currency: 'XOF',
  monthly_charges: 25000,
  late_fee_percent: null,
  late_fee_grace_days: null,
  notice_period_days: 30,
  // Résolus par l'API : le réglage de l'agence, tant que le bail n'en fige pas d'autre.
  early_termination_penalty_months: 4,
  rent_review_cap_pct: 10,
} as unknown as LeaseWithRelations;

const saisir = (libelle: string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
const enregistrer = () => screen.getByRole('button', { name: T.enregistrer });

beforeEach(() => {
  onFermer.mockReset();
  toastAdd.mockReset();
});

describe('FeuilleDesTermes (TCK-3578)', () => {
  it('seules les clés modifiées partent : ni le préavis, ni l’indemnité ni le plafond venus du réglage', async () => {
    api.sur('PATCH', '/api/leases/7', { data: { id: 7 } });
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
    expect(enregistrer()).toBeDisabled();

    saisir(T.penalite, '2,5');
    saisir(T.delai, '5');
    fireEvent.click(enregistrer());

    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7').map((a) => [a.methode, a.corps])).toEqual([['PATCH', { late_fee_percent: 2.5, late_fee_grace_days: 5 }]]);
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: T.enregistre }));
  });

  it('un terme ramené à 0 part à 0 ; vidé, il se refuse au champ et rien ne part', async () => {
    api.sur('PATCH', '/api/leases/7', { data: { id: 7 } });
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);

    saisir(fr.lease.form.indemnite.titre, '');
    fireEvent.click(enregistrer());
    expect(await screen.findByText(fr.validation.lease.earlyTerminationInvalid)).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/leases/7')).toHaveLength(0);

    saisir(fr.lease.form.indemnite.titre, '0');
    fireEvent.click(enregistrer());
    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ early_termination_penalty_months: 0 });
  });

  it('hors des bornes de l’API : dit au champ, rien ne part', async () => {
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
    saisir(T.penalite, '60');
    saisir(T.plafond, '101');
    fireEvent.click(enregistrer());
    expect(await screen.findByText(fr.validation.lease.lateFeePercentInvalid)).toBeInTheDocument();
    expect(screen.getByText(fr.validation.lease.rentReviewCapInvalid)).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/leases/7')).toHaveLength(0);
  });

  it('bail signé entre-temps : le refus se lit dans la feuille, qui garde la saisie', async () => {
    api.refuser('PATCH', '/api/leases/7', 422, { code: 'lease.terms_locked', message: 'Ce bail est signé.' });
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
    saisir(T.penalite, '5');
    fireEvent.click(enregistrer());
    expect(await screen.findByRole('alert')).not.toBeEmptyDOMElement();
    expect(onFermer).not.toHaveBeenCalled();
    expect(screen.getByLabelText(T.penalite)).toHaveValue('5');
  });
});
