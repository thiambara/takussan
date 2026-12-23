'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

import { hrefConnexionPour } from '@/components/auth/lien-connexion';

/** TCK-3212 (P262.08) — mène à la connexion, qui ramène à la page quittée, sa requête comprise. */
export function useSeReconnecter(): () => void {
  const router = useRouter();
  return useCallback(() => router.push(hrefConnexionPour(`${window.location.pathname}${window.location.search}`)), [router]);
}
