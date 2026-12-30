import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

/** TCK-4095 — ouvre un sélecteur de date et vérifie qu'aucun jour du mois prochain ne s'y choisit. */
export async function attendreAucunJourAVenir(user: UserEvent, declencheur: HTMLElement): Promise<void> {
  await user.click(declencheur);
  await screen.findByRole('grid');
  await user.click(screen.getByRole('button', { name: /next month|mois suivant/i }));
  const jours = within(screen.getByRole('grid')).getAllByRole('button');
  // Les jours du mois affiché : la première semaine peut commencer par des jours déjà passés du mois courant.
  const dernier = jours[jours.length - 1];
  expect(jours.filter((j) => !j.closest('[data-outside]')).every((j) => (j as HTMLButtonElement).disabled)).toBe(true);
  expect(dernier).toBeDisabled();
}
