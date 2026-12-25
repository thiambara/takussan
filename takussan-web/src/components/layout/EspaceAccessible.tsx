'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DoorClosed } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMyProfiles } from '@/hooks/useProfiles';
import { useRetourDuCache } from '@/hooks/useRetourDuCache';
import { appelBff } from '@/lib/bff';
import { oublierLeCacheDEspace } from '@/lib/cache-d-espace';
import { estProfilPerdu } from '@/lib/profil-perdu';

/**
 * TCK-3210 (P262.04) — le profil que tient `AuthContext`, quand le compte ne le porte plus : la personne a été retirée
 * ou suspendue de l'agence pendant que l'écran était ouvert. `null` tant que rien ne le dit.
 *
 * Seule une lecture RÉUSSIE le dit, et jamais la première venue : la liste en cache peut dater d'avant le profil (un
 * espace ouvert à l'instant, dont la mise en page pose le profil). L'absence se confirme donc par une seconde lecture,
 * demandée aussitôt ; si celle-ci tombe en panne, la prochaine qui réussit la confirme.
 */
function useEspacePerdu(): boolean {
  const { activeProfileId } = useAuth();
  const { data, dataUpdatedAt, refetch } = useMyProfiles();
  const absent = activeProfileId !== null && data !== undefined && !data.data.some((p) => p.id === activeProfileId);
  const [doute, setDoute] = useState<{ readonly profil: string; readonly luA: number } | null>(null);
  // État ajusté pendant le rendu (patron React).
  if (absent && doute?.profil !== activeProfileId) setDoute({ profil: activeProfileId, luA: dataUpdatedAt });
  if (!absent && doute !== null) setDoute(null);

  useEffect(() => {
    if (absent) void refetch();
  }, [absent, activeProfileId, refetch]);

  return absent && doute?.profil === activeProfileId && dataUpdatedAt > doute.luA;
}

/** TCK-3208 (P262.01) — une écriture refusée parce que le profil est perdu : la coque le dit, et l'écran garde la saisie. */
function useDireLEcritureRefusee() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((evenement) => {
        if (evenement.type !== 'updated' || evenement.action.type !== 'error') return;
        const { error } = evenement.action;
        if (estProfilPerdu(error)) toast.add({ id: 'espace-perdu', title: messageErreur(error), type: 'error', timeout: 0 });
      }),
    [queryClient, toast, messageErreur],
  );
}

/**
 * Ce que `/app` montre tant que l'espace tenu est encore celui du compte ; sinon, l'état qui le remplace, coque
 * comprise : le menu et les listes de l'agence perdue se liraient, vides, comme des données effacées.
 *
 * Jamais de bascule muette vers une autre agence : la personne la demande.
 */
export function EspaceAccessible({ children }: { readonly children: ReactNode }) {
  useDireLEcritureRefusee();
  return useEspacePerdu() ? <EspacePerdu /> : children;
}

function EspacePerdu() {
  const t = useTranslations('profile.espacePerdu');
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const espaces = useMyProfiles().data?.data ?? [];
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState(false);
  useRetourDuCache(() => setEnCours(false));

  // Au montage, la coque vient d'être démontée : plus aucun écran ne relit ce qui est oublié ici.
  useEffect(() => {
    void oublierLeCacheDEspace(queryClient);
    void refreshUser();
  }, [queryClient, refreshUser]);

  /**
   * Le profil perdu quitte le cookie, puis la page se recharge EN ENTIER : la mise en page lie l'espace restant, ou
   * demande lequel quand il y en a plusieurs (`ChoixDEspace`).
   */
  const quitter = async () => {
    setEnCours(true);
    setEchec(false);
    try {
      await appelBff('/api/me/active-profile', { method: 'DELETE' });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/app');
    } catch {
      setEnCours(false);
      setEchec(true);
    }
  };

  return (
    <main role="alert" data-slot="espace-perdu" className="flex min-h-dvh items-center justify-center bg-background">
      <EmptyState
        variant="nue"
        icon={<DoorClosed className="size-6" strokeWidth={1.75} aria-hidden="true" />}
        title={t('titre')}
        description={echec ? t('echec') : undefined}
        action={
          <Button type="button" onClick={() => void quitter()} disabled={enCours}>
            {espaces.length > 0 ? t('choisir') : t('accueil')}
          </Button>
        }
      />
    </main>
  );
}
