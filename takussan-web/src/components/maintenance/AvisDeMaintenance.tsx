'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { BarreDeMarque } from '@/components/brand/BarreDeMarque';
import { CouvertureDePage } from '@/components/layout/CouvertureDePage';
import { useAuth } from '@/context/AuthContext';
import type { MaintenanceStatusResponse, MaintenanceWindow } from '@/types/super-admin';
import { ContenuDeMaintenance } from './ContenuDeMaintenance';
import { CLE_DU_STATUT, useStatutDeMaintenance } from './useStatutDeMaintenance';

const ECRAN = '/maintenance';

/**
 * TCK-3460 (P294.04) — un arrêt complet (`down`) qui commence RECOUVRE la page ouverte au lieu de la quitter : elle
 * reste montée dessous, inerte, avec sa saisie. Avant, `router.replace('/maintenance')` l'emportait sans avertir.
 *
 * · Premier statut lu du document déjà `down` : la page vient d'être chargée, elle part sur `/maintenance` (TCK-218).
 * · Ensuite : l'avis. Il tient tant qu'un statut LU ne dit pas l'arrêt fini — pendant un déploiement le relais rend
 *   502, et « on ne sait pas » n'est pas « c'est rouvert ».
 * · À la fin : l'avis se retire, la page et ses requêtes se relisent.
 * · Le super-admin n'est ni envoyé ni recouvert : il doit pouvoir lever la fenêtre.
 */
export function AvisDeMaintenance() {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const { user } = useAuth();
  const [lu, setLu] = useState<MaintenanceStatusResponse | null>(null);
  const [etape, setEtape] = useState<'attente' | 'depart' | 'ouverte'>('attente');

  const arret = lu?.data.active && lu.data.window?.mode === 'down' ? lu.data.window : null;
  // Sous l'avis, une minute pour tous : la cadence de `/maintenance`, que ce visiteur aurait eue. Sinon, celle du
  // bandeau (TCK-1227).
  const { data, isFetched } = useStatutDeMaintenance(user || arret ? 60_000 : 300_000);
  const concerne = !(user?.roles?.includes('super_admin') ?? false) && pathname !== ECRAN;

  if (data && data !== lu) setLu(data);
  if (etape === 'attente' && isFetched) {
    setEtape(concerne && data?.data.active && data.data.window?.mode === 'down' ? 'depart' : 'ouverte');
  } else if (etape === 'depart' && pathname === ECRAN) {
    setEtape('ouverte');
  }

  useEffect(() => {
    if (etape === 'depart') router.replace(ECRAN);
  }, [etape, router]);

  const couvre = etape === 'ouverte' && concerne && arret !== null;
  const couvraitRef = useRef(false);
  useEffect(() => {
    if (couvre) {
      couvraitRef.current = true;
      return;
    }
    if (!couvraitRef.current) return;
    couvraitRef.current = false;
    router.refresh();
    void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== CLE_DU_STATUT[0] });
  }, [couvre, router, client]);

  return couvre ? <Couverture fenetre={arret} /> : null;
}

/** Rien ne s'y clique, la marque comprise : un lien quitterait la page qu'on garde. */
function Couverture({ fenetre }: { readonly fenetre: MaintenanceWindow }) {
  return (
    <CouvertureDePage
      data-avis-de-maintenance=""
      aria-labelledby="avis-de-maintenance-titre"
      aria-describedby="avis-de-maintenance-message"
    >
      <BarreDeMarque largeur="max-w-2xl" lien={false} />
      <div className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <section className="w-full max-w-xl rounded-xl bg-card p-6 text-center ring-1 ring-border sm:p-8">
          <ContenuDeMaintenance fenetre={fenetre} idDuTitre="avis-de-maintenance-titre" idDuMessage="avis-de-maintenance-message" />
        </section>
      </div>
    </CouvertureDePage>
  );
}
