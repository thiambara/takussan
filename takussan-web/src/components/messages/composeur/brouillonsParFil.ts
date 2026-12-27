'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { AttenteDuBrouillon, BrouillonRecu } from '../copilote/BrouillonDuComposeur';
import type { Personne } from './equipe';
import type { PieceEnAttente } from './PieceJointeDuComposeur';

/**
 * TCK-3795 (P331.01, ADR-0154 § 1) — ce qu'une personne prépare dans UNE conversation. Tout y est ensemble : le texte
 * d'une note sans sa destination partirait au client.
 */
export interface BrouillonDUnFil {
  readonly texte: string;
  /** Les personnes choisies par `@` ; seules celles dont `@Nom` reste dans le texte partent (`mentionsDuTexte`). */
  readonly choisies: readonly Personne[];
  /** La destination « Équipe » (TCK-2968). */
  readonly equipe: boolean;
  readonly piece: PieceEnAttente | null;
  /** L'image choisie est en cours de réduction. */
  readonly preparation: boolean;
  /** Le rang du dernier choix de pièce : une réduction finie après un autre choix ne le remplace pas. */
  readonly tour: number;
  /** Le refus d'une pièce, ou l'échec du dernier envoi, déjà dit en mots. */
  readonly refus: string | null;
  readonly envoiEnCours: boolean;
  /** Le brouillon du copilote (TCK-2978) : la demande en cours, et celui qui a rempli le champ. */
  readonly attente: AttenteDuBrouillon | null;
  readonly recu: BrouillonRecu | null;
}

const VIDE: BrouillonDUnFil = {
  texte: '',
  choisies: [],
  equipe: false,
  piece: null,
  preparation: false,
  tour: 0,
  refus: null,
  envoiEnCours: false,
  attente: null,
  recu: null,
};

export type Changement = Partial<BrouillonDUnFil> | ((avant: BrouillonDUnFil) => Partial<BrouillonDUnFil>);

/**
 * TCK-3918 (P336.02) — ce qui reste du champ une fois `envoye` parti : ce qui a été tapé pendant l'envoi, sans le texte
 * envoyé s'il est encore au début (sinon il partirait deux fois).
 */
export function resteApresEnvoi(champ: string, envoye: string): string {
  const reste = champ.trimStart();
  const parti = envoye.trim();
  return (reste.startsWith(parti) ? reste.slice(parti.length) : reste).trimStart();
}

/**
 * TCK-3918 — l'envoi reçu : le champ garde la suite, AVEC sa destination et ses mentions — une note gardée partirait
 * sinon au client. Vide, il revient à « Fil » (TCK-2968).
 */
export function apresEnvoi(envoye: string): (avant: BrouillonDUnFil) => Partial<BrouillonDUnFil> {
  return (avant) => {
    const texte = resteApresEnvoi(avant.texte, envoye);
    return { texte, envoiEnCours: false, ...(texte === '' ? { choisies: [], equipe: false } : {}) };
  };
}

export interface BrouillonsParFil {
  lire(fil: number): BrouillonDUnFil;
  ecrire(fil: number, changement: Changement): void;
  /** Le fil n'est plus à l'écran : sans texte, sa destination redevient « Fil » (TCK-2968). */
  quitter(fil: number): void;
  abonner(prevenir: () => void): () => void;
  /** Révoque les aperçus : la page se démonte. */
  liberer(): void;
}

export function creerBrouillonsParFil(): BrouillonsParFil {
  const brouillons = new Map<number, BrouillonDUnFil>();
  const abonnes = new Set<() => void>();
  const lire = (fil: number) => brouillons.get(fil) ?? VIDE;
  const ecrire = (fil: number, changement: Changement) => {
    const avant = lire(fil);
    const apres = { ...avant, ...(typeof changement === 'function' ? changement(avant) : changement) };
    if (avant.piece?.apercu && avant.piece.apercu !== apres.piece?.apercu) URL.revokeObjectURL(avant.piece.apercu);
    brouillons.set(fil, apres);
    abonnes.forEach((prevenir) => prevenir());
  };
  return {
    lire,
    ecrire,
    quitter: (fil) => {
      if (lire(fil).equipe && lire(fil).texte.trim() === '') ecrire(fil, { equipe: false, choisies: [] });
    },
    abonner: (prevenir) => {
      abonnes.add(prevenir);
      return () => abonnes.delete(prevenir);
    },
    liberer: () => {
      brouillons.forEach(({ piece }) => piece?.apercu && URL.revokeObjectURL(piece.apercu));
      brouillons.clear();
    },
  };
}

/**
 * Les brouillons de cette page, en mémoire seulement : recharger les oublie, changer de compte aussi. À tenir AU-DESSUS
 * de `ChatView`, que le retour à la liste démonte (téléphone, widget).
 */
export function useBrouillonsParFil(): BrouillonsParFil {
  const { user } = useAuth();
  const compte = user?.id ?? null;
  const [tenus, setTenus] = useState(() => ({ compte, brouillons: creerBrouillonsParFil() }));
  if (tenus.compte !== compte) setTenus({ compte, brouillons: creerBrouillonsParFil() });
  const { brouillons } = tenus;
  useEffect(() => () => brouillons.liberer(), [brouillons]);
  return brouillons;
}

/** Le brouillon d'un fil, et son écriture : elle vise CE fil, même après qu'on l'a quitté (un envoi, une réduction). */
export function useBrouillonDuFil(brouillons: BrouillonsParFil, fil: number) {
  const lire = () => brouillons.lire(fil);
  const brouillon = useSyncExternalStore(brouillons.abonner, lire, lire);
  const ecrire = useCallback((changement: Changement) => brouillons.ecrire(fil, changement), [brouillons, fil]);
  useEffect(() => () => brouillons.quitter(fil), [brouillons, fil]);
  return [brouillon, ecrire] as const;
}
