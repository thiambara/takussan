/**
 * TCK-3578 (P304.03) — « Modifier les termes » d'un bail en brouillon : seules les clés changées partent au
 * `PATCH`, un terme vidé se refuse au champ, et le refus de l'API se dit dans la feuille.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { schemaDesTermes } from '@/lib/schemas/lease';
import { FeuilleDesTermes, termesDuBail } from '../FeuilleDesTermes';

const toastAdd = vi.hoisted(() => vi.fn());
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));

const api = doublerLApi();
const onFermer = vi.fn();
const REGLAGES = '/api/leases/defaults';
const T = fr.lease.fiche.termes;

const BROUILLON = {
  id: 7,
  property_id: 3,
  status: 'draft',
  type: 'residential_rent',
  currency: 'XOF',
  start_date: '2026-03-01',
  end_date: '2027-02-28',
  deposit_amount: 300000,
  payment_day: 5,
  monthly_charges: 25000,
  late_fee_percent: null,
  late_fee_grace_days: null,
  notice_period_days: 30,
  // Résolus par l'API : le réglage de l'agence, tant que le bail n'en fige pas d'autre.
  early_termination_penalty_months: 4,
  rent_review_cap_pct: 10,
} as unknown as LeaseWithRelations;

const saisir = (libelle: string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
const jourDuCalendrier = async (jour: number) => {
  const grille = await screen.findByRole('grid');
  return within(grille)
    .getAllByRole('button')
    .find((b) => b.textContent === String(jour))!;
};
const choisirLaFin = async (jour: number) => {
  fireEvent.click(screen.getByLabelText(fr.lease.form.fin));
  fireEvent.click(await jourDuCalendrier(jour));
};
const enregistrer = () => screen.getByRole('button', { name: T.enregistrer });

beforeEach(() => {
  onFermer.mockReset();
  // Au bailleur : l'API ne rend le taux de l'agence qu'à qui fixe la commission.
  api.sur('GET', REGLAGES, { data: { property_id: 3 } });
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

  // P304.09 — décision 184 : ces trois termes ne se corrigeaient sur aucun écran.
  it('la caution, le jour de paiement et la date de fin se corrigent, seules clés envoyées', async () => {
    api.sur('PATCH', '/api/leases/7', { data: { id: 7 } });
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
    saisir(fr.lease.form.deposit, '450000');
    saisir(fr.lease.form.paymentDay, '12');
    await choisirLaFin(27);
    fireEvent.click(enregistrer());
    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ deposit_amount: 450000, payment_day: 12, end_date: '2027-02-27' });
  });

  it('la date de fin déjà choisie, recliquée, se vide : le bail court sans terme', async () => {
    api.sur('PATCH', '/api/leases/7', { data: { id: 7 } });
    rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
    await choisirLaFin(28);
    fireEvent.click(enregistrer());
    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ end_date: null });
  });

  it('jour hors du mois, fin avant le début : dits au champ, rien ne part', async () => {
    rendre(<FeuilleDesTermes lease={{ ...BROUILLON, start_date: '2027-02-10' }} onFermer={onFermer} />);
    saisir(fr.lease.form.paymentDay, '29');
    fireEvent.click(enregistrer());
    expect(await screen.findByText(fr.validation.lease.paymentDayInvalid)).toBeInTheDocument();
    const schema = schemaDesTermes(termesDuBail(BROUILLON), '2026-03-01');
    expect(schema.safeParse({ ...termesDuBail(BROUILLON), end_date: '2026-03-01' }).error?.issues[0]?.path).toEqual(['end_date']);
    fireEvent.click(screen.getByLabelText(fr.lease.form.fin));
    expect(await jourDuCalendrier(9)).toBeDisabled();
    await api.auRepos();
    expect(api.appels('/api/leases/7')).toHaveLength(0);
  });

  it('une vente ne montre que ce qui la concerne : ni charges, ni pénalité, ni préavis', () => {
    rendre(<FeuilleDesTermes lease={{ ...BROUILLON, type: 'sale' } as LeaseWithRelations} onFermer={onFermer} />);
    expect(screen.getByLabelText(fr.lease.form.deposit)).toBeInTheDocument();
    expect(screen.getByLabelText(fr.lease.form.paymentDay)).toBeInTheDocument();
    expect(screen.queryByLabelText(fr.lease.form.charges)).toBeNull();
    expect(screen.queryByLabelText(T.penalite)).toBeNull();
    expect(screen.queryByLabelText(fr.lease.form.preavis.titre)).toBeNull();
  });

  // P304.04 — figée à l'activation, la commission oubliée à la création ne se rattrapait sur aucun écran.
  describe('la commission, au personnel (TCK-3626)', () => {
    const commission = () => screen.findByLabelText(fr.lease.form.commission.titre);
    const auPersonnel = (taux: number | null) =>
      api.sur('GET', REGLAGES, { data: { property_id: 3, agency_commission_rate: taux === null ? null : { value: taux, source: 'agency' } } });
    beforeEach(() => api.sur('PATCH', '/api/leases/7', { data: { id: 7 } }));

    it('sur une location, vide : le taux de l’agence ne s’y recopie pas ; saisie, elle part seule', async () => {
      auPersonnel(8);
      rendre(<FeuilleDesTermes lease={{ ...BROUILLON, monthly_rent: 300000 }} onFermer={onFermer} />);
      expect(await commission()).toHaveValue('');
      saisir(fr.lease.form.commission.titre, '150000');
      fireEvent.click(enregistrer());
      await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
      expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ commission_amount: 150000 });
    });

    it('sur une vente sans commission : prix × taux, prête à enregistrer', async () => {
      auPersonnel(8);
      rendre(<FeuilleDesTermes lease={{ ...BROUILLON, type: 'sale', sale_price: 50000000 } as LeaseWithRelations} onFermer={onFermer} />);
      await commission();
      await waitFor(() => expect(enregistrer()).toBeEnabled());
      fireEvent.click(enregistrer());
      await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
      expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ commission_amount: 4000000 });
    });

    it('déjà dite sur une vente, 0 compris : gardée', async () => {
      auPersonnel(8);
      rendre(<FeuilleDesTermes lease={{ ...BROUILLON, type: 'sale', sale_price: 50000000, commission_amount: 0 } as LeaseWithRelations} onFermer={onFermer} />);
      expect(await commission()).toHaveValue('0');
      expect(enregistrer()).toBeDisabled();
    });

    it('taux non lu : la panne se dit, et « Réessayer » rend le champ', async () => {
      api.sur('GET', REGLAGES, { message: 'Panne.' }, 500);
      rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
      const reessayer = await screen.findByRole('button', { name: fr.common.actions.retry });
      expect(screen.queryByLabelText(fr.lease.form.commission.titre)).toBeNull();
      auPersonnel(8);
      fireEvent.click(reessayer);
      expect(await commission()).toHaveValue('');
      expect(screen.queryByRole('button', { name: fr.common.actions.retry })).toBeNull();
    });

    it('taux refusé : ni champ, ni panne', async () => {
      api.refuser('GET', REGLAGES, 403, { code: 'http.forbidden', message: 'Refus.' });
      rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
      await api.auRepos();
      expect(screen.queryByLabelText(fr.lease.form.commission.titre)).toBeNull();
      expect(screen.queryByText(fr.common.status.forbidden)).toBeNull();
      expect(screen.queryByRole('button', { name: fr.common.actions.retry })).toBeNull();
    });

    it('au bailleur : le champ est absent', async () => {
      rendre(<FeuilleDesTermes lease={BROUILLON} onFermer={onFermer} />);
      await api.auRepos();
      expect(screen.queryByLabelText(fr.lease.form.commission.titre)).toBeNull();
    });
  });
});
