'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Pagination } from '@/components/console/Pagination';
import { EchecDeLecture } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Locale } from '@/i18n/config';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { formatCurrency, formatDate } from '@/lib/format';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { useReprisesEnCours, useSolderUneReprise } from '@/lib/queries/payments';
import type { RepriseEnCours } from '@/types/invoice';

/** D'où vient la somme due : une pièce remboursée, ou la commission d'une somme que le bailleur a reçue lui-même (P351.01). */
const ORIGINES: Record<RepriseEnCours['part'], string> = {
  payment: 'originePiece',
  late_fee: 'originePenalite',
  commission: 'origineCommission',
  late_fee_commission: 'origineCommission',
};

/**
 * TCK-4012 (P346.04 ; ADR-0039, amendement du 2026-10-24, point 2.9) — ce que des bailleurs doivent encore à l'agence
 * après le remboursement d'une pièce déjà reversée. Le prochain reversement l'absorbe ; ce que le bailleur a rendu
 * autrement se solde ici, avec une note. Sans reprise en cours, la section n'existe pas.
 *
 * À monter pour qui tient `payouts.create` : l'API refuse la liste aux autres.
 */
export function ReprisesEnCours() {
  const t = useTranslations('payments.reprisesEnCours');
  const locale = useLocale() as Locale;
  const titre = useId();
  const [page, setPage] = useState(1);
  const [aSolder, setASolder] = useState<RepriseEnCours | null>(null);
  useLecturesDuServeur();
  const lecture = useReprisesEnCours(page);
  useAttendreLesLectures();
  const reprises = lecture.data?.data ?? [];
  const meta = lecture.data?.meta;

  // Soldée, la dernière reprise de la dernière page laisse une page vide derrière elle.
  if (meta && page > meta.last_page) setPage(meta.last_page);
  if (lecture.data === undefined) return <EchecDeLecture lectures={[lecture]} message={t('lectureEchouee')} />;
  if (meta?.total === 0) return null;

  return (
    <section aria-labelledby={titre} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="space-y-1">
        <h2 id={titre} className="text-base font-semibold text-foreground">
          {t('titre')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>
      <ul className="divide-y divide-border">
        {reprises.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm text-foreground">
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium">{r.landlord_name ?? t('bailleurSansNom')}</p>
              <p className="text-xs text-muted-foreground">
                {t(ORIGINES[r.part] ?? 'originePiece', { bien: r.property_title ?? r.lease_reference ?? r.booking_reference ?? '—', date: formatDate(r.refunded_at, locale) })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-right tabular-nums">
                <span className="font-semibold">{t('resteDu', { montant: formatCurrency(r.remaining, locale, { currency: r.currency }) })}</span>
                {r.remaining < r.amount ? (
                  <span className="block text-xs text-muted-foreground">{t('surMontant', { montant: formatCurrency(r.amount, locale, { currency: r.currency }) })}</span>
                ) : null}
              </p>
              {r.abilities.settle ? (
                <Button type="button" size="sm" variant="outline" aria-label={t('solderDe', { bailleur: r.landlord_name ?? t('bailleurSansNom') })} onClick={() => setASolder(r)}>
                  {t('solder')}
                </Button>
              ) : r.held_by_payout ? (
                <p className="max-w-56 text-xs text-muted-foreground">{t('surUnReversement')}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {meta ? <Pagination page={meta.current_page} lastPage={meta.last_page} onChange={setPage} /> : null}
      {aSolder ? <SolderLaReprise key={aSolder.id} reprise={aSolder} fermer={() => setASolder(null)} /> : null}
    </section>
  );
}

function SolderLaReprise({ reprise, fermer }: { readonly reprise: RepriseEnCours; readonly fermer: () => void }) {
  const t = useTranslations('payments.reprisesEnCours');
  const locale = useLocale() as Locale;
  const messageErreur = useMessageErreurApi();
  const solder = useSolderUneReprise();
  const champ = useId();
  const [note, setNote] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const confirmer = async () => {
    setErreur(null);
    try {
      await solder.mutateAsync({ id: reprise.id, note: note.trim() });
      fermer();
    } catch (e) {
      setErreur(messageErreur(e, t('echec')));
    }
  };

  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && fermer()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('dialogue.titre')}</DialogTitle>
          <DialogDescription>
            {t('dialogue.consequence', {
              bailleur: reprise.landlord_name ?? t('bailleurSansNom'),
              montant: formatCurrency(reprise.remaining, locale, { currency: reprise.currency }),
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={champ}>{t('dialogue.note')}</Label>
          <Textarea id={champ} profil="texte-long" rows={3} maxLength={2000} required placeholder={t('dialogue.noteExemple')} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {erreur ? (
          <p role="alert" className="text-sm text-destructive">
            {erreur}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={solder.isPending} onClick={fermer}>
            {t('dialogue.annuler')}
          </Button>
          <Button type="button" enAttente={solder.isPending} disabled={note.trim() === ''} onClick={() => void confirmer()}>
            {t('dialogue.confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
