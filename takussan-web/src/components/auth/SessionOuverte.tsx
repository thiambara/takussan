'use client';

import type { ReactNode } from 'react';
import { LogIn } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useSeReconnecter } from '@/hooks/useSeReconnecter';

/**
 * TCK-3212 (P262.08) — la session coupée pendant que l'écran est ouvert (suspension, mot de passe réinitialisé,
 * « Fermer les sessions ») : l'invite à se reconnecter prend la place de la coque et de ce qu'elle affichait, que plus
 * personne n'est autorisé à lire ici. Montée par les deux espaces connectés, `/app` et la console ; une page publique
 * redevient seulement celle d'un visiteur.
 */
export function SessionOuverte({ children }: { readonly children: ReactNode }) {
  return useAuth().sessionFermee ? <SessionFermee /> : children;
}

function SessionFermee() {
  const t = useTranslations('errors.session');
  return (
    <main role="alert" data-slot="session-fermee" className="flex min-h-dvh items-center justify-center bg-background">
      <EmptyState
        variant="nue"
        icon={<LogIn className="size-6" strokeWidth={1.75} aria-hidden="true" />}
        title={t('titre')}
        action={
          <Button type="button" onClick={useSeReconnecter()}>
            {t('reconnecter')}
          </Button>
        }
      />
    </main>
  );
}
