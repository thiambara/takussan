'use client';

import { Building2, Phone, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { isReachable, telHref } from '@/components/crm/contact';
import { buttonVariants } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { direLesMontants, unMontantPositif } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { formaterTelephone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { MoyensHorsLigne, ResumeDuLoyer } from '@/types/invoice';

import { agencesAPayer, montantsDeLAgence, montantsDuResume } from './resume';

/**
 * TCK-2650 — « Comment payer à l'agence » : les moyens hors ligne que l'agence DÉCLARE
 * (`offline_payment`, `OfflinePaymentMeans` : Wave, Orange Money, virement, téléphone) et le montant
 * qui s'y règle (`parts.payable_at_agency`). Un moyen non déclaré ne s'invente pas : il n'a pas de ligne.
 * TCK-4077 — des baux chez plusieurs agences : un bloc par agence, son montant et SES moyens. Un seul
 * bloc y donnait le total de toutes avec le numéro Wave d'une seule.
 * Feuille du bas au téléphone, panneau à droite dès `md` (`FeuilleDuBas`).
 */
const LIEN_CONTOUR = buttonVariants({ variant: 'outline', size: 'lg' });

export function CommentPayerALAgence({
  resume,
  open,
  onOpenChange,
}: {
  readonly resume: ResumeDuLoyer;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('payments.locataire.agence');
  const f = useFormatteurs();
  const agences = agencesAPayer(resume);
  // Une seule agence concernée : la sienne, qui n'est pas forcément celle du bail montré par le résumé.
  const seule = agences.length === 1 ? agences[0]! : null;
  const blocs =
    agences.length > 1
      ? agences.map((a) => ({ cle: a.id, nom: a.name, montants: montantsDeLAgence(a, resume.currency), moyens: a.offline_payment, telephone: a.offline_payment?.agency_phone ?? a.phone }))
      : [
          {
            cle: 0,
            nom: seule?.name ?? resume.lease?.agency?.name ?? null,
            montants: montantsDuResume(resume, 'payable_at_agency'),
            moyens: seule ? seule.offline_payment : resume.offline_payment,
            telephone: seule ? (seule.offline_payment?.agency_phone ?? seule.phone) : telephoneDeLAgence(resume),
          },
        ];

  return (
    <FeuilleDuBas open={open} onOpenChange={onOpenChange} titre={t('titre')}>
      <div className="divide-y divide-border" data-slot="comment-payer-a-l-agence">
        {blocs.map(({ cle, nom, montants, moyens, telephone }) => (
          <div key={cle} className="space-y-4 py-4 first:pt-0 last:pb-0" data-slot="moyens-d-une-agence">
            {unMontantPositif(montants) ? (
              <p className="text-corps text-foreground">
                {nom ? t('montantNomme', { montant: direLesMontants(montants, f.montantCourt), agence: nom }) : t('montant', { montant: direLesMontants(montants, f.montantCourt) })}
              </p>
            ) : blocs.length > 1 ? (
              <p className="text-corps text-foreground">{nom}</p>
            ) : null}
            <MoyensDeLAgence moyens={moyens} telephone={telephone} />
            {isReachable(telephone) ? (
              <a href={telHref(telephone)} className={cn(LIEN_CONTOUR, 'w-full')}>
                <Phone className="size-4" aria-hidden="true" />
                {t('appeler')}
              </a>
            ) : null}
          </div>
        ))}
      </div>
    </FeuilleDuBas>
  );
}

/** Le téléphone de l'agence : celui de ses moyens hors ligne, sinon celui de sa fiche. */
export function telephoneDeLAgence(resume: ResumeDuLoyer): string | null {
  return resume.offline_payment?.agency_phone ?? resume.lease?.agency?.phone ?? null;
}

/** Les moyens hors ligne déclarés, un par ligne ; aucun moyen à distance : la phrase qui le dit. */
export function MoyensDeLAgence({ moyens, telephone, className }: { readonly moyens: MoyensHorsLigne | null; readonly telephone: string | null; readonly className?: string }) {
  const t = useTranslations('payments.locataire.agence');
  return (
    <div className={cn('space-y-3', className)}>
      <ul className="space-y-3 text-ui">
        {moyens?.wave_number ? (
          <li className="flex gap-2">
            <Smartphone className="mt-0.5 size-4 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('wave', { numero: formaterTelephone(moyens.wave_number) })}</span>
          </li>
        ) : null}
        {moyens?.orange_money_number ? (
          <li className="flex gap-2">
            <Smartphone className="mt-0.5 size-4 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('orangeMoney', { numero: formaterTelephone(moyens.orange_money_number) })}</span>
          </li>
        ) : null}
        {moyens?.bank_details ? (
          <li className="flex gap-2">
            <Building2 className="mt-0.5 size-4 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
            <span className="whitespace-pre-line">{t('virement', { coordonnees: moyens.bank_details })}</span>
          </li>
        ) : null}
        {telephone ? (
          <li className="flex gap-2">
            <Phone className="mt-0.5 size-4 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('telephone', { numero: formaterTelephone(telephone) })}</span>
          </li>
        ) : null}
      </ul>
      {!moyens?.wave_number && !moyens?.orange_money_number && !moyens?.bank_details ? <p className="text-ui text-muted-foreground">{t('aucunMoyenDeclare')}</p> : null}
    </div>
  );
}
