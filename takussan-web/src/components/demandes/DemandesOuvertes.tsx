'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Checkbox } from '@/components/ui/checkbox';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { type MotifDeCloture, useCloreUneDemande } from '@/lib/queries/demandes-ouvertes';
import type { DemandeOuverte } from '@/types/demande-ouverte';

/** TCK-3775 — un séjour confirmé se lit et ne se clôt pas d'ici. */
export const seClot = (d: DemandeOuverte) => d.type === 'visite' || d.gesture !== null;

const CLE_DU_MOTIF = { property_allocated: 'attribue', property_sold: 'vendu', property_unavailable: 'indisponible' } as const;

const cleDe = (d: DemandeOuverte) => `${d.type}-${d.id}`;

/**
 * TCK-3540 (P300.07 et P300.08, validé sur délégation) — les demandes que l'agent COCHE, closes une par une. Aucune n'est cochée
 * d'avance. Une demande close quitte la liste sans attendre sa relecture ; un refus se dit sous sa ligne, qui reste cochée.
 * TCK-4091 (P391.04) — `code` : le motif que chaque personne reçoit ; {@link ListeDesDemandes} le dit avant l'envoi.
 */
export function useDemandesOuvertes(demandes: readonly DemandeOuverte[], code: MotifDeCloture['code']) {
  const t = useTranslations('demandesOuvertes');
  const messageErreur = useMessageErreurApi();
  const clore = useCloreUneDemande();
  const motif = t(`motifs.${CLE_DU_MOTIF[code]}`);
  const [cochees, setCochees] = useState<readonly string[]>([]);
  const [closes, setCloses] = useState<readonly string[]>([]);
  const [refus, setRefus] = useState<Readonly<Record<string, string>>>({});
  const [enCours, setEnCours] = useState(false);

  const visibles = demandes.filter((d) => !closes.includes(cleDe(d)));
  const choisies = visibles.filter((d) => cochees.includes(cleDe(d)));

  /** Rend `true` quand tout ce qui était coché est clos. */
  const cloreLesCochees = async (): Promise<boolean> => {
    const echecs: Record<string, string> = {};
    setRefus({});
    setEnCours(true);
    for (const demande of choisies) {
      try {
        await clore.mutateAsync({ demande, motif: { code, texte: motif } });
        setCloses((avant) => [...avant, cleDe(demande)]);
      } catch (e) {
        echecs[cleDe(demande)] = messageErreur(e, t('echec'));
      }
    }
    setRefus(echecs);
    setEnCours(false);
    return Object.keys(echecs).length === 0;
  };

  const basculer = (d: DemandeOuverte) =>
    setCochees((avant) => (avant.includes(cleDe(d)) ? avant.filter((c) => c !== cleDe(d)) : [...avant, cleDe(d)]));

  /** Au moins une demande a été close depuis l'ouverture de la liste. */
  const dejaCloses = closes.length > 0;

  return { visibles, choisies, motif, dejaCloses, refus, enCours, basculer, cloreLesCochees };
}

/** La liste à cocher ; l'appelant porte le bouton. */
export function ListeDesDemandes({ etat, desactive = false }: { readonly etat: ReturnType<typeof useDemandesOuvertes>; readonly desactive?: boolean }) {
  const t = useTranslations('demandesOuvertes');
  const f = useFormatteurs();
  const quand = (d: DemandeOuverte): string => {
    if (d.type === 'reservation') {
      const jour = { day: 'numeric', month: 'short' } as const;
      return d.start_date && d.end_date ? t('quandSejour', { debut: f.date(d.start_date, jour), fin: f.date(d.end_date, jour) }) : '';
    }
    if (!d.scheduled_at) return '';
    if (d.preferred_window) return t('quandTranche', { jour: f.jourMois(d.scheduled_at), tranche: t(`tranches.${d.preferred_window}`) });
    return t('quandHeure', { jour: f.jourMois(d.scheduled_at), heure: f.heure(d.scheduled_at) });
  };
  const liste = (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {etat.visibles.map((d) => {
        const cle = cleDe(d);
        const texte = (
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate font-medium text-foreground">{t(`ligne.${d.type === 'visite' ? d.type : d.kind}`, { nom: d.name ?? t('sansNom') })}</span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {[quand(d), t(d.type === 'reservation' && d.status === 'confirmed' ? 'statut.accepted' : `statut.${d.status}`)].filter(Boolean).join(' · ')}
            </span>
            {etat.refus[cle] ? (
              <span role="alert" className="block text-xs text-destructive">
                {etat.refus[cle]}
              </span>
            ) : null}
          </span>
        );
        if (!seClot(d)) {
          return (
            <li key={cle} className="flex min-h-11 items-center gap-3 px-3 py-2">
              {texte}
              <Link href={`/app/bookings/${d.id}`} className="flex-none text-sm font-medium text-primary underline-offset-4 hover:underline">
                {t('voir')}
              </Link>
            </li>
          );
        }
        return (
          <li key={cle}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
              <Checkbox
                checked={etat.choisies.includes(d)}
                onCheckedChange={() => etat.basculer(d)}
                disabled={desactive || etat.enCours}
              />
              {texte}
            </label>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="space-y-2">
      {etat.visibles.some(seClot) ? <p className="text-sm text-muted-foreground">{t('motifTransmis', { motif: etat.motif })}</p> : null}
      {liste}
    </div>
  );
}
