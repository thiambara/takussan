'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cancelAccountDeletionAction } from '@/app/actions/account-deletion';
import type { AccountDeletionRequest } from '@/lib/account-deletion';
import { useFormatteurs } from '@/lib/format/useFormatteurs';

interface Props {
  demande: Pick<AccountDeletionRequest, 'days_remaining' | 'scheduled_for' | 'origin'>;
  onCancelled?: () => void;
}

/**
 * TCK-080 — global red banner shown on every authenticated page once a
 * deletion request is active. Day-precise countdown + inline cancel CTA.
 *
 * TCK-3908 (P334.04) — décidée par la plateforme, elle le dit, avec la date et la façon de la contester.
 */
export function AccountDeletionBanner({ demande, onCancelled }: Props) {
  const t = useTranslations('account.deletion.banner');
  const fmt = useFormatteurs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const decidee = demande.origin === 'platform';
  const daysRemaining = demande.days_remaining;
  const message = decidee
    ? t('decidedMessage', { date: fmt.date(demande.scheduled_for) })
    : daysRemaining <= 0
      ? t('messageToday')
      : daysRemaining === 1
        ? t('messageSingular')
        : t('message', { days: daysRemaining });

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelAccountDeletionAction();
      if (result.ok) {
        onCancelled?.();
        router.refresh();
      }
    });
  }

  // ADR-0134 — sous `md`, en flux : la page de la console défile au téléphone et son en-tête colle en haut ;
  // collé lui aussi, ce bandeau le recouvrirait.
  return (
    <div
      role="alert"
      className="sticky top-0 z-40 max-md:static flex flex-wrap items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/10 px-4 py-3 text-destructive"
    >
      <div className="flex flex-col">
        <span className="font-semibold">{t(decidee ? 'decidedTitle' : 'title')}</span>
        <span className="text-sm">{message}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleCancel}
        disabled={pending}
        className="border-destructive/40 text-destructive hover:bg-destructive/10"
      >
        {t(decidee ? 'decidedCancel' : 'cancel')}
      </Button>
    </div>
  );
}
