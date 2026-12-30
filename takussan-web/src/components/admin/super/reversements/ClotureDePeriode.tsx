'use client';

import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { TriangleAlert } from 'lucide-react';

import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { EtatDeLecture, RecapitulatifDuGeste } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { aujourdhuiADakar } from '@/lib/finances/date-d-encaissement';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { closeAdminPlatformPayoutPeriod, previewAdminPlatformPayoutClose } from '@/lib/queries/super-admin';
import type { PlatformPayoutClosePreview } from '@/types/super-admin';

/**
 * TCK-3044 (audit 10, chantier B) — **clôturer une période en deux temps** :
 *
 *  1. « ce qui sera clôturé » : la fin de période (aujourd'hui par défaut), toutes les agences actives ou une seule
 *     (choisie par son nom) — rien n'est encore écrit ;
 *  2. l'aperçu (`POST close-period/preview`, une lecture) : agences, paiements, net, commission, agences écartées
 *     nommées avec leur motif ; puis « Clôturer et créer 5 reversements · 18 740 000 F CFA », sous second facteur.
 *
 * La clôture part avec l'empreinte de l'aperçu (`expected_fingerprint`) : si les paiements ont changé entre-temps,
 * l'API refuse (409 `platform_payout.preview_stale`) et l'aperçu recalculé est rendu, avec « Les paiements ont changé
 * depuis l'aperçu » — jamais un toast d'erreur. Aucun montant n'est calculé ici : ils viennent de l'aperçu.
 */

const PREVIEW_STALE = 'platform_payout.preview_stale';

interface ClotureDePeriodeProps {
  readonly ouvert: boolean;
  readonly surFermer: () => void;
  /** L'agence du filtre de la page, proposée par défaut. */
  readonly agenceParDefaut?: string;
  /** Après la création : l'appelant montre « À approuver ». */
  readonly surCree?: () => void;
}

