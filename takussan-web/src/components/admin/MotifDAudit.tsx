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

/** Le motif tel qu'une ligne d'audit le porte : en mots, en code, ou les deux. */
export interface MotifPorte {
  readonly event: string | null;
  /** Le modèle de l'objet (FQCN) ; la console, qui ne le reçoit pas, l'omet. */
  readonly subject_type?: string | null;
  readonly reason?: string | null;
  readonly reason_code?: string | null;
}

/** Le motif en une phrase, `null` s'il n'y en a pas à lire. Le journal de l'agence et le panneau de la console le lisent. */
export function useMotifDAudit({ event, subject_type, reason, reason_code }: MotifPorte): string | null {
  const t = useTranslations('admin.audit.detail');
  const commission = useTranslations('commissions.motifs');
  const paiement = useTranslations('admin.reconciliation.reste.ignorer.motifs');
  const moderation = useTranslations('common.moderationReasons');

  const texte = reason ?? null;
  const code = reason_code ?? null;
  if (!code || (code === 'other' && texte)) return texte;
  const libelles = shortSubjectType(subject_type) === 'CommissionEntry'
    ? commission
    : event === 'payment_ignored' || event === 'payment_unignored' ? paiement : moderation;
  const libelle = libelles.has(code as never) ? libelles(code as never) : null;
  return libelle && texte ? t('codedReason', { code: libelle, text: texte }) : libelle ?? texte;
}
