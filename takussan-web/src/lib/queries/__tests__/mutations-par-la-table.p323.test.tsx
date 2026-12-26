/**
 * ADR-0150, second ticket (P323.06) — les écritures d'un bien, d'un client ou d'un bailleur qui partent par `useMutation` ou
 * `useApiMutation` périment la famille de la table, au succès seulement. Vrais hooks et vrais boutons, API simulée.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type QueryClient } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PropertyModerationBanner } from '@/components/property-form/PropertyModerationBanner';
import { usePlusTard } from '@/components/pipeline/usePipeline';
import { CustomerReferent } from '@/components/crm/CustomerReferent';
import { ToastProvider } from '@/components/ui/toast';
import { useCustomerStageMutation } from '@/hooks/useCustomerStageMutation';
import { useAnnulerLePassageDEtape } from '@/lib/queries/candidature-et-bail';
import { useDesignerReferent, useEnregistrerContactClient } from '@/lib/queries/customer-gestures';
import { clesPerimees, type FamilleEcrite } from '@/lib/queries/peremption';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, rendreLeHook } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: true, isLoading: false }) }));

const api = doublerLApi();
api.parDefaut({ data: [] });

/** `lancer` rend le cache et le geste ; `ecriture` est la requête qu'il envoie. */
interface Cas {
  readonly geste: string;
  readonly famille: FamilleEcrite;
  readonly ecriture: readonly ['POST' | 'PATCH', string];
  readonly lancer: () => { readonly client: QueryClient; readonly faire: () => Promise<unknown> };
}
const parLeHook = <T,>(hook: () => T, faire: (m: T) => Promise<unknown>) => () => {
  const { result, client } = rendreLeHook(hook);
  return { client, faire: () => act(async () => void (await faire(result.current).catch(() => null))) };
};
const parLeBouton = (ecran: ReactNode, nom: RegExp) => () => {
  const { client } = rendre(<ToastProvider>{ecran}</ToastProvider>);
  return { client, faire: async () => userEvent.click(await screen.findByRole('button', { name: nom })) };
};
const CAS: readonly Cas[] = [
  { geste: '« Me désigner » dans la liste', famille: 'client', ecriture: ['POST', '/api/customers/7/primary-contact'], lancer: parLeHook(useDesignerReferent, (m) => m.mutateAsync({ id: 7, userId: 1 })) },
  { geste: '« Me désigner » sur la fiche', famille: 'client', ecriture: ['POST', '/api/customers/7/primary-contact'], lancer: parLeBouton(<CustomerReferent customerId={7} agencyId={1} relationships={[]} />, /désigner/) },
  { geste: 'contact enregistré', famille: 'client', ecriture: ['POST', '/api/customers/7/contacts'], lancer: parLeHook(() => useEnregistrerContactClient(), (m) => m.mutateAsync({ id: 7, channel: 'call' })) },
  { geste: 'carte glissée au pipeline', famille: 'client', ecriture: ['PATCH', '/api/customers/7/pipeline-stage'], lancer: parLeHook(useCustomerStageMutation, (m) => m.mutateAsync({ customerId: 7, from: 'prospect', to: 'qualified' })) },
  { geste: 'étape proposée remise à plus tard', famille: 'client', ecriture: ['POST', '/api/customers/7/suggested-stage/dismiss'], lancer: parLeHook(usePlusTard, (m) => m.mutateAsync({ id: 7, suggested_stage: { reason: 'visit' } } as never)) },
  { geste: 'passage d’étape annulé', famille: 'client', ecriture: ['POST', '/api/customers/7/pipeline-stage/undo'], lancer: parLeHook(() => useAnnulerLePassageDEtape(7, 4), (m) => m.mutateAsync()) },
  { geste: 'bien resoumis à la modération', famille: 'bien', ecriture: ['POST', '/api/properties/7/resubmit'], lancer: parLeBouton(<PropertyModerationBanner property={{ id: 7, status: 'rejected' } as never} />, /soumettre|renvoyer/i) },
];
const perimees = (client: QueryClient, famille: FamilleEcrite) => clesPerimees(famille, [7]).filter((cle) => client.getQueryState(cle)?.isInvalidated);
const remplir = (client: QueryClient, famille: FamilleEcrite) => clesPerimees(famille, [7]).forEach((cle) => client.setQueryData(cle, []));

describe.each(CAS)('$geste', ({ famille, ecriture: [methode, chemin], lancer }) => {
  it('réussi : toute la famille se périme', async () => {
    api.sur(methode, chemin, { data: { id: 7 } });
    const { client, faire } = lancer();
    remplir(client, famille);
    await faire();
    await waitFor(() => expect(perimees(client, famille)).toEqual(clesPerimees(famille, [7])));
    expect(api.appels(chemin)).toHaveLength(1);
  });
});

it.each(CAS.filter((c) => !/pipeline|plus tard|annulé/.test(c.geste)))('$geste, refusé : rien ne se périme', async ({ famille, ecriture: [methode, chemin], lancer }) => {
  api.refuser(methode, chemin, 403, { message: 'refusé' });
  const { client, faire } = lancer();
  remplir(client, famille);
  await faire();
  await api.auRepos();
  expect(api.appels(chemin)).toHaveLength(1);
  expect(perimees(client, famille)).toEqual([]);
});
