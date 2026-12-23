import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { EXTRACTED, fiche, rendreFiche } from './support';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/42',
}));

const api = doublerLApi();

beforeEach(() => {
  navigationDeTest.reinitialiser();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  // @ts-expect-error — jsdom n'a pas `scrollIntoView` : on le retire comme on l'a posé.
  delete Element.prototype.scrollIntoView;
});

/**
 * TCK-3066 (clôture du 2026-12-04, maquette `FicheTelephone`) — au téléphone, « Le bien » se lit en six lignes
 * compactes ; toucher une ligne ouvre les champs complets (les seuls contrôles) avec le focus sur le champ touché.
 * jsdom n'applique pas `md:hidden` : la visibilité se juge au navigateur (relevé de la clôture), ici le contenu et le geste.
 */
describe('ResumeDesChamps — le formulaire compact du téléphone (TCK-3066)', () => {
  it('six lignes : types et contrat joints, prix et sa période, pièces, surface, quartier, annonceur ; l’alerte d’un champ reste', async () => {
    await rendreFiche(api, fiche({
      extracted: {
        ...EXTRACTED,
        bathrooms: { value: 2, confidence: 'high', evidence: '2 salles de bain', flags: [] },
        surface_m2: { value: 110, confidence: 'low', evidence: '110 m2', flags: ['evidence_not_in_source'] },
      },
      advertiser: { id: 3, phone: '+221775989475', display_name: 'Awa Ndiaye', nature: 'probable_owner', do_not_contact_at: null },
    }));

    const resume = screen.getByTestId('radar-fiche-resume');
    const ligne = (cle: string) => within(resume).getByTestId(`radar-fiche-resume-${cle}`);
    expect(ligne('typeContrat')).toHaveTextContent('Type · contratAppartement · Location');
    expect(ligne('prix')).toHaveTextContent(/350\s000\sF\sCFA \/ mois/);
    expect(ligne('prix')).toHaveTextContent('Lu : 350 000 FCFA');
    expect(ligne('pieces')).toHaveTextContent('3 · 2');
    expect(ligne('surface')).toHaveTextContent('110 m²');
    expect(within(ligne('surface')).getByText('À vérifier')).toBeInTheDocument();
    expect(within(ligne('typeContrat')).queryByText('À vérifier')).not.toBeInTheDocument();
    expect(ligne('quartier')).toHaveTextContent('Almadies · à rattacher');
    expect(ligne('annonceur')).toHaveTextContent('Awa Ndiaye');
    // Aucun contrôle doublé : le résumé n'a que des boutons.
    expect(within(resume).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(resume).queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('toucher « Surface » ouvre les champs complets, le focus sur la surface ; « Revenir au résumé » le referme', async () => {
    const { user } = await rendreFiche(api, fiche({ extracted: { ...EXTRACTED, surface_m2: { value: 110, confidence: 'high', evidence: '110 m2', flags: [] } } }));

    expect(screen.getByTestId('radar-fiche-champs')).toHaveClass('max-md:hidden');
    await user.click(within(screen.getByTestId('radar-fiche-resume-surface')).getByRole('button', { name: /^Surface : 110 m²/ }));

    expect(screen.getByTestId('radar-fiche-champs')).not.toHaveClass('max-md:hidden');
    expect(screen.queryByTestId('radar-fiche-resume')).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement?.closest('[data-champ]')).toHaveAttribute('data-champ', 'surface_m2'));

    await user.click(screen.getByRole('button', { name: 'Revenir au résumé' }));
    expect(screen.getByTestId('radar-fiche-resume')).toBeInTheDocument();
    expect(screen.getByTestId('radar-fiche-champs')).toHaveClass('max-md:hidden');
  });

  it('un quartier rattaché se dit avec sa ville', async () => {
    await rendreFiche(api, fiche({ neighborhood_link: { id: 13, name: 'Mermoz', city: 'Dakar' } }));
    expect(screen.getByTestId('radar-fiche-resume-quartier')).toHaveTextContent('Mermoz (Dakar) · rattaché');
  });
});
