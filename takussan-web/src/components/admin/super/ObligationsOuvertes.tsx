'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { FinDeBailParLaConsole } from './FinDeBailParLaConsole';

/** Les codes de l'API (`IssueDesObligations`) que la console traduit ; un code inconnu ne s'affiche pas. */
const ROLES = ['tenant', 'landlord', 'agency_admin', 'customer'] as const;
const GESTES = ['end_lease', 'end_lease_by_console', 'await_lease_end', 'settle_payment', 'settle_invoice', 'close_booking', 'make_payout', 'refund_duplicate'] as const;

interface Obligation {
  readonly type: string;
  readonly id: number;
  readonly label: string;
  readonly role?: string;
  readonly gesture?: string;
  /** P345.02 — la fin du bail : celle que la console poserait, ou celle déjà prévue. */
  readonly effective_date?: string | null;
  readonly agency?: { readonly id: number; readonly name: string; readonly needs_administrator: boolean } | null;
}

/** Les obligations ouvertes qu'un 422 `account_deletion.has_obligations` porte dans son corps. */
function obligationsDe(error: unknown): Obligation[] {
  if (!(error instanceof ApiError) || !error.data || typeof error.data !== 'object') return [];
  const liste = (error.data as { obligations?: unknown }).obligations;
  return Array.isArray(liste)
    ? liste.filter((o): o is Obligation => typeof o === 'object' && o !== null && typeof o.label === 'string')
    : [];
}

const connu = <T extends string>(codes: readonly T[], code: string | undefined): T | undefined => codes.find((c) => c === code);

/**
 * TCK-600 — un effacement refusé LISTE les obligations ouvertes (libellés de l'API). P345.05 (TCK-3987) — chacune dit
 * l'agence, le rôle du compte et qui la lève par quel geste. Seule la fiche de l'agence s'ouvre : l'opérateur ne lit ni le
 * bail, ni le reversement. P345.02 — le bail d'un hôte bloqué, lui, se termine d'ici.
 */
export function ObligationsOuvertes({ error }: { readonly error: unknown }) {
  const t = useTranslations('superAdmin.confirmDialog.obligations');
  const fmt = useFormatteurs();
  const obligations = obligationsDe(error);
  if (obligations.length === 0) return null;

  return (
    <ul className="mt-2 list-disc space-y-2 ps-5">
      {obligations.map((o) => {
        const role = connu(ROLES, o.role);
        const geste = connu(GESTES, o.gesture);
        const agence = o.agency;
        const lien = (texte: ReactNode) => (
          <Link href={`/super-admin/agencies/${agence?.id}`} className="font-medium underline underline-offset-2">
            {texte}
          </Link>
        );
        return (
          <li key={`${o.type}-${o.id}-${o.label}`}>
            {o.label}
            {role && agence ? <span className="block">{t.rich(`role.${role}`, { agence: agence.name, lien })}</span> : null}
            {geste === 'end_lease_by_console' && o.effective_date ? <FinDeBailParLaConsole bailId={o.id} date={o.effective_date} /> : null}
            {geste && geste !== 'end_lease_by_console' ? (
              <span className="block">{t(`geste.${geste}`, { date: o.effective_date ? fmt.date(o.effective_date) : '—' })}</span>
            ) : null}
            {agence?.needs_administrator ? <span className="block">{t.rich('sansAdministrateur', { lien })}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
