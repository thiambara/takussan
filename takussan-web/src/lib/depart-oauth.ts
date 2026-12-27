import { createHash } from 'node:crypto';

import type { NextRequest, NextResponse } from 'next/server';

import type { OAuthProvider } from '@/lib/auth';
import { COOKIE_DE_LIAISON } from '@/lib/retour-de-liaison';

/**
 * TCK-3351 (P277.03, ADR-0010, amendement du 2026-12-23) — le départ d'une connexion par un fournisseur, gardé par le
 * navigateur qui part. L'API vérifie que Takussan a émis le `state`, pas à qui : sans ce lien, l'adresse de retour
 * préparée par quelqu'un pour son propre compte connecterait à ce compte la personne qui l'ouvre.
 *
 * Seulement pour les route handlers `api/auth/oauth/{depart,retour}` : le navigateur ne lit pas ce cookie.
 */
const FOURNISSEURS: readonly OAuthProvider[] = ['google', 'facebook'];

/** La durée de vie du `state` à l'API (`AbstractOAuthController`, `OAuthController` : 10 minutes). */
const DUREE_SECONDES = 600;

const nomDuCookie = (fournisseur: OAuthProvider) => `oauth_depart_${fournisseur}`;
const empreinte = (state: string) => createHash('sha256').update(state).digest('hex');

interface Depart {
  readonly provider: OAuthProvider;
  readonly state: string;
  /** P296.06 (TCK-3602) — on part lier un compte depuis le profil, pas se connecter. */
  readonly liaison: boolean;
}

/** Le corps `{ provider, state }`, ou `null` s'il est illisible ou nomme un fournisseur inconnu. `state` peut être vide. */
export async function departDemande(request: NextRequest): Promise<Depart | null> {
  const corps = (await request.json().catch(() => null)) as { provider?: unknown; state?: unknown; liaison?: unknown } | null;
  const provider = FOURNISSEURS.find((f) => f === corps?.provider);
  return provider && typeof corps?.state === 'string' ? { provider, state: corps.state, liaison: corps.liaison === true } : null;
}

const OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: DUREE_SECONDES,
} as const;

export function garderLeDepart(reponse: NextResponse, { provider, state, liaison }: Depart): void {
  reponse.cookies.set(nomDuCookie(provider), empreinte(state), OPTIONS);
  if (liaison) reponse.cookies.set(COOKIE_DE_LIAISON, '1', OPTIONS);
  else reponse.cookies.delete(COOKIE_DE_LIAISON);
}

export function departReconnu(request: NextRequest, { provider, state }: Depart): boolean {
  return state !== '' && request.cookies.get(nomDuCookie(provider))?.value === empreinte(state);
}

export function oublierLeDepart(reponse: NextResponse, fournisseur: OAuthProvider): void {
  reponse.cookies.delete(nomDuCookie(fournisseur));
  reponse.cookies.delete(COOKIE_DE_LIAISON);
}
