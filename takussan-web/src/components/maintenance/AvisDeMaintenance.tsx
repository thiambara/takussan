'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { BarreDeMarque } from '@/components/brand/BarreDeMarque';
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

/** Ce qu'un geste sur l'avis dirait à la page : un appui « hors du panneau » le fermerait, `Échap` aussi. */
const EVENEMENTS_TUS = [
  'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend',
  'keydown', 'keyup', 'focusin', 'focusout', 'focus', 'blur',
] as const;

/**
 * La couverture : un `<dialog>` natif et modal. La couche supérieure du navigateur passe au-dessus de tout z-index et
 * rend inerte le document ENTIER, panneaux et dialogues déjà ouverts compris — ils sont portés hors de `{children}`, un
 * `inert` posé sur la page ne les toucherait pas.
 *
 * Rien ne s'y clique, la marque comprise : un lien quitterait la page qu'on garde.
 */
function Couverture({ fenetre }: { readonly fenetre: MaintenanceWindow }) {
  const ref = useRef<HTMLDialogElement>(null);

  // Une lecture refusée en 503 sous l'avis ferait passer la page en erreur, et démonterait sa saisie : les lectures
  // attendent la fin, comme hors ligne. Un `online` du navigateur reçu entre-temps ne les relance pas.
  useLayoutEffect(() => {
    const suspendre = () => {
      if (onlineManager.isOnline()) onlineManager.setOnline(false);
    };
    suspendre();
    const desabonner = onlineManager.subscribe(suspendre);
    return () => {
      desabonner();
      onlineManager.setOnline(navigator.onLine);
    };
  }, []);

  useLayoutEffect(() => {
    const dialogue = ref.current;
    if (!dialogue) return;
    const taire = (evenement: Event) => evenement.stopImmediatePropagation();
    // Avant l'ouverture et jusqu'après la fermeture : la page ne voit pas partir puis revenir son focus.
    EVENEMENTS_TUS.forEach((nom) => window.addEventListener(nom, taire, true));
    const garderOuvert = () => {
      if (!dialogue.open) dialogue.showModal();
    };
    garderOuvert();
    dialogue.addEventListener('close', garderOuvert);
    return () => {
      dialogue.removeEventListener('close', garderOuvert);
      dialogue.close();
      EVENEMENTS_TUS.forEach((nom) => window.removeEventListener(nom, taire, true));
    };
  }, []);

  return (
    <dialog
      ref={ref}
      data-avis-de-maintenance=""
      closedby="none"
      onCancel={(e) => e.preventDefault()}
      aria-labelledby="avis-de-maintenance-titre"
      aria-describedby="avis-de-maintenance-message"
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col overflow-y-auto bg-background text-foreground outline-none open:flex"
    >
      <BarreDeMarque largeur="max-w-2xl" lien={false} />
      <div className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <section className="w-full max-w-xl rounded-xl bg-card p-6 text-center ring-1 ring-border sm:p-8">
          <ContenuDeMaintenance fenetre={fenetre} idDuTitre="avis-de-maintenance-titre" idDuMessage="avis-de-maintenance-message" />
        </section>
      </div>
    </dialog>
  );
}
