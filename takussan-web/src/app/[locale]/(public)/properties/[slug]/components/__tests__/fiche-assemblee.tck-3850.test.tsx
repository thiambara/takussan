/**
 * TCK-3850 — la fiche « Assemblée » : le prix, le coût d'entrée et la visite sans défiler.
 *
 * Ce qui se lit dans le DOM est gardé ici (les pièces, leur compte, leur texte) ; les hauteurs, elles,
 * se mesurent au navigateur (Notes du ticket) : jsdom n'applique aucune feuille de style.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl, type LocaleDeTest } from '@/test/intl';
import type { PropertyDetail, PropertyOwnerLite, PropertyPhoto } from '@/types/property';
import { PastillesDuBien } from '../PastillesDuBien';
import { PropertyAgentCard } from '../PropertyAgentCard';
import { PropertyCharacteristics } from '../PropertyCharacteristics';
import { PropertyEntryCost } from '../PropertyEntryCost';
import { PropertyGalleryMosaic } from '../PropertyGalleryMosaic';
import { PropertyHeader } from '../PropertyHeader';
import { PropertySpecsStrip } from '../PropertySpecsStrip';

vi.mock('@/components/compare/CompareToggleAction', () => ({ CompareToggleAction: () => null }));

const photos = (n: number): PropertyPhoto[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, thumbnail: `/t${i}`, preview: `/p${i}`, full: `/f${i}.webp`, original: `/o${i}`, order: i }));

function bien(extra: Partial<PropertyDetail> & { badge?: string } = {}): PropertyDetail {
  return {
    id: 1,
    title: 'Appartement lumineux',
    slug: 'appartement-lumineux',
    price: 650_000,
    currency: 'XOF',
    type: 'apartment',
    contract_type: 'rent',
    rent_period: 'monthly',
    status: 'available',
    featured: false,
    condition: null,
    bedrooms: 3,
    bathrooms: 2,
    area: 140,
    floor_number: 3,
    total_floors: 5,
    parking_spaces: 1,
    year_built: null,
    views_count: 214,
    reviews_count: 12,
    average_rating: 4.6,
    reference_number: 'TK-48213',
    location: { quarter: 'Mermoz', city: 'Dakar', full: 'Mermoz, Dakar' },
    ...extra,
  } as unknown as PropertyDetail;
}

const enTete = (p: PropertyDetail, locale: LocaleDeTest = 'fr') =>
  render(withIntl(<PropertyHeader property={p} onToggleFavorite={() => {}} onShare={() => {}} isFavorite={false} />, locale));

describe('la galerie du bureau, selon le nombre de photos (AC3)', () => {
  const monter = (n: number, onOpen = vi.fn()) => {
    const { container } = render(withIntl(<PropertyGalleryMosaic photos={photos(n)} title="Villa" onOpenLightbox={onOpen} />));
    return { container, images: [...container.querySelectorAll('img')], onOpen };
  };

  // La grande, puis cinq vignettes au plus.
  it.each([[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [9, 6]])('%i photo(s) : %i montrée(s), chacune une fois, jamais étirée', (n, montrees) => {
    const { images } = monter(n);
    expect(images).toHaveLength(montrees);
    expect(new Set(images.map((i) => i.getAttribute('src'))).size).toBe(montrees);
    for (const image of images) expect(image.className).toMatch(/\bobject-cover\b/);
  });

  it('aucune photo : le bandeau gris, ni image ni bouton', () => {
    const { container, images } = monter(0);
    expect(images).toHaveLength(0);
    expect(screen.getByText('Aucune photo disponible')).toBeInTheDocument();
    expect(container.querySelector('button')).toBeNull();
  });

  it.each([1, 2, 3])('%i photo(s) : pas de bande — trop peu pour la remplir', (n) => {
    expect(monter(n).container.querySelector('[data-slot="bande-de-photos"]')).toBeNull();
  });

  it.each([[4, 3], [5, 4], [6, 5], [9, 5]])('%i photos : la bande en porte %i', (n, vignettes) => {
    const bande = monter(n).container.querySelector<HTMLElement>('[data-slot="bande-de-photos"]')!;
    expect(within(bande).getAllByRole('button')).toHaveLength(vignettes);
  });

  // De `md` à `lg` : deux colonnes de deux rangées à droite de la grande, toutes remplies, rien de plus.
  it.each([[4, 3], [5, 4], [6, 4], [9, 4]])('tablette, %i photos : %i vignettes sur quatre cases, sans case vide', (n, visibles) => {
    const bande = monter(n).container.querySelector<HTMLElement>('[data-slot="bande-de-photos"]')!;
    const classes = [...bande.children].map((c) => c.className.split(/\s+/));
    expect(bande.className.split(/\s+/)).toEqual(expect.arrayContaining(['contents', 'lg:grid']));
    const montrees = classes.filter((c) => !c.includes('hidden'));
    expect(montrees).toHaveLength(visibles);
    expect(montrees.reduce((cases, c) => cases + (c.includes('col-span-2') ? 2 : 1), 0)).toBe(4);
    // Une vignette masquée ou élargie retrouve sa place dans la bande à partir de `lg`.
    for (const c of classes) {
      if (c.includes('hidden')) expect(c).toContain('lg:block');
      if (c.includes('col-span-2')) expect(c).toContain('lg:col-span-1');
    }
  });

  it.each([1, 3, 6])('%i photo(s) : l’anneau de focus se peint au-dessus de l’image, pas dessous', (n) => {
    const { images } = monter(n);
    for (const image of images) {
      const classes = image.closest('button')!.className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(['after:absolute', 'after:inset-0', 'focus-visible:after:outline-ring']));
    }
  });

  it('« Voir toutes les photos » garde le compte ENTIER ; une vignette ouvre SA photo', async () => {
    const { container, onOpen } = monter(9);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Voir toutes les photos (9)' }));
    expect(onOpen).toHaveBeenLastCalledWith(0);
    const bande = container.querySelector<HTMLElement>('[data-slot="bande-de-photos"]')!;
    await user.click(within(bande).getAllByRole('button')[4]!);
    expect(onOpen).toHaveBeenLastCalledWith(5);
  });
});

describe('l’étage (AC4)', () => {
  const bandeau = (extra: Partial<PropertyDetail>) => render(withIntl(<PropertySpecsStrip property={bien(extra)} />)).container;

  it('étage et nombre d’étages connus : « 3 / 5 », sous « Étage »', () => {
    bandeau({});
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    expect(screen.getByText('Étage')).toBeInTheDocument();
  });

  it('rez-de-chaussée : zéro est un étage, pas une absence', () => {
    bandeau({ floor_number: 0 });
    expect(screen.getByText('0 / 5')).toBeInTheDocument();
  });

  it('seul le nombre d’étages est connu : « 5 », sous « Étages » — au bandeau comme aux caractéristiques', () => {
    bandeau({ floor_number: null });
    expect(screen.getByText('Étages')).toBeInTheDocument();
    render(withIntl(<PropertyCharacteristics property={bien({ floor_number: null })} />));
    expect(screen.getAllByText('Étages')).toHaveLength(2);
    expect(screen.queryByText('Étage')).toBeNull();
  });

  it('seul l’étage est connu : « 3 », sous « Étage »', () => {
    bandeau({ total_floors: null, bedrooms: null });
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Étage')).toBeInTheDocument();
  });
});

describe('l’en-tête de la fiche', () => {
  it.each([['fr', '4,6'], ['en', '4.6']] as const)('la note suit la langue (%s : %s) — AC4', (locale, note) => {
    enTete(bien(), locale);
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it('une note ronde garde sa décimale', () => {
    enTete(bien({ average_rating: 5 }));
    expect(screen.getByText('5,0')).toBeInTheDocument();
  });

  it('au téléphone, les caractéristiques tiennent en une ligne sous le titre', () => {
    enTete(bien());
    const ligne = screen.getByText('3 chambres · 2 SDB · 140 m² · étage 3 / 5');
    expect(ligne.className.split(/\s+/)).toContain('md:hidden');
  });

  it('une caractéristique absente ne laisse ni séparateur ni zéro ; aucune, pas de ligne', () => {
    enTete(bien({ bedrooms: 1, bathrooms: null, floor_number: null, total_floors: null }));
    expect(screen.getByText('1 chambre · 140 m²')).toBeInTheDocument();
    enTete(bien({ id: 2, bedrooms: null, bathrooms: null, area: null, floor_number: null, total_floors: null }));
    expect(document.querySelectorAll('[data-slot="atouts-en-ligne"]')).toHaveLength(1);
  });
});

describe('les pastilles du bien, sur la photo du téléphone (AC5)', () => {
  it('contrat, statut, vedette, badge acheté, neuf : toutes y sont', () => {
    render(withIntl(<PastillesDuBien surPhoto property={bien({ status: 'pending', featured: true, badge: 'price_drop', condition: 'off_plan' })} />));
    for (const mot of ['En location', 'En attente', 'En vedette', 'Baisse de prix', 'Sur plan']) {
      expect(screen.getByText(mot)).toBeInTheDocument();
    }
  });

  it('urgent et neuf, sur une vente', () => {
    render(withIntl(<PastillesDuBien surPhoto property={bien({ contract_type: 'sale', badge: 'urgent', condition: 'new' })} />));
    for (const mot of ['En vente', 'Urgent', 'Neuf']) expect(screen.getByText(mot)).toBeInTheDocument();
  });

  it('un bien ordinaire ne montre que son contrat', () => {
    const { container } = render(withIntl(<PastillesDuBien surPhoto property={bien()} />));
    expect(container.textContent).toBe('En location');
  });
});

describe('le coût d’entrée au téléphone', () => {
  it('ses lignes sont visibles sans aucun geste', () => {
    render(
      withIntl(
        <PropertyEntryCost
          compact
          currency="XOF"
          entryCost={{ advance_months: 3, deposit_months: 2, agency_fee_months: 1, monthly_charges: 450_000, total: 81_450_000 }}
        />,
      ),
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['Avance', 'Caution', "Frais d'agence", 'Charges mensuelles']);
    expect(screen.getAllByRole('definition').map((d) => d.textContent?.replace(/\s/g, ' '))).toEqual(['3 mois', '2 mois', '1 mois', '450 000 F CFA']);
    expect(screen.getByTestId('cout-d-entree-total').textContent?.replace(/\s/g, ' ')).toBe('81 450 000 F CFA');
  });
});

describe('la carte de contact', () => {
  it('« Téléphone vérifié » partage la ligne de l’agence', () => {
    const contact: PropertyOwnerLite = { id: 2, name: 'Sokhna Gueye', slug: null, avatar_url: null, is_agent: true, member_since: null, phone_verified: true };
    render(withIntl(<PropertyAgentCard contact={contact} agency={{ id: 1, name: 'Dakar Immo', slug: 'dakar-immo', logo_url: null, verified: true, rating: null }} />));
    const ligne = screen.getByRole('link', { name: 'Dakar Immo' }).closest('p')!.parentElement!;
    expect(within(ligne).getByText('Téléphone vérifié')).toBeInTheDocument();
    expect(within(ligne).queryByText('Sokhna Gueye')).toBeNull();
  });
});
