'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  requestAccountDeletionAction,
  sendAccountDeletionStepUpCodeAction,
} from '@/app/actions/account-deletion';
import {
  NATURES_D_OBLIGATION,
  type AccountDeletionObligation,
  type AccountDeletionRequest,
  type AgenceQuiFerme,
  type NatureDObligation,
  type SommeDueAuCompte,
  type VoieDuCode,
} from '@/lib/account-deletion';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { CodeDePreproduction } from '@/components/auth/CodeDePreproduction';

/**
 * TCK-080 / TCK-272 — two-step modal:
 *  Step 1: pick a reason (radio group + optional free-form note)
 *  Step 2: re-authenticate (+ TOTP if 2FA enabled)
 *
 * L'étape 2 a DEUX visages, et l'utilisateur n'a pas à comprendre
 * pourquoi : soit son mot de passe, soit un code à 6 chiffres qu'il se
 * fait envoyer par la voie que l'API désigne, e-mail ou SMS (TCK-4013). Les comptes créés par OAuth, par invitation
 * sans mot de passe ou par la plateforme portent un hash machine que
 * personne ne connaît — avant TCK-272 l'écran leur répondait « Mot de
 * passe incorrect. » indéfiniment, ce qui les accusait d'une faute de
 * frappe pour leur refuser un droit.
 *
 * `hasUsablePassword` vient du backend (`/api/auth/me`), qui reste seul
 * arbitre : ce drapeau ne fait que choisir le formulaire à montrer.
 *
 * The "Supprimer définitivement" button stays disabled until both steps
 * are validated. On 422 with `obligations` we surface the list inline so
 * the user knows what to terminate first.
 */

const REASONS = ['service_completed', 'quality_issue', 'privacy', 'other'] as const;
type Reason = (typeof REASONS)[number];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the user has 2FA active — drives the extra TOTP input. */
  twoFactorEnabled: boolean;
  /**
   * TCK-272 — false = compte à mot de passe machine : l'étape 2 propose
   * l'envoi d'un code au lieu du champ mot de passe.
   */
  hasUsablePassword: boolean;
  /** P318.05 (TCK-3680) — les agences actives que la suppression fermera. */
  agencesQuiFerment: readonly AgenceQuiFerme[];
  /** P352.06 — ce qui reste dû à la personne : annoncé, sans la retenir. */
  sommesDues: readonly SommeDueAuCompte[];
  /** P339.07 (TCK-4013) — par où partira le code ; `null` tant qu'on ne le sait pas, et aucun canal n'est alors nommé. */
  voieDuCode: VoieDuCode | null;
  /** Called when the deletion is successfully scheduled. */
  onScheduled: (request: AccountDeletionRequest) => void;
}

