'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  cancelAccountDeletionAction,
  getAccountDeletionRequestAction,
  getAgencesQuiFermentAction,
  getSommesDuesAuCompteAction,
  getVoieDuCodeDeSuppressionAction,
} from '@/app/actions/account-deletion';
import { AccountDeletionDialog } from './AccountDeletionDialog';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AccountDeletionRequest, AgenceQuiFerme, SommeDueAuCompte, VoieDuCode } from '@/lib/account-deletion';

interface Props {
  twoFactorEnabled: boolean;
  /**
   * TCK-272 — vient de `/api/auth/me`. Le défaut de l'appelant est `true`
   * (parcours mot de passe) : `useAuth()` ne lève pas hors provider et rend
   * `user === null`, or un défaut `false` afficherait le parcours par code
   * — le plus faible — à tout le monde le temps d'un chargement.
   */
  hasUsablePassword: boolean;
}

/**
 * TCK-080 — settings section for the RGPD deletion lifecycle.
 *
 *  - No pending request: red CTA opens the 2-step dialog.
 *  - Pending request: shows the scheduled date + a cancel button (the
 *    full-page banner is rendered separately in the layout).
 */
export function AccountDeletionSection({ twoFactorEnabled, hasUsablePassword }: Props) {
  const t = useTranslations('account.deletion.section');
  const tDialog = useTranslations('account.deletion.dialog');
  const tBanner = useTranslations('account.deletion.banner');
  const fmt = useFormatteurs();
  const router = useRouter();

  const [request, setRequest] = useState<AccountDeletionRequest | null | undefined>(undefined);
  // TCK-1994 (P172.05) — une lecture en échec n'est pas « aucune demande » : elle proposerait de
  // demander la suppression à un compte qui l'a peut-être déjà programmée. Le message de l'action s'affiche, sans bouton.
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [agencesQuiFerment, setAgencesQuiFerment] = useState<AgenceQuiFerme[]>([]);
  const [sommesDues, setSommesDues] = useState<SommeDueAuCompte[]>([]);
  const [voieDuCode, setVoieDuCode] = useState<VoieDuCode | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await getAccountDeletionRequestAction();
      if (cancelled) return;
      if (result.ok) setRequest(result.data);
      else setErreurLecture(result.message);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** P318.05 (TCK-3680) — relu à chaque ouverture ; une lecture en échec n'affiche rien et ne retient pas le parcours. */
  function ouvrir() {
    setOpen(true);
    getAgencesQuiFermentAction().then(
      (lues) => setAgencesQuiFerment(lues.ok ? lues.data : []),
      () => setAgencesQuiFerment([]),
    );
    getSommesDuesAuCompteAction().then(
      (lues) => setSommesDues(lues.ok ? lues.data : []),
      () => setSommesDues([]),
    );
    // P339.07 (TCK-4013) — sans réponse, l'écran ne nomme aucun canal.
    if (hasUsablePassword) return;
    getVoieDuCodeDeSuppressionAction().then(
      (lue) => setVoieDuCode(lue.ok ? lue.data : null),
      () => setVoieDuCode(null),
    );
  }

  function handleScheduled(req: AccountDeletionRequest) {
    setRequest(req);
    setOpen(false);
    router.refresh();
  }

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelAccountDeletionAction();
      if (result.ok) {
        setRequest(null);
        router.refresh();
      }
    });
  }

  const decidee = request?.origin === 'platform';

  return (
    <div className="rounded-2xl border border-destructive/30 bg-card p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-destructive">{t('title')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
        </div>
      </div>

      {erreurLecture !== null ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {erreurLecture}
        </p>
      ) : request === undefined ? null : request === null ? (
        <div className="mt-4">
          <Button type="button" variant="destructive" onClick={ouvrir}>
            {t('cta')}
          </Button>
        </div>
      ) : (
        <div className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-4 text-destructive">
          <p className="font-semibold">{tBanner(decidee ? 'decidedTitle' : 'title')}</p>
          <p className="text-sm">
            {decidee
              ? tBanner('decidedMessage', { date: fmt.date(request.scheduled_for) })
              : tDialog('successBody', { days: String(request.days_remaining) })}
          </p>
          <div className="mt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCancel}
              disabled={pending}
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              {tBanner(decidee ? 'decidedCancel' : 'cancel')}
            </Button>
          </div>
        </div>
      )}

      <AccountDeletionDialog
        open={open}
        onOpenChange={setOpen}
        twoFactorEnabled={twoFactorEnabled}
        hasUsablePassword={hasUsablePassword}
        agencesQuiFerment={agencesQuiFerment}
        sommesDues={sommesDues}
        voieDuCode={voieDuCode}
        onScheduled={handleScheduled}
      />
    </div>
  );
}
