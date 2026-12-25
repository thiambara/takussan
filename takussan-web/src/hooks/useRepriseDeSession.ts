'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/context/AuthContext';
import { chargerLaPage } from '@/lib/charger-la-page';

/** Entre deux relectures tant que l'onglet est visible : la reconnexion s'est faite dans une autre fenêtre. */
export const CADENCE_DE_REPRISE_MS = 10_000;

/** La page neuve d'un autre compte : sans la question « Quitter la page ? », sans la saisie que `reload()` rendrait,
 *  et sans laisser l'ancienne dans l'historique. */
function repartirAZero(): void {
  window.addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), { capture: true });
  chargerLaPage(`${window.location.pathname}${window.location.search}`);
}

/**
 * TCK-3722 (P316.02) — sous une session fermée, attend que la personne se reconnecte dans un autre onglet : le cookie de
 * session leur est commun.
 *
 * · Le même compte : l'espace que tenait l'onglet revient dans le cookie, que la connexion a effacé, puis la mise en page
 *   se relit. C'est elle qui donne le jeton neuf à `AuthProvider`, et la fermeture tombe.
 * · Un autre compte : la page se recharge en entier, rien de la première ne reste.
 *
 * Une fois la session revenue, les lectures refusées se refont.
 */
export function useRepriseDeSession(): void {
  const { sessionFermee, user, activeProfileId } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const attendu = sessionFermee?.compte?.id;
  const fermee = sessionFermee !== null;
  // La mise en page a déjà posé un compte, et la session reste fermée : c'est un autre.
  const autreCompte = fermee && user !== null;

  useEffect(() => {
    if (autreCompte) repartirAZero();
  }, [autreCompte]);

  useEffect(() => {
    if (!fermee) return;
    let enCours = false;
    let fini = false;
    const verifier = async () => {
      if (enCours || fini || document.visibilityState !== 'visible') return;
      enCours = true;
      try {
        const reponse = await fetch('/api/auth/me', { cache: 'no-store' });
        if (!reponse.ok || fini) return;
        const compte = (await reponse.json()) as { id?: number } | null;
        if (fini) return;
        if (compte?.id !== attendu) {
          fini = true;
          repartirAZero();
          return;
        }
        if (activeProfileId !== null) {
          // Refusé, l'espace n'est plus le sien : la mise en page le dira, comme à toute ouverture.
          await fetch('/api/me/active-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ profile_id: activeProfileId }),
          });
        }
        if (!fini) router.refresh();
      } catch {
        // Relais injoignable : le prochain passage recommence.
      } finally {
        enCours = false;
      }
    };
    const auRetour = () => void verifier();
    document.addEventListener('visibilitychange', auRetour);
    const minuteur = setInterval(auRetour, CADENCE_DE_REPRISE_MS);
    return () => {
      fini = true;
      document.removeEventListener('visibilitychange', auRetour);
      clearInterval(minuteur);
    };
  }, [fermee, attendu, activeProfileId, router]);

  const etaitFermee = useRef(false);
  useEffect(() => {
    if (fermee) {
      etaitFermee.current = true;
      return;
    }
    if (!etaitFermee.current) return;
    etaitFermee.current = false;
    void client.invalidateQueries();
  }, [fermee, client]);
}
