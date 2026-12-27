/**
 * Le bandeau de modération ne promet la mise en ligne que si elle a lieu (TCK-3357, P279.01, P279.02) :
 * l'approbation ne touche ni la visibilité ni la date de publication d'un bien.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { rendre } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';

import { PropertyModerationBanner } from '../PropertyModerationBanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const monter = (extra: object) =>
  rendre(
    <ToastProvider>
      <PropertyModerationBanner property={{ id: 12, ...extra } as unknown as PropertyDetail} />
    </ToastProvider>,
  );

describe('bien approuvé', () => {
  const approuve = { status: 'available', approved_at: '2026-12-24T10:00:00+00:00' };

  it('hors ligne : « pas encore en ligne »', () => {
    monter({ ...approuve, is_online: false });
    expect(screen.getByText('Bien approuvé, pas encore en ligne')).toBeInTheDocument();
    expect(screen.queryByText('Bien approuvé et publié')).toBeNull();
  });

  it('en ligne : le texte d’avant', () => {
    monter({ ...approuve, is_online: true });
    expect(screen.getByText('Bien approuvé et publié')).toBeInTheDocument();
  });
});

describe('bien en attente', () => {
  const PROMESSE = /Il sera en ligne dès qu’il sera approuvé/;

  it.each([
    ['privé', ['status_pending_review', 'private']],
    ['jamais publié', ['status_pending_review', 'not_published']],
  ])('%s : aucune mise en ligne promise', (_cas, offline_reasons) => {
    monter({ status: 'pending_review', is_online: false, offline_reasons });
    expect(screen.getByText('Votre bien est en cours de vérification.')).toBeInTheDocument();
    expect(screen.queryByText(PROMESSE)).toBeNull();
  });

  it('motifs non servis : l’écran ne sait pas, il ne promet rien', () => {
    monter({ status: 'pending_review', is_online: false });
    expect(screen.queryByText(PROMESSE)).toBeNull();
  });

  it('il ne lui manque que l’approbation : la promesse d’avant', () => {
    monter({ status: 'pending_review', is_online: false, offline_reasons: ['status_pending_review'] });
    expect(screen.getByText(PROMESSE)).toBeInTheDocument();
  });
});
