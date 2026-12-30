'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { perimer, type FamilleEcrite } from '@/lib/queries/peremption';

interface OptionsDEcriture<R> {
  /**
   * Les objets écrits, ou ce que la réponse en dit (un lot) ; aucun pour une création ou une suppression : seules les
   * listes se périment.
   */
  readonly ids?: readonly number[] | ((resultat: R) => readonly number[]);
  /**
   * `false` : l'appelant relit la page lui-même. Quand il navigue aussitôt (une navigation annule la relecture en
   * attente : il relit APRÈS `push`), ou quand ce geste n'est qu'une étape d'un envoi qui se termine par une relecture.
   */
  readonly relirePage?: boolean;
}

/**
 * ADR-0150 — LE passage d'une action serveur qui écrit un bien, un client, un bailleur ou une agence :
 *
 * ```ts
 * const ecrire = useEcriture('bien');
 * const r = await ecrire(() => updatePropertyStatusAction(id, statut, espaceDeLOnglet()), { ids: [id] });
 * ```
 *
 * Réussie, elle périme les lectures de sa famille (`CLES_PERIMEES`) et relit la page serveur. Refusée ou levée, rien.
 */
export function useEcriture(famille: FamilleEcrite) {
  const client = useQueryClient();
  const router = useRouter();
  return async <R extends { readonly ok: boolean }>(
    action: () => Promise<R>,
    { ids, relirePage = true }: OptionsDEcriture<R> = {},
  ): Promise<R> => {
    const resultat = await action();
    if (resultat.ok) {
      void perimer(client, famille, typeof ids === 'function' ? ids(resultat) : ids);
      if (relirePage) router.refresh();
    }
    return resultat;
  };
}

/** Le même, pour une écriture qui part par `useMutation` : à appeler au succès. */
export function usePerimer() {
  const client = useQueryClient();
  return (famille: FamilleEcrite, ids?: readonly number[]) => perimer(client, famille, ids);
}
