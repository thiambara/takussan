'use server';

import { getTranslations } from 'next-intl/server';

import { ApiError, refusDAction, type RefusDAction } from '@/lib/api';
import type { OAuthProvider } from '@/lib/auth';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';
import {
  comptesLies,
  detacherLeCompte,
  envoyerLeCodeDeLiaison,
  finirDeLier,
  partirLier,
  type ComptesLies,
  type PreuveDeLiaison,
} from '@/lib/linked-accounts';
import { getToken } from '@/lib/session';

/** P296.06 (TCK-3602) — « Comptes connectés » : le jeton se lit ici, le composant n'en voit que le résultat. */
type Resultat<T> = { ok: true; data: T } | ({ ok: false } & RefusDAction);

async function avecLeJeton<T>(geste: (token: string) => Promise<T>): Promise<Resultat<T>> {
  try {
    const token = await getToken();
    if (!token) throw new ApiError(401, { message: (await getTranslations('errors'))('missingToken') });
    return { ok: true, data: await geste(token) };
  } catch (err) {
    journaliserErreurInattendue('linked-accounts', err);
    const repli = (await getTranslations('serverActions.security'))('linkedAccountsFailed');
    return { ok: false, ...refusDAction(err, await getTranslations(), repli) };
  }
}

export async function comptesLiesAction(): Promise<Resultat<ComptesLies>> {
  return avecLeJeton(comptesLies);
}

export async function envoyerLeCodeDeLiaisonAction(): Promise<Resultat<{ codeApercu: string | null }>> {
  return avecLeJeton(envoyerLeCodeDeLiaison);
}

export async function partirLierAction(provider: OAuthProvider, preuve: PreuveDeLiaison): Promise<Resultat<{ redirect_url: string }>> {
  return avecLeJeton((token) => partirLier(token, provider, preuve));
}

export async function finirDeLierAction(provider: OAuthProvider, code: string, state: string): Promise<Resultat<null>> {
  return avecLeJeton(async (token) => {
    await finirDeLier(token, provider, code, state);
    return null;
  });
}

export async function detacherLeCompteAction(provider: OAuthProvider, preuve: PreuveDeLiaison): Promise<Resultat<null>> {
  return avecLeJeton(async (token) => {
    await detacherLeCompte(token, provider, preuve);
    return null;
  });
}
