import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PropertyHeaderActions } from '@/components/property-dashboard/PropertyHeaderActions';
import { publishPropertyAction } from '@/app/actions/publish-property';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import type { PropertyDetail } from '@/types/property';

// TCK-3245 — les demandes en attente se lisent à l'ouverture du dialogue : leur propre fichier les éprouve.
vi.mock('../DemandesEnAttenteDuBien', () => ({ DemandesEnAttenteDuBien: () => null }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

// TCK-587 — les menus d'un bien lisent `properties.publish` et `properties.delete` ; ce fichier
// éprouve autre chose, sous un membre qui les tient. Le cloisonnement a son propre fichier
// (`PropertyActions.capacites.test.tsx`).
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: true, isLoading: false }) }));

vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
}));

// Réserve de verif-patrimoine (2026-11-12) — l'issue d'un geste se dit par un toast.
const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => toast,
}));

vi.mock('@/components/documents/AddDocumentButton', () => ({
  AddDocumentButton: () => null,
}));

// TCK-633 (lot C, décision 3) — « Publier » passe par `POST …/publish` ; la boîte « Vos
// coordonnées » a son propre fichier (`PropertyActions.publication.tck-633.test.tsx`).
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn() }));

/**
 * Revue design 2026-09-16 — les six entrées du menu d'en-tête passaient leur action par
 * `onSelect`, que `Menu.Item` de base-ui ne connaît pas : aucune ne faisait rien. Ce test rougit
 * si l'une d'elles y retourne (vérifié par ablation : `onSelect` sur « Supprimer » → pas de
 * dialogue).
 */
describe('PropertyHeaderActions', () => {
  // TCK-4091 (P391.01) — la page publique existe quand l'API dit le bien en ligne (ADR-0097), pas quand son statut le laisse croire.
  it.each([
    ['public et disponible, mais hors ligne', { status: 'available', is_online: false }, false],
    ['réservé, et en ligne', { status: 'pending', is_online: true }, true],
  ] as const)('%s : la page publique', (_cas, etat, offert) => {
    const property = {
      id: 47, title: 'Studio à Ouakam', slug: 'studio-ouakam', visibility: 'public', abilities: TOUS_LES_GESTES_DU_BIEN, ...etat,
    } as unknown as PropertyDetail;
    render(avecRequetes(withIntl(<PropertyHeaderActions property={property} />)));
    expect(screen.queryAllByRole('link').filter((l) => l.getAttribute('href') === '/properties/studio-ouakam')).toHaveLength(offert ? 1 : 0);
  });

  it('« Supprimer » du menu ouvre le dialogue de confirmation', async () => {
    const user = userEvent.setup();
    const property = {
      id: 47,
      title: 'Studio à Ouakam',
      slug: 'studio-ouakam',
      status: 'available',
      visibility: 'private',
      abilities: TOUS_LES_GESTES_DU_BIEN,
    } as unknown as PropertyDetail;

    render(avecRequetes(withIntl(<PropertyHeaderActions property={property} />)));

    await user.click(screen.getByRole('button', { name: 'Plus d’actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Supprimer' }));

    expect(await screen.findByRole('dialog', { name: 'Supprimer ce bien ?' })).toBeInTheDocument();
  });

  // TCK-597 (§8) — l'agence modère : publier rend `pending_review`, et l'écran le dit au lieu
  // d'annoncer « Bien publié ».
  it.each([
    ['pending_review', /envoyé pour validation à l'administrateur de l'agence/i],
    ['available', /^Bien publié\.$/],
  ])('publier un bien qui revient %s', async (status, attendu) => {
    vi.mocked(publishPropertyAction).mockResolvedValue({
      ok: true,
      data: { id: 47, status, visibility: status === 'available' ? 'public' : 'private' } as unknown as PropertyDetail,
    });
    const user = userEvent.setup();
    const property = { id: 47, title: 'Studio', slug: 'studio', status: 'draft', visibility: 'private', abilities: TOUS_LES_GESTES_DU_BIEN } as unknown as PropertyDetail;

    render(avecRequetes(withIntl(<PropertyHeaderActions property={property} />)));
    await user.click(screen.getByRole('button', { name: 'Plus d’actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Publier' }));

    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', title: expect.stringMatching(attendu) })),
    );
  });
});
