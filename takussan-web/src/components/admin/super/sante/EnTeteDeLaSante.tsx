'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { RotateCw } from 'lucide-react';
import { useState } from 'react';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';
import { Button } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { clesDeLaSante, optionsDeLaSante, relancerLesSondes } from '@/lib/queries/super-admin-sante';
import { cn } from '@/lib/utils';

const ONGLET_DES_ECHECS = '/super-admin/system/jobs';
const ONGLET_DU_PLANIFICATEUR = '/super-admin/system/scheduler';

/** Le téléphone de la console : sous `md` (`JournalDesAlertes`, même requête). */
export const REQUETE_TELEPHONE = '(width < 48rem)';

/**
 * TCK-3072 (passe de fidélité) — le sous-titre de Santé, suivi de la pastille du niveau quand l'opérateur n'est pas
 * `super_admin` (« Lecture », « Support ») : la maquette la pose là, comme « Vitesse du site ».
 */
export function SousTitreDeLaSante({ texte }: { readonly texte: string }) {
  const { level } = usePlatformAbilities();
  return (
    <span className="flex flex-wrap items-center gap-2">
      {texte}
      {level && level !== 'super_admin' ? <PastilleDeNiveau niveau={level} /> : null}
    </span>
  );
}

/**
 * TCK-3072 — les onglets de Santé (État · Tâches en échec · Planificateur), lus dans l'inventaire par `SousNavigation`
 * et filtrés par geste : « Tâches en échec » n'existe qu'au `super_admin`.
 *
 *  · le **compteur** de « Tâches en échec » = `meta.total` des groupes — lu au `super_admin` SEUL : sans le geste,
 *    aucune requête ne part (`enabled`) ;
 *  · le **point** de « Planificateur » = `meta.late + meta.failed > 0` (rouge s'il y a un échec, ambre sinon).
 *
 * Mêmes clés que les onglets eux-mêmes (`optionsDeLaSante`) : une seule lecture quand la page est montée.
 */
export function OngletsDeLaSante() {
  const t = useTranslations('superAdmin.sante.onglets');
  const superAdmin = usePeutAgir(GESTE_SUPER_ADMIN);
  const lecteur = usePeutAgir('platform.health.view');
  const groupes = useQuery(optionsDeLaSante.groupes(null, superAdmin));
  const planificateur = useQuery(optionsDeLaSante.planificateur(lecteur));

  const total = superAdmin ? groupes.data?.meta.total : undefined;
  const meta = planificateur.data?.meta;
  const aRegarder = meta ? meta.late + meta.failed : 0;

  return (
    <SousNavigation
      aria={t('aria')}
      pastilles={{
        [ONGLET_DES_ECHECS]:
          total !== undefined && total > 0 ? (
            <span
              data-testid="compteur-des-echecs"
              className="inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-primary/12 px-1.5 text-[0.6875rem] leading-none font-semibold text-primary tabular-nums"
            >
              <span aria-hidden="true">{total}</span>
              <span className="sr-only">{t('echecs', { count: total })}</span>
            </span>
          ) : null,
        [ONGLET_DU_PLANIFICATEUR]:
          aRegarder > 0 ? (
            <span
              data-testid="point-du-planificateur"
              className={cn('size-2 rounded-full', meta && meta.failed > 0 ? 'bg-destructive' : 'bg-warning')}
            >
              <span className="sr-only">{t('aRegarder', { count: aRegarder })}</span>
            </span>
          ) : null,
      }}
    />
  );
}

/**
 * La relance des sondes (`POST admin/health/refresh`, `super_admin`) : la réponse — l'instantané neuf — est écrite
 * sous la clé de la santé, que la coque lit aussi (le point suit). Un 429 dit « Réessayez dans N s » ; rien ne
 * repart seul.
 */
function useRelanceDesSondes() {
  const t = useTranslations('superAdmin.sante.entete');
  const client = useQueryClient();
  const messageErreur = useMessageErreurApi();
  const [erreur, setErreur] = useState<string | null>(null);
  const relance = useMutation({
    mutationFn: relancerLesSondes,
    onMutate: () => setErreur(null),
    onSuccess: (reponse) => {
      client.setQueryData(clesDeLaSante.etat(), reponse);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 429) {
        const secondes = err.retryAfter ?? Number(err.params.seconds ?? 0);
        setErreur(t('reessayerDans', { secondes: secondes > 0 ? secondes : 60 }));
        return;
      }
      setErreur(messageErreur(err, t('echecRelance')));
    },
  });
  return { relance, erreur };
}

/**
 * L'heure de la lecture (« À jour à 14:02 · sondes chaque minute » — UNE heure, `generated_at`) et « Relancer les
 * sondes » (`super_admin`). Au bureau dans l'en-tête de page ; au téléphone, au pied de l'onglet État : `place` dit
 * lequel des deux est rendu, l'autre ne rend rien — l'heure n'apparaît jamais deux fois.
 */
export function ActionsDeLaSante({ place = 'en-tete' }: { readonly place?: 'en-tete' | 'pied' }) {
  const t = useTranslations('superAdmin.sante.entete');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  const superAdmin = usePeutAgir(GESTE_SUPER_ADMIN);
  const lecteur = usePeutAgir('platform.health.view');
  const sante = useQuery(optionsDeLaSante.etat(lecteur));
  const { relance, erreur } = useRelanceDesSondes();

  if ((place === 'pied') !== telephone) return null;

  const genere = sante.data?.data.generated_at;
  const heure = sante.isPending
    ? t('lecture')
    : genere
      ? sante.isError
        ? t('derniereLecture', { heure: fmt.heure(genere) })
        : t(telephone ? 'aJourCourt' : 'aJour', { heure: fmt.heure(genere) })
      : null;

  return (
    <div
      data-testid="actions-de-la-sante"
      className={cn('flex items-center gap-3', place === 'pied' ? 'pb-2 text-[0.8125rem] text-muted-foreground' : 'flex-wrap')}
    >
      {heure ? (
        <span className={cn('tabular-nums', place === 'pied' ? 'flex-1' : 'text-[0.8125rem] text-muted-foreground')}>{heure}</span>
      ) : null}
      {superAdmin ? (
        <Button
          type="button"
          variant="outline"
          size={place === 'pied' ? 'lg' : 'sm'}
          className={cn(place === 'pied' && 'text-corps text-foreground')}
          disabled={relance.isPending}
          onClick={() => relance.mutate()}
        >
          <RotateCw className={cn(place === 'pied' ? 'size-4' : 'size-3.5', relance.isPending && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
          {relance.isPending ? t('relance') : t('relancer')}
        </Button>
      ) : null}
      {erreur ? (
        <p role="status" data-testid="erreur-de-relance" className="basis-full text-[0.8125rem] text-muted-foreground">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
