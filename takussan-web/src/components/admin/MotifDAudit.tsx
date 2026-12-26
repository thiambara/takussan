'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { shortSubjectType } from '@/lib/audit-subject-links';
import type { ActivityLogEntry } from '@/lib/queries/audit-logs';

/**
 * TCK-4022 (ADR-0044, point 3) — une ligne du journal de l'agence s'ouvre et montre le motif et la référence de
 * paiement, rien d'autre du contenu de l'événement. Sans l'un ni l'autre, aucun bouton.
 *
 * Un motif choisi dans une liste arrive en CODE : il se traduit, et un code sans libellé (`auto`, la cause d'une
 * expiration) n'est pas un motif à lire — il ne s'écrit jamais brut. « Autre » s'efface devant la phrase qui le précise.
 */
export function MotifDAudit({ log }: { readonly log: ActivityLogEntry }) {
  const t = useTranslations('admin.audit.detail');
  const motif = useMotifDAudit(log);
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const reference = log.payment_reference ?? null;
  if (!motif && !reference) return null;

  return (
    <div className="mt-1">
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-6 p-0 text-xs"
        aria-expanded={ouvert}
        aria-controls={id}
        onClick={() => setOuvert((o) => !o)}
      >
        {ouvert ? t('hide') : t(motif ? 'show' : 'showReference')}
      </Button>
      <div id={id} hidden={!ouvert} className="mt-1 max-w-md space-y-0.5 text-sm wrap-anywhere">
        {ouvert && motif ? <p>{t('reason', { text: motif })}</p> : null}
        {ouvert && reference ? <p>{t('reference', { text: reference })}</p> : null}
      </div>
    </div>
  );
}

function useMotifDAudit(log: ActivityLogEntry): string | null {
  const t = useTranslations('admin.audit.detail');
  const commission = useTranslations('commissions.motifs');
  const paiement = useTranslations('admin.reconciliation.reste.ignorer.motifs');
  const moderation = useTranslations('common.moderationReasons');

  const texte = log.reason ?? null;
  const code = log.reason_code ?? null;
  if (!code || (code === 'other' && texte)) return texte;
  const libelles = shortSubjectType(log.subject_type) === 'CommissionEntry'
    ? commission
    : log.event === 'payment_ignored' || log.event === 'payment_unignored' ? paiement : moderation;
  const libelle = libelles.has(code as never) ? libelles(code as never) : null;
  return libelle && texte ? t('codedReason', { code: libelle, text: texte }) : libelle ?? texte;
}
