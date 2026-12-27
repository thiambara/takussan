'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import { codeDoubleFacteur } from '@/lib/double-facteur';
import { natureDeLErreur } from '@/lib/nature-de-l-erreur';

/**
 * TCK-3166 — une fiche lue au serveur n'apprend pas seule qu'elle n'est plus lisible : ses blocs lus au
 * navigateur, si. Quand l'un d'eux passe d'une lecture réussie à un 403, la page se relit : son écran de refus
 * prend la place, ou, si elle reste lisible, `router.refresh()` garde l'état des composants, donc la saisie.
 *
 * Ne rend rien ; se monte n'importe où dans la fiche.
 *
 * Ce qui compte est la lecture, pas l'erreur : `enCours` tient celles qui sont parties d'un bloc déjà lu. La
 * relecture le vide, parce qu'elle juge aussi celles qui étaient en vol — plusieurs blocs refusés ensemble n'en
 * font partir qu'une.
 *
 * P316.06 (TCK-3716) — un 403 de second facteur ne dit rien de la fiche : la page relue partait vers l'enrôlement, et
 * la saisie avec elle. L'écriture suivante l'ouvre sur place (`GardeDoubleFacteur`).
 */
export function RelireAuRefus() {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    const cache = queryClient.getQueryCache();
    // Les relectures déjà parties : un bloc monté avant nous, sur une réponse gardée d'une visite précédente.
    const enCours = new Set(
      cache
        .findAll({ fetchStatus: 'fetching' })
        .filter((q) => q.state.status === 'success')
        .map((q) => q.queryHash),
    );
    return cache.subscribe((evenement) => {
      if (evenement.type !== 'updated') return;
      const { query, action } = evenement;
      if (action.type === 'fetch') {
        if (query.state.status === 'success') enCours.add(query.queryHash);
      } else if (action.type === 'success') {
        enCours.delete(query.queryHash);
      } else if (action.type === 'error') {
        if (!enCours.delete(query.queryHash) || natureDeLErreur(action.error) !== 'refus') return;
        if (codeDoubleFacteur(action.error) !== null) return;
        enCours.clear();
        router.refresh();
      }
    });
  }, [queryClient, router]);
  return null;
}
