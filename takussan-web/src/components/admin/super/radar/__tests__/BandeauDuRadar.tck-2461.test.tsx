import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { rendre } from '@/test/rendu';
import type { RadarDashboardResponse } from '@/types/radar';
import { BandeauDuRadar } from '../BandeauDuRadar';
import type { FiltreDesAnnonces } from '../annonces/vue';
import { MOTIFS_RADAR } from '../codes-radar';

/**
 * TCK-2461, réécrit par TCK-3065 pour le parcours complet : une case filtre la liste, la même recliquée ouvre toutes
 * les étapes ; l'échec se dit en rouge, la source disparue en ambre, un compte nul s'efface.
 */

function compteurs(partiel: Partial<RadarDashboardResponse['data']> = {}) {
  return {
    stages: { captured: 2, extracted: 4, reviewed: 2, contacted: 1, consented: 0, published: 7, extraction_failed: 3, duplicate: 0, discarded: 0, refused: 0, do_not_contact: 0, purged: 0 },
    pending_extraction: 1,
    follow_ups_due: 0,
    outreaches_awaiting: 0,
    source_gone_online: 2,
    ai: { spent_today_usd: '0.04', daily_budget_usd: '1.00', global_spent_today_usd: '0', global_daily_budget_usd: null, usd_to_xof: '600' },
    ...partiel,
  } as RadarDashboardResponse['data'];
}

function monter(filtre: FiltreDesAnnonces = 'extracted', donnees = compteurs()) {
  const onFiltre = vi.fn();
  rendre(<BandeauDuRadar compteurs={donnees} chargement={false} filtre={filtre} onFiltre={onFiltre} />);
  return { onFiltre, user: userEvent.setup() };
}

describe('Le bandeau du Radar (TCK-2461, TCK-3065)', () => {
  it('rend le parcours complet, dans l’ordre du travail, puis Échouées, Sources disparues et Extraction en attente', () => {
    monter();
    const cases = within(screen.getByTestId('radar-counters')).getAllByRole('button');
    expect(cases.map((c) => c.getAttribute('data-testid'))).toEqual([
      'radar-counter-extracted', 'radar-counter-reviewed', 'radar-counter-contacted', 'radar-counter-consented', 'radar-counter-published',
      'radar-counter-extraction_failed', 'radar-counter-source_gone', 'radar-counter-captured',
    ]);
    expect(screen.getByTestId('radar-counter-source_gone')).toHaveTextContent('Sources disparues2');
    expect(screen.getByTestId('radar-counter-captured')).toHaveTextContent('Extraction en attente2');
  });

  it('pose le filtre de l’étape ; la case pressée, recliquée, ouvre toutes les étapes', async () => {
    const { onFiltre, user } = monter();
    expect(screen.getByTestId('radar-counter-extracted')).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByTestId('radar-counter-source_gone'));
    expect(onFiltre).toHaveBeenLastCalledWith('source_gone');
    await user.click(screen.getByTestId('radar-counter-extracted'));
    expect(onFiltre).toHaveBeenLastCalledWith('all');
  });

  it('l’échec en rouge, la source disparue en ambre ; un compte nul s’efface', () => {
    monter('all', compteurs({ source_gone_online: 0 }));
    expect(within(screen.getByTestId('radar-counter-extraction_failed')).getByText('3')).toHaveClass('text-destructive');
    expect(within(screen.getByTestId('radar-counter-source_gone')).getByText('0')).toHaveClass('text-muted-foreground');
    expect(within(screen.getByTestId('radar-counter-consented')).getByText('0')).toHaveClass('text-muted-foreground');
  });

  it('une source disparue s’allume en ambre', () => {
    monter();
    expect(within(screen.getByTestId('radar-counter-source_gone')).getByText('2')).toHaveClass('text-warning');
  });
});

describe('Le refus d’une réclamation (TCK-2461)', () => {
  it('a son libellé : le code s’affichait brut dans la liste', () => {
    expect(MOTIFS_RADAR['radar.claim.declined']).toBe('claimDeclined');
  });
});
