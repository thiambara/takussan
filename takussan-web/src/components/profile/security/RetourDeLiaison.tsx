'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

import { finirDeLierAction } from '@/app/actions/linked-accounts';
import { retourOAuthReconnu, type OAuthProvider } from '@/lib/auth';
import { issueDuRefus, type IssueDeLiaison } from '@/lib/retour-de-liaison';

async function finir(provider: OAuthProvider | null, code: string | null, state: string | null): Promise<IssueDeLiaison> {
  if (!provider) return 'failed';
  // TCK-3351 — ce navigateur a-t-il demandé ce `state` ? L'empreinte s'efface dans tous les cas, retour annulé compris.
  const reconnu = await retourOAuthReconnu(provider, state ?? '');
  if (!code || !state) return 'cancelled';
  if (!reconnu) return 'failed';
  const resultat = await finirDeLierAction(provider, code, state);
  return resultat.ok ? 'linked' : issueDuRefus(resultat.code);
}

/** Finit la liaison, puis revient à « Comptes connectés » avec l'issue. */
export function RetourDeLiaison({ provider, code, state }: { readonly provider: OAuthProvider | null; readonly code: string | null; readonly state: string | null }) {
  const t = useTranslations('profile.security.linkedAccounts');
  const router = useRouter();
  // Le `code` ne s'échange qu'une fois, et l'effet repasse sous le Strict Mode.
  const traite = useRef(false);

  useEffect(() => {
    if (traite.current) return;
    traite.current = true;
    void finir(provider, code, state)
      .catch((): IssueDeLiaison => 'failed')
      .then((issue) => router.replace(`/app/profile/security?liaison=${issue}`));
  }, [provider, code, state, router]);

  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      {t('finishing')}
    </p>
  );
}
