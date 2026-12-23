'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { ContinuerApresVerification } from '@/components/auth/ContinuerApresVerification';
import { RelireLeCompteAuMontage } from '@/components/auth/RelireLeCompteAuMontage';
import { ErrorState } from '@/components/feedback';
import { Button, buttonVariants } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError, apiRequest } from '@/lib/api';
import { avecRedirection } from '@/lib/redirection-interne';
import { cn } from '@/lib/utils';

const TAILLE = 'w-full rounded-full h-11 text-base font-semibold';
// Un lien stylé en bouton, et non un `<button>` DANS un `<a>` : deux éléments interactifs imbriqués, c'est deux
// arrêts de tabulation pour une seule action, et un HTML invalide.
const CTA = cn(buttonVariants(), TAILLE);

type Etat = { readonly kind: 'aConfirmer'; readonly erreur?: unknown } | { readonly kind: 'envoi' | 'verifiee' | 'refusee' };

/**
 * TCK-3184 (P264.04) — « Confirmer mon adresse » : la vérification part d'un geste, en `POST`, jamais du rendu de la
 * page. Un 403 dit le lien expiré ou faux ; toute autre erreur laisse le bouton, le lien vaut encore.
 */
export function ConfirmerLAdresse({
  chemin,
  connecte,
  vers,
}: {
  /** Le chemin signé de l'API, requête comprise. */
  readonly chemin: string;
  readonly connecte: boolean;
  readonly vers: '/onboarding/intention' | '/auth/login';
}) {
  const t = useTranslations('auth.verifyEmailLink');
  const locale = useLocale();
  const messageErreur = useMessageErreurApi();
  const [etat, setEtat] = useState<Etat>({ kind: 'aConfirmer' });

  const confirmer = async () => {
    setEtat({ kind: 'envoi' });
    try {
      await apiRequest(chemin, { method: 'POST', locale });
      setEtat({ kind: 'verifiee' });
    } catch (erreur) {
      setEtat(erreur instanceof ApiError && erreur.status === 403 ? { kind: 'refusee' } : { kind: 'aConfirmer', erreur });
    }
  };

  if (etat.kind === 'verifiee') {
    return (
      <Ecran ton="bg-success/10 text-success" icone={<CheckCircle2 className="size-7" />} titre={t('successTitle')} texte={t('successBody')}>
        {/* TCK-2162 (P202.07) — le contexte de la session relit le compte : l'adresse y devient vérifiée. */}
        {connecte ? <RelireLeCompteAuMontage /> : null}
        {/* Vers l'intention d'origine quand ce navigateur l'a gardée (TCK-2606 : le lien s'ouvre souvent dans un
            autre onglet). */}
        <ContinuerApresVerification vers={vers} className={CTA}>
          {connecte ? t('successCta') : t('successCtaSignedOut')}
        </ContinuerApresVerification>
      </Ecran>
    );
  }

  if (etat.kind === 'refusee') {
    return (
      <Ecran ton="bg-destructive/10 text-destructive" icone={<AlertTriangle className="size-7" />} titre={t('failureTitle')} texte={t('failureBody')}>
        {/* Renvoyer un lien exige le compte : sans session, on passe par la connexion. */}
        <Link href={connecte ? '/auth/verify-email' : avecRedirection('/auth/login', '/auth/verify-email')} className={CTA}>
          {t('failureCta')}
        </Link>
      </Ecran>
    );
  }

  const envoi = etat.kind === 'envoi';
  return (
    <Ecran ton="bg-secondary text-primary-deep" icone={<MailCheck className="size-7" />} titre={t('confirmTitle')} texte={t('confirmBody')}>
      {etat.kind === 'aConfirmer' && etat.erreur !== undefined ? (
        <ErrorState className="mb-4" message={messageErreur(etat.erreur, t('confirmError'))} />
      ) : null}
      <Button type="button" className={TAILLE} disabled={envoi} onClick={() => void confirmer()}>
        {envoi ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
        {envoi ? t('confirming') : t('confirmCta')}
      </Button>
    </Ecran>
  );
}

function Ecran({ ton, icone, titre, texte, children }: {
  readonly ton: string;
  readonly icone: ReactNode;
  readonly titre: string;
  readonly texte: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <div className={cn('mb-6 flex size-14 items-center justify-center rounded-full', ton)} aria-hidden="true">
        {icone}
      </div>
      {/* Le geste change l'écran sans changer de page : le titre l'annonce. */}
      <div role="status">
        <h1 className="mb-2 text-balance font-headline text-3xl font-bold tracking-tight md:text-4xl">{titre}</h1>
        <p className="mb-8 text-pretty text-sm leading-relaxed text-muted-foreground">{texte}</p>
      </div>
      {children}
    </div>
  );
}
