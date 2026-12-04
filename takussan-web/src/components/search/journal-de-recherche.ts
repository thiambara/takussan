'use client';

import { useEffect } from 'react';

import { urlApiPublique } from '@/lib/api';

/**
 * TCK-3019 (ADR-0088 § 8, amendement du 2026-11-29) — le NAVIGATEUR déclare au journal des recherches la
 * recherche qu'il a affichée ; l'API ne journalise plus au service. Patron : la déclaration des
 * emplacements sponsorisés (TCK-2569, `components/boost/impressions-affichees.ts`).
 *
 * Pourquoi : la liste publique est rendue par le serveur du front, depuis un cache PARTAGÉ (TCK-3019),
 * et le client reprend cette graine sans rappeler l'API. L'IP et l'agent de cet appel ne sont pas ceux
 * du visiteur. La réponse porte donc `meta.journal`, un jeton signé qui ne dépend que de son contenu,
 * et c'est le navigateur qui le déclare, avec son IP et son agent (robots déclarés écartés par l'API).
 *
 * - **Une fois par document et par jeton** : l'ensemble `declares` vit le temps du document. Le jeton
 *   vient indifféremment de la graine du serveur ou d'un appel du client.
 * - **Sans bloquer** : `keepalive`, sans identifiants, réponse ignorée (204 toujours).
 * - **Corps de formulaire** (`jeton=…`) : une requête « simple », sans pré-vérification CORS. Rien
 *   d'autre que le jeton que l'API vient de servir.
 */
const declares = new Set<string>();

/** Déclare une recherche affichée ; sans effet sur un jeton vide ou déjà déclaré dans ce document. */
export function declarerRecherche(jeton: string | null | undefined): void {
  if (typeof jeton !== 'string' || jeton === '' || declares.has(jeton)) return;
  declares.add(jeton);
  try {
    fetch(urlApiPublique('/public/properties/search-journal'), {
      method: 'POST',
      body: new URLSearchParams({ jeton }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Un compteur n'a rien à dire au visiteur : une recherche non comptée n'est pas une panne.
    });
  } catch {
    // idem : `fetch` absent ou qui lève à l'appel.
  }
}

/** Pour les tests : oublie les déclarations du document. */
export function reinitialiserLesRecherchesDeclarees(): void {
  declares.clear();
}

/** La page 1 de la liste affichée : déclare son jeton de journal (`meta.journal`), s'il y en a un. */
export function useDeclarationDeRecherche(jeton: string | null | undefined): void {
  useEffect(() => {
    declarerRecherche(jeton);
  }, [jeton]);
}
