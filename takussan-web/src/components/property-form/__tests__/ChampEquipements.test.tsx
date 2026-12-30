import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PropertyFormValues } from '@/lib/schemas/property';
import { withIntl } from '@/test/intl';
import type { Tag } from '@/types/tag';

import { ChampEquipements } from '../ChampEquipements';

/**
 * TCK-3382 (P286.02) — un catalogue ILLISIBLE (`null`) n'est pas un catalogue vide : les équipements choisis qu'il ne
 * nomme pas ne s'affichent pas, mais restent dans le formulaire, et le champ dit l'échec.
 */
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const tag = (id: number, name: string, slug: string): Tag => ({
  id, name, slug, status: 'approved', type: 'amenity', icon: null, color: null, description: null,
});
const CATALOGUE = [tag(1, 'Ascenseur', 'ascenseur'), tag(2, 'Balcon', 'balcon')];

function rendre(tags: readonly Tag[] | null, ids: number[], attaches?: readonly Tag[]) {
  const valeurs: { current: Partial<PropertyFormValues> } = { current: {} };
  function Harnais({ catalogue }: { readonly catalogue: readonly Tag[] | null }) {
    const form = useForm<PropertyFormValues>({
      defaultValues: { tag_ids: ids, tag_names: ['Hammam'] } as unknown as PropertyFormValues,
    });
    valeurs.current = form.watch();
    return <ChampEquipements form={form} tags={catalogue} attaches={attaches} label="Équipements" />;
  }
  const { rerender } = render(withIntl(<Harnais catalogue={tags} />));
  return { valeurs, relire: (catalogue: readonly Tag[]) => rerender(withIntl(<Harnais catalogue={catalogue} />)) };
}

beforeEach(() => refresh.mockReset());

describe('ChampEquipements — le catalogue illisible', () => {
  it('retirer un nom proposé garde les équipements que le catalogue n’a pas pu nommer', async () => {
    const { valeurs } = rendre(null, [1, 2]);
    await userEvent.click(screen.getByRole('button', { name: /Hammam/ }));
    expect(valeurs.current.tag_names).toEqual([]);
    expect(valeurs.current.tag_ids).toEqual([1, 2]);
  });

  it('un équipement nommé (déjà rattaché au bien) se retire, l’autre reste', async () => {
    const { valeurs } = rendre(null, [1, 2], [CATALOGUE[0]!]);
    await userEvent.click(screen.getByRole('button', { name: /Ascenseur/ }));
    expect(valeurs.current.tag_ids).toEqual([2]);
  });

  it('le champ dit l’échec, « Réessayer » relit la page, et le catalogue relu rend les étiquettes', async () => {
    const { relire } = rendre(null, [1, 2]);
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    relire(CATALOGUE);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Ascenseur')).toBeInTheDocument();
    expect(screen.getByText('Balcon')).toBeInTheDocument();
  });

  it('catalogue LU : aucun échec, et un équipement qu’il ne sert plus tombe toujours à l’écriture', async () => {
    const { valeurs } = rendre(CATALOGUE, [1, 99]);
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Hammam/ }));
    expect(valeurs.current.tag_ids).toEqual([1]);
  });
});
