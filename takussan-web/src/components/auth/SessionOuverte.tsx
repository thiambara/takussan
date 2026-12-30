'use client';

import type { ReactNode } from 'react';
import { LogIn } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { hrefConnexionPour } from '@/components/auth/lien-connexion';
import { EmptyState } from '@/components/feedback';
import { CouvertureDePage } from '@/components/layout/CouvertureDePage';
import { buttonVariants } from '@/components/ui/button';
import { CompteDeLaPageRecouverte, useAuth, type MotifDeFermeture } from '@/context/AuthContext';
import { useRepriseDeSession } from '@/hooks/useRepriseDeSession';

const TITRE = 'session-fermee-titre';

/**
 * TCK-3212 (P262.08) — la session coupée pendant que l'écran est ouvert (suspension, mot de passe réinitialisé,
 * « Fermer les sessions ») : l'invite à se reconnecter recouvre la coque et ce qu'elle affichait, que plus personne n'est
 * autorisé à lire ici. Montée par les deux espaces connectés, `/app` et la console ; une page publique redevient
 * seulement celle d'un visiteur.
 *
 * TCK-3722 (P316.02) — la page reste montée dessous, avec sa saisie : le même compte la retrouve, un autre reçoit une
 * page neuve ({@link useRepriseDeSession}). Rien n'est écrit sur le poste.
 */
export function SessionOuverte({ children }: { readonly children: ReactNode }) {
  useRepriseDeSession();
  const { sessionFermee } = useAuth();
  return (
    <>
      <CompteDeLaPageRecouverte>{children}</CompteDeLaPageRecouverte>
      {sessionFermee ? <SessionFermee motif={sessionFermee.motif} /> : null}
    </>
  );
}

/**
 * La connexion s'ouvre dans un AUTRE onglet : y naviguer ici démonterait la page, et toutes ses voies (code par SMS,
 * Google, second facteur) y sont déjà. Un lien natif, parce que la couverture tait les gestionnaires de React.
 */
function SessionFermee({ motif }: { readonly motif: MotifDeFermeture }) {
  const t = useTranslations('errors.session');
  const tCodes = useTranslations('auth.twoFactorGate');
  const requete = useSearchParams().toString();
  const page = `${usePathname()}${requete ? `?${requete}` : ''}`;
  return (
    <CouvertureDePage data-slot="session-fermee" aria-labelledby={TITRE}>
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          variant="nue"
          icon={<LogIn className="size-6" strokeWidth={1.75} aria-hidden="true" />}
          title={<span id={TITRE}>{t('titre')}</span>}
          description={
            <>
              {motif === 'codes-refuses' ? <span className="mb-1 block">{tCodes('sessionClosed')}</span> : null}
              {t('pageGardee')}
            </>
          }
          action={
            <a href={hrefConnexionPour(page)} target="_blank" rel="noopener" className={buttonVariants()}>
              {t('reconnecter')}
            </a>
          }
        />
      </div>
    </CouvertureDePage>
  );
}
