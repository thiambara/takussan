import { createHash } from 'node:crypto';

import type { NextRequest, NextResponse } from 'next/server';

import type { OAuthProvider } from '@/lib/auth';

/**
 * TCK-3351 (P277.03, ADR-0010, amendement du 2026-12-23) — le départ d'une connexion par un fournisseur, gardé par le
 * navigateur qui part. L'API vérifie que Takussan a émis le `state`, pas à qui : sans ce lien, l'adresse de retour
 * préparée par quelqu'un pour son propre compte connecterait à ce compte la personne qui l'ouvre.
 *
 * Seulement pour les route handlers `api/auth/oauth/{depart,retour}` : le navigateur ne lit pas ce cookie.
 */
const FOURNISSEURS: readonly OAuthProvider[] = ['google', 'facebook', 'apple'];

/** La durée de vie du `state` à l'API (`AbstractOAuthController`, `OAuthController` : 10 minutes). */
const DUREE_SECONDES = 600;

const CHEMIN = '/api/auth/oauth';

const nomDuCookie = (fournisseur: OAuthProvider) => `oauth_depart_${fournisseur}`;
const empreinte = (state: string) => createHash('sha256').update(state).digest('hex');

/** Le corps `{ provider, state }`, ou `null` s'il est illisible ou nomme un fournisseur inconnu. `state` peut être vide. */
export async function departDemande(request: NextRequest): Promise<{ provider: OAuthProvider; state: string } | null> {
  const corps = (await request.json().catch(() => null)) as { provider?: unknown; state?: unknown } | null;
  const provider = FOURNISSEURS.find((f) => f === corps?.provider);
  return provider && typeof corps?.state === 'string' ? { provider, state: corps.state } : null;
}

export function garderLeDepart(reponse: NextResponse, fournisseur: OAuthProvider, state: string): void {
  reponse.cookies.set(nomDuCookie(fournisseur), empreinte(state), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: CHEMIN,
    maxAge: DUREE_SECONDES,
  });
}

export function departReconnu(request: NextRequest, fournisseur: OAuthProvider, state: string): boolean {
  return state !== '' && request.cookies.get(nomDuCookie(fournisseur))?.value === empreinte(state);
}

export function oublierLeDepart(reponse: NextResponse, fournisseur: OAuthProvider): void {
  // Le chemin fait partie de l'identité du cookie : sans lui, l'effacement en viserait un autre.
  reponse.cookies.set(nomDuCookie(fournisseur), '', { path: CHEMIN, maxAge: 0 });
}