export function AccountDeletionDialog({
  open,
  onOpenChange,
  twoFactorEnabled,
  hasUsablePassword,
  agencesQuiFerment,
  sommesDues,
  voieDuCode,
  onScheduled,
}: Props) {
  const t = useTranslations('account.deletion.dialog');
  const tErr = useTranslations('account.deletion.errors');
  const fmt = useFormatteurs();

  const [step, setStep] = useState<1 | 2>(1);
  const [reasonCode, setReasonCode] = useState<Reason | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [password, setPassword] = useState('');
  const [stepUpCode, setStepUpCode] = useState('');
  const [codeApercu, setCodeApercu] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  /** Celle que l'envoi a rendue : elle fait foi sur la lecture d'avant. */
  const [voieDeLEnvoi, setVoieDeLEnvoi] = useState<VoieDuCode | null>(null);
  const [sendingCode, setSendingCode] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  const [error, setError] = useState<string | null>(null);
  /** P296.04 (TCK-3598) — ni adresse ni numéro vérifié : aucun code ne peut partir, le chemin est au profil. */
  const [sansCanal, setSansCanal] = useState(false);
  const [obligations, setObligations] = useState<AccountDeletionObligation[] | null>(null);
  /** P339.01 (TCK-4007) — le code refusé avant l'envoi : l'API n'en dit que les natures. */
  const [natures, setNatures] = useState<readonly NatureDObligation[]>([]);
  const [pending, startTransition] = useTransition();

  function reset() {
    setStep(1);
    setReasonCode(null);
    setReasonText('');
    setPassword('');
    setStepUpCode('');
    setCodeSent(false);
    setVoieDeLEnvoi(null);
    setCodeApercu(null);
    setSendingCode(false);
    setTwoFactorCode('');
    setError(null);
    setSansCanal(false);
    setObligations(null);
    setNatures([]);
  }

  async function handleSendCode() {
    setSendingCode(true);
    setError(null);
    setSansCanal(false);
    setObligations(null);
    setNatures([]);
    const result = await sendAccountDeletionStepUpCodeAction();
    setSendingCode(false);
    if (!result.ok) {
      const aucunCanal = result.code === 'account_deletion.no_channel';
      const retenues = NATURES_D_OBLIGATION.filter((nature) => result.natures?.includes(nature));
      setSansCanal(aucunCanal);
      setNatures(retenues);
      setError(
        aucunCanal ? tErr('noChannel') : retenues.length > 0 ? tErr('obligations') : result.message || tErr('generic'),
      );
      return;
    }
    setCodeSent(true);
    setVoieDeLEnvoi(result.data?.voie ?? null);
    setCodeApercu(result.data?.codeApercu ?? null);
  }

  function handleClose() {
    reset();
    onOpenChange(false);
  }

  function handleSubmit() {
    if (!canSubmit) return;
    setError(null);
    setSansCanal(false);
    setObligations(null);
    setNatures([]);
    startTransition(async () => {
      const result = await requestAccountDeletionAction({
        // Une seule des deux preuves part sur le fil : le backend refuse
        // (422) celle qui ne correspond pas au mode qu'il a décidé.
        password: hasUsablePassword ? password : undefined,
        step_up_code: hasUsablePassword ? undefined : stepUpCode,
        reason: reasonText || undefined,
        reason_code: reasonCode,
        two_factor_code: twoFactorEnabled ? twoFactorCode : undefined,
      });
      if (!result.ok) {
        setError(result.message || tErr('generic'));
        if (result.obligations && result.obligations.length > 0) {
          setObligations(result.obligations);
        }
        return;
      }
      onScheduled(result.data);
      reset();
    });
  }

  const voie = voieDeLEnvoi ?? voieDuCode;
  const canal = voie === null ? 'codeSansCanal' : voie.channel === 'sms' ? 'codeParSms' : 'codeParEmail';
  const proofProvided = hasUsablePassword ? password.length > 0 : stepUpCode.length === 6;
  const canSubmit = step === 2 && !!reasonCode && proofProvided
    && (!twoFactorEnabled || twoFactorCode.length === 6);

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : handleClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {step === 1
              ? t('step1Description')
              : hasUsablePassword
                ? t('step2Description')
                : t(`${canal}.description`)}
          </DialogDescription>
        </DialogHeader>

        {agencesQuiFerment.length > 0 ? (
          <ul className="space-y-1 text-sm font-semibold text-destructive">
            {agencesQuiFerment.map((a) => (
              <li key={a.id}>
                {t(a.kind === 'individual' ? 'espaceFermera' : 'agenceFermera', { agence: a.name })}
              </li>
            ))}
          </ul>
        ) : null}

        {sommesDues.length > 0 ? (
          <div className="space-y-1 text-sm text-foreground" data-testid="sommes-dues">
            <ul className="space-y-1 font-semibold">
              {sommesDues.map((s, i) => (
                <li key={`${s.kind}-${s.context}-${i}`}>
                  {t(s.reference === null ? 'sommeDueSansReference' : `sommeDue.${s.context}`, {
                    montant: fmt.montantCourt(s.amount, s.currency),
                    reference: s.reference ?? '',
                  })}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">{t('sommesDuesEffet', { count: sommesDues.length })}</p>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4">
            <p className="font-semibold text-foreground">{t('step1Title')}</p>
            <fieldset className="space-y-2">
              <legend className="sr-only">{t('step1Title')}</legend>
              {REASONS.map((r) => (
                <label
                  key={r}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-3 hover:bg-card"
                >
                  <input
                    type="radio"
                    name="reason_code"
                    value={r}
                    checked={reasonCode === r}
                    onChange={() => setReasonCode(r)}
                    className="size-4"
                  />
                  <span>{t(`reasonOptions.${r}`)}</span>
                </label>
              ))}
            </fieldset>
            {reasonCode === 'other' ? (
              <Textarea
                profil="texte-long"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder={t('reasonOtherPlaceholder')}
                rows={3}
                maxLength={2000}
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="font-semibold text-foreground">
              {hasUsablePassword ? t('step2Title') : t(`${canal}.title`)}
            </p>
            {hasUsablePassword ? (
              <div className="space-y-2">
                <Label htmlFor="account-deletion-password">{t('passwordLabel')}</Label>
                <Input
                  id="account-deletion-password"
                  profil="mot-de-passe"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendCode}
                  disabled={sendingCode || pending}
                >
                  {codeSent ? t('resendCodeCta') : t(`${canal}.cta`)}
                </Button>
                {codeSent ? (
                  <p className="text-sm text-muted-foreground" role="status">
                    {t(`${canal}.sent`, { destination: voie?.destination ?? '' })}
                  </p>
                ) : null}
                <Label htmlFor="account-deletion-code">{t(`${canal}.label`)}</Label>
                <Input
                  id="account-deletion-code"
                  profil="code"
                  placeholder="123456"
                  pattern="\d{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={stepUpCode}
                  onChange={(e) => setStepUpCode(e.target.value.replace(/\D/g, ''))}
                />
                <CodeDePreproduction code={codeSent ? codeApercu : null} onUtiliser={setStepUpCode} />
              </div>
            )}
            {twoFactorEnabled ? (
              <div className="space-y-2">
                <Label htmlFor="account-deletion-2fa">{t('twoFactorLabel')}</Label>
                <Input
                  id="account-deletion-2fa"
                  profil="code"
                  placeholder="123456"
                  pattern="\d{6}"
                  maxLength={6}
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, ''))}
                />
              </div>
            ) : null}
          </div>
        )}

        {error ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
            {sansCanal ? (
              <Link href="/app/profile/contact" className="mt-2 block font-semibold underline">
                {tErr('noChannelCta')}
              </Link>
            ) : null}
            {natures.length > 0 ? (
              <div className="mt-2">
                <p className="text-xs">{t('obligationsHint')}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {natures.map((nature) => (
                    <li key={nature}>{t(`obligationNature.${nature}`)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {obligations && obligations.length > 0 ? (
              <div className="mt-2">
                <p className="font-semibold">{t('obligationsTitle')}</p>
                <p className="text-xs">{t('obligationsHint')}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {obligations.map((o) => (
                    <li key={`${o.type}-${o.id}-${o.label}`}>{o.label}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          {step === 2 ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep(1)}
              disabled={pending}
            >
              {t('back')}
            </Button>
          ) : null}
          {step === 1 ? (
            <Button
              type="button"
              variant="default"
              onClick={() => setStep(2)}
              disabled={!reasonCode}
            >
              {t('next')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              onClick={handleSubmit}
              disabled={!canSubmit || pending}
            >
              {t('confirmCta')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
