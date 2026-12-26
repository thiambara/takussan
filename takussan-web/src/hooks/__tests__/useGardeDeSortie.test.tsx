import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { DialogueDeSortie } from '@/components/forms/DialogueDeSortie';
import { rendre } from '@/test/rendu';

import { useGardeDeSortie } from '../useGardeDeSortie';

/** TCK-3809 (P331.09, ADR-0154) — la garde commune : les liens et les gestes passent par la même demande. */
const journal: string[] = [];

function Banc() {
  const [saisie, setSaisie] = useState('');
  const { demander, ...sortie } = useGardeDeSortie(saisie !== '', () => {
    journal.push('abandonner');
    setSaisie('');
  });
  return (
    <>
      <input aria-label="Champ" value={saisie} onChange={(e) => setSaisie(e.target.value)} />
      <Link href="/app/ailleurs" onClick={(e) => { e.preventDefault(); journal.push('lien'); }}>Ailleurs</Link>
      <a href="?section=photos" onClick={(e) => { e.preventDefault(); journal.push('section'); }}>Photos</a>
      <button type="button" onClick={() => demander(() => journal.push('geste'))}>Autre objet</button>
      <DialogueDeSortie {...sortie} nombre={2} />
    </>
  );
}

const dialogue = () => screen.findByRole('dialog', { name: 'Quitter sans enregistrer ?' });
const CAS = [
  ['un lien', 'lien', () => screen.getByRole('link', { name: 'Ailleurs' })],
  ['un geste', 'geste', () => screen.getByRole('button', { name: 'Autre objet' })],
] as const;

describe('useGardeDeSortie', () => {
  beforeEach(() => {
    journal.length = 0;
  });

  it.each(CAS)('rien de modifié : %s part tout de suite', async (_nom, trace, cible) => {
    const user = userEvent.setup();
    rendre(<Banc />);
    await user.click(cible());
    expect(journal).toEqual([trace]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(CAS)('modifié : %s attend ; « Rester » garde, « Abandonner » remet la saisie puis le fait une fois', async (_nom, trace, cible) => {
    const user = userEvent.setup();
    rendre(<Banc />);
    await user.type(screen.getByLabelText('Champ'), 'x');

    await user.click(cible());
    expect(await dialogue()).toHaveTextContent('Vos 2 modifications ne sont pas enregistrées.');
    await user.click(screen.getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(journal).toEqual([]);
    expect(screen.getByLabelText('Champ')).toHaveValue('x');

    await user.click(cible());
    await dialogue();
    await user.click(screen.getByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(journal).toEqual(['abandonner', trace]);
    expect(screen.getByLabelText('Champ')).toHaveValue('');
  });

  it('modifié : un lien de section passe, et fermer la page prévient', async () => {
    const user = userEvent.setup();
    rendre(<Banc />);
    await user.type(screen.getByLabelText('Champ'), 'x');
    await user.click(screen.getByRole('link', { name: 'Photos' }));
    expect(journal).toEqual(['section']);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  });
});
