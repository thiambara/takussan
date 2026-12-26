/**
 * ADR-0150 (P323.06) — la table des clés qu'une écriture périme. Chaque famille périme ses clés au succès et aucune à
 * l'échec ; aucune clé n'est sans lecteur : un bandeau périmait `['dashboard-properties']`, que rien ne lisait. Les lecteurs
 * sont les vrais écrans et les vraies lectures, montés sur l'API simulée.
 */
import { matchQuery, QueryClient, type QueryKey } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { type ComponentType } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BandeauMiseEnService } from '@/components/accueil/BandeauMiseEnService';
import { CustomerMatches } from '@/components/crm/CustomerMatches';
import { PropertyMatchingCustomers } from '@/components/crm/PropertyMatchingCustomers';
import { FilDuClient } from '@/components/customer-dashboard/fiche/FilDuClient';
import { PropertyCollaboratorsPanel } from '@/components/property-dashboard/PropertyCollaboratorsPanel';
import { QuestionDeDisponibilite } from '@/components/property-dashboard/QuestionDeDisponibilite';
import { OwnersList } from '@/components/owners/OwnersList';
import { useStatsDuPipeline } from '@/components/pipeline/usePipeline';
import { ToastProvider } from '@/components/ui/toast';
import { ChoixDuBien } from '@/components/visits/planification/PiecesDeLaPlanification';
import { useAgencyInvoiceDefaults } from '@/hooks/useAgencyInvoiceDefaults';
import { useEcriture, usePerimer } from '@/hooks/useEcriture';
import { lirePipeline } from '@/lib/crm/pipeline';
import { useRelancesACompter } from '@/lib/queries/journee';
import { useBienNommePourUnBail, useLeaseCustomer, useLeaseCustomerOptions, useLeasePropertyOptions } from '@/lib/queries/leases';
import { usePayoutPreparation } from '@/lib/queries/payments';
import { CLES_PERIMEES, clesPerimees, type FamilleEcrite } from '@/lib/queries/peremption';
import { doublerLApi } from '@/test/api-simulee';
import { moduleNavigation } from '@/test/navigation-url';
import { rendre, rendreLeHook } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
api.sur('GET', '/api/agencies/7/setup-status', { data: { complete: false, steps: [] } });
const refresh = moduleNavigation.useRouter().refresh;
beforeEach(() => vi.mocked(refresh).mockReset());

const ID = 7;
const ETAT = lirePipeline({}, { personnel: true, admin: false, agence: false });
const VIDE = { data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } };

/* Un écran, ou une lecture seule, par clé de la table. */
function LecteursDuBien() {
  useLeasePropertyOptions();
  useBienNommePourUnBail(ID);
  return (
    <>
      <ChoixDuBien bien={null} onChoisir={vi.fn()} />
      <QuestionDeDisponibilite propertyId={ID} />
      <PropertyMatchingCustomers propertyId={ID} />
      <PropertyCollaboratorsPanel propertyId={ID} />
    </>
  );
}
function LecteursDuClient() {
  useRelancesACompter();
  useStatsDuPipeline(ETAT);
  useLeaseCustomerOptions('');
  useLeaseCustomer(ID);
  return (
    <>
      <CustomerMatches customerId={ID} firstName="Awa" phone={null} />
      <FilDuClient customer={{ id: ID, first_name: 'Awa', last_name: 'Fall' } as never} notes={[]} demandeDeSaisie={null} />
    </>
  );
}
function LecteursDuBailleur() {
  return <OwnersList agencyId={1} canInvite={false} initialData={VIDE as never} lienVersLaFiche lectureArgent={false} />;
}
function LecteursDeLAgence() {
  usePayoutPreparation({ landlord_id: 3, period_start: '2026-12-01', period_end: '2026-12-31' });
  useAgencyInvoiceDefaults(ID);
  return <BandeauMiseEnService agencyId={ID} kind="standard" />;
}
const LECTEURS: Readonly<Record<FamilleEcrite, ComponentType>> = { bien: LecteursDuBien, client: LecteursDuClient, bailleur: LecteursDuBailleur, agence: LecteursDeLAgence };
const FAMILLES = Object.keys(CLES_PERIMEES) as FamilleEcrite[];

/** Un cache où chaque clé de la table a sa réponse ; rend celles qui sont périmées. */
function remplir(client: QueryClient, famille: FamilleEcrite) {
  const cles = clesPerimees(famille, [ID]);
  for (const cle of cles) client.setQueryData(cle, 'lu');
  client.setQueryData(['sans-rapport'], 'lu');
  return () => cles.concat([['sans-rapport']]).filter((cle) => client.getQueryState(cle)?.isInvalidated);
}

describe.each(FAMILLES)('la famille « %s »', (famille) => {
  it('chaque clé a un lecteur', async () => {
    const Lecteurs = LECTEURS[famille];
    const { client } = rendre(<ToastProvider><Lecteurs /></ToastProvider>);
    await api.auRepos();
    const lues = client.getQueryCache().getAll();
    const sansLecteur = clesPerimees(famille, [ID]).filter((queryKey) => !lues.some((q) => matchQuery({ queryKey }, q)));
    expect(sansLecteur).toEqual([]);
  });

  it.each([
    { cas: 'réussie', resultat: { ok: true }, perimees: true },
    { cas: 'refusée', resultat: { ok: false }, perimees: false },
  ])('une écriture $cas', async ({ resultat, perimees }) => {
    const { result, client } = rendreLeHook(() => useEcriture(famille));
    const etat = remplir(client, famille);
    await act(async () => void (await result.current(async () => resultat, { ids: [ID] })));
    expect(etat()).toEqual(perimees ? clesPerimees(famille, [ID]) : []);
    expect(refresh).toHaveBeenCalledTimes(perimees ? 1 : 0);
  });

  it('une action qui lève ne périme rien, et son erreur remonte', async () => {
    const { result, client } = rendreLeHook(() => useEcriture(famille));
    const etat = remplir(client, famille);
    await expect(result.current(async () => Promise.reject(new Error('réseau')), { ids: [ID] })).rejects.toThrow('réseau');
    expect(etat()).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('au succès d’une mutation : les mêmes clés, la page à la charge de l’appelant', async () => {
    const { result, client } = rendreLeHook(() => usePerimer());
    const etat = remplir(client, famille);
    await act(() => result.current(famille, [ID]));
    expect(etat()).toEqual(clesPerimees(famille, [ID]));
    expect(refresh).not.toHaveBeenCalled();
  });
});

it('`relirePage: false` : la page n’est pas relue, les clés si', async () => {
  const { result, client } = rendreLeHook(() => useEcriture('client'));
  const etat = remplir(client, 'client');
  await act(async () => void (await result.current(async () => ({ ok: true }), { ids: [ID], relirePage: false })));
  expect(etat().length).toBeGreaterThan(0);
  expect(refresh).not.toHaveBeenCalled();
});

it('un lot : les clés de chaque objet, sans doublon', () => {
  const cles: QueryKey[] = clesPerimees('client', [7, 8]);
  expect(cles).toContainEqual(['customer-timeline', 7]);
  expect(cles).toContainEqual(['customer-timeline', 8]);
  expect(new Set(cles.map((c) => JSON.stringify(c))).size).toBe(cles.length);
});
