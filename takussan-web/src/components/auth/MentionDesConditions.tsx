'use client';

import { useTranslations } from 'next-intl';

import { LienLocalise } from '@/components/shared/LienLocalise';
import { ROUTES_LEGALES } from '@/lib/legal-routes';
import { cn } from '@/lib/utils';

const LIEN = 'underline underline-offset-2 hover:text-foreground';

/**
 * « En continuant, vous acceptez les conditions générales et la politique de confidentialité. » — à l'écran partout où
 * un geste peut ouvrir un compte sans case à cocher : le code par SMS (TCK-624) et le bouton social (P296.09,
 * TCK-3600). Une information, pas une preuve : `consent_proofs` ne s'écrit que sur une case cochée (ADR-0044).
 */
export function MentionDesConditions({ className }: { readonly className?: string }) {
  const t = useTranslations('auth.phoneLogin');
  return (
    <p className={cn('text-xs leading-relaxed text-muted-foreground text-pretty', className)}>
      {t.rich('termsNotice', {
        terms: (morceau) => (
          <LienLocalise href={ROUTES_LEGALES.terms} target="_blank" rel="noopener" className={LIEN}>
            {morceau}
          </LienLocalise>
        ),
        privacy: (morceau) => (
          <LienLocalise href={ROUTES_LEGALES.privacy} target="_blank" rel="noopener" className={LIEN}>
            {morceau}
          </LienLocalise>
        ),
      })}
    </p>
  );
}