export function ClotureDePeriode({ ouvert, surFermer, agenceParDefaut = '', surCree }: ClotureDePeriodeProps) {
  const t = useTranslations('superAdmin.reversements.cloture');
  const fmt = useFormatteurs();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [etape, setEtape] = useState<1 | 2>(1);
  const [finDePeriode, setFinDePeriode] = useState(() => aujourdhuiADakar());
  const [portee, setPortee] = useState<'toutes' | 'une'>(agenceParDefaut ? 'une' : 'toutes');
  const [agence, setAgence] = useState(agenceParDefaut);
  const [perime, setPerime] = useState(false);
  const fini = useRef(false);

  const agencyId = portee === 'une' && agence ? Number(agence) : null;
  const apercu = useQuery({
    queryKey: ['super-admin', 'payouts', 'apercu', { finDePeriode, agencyId }],
    queryFn: () => previewAdminPlatformPayoutClose({ period_end: finDePeriode, agency_id: agencyId }),
    enabled: ouvert && etape === 2,
    staleTime: 0,
    gcTime: 0,
  });

  const fermerTout = () => {
    setEtape(1);
    setPerime(false);
    surFermer();
  };

  const plan: PlatformPayoutClosePreview | undefined = apercu.data;
  const nbReversements = plan?.would_create.length ?? 0;
  const netGeste = plan?.totals.map((x) => fmt.montant(Number(x.net), x.currency)).join(' · ') ?? '';
  const verbe = nbReversements > 0 ? t('verbe', { count: nbReversements, net: netGeste }) : t('verbeRien');

  return (
    <>
      <Dialog open={ouvert && etape === 1} onOpenChange={(o) => (o ? undefined : fermerTout())}>
        <DialogContent className="sm:max-w-[35rem]" data-testid="cloture-etape-1">
          <DialogHeader>
            <DialogTitle>{t('titre')}</DialogTitle>
            <DialogDescription>{t('etape1')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="block text-[0.8125rem] font-medium">{t('finDePeriode')}</span>
              <DatePicker value={finDePeriode} onValueChange={setFinDePeriode} max={aujourdhuiADakar()} aria-label={t('finDePeriode')} buttonClassName="h-10" />
              <p className="text-detail text-muted-foreground">{t('finDePeriodeAide', { date: fmt.jourMois(finDePeriode) })}</p>
            </div>
            <div className="space-y-2">
              <span className="block text-[0.8125rem] font-medium" id="cloture-agences">{t('agences')}</span>
              <RadioGroup
                aria-labelledby="cloture-agences"
                value={portee}
                onValueChange={(v) => setPortee(v === 'une' ? 'une' : 'toutes')}
                className="flex flex-wrap gap-4"
              >
                <label className="flex items-center gap-2 text-[0.8125rem]">
                  <Radio value="toutes" />
                  {t('toutes')}
                </label>
                <label className="flex items-center gap-2 text-[0.8125rem]">
                  <Radio value="une" />
                  {t('une')}
                </label>
              </RadioGroup>
              {portee === 'une' ? (
                <AgencyCombobox value={agence} onChange={setAgence} label={t('agenceAria')} placeholder={t('agencePlaceholder')} />
              ) : null}
              <p className="text-detail text-muted-foreground">{t('agencesAide')}</p>
            </div>
            <p className="text-detail text-muted-foreground">{t('rienEcrit')}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={fermerTout}>
              {t('annuler')}
            </Button>
            <Button
              type="button"
              disabled={!finDePeriode || (portee === 'une' && !agence)}
              onClick={() => {
                setPerime(false);
                setEtape(2);
              }}
            >
              {t('voir')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecapitulatifDuGeste
        ouvert={ouvert && etape === 2}
        surChangementOuvert={(o) => {
          if (o) return;
          // Après la création, tout se ferme ; « Retour » revient à l'étape 1.
          if (fini.current) {
            fini.current = false;
            fermerTout();
            return;
          }
          setEtape(1);
        }}
        largeur={600}
        titre={t('titreApercu', { date: fmt.jourMois(finDePeriode) })}
        sousTitre={t('etape2')}
        effet={
          // Un aperçu d'argent qu'on n'a pas pu relire ne reste pas à l'écran : rien à garder, aucune saisie n'y vit.
          <EtatDeLecture chargement={apercu.isPending || apercu.isFetching} erreur={apercu.error} donnee={null} onRetry={() => void apercu.refetch()} lignesDeSquelette={3} classeDeLigne="h-8">
            {plan ? <Apercu plan={plan} /> : null}
          </EtatDeLecture>
        }
        avertissement={
          perime && !apercu.isFetching ? <p data-testid="cloture-perime">{t('perime')}</p> : undefined
        }
        libelleConfirmer={verbe}
        libelleRenoncer={t('retour')}
        ton="primary"
        confirmerInactif={!plan || apercu.isFetching || nbReversements === 0}
        surConfirmer={() =>
          closeAdminPlatformPayoutPeriod({
            period_end: finDePeriode,
            agency_id: agencyId,
            expected_fingerprint: plan?.fingerprint,
          })
        }
        surErreur={(erreur) => {
          if (erreur instanceof ApiError && erreur.status === 409 && erreur.codeMetier === PREVIEW_STALE) {
            setPerime(true);
            void apercu.refetch();
            return true;
          }
          return false;
        }}
        surSucces={(resultat) => {
          fini.current = true;
          const n = resultat.data.length;
          toast.add({ title: n === 0 ? t('aucunCree') : t('crees', { count: n }), type: n === 0 ? 'info' : 'success' });
          void queryClient.invalidateQueries({ queryKey: ['super-admin', 'payouts'] });
          surCree?.();
        }}
      />
    </>
  );
}

function Apercu({ plan }: { readonly plan: PlatformPayoutClosePreview }) {
  const t = useTranslations('superAdmin.reversements.cloture');
  const fmt = useFormatteurs();
  if (plan.would_create.length === 0 && plan.excluded.length === 0) {
    return <p data-testid="cloture-rien">{t('rien')}</p>;
  }
  const paiements = plan.totals.reduce((n, x) => n + x.payments_count, 0);
  const somme = (cle: 'net' | 'gross' | 'fee') => plan.totals.map((x) => fmt.montant(Number(x[cle]), x.currency)).join(' · ');
  return (
    <div className="space-y-3" data-testid="cloture-apercu">
      {plan.would_create.length > 0 ? (
        <>
          <div>
            <p className="text-[0.9375rem] font-semibold tabular-nums">
              {t('resume', { agences: plan.would_create.length, paiements, net: somme('net') })}
            </p>
            <p className="mt-0.5 text-[0.8125rem] tabular-nums text-muted-foreground">{t('resumeBrut', { brut: somme('gross'), commission: somme('fee') })}</p>
          </div>
          <table className="w-full table-fixed text-[0.8125rem]">
            <caption className="sr-only">{t('tableau')}</caption>
            <thead>
              <tr className="h-[1.875rem] text-[0.6875rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase">
                <th className="text-left font-semibold">{t('colAgence')}</th>
                <th className="w-[5rem] text-right font-semibold">{t('colPaiements')}</th>
                <th className="w-[7.5rem] text-right font-semibold">{t('colNet')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border border-t border-border">
              {plan.would_create.map((r) => (
                <tr key={r.agency.id} className="h-[2.125rem]">
                  <td className="truncate font-medium">{r.agency.name ?? t('agenceSansNom')}</td>
                  <td className="text-right tabular-nums text-muted-foreground">{fmt.nombre(r.payments_count)}</td>
                  <td className="text-right tabular-nums">{fmt.montantCourt(Number(r.net), r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {plan.excluded.length > 0 ? (
        <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/[0.06] px-3 py-2.5 text-[0.8125rem]" data-testid="cloture-ecartees">
          <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('ecartees', { count: plan.excluded.length })}</p>
            <ul className="mt-0.5 space-y-0.5">
              {plan.excluded.map((e) => (
                <li key={e.agency_id}>
                  {t('ecartee', { agence: e.agency?.name ?? t('agenceSansNom'), motif: t(`motifs.${e.reason}`) })}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      <p className="text-detail text-muted-foreground">{t('irreversible')}</p>
    </div>
  );
}
