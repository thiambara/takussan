'use client';

import { useCallback, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Download, Loader2, ShieldCheck } from 'lucide-react';

import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { EnteteDEntreeDeConsole } from '@/components/auth/EnteteDEntreeDeConsole';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WarningBanner } from '@/components/ui/warning-banner';
import { ErrorState } from '@/components/feedback';
import {
  superAdminTwoFactorConfirmAction,
  superAdminTwoFactorEnrollAction,
} from '@/app/actions/super-admin-cooptation';
import type { PlatformLevel } from '@/lib/platform-abilities';

/**
 * TCK-264 — Mandatory TOTP enrollment wizard for a freshly-coopted
 * super-admin.
 *
 * Mirrors the {@link TotpEnrollment} state machine (intro → scanning →
 * success) but talks to the dedicated `/api/auth/super-admin/2fa/{enroll,
 * confirm}` endpoints so the spatie `super_admin` role is attached as
 * part of the same `confirm` round-trip.
 *
 * Two specifics vs the standard TotpEnrollment flow:
 *  - **Forced** mode (no skip) — the page is the user's only legal
 *    landing zone post-acceptance and the role isn't attached until
 *    they finish enrolling.
 *  - **Recovery codes** are returned by `/enroll` (never by `/confirm`,
 *    which only flips the role on); we stash them on `enroll` and
 *    surface them on the success panel.
 */
export interface SuperAdminOnboardingWizardProps {
  /** TCK-3040 — l'adresse de l'opérateur, à droite de la marque (bureau). */
  readonly email?: string | null;
}

type Stage = 'intro' | 'scanning' | 'success';

interface SetupPayload {
  readonly secret: string;
  readonly qrSvg: string | null;
  readonly qrUrl: string;
  readonly recoveryCodes: string[];
}

export function SuperAdminOnboardingWizard({ email }: SuperAdminOnboardingWizardProps) {
  const router = useRouter();
  const t = useTranslations('auth.twoFactor');
  const tWizard = useTranslations('superAdmin.onboarding');
  const tNiveaux = useTranslations('superAdmin.operatorLevels');
  // TCK-3040 — le niveau qu'ouvre l'activation, lu dans la réponse d'`enroll` (puis de `confirm`) : celui de
  // l'invitation acceptée. Inconnu avant le premier appel, l'en-tête n'en nomme aucun.
  const [niveau, setNiveau] = useState<PlatformLevel | null>(null);
  const [stage, setStage] = useState<Stage>('intro');
  const [setup, setSetup] = useState<SetupPayload | null>(null);
  const [code, setCode] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleStart = useCallback(() => {
    setError(null);
    startTransition(async () => {
      const result = await superAdminTwoFactorEnrollAction();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSetup({
        secret: result.data.secret,
        qrSvg: result.data.qr_svg ?? null,
        qrUrl: result.data.qr_url,
        recoveryCodes: result.data.recovery_codes,
      });
      setNiveau(result.data.level ?? null);
      setStage('scanning');
    });
  }, []);

  const handleConfirm = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      setError(null);
      startTransition(async () => {
        const result = await superAdminTwoFactorConfirmAction(code);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        if (result.data.level) setNiveau(result.data.level);
        setStage('success');
      });
    },
    [code],
  );

  const handleDownloadCodes = useCallback(() => {
    if (typeof document === 'undefined' || !setup || setup.recoveryCodes.length === 0) return;
    const content = [
      t('recovery.fileHeader'),
      '',
      ...setup.recoveryCodes,
      '',
      t('recovery.fileFooter'),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'takussan-console-recovery-codes.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [setup, t]);

  const handleFinish = useCallback(() => {
    router.replace('/super-admin');
  }, [router]);

  // TCK-621 — l'accueil de l'opérateur coopté est servi hors de toute coque : il porte la marque. TCK-3040
  // (maquette `console-entree`, approche a) — aux couleurs de la console, et il nomme le niveau qu'il active.
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <EnteteDEntreeDeConsole aDroite={email ?? undefined} />
      <div className="mx-auto w-full max-w-2xl space-y-6 px-5 pb-10 pt-4 lg:px-4 lg:pt-12">
        <header>
          <h1 className="font-display text-2xl font-semibold leading-[1.15] tracking-tight text-balance text-foreground lg:text-affiche-28 lg:leading-[1.1]">
            {niveau ? tWizard('titleWithLevel', { level: tNiveaux(`${niveau}.label`) }) : tWizard('title')}
          </h1>
          {niveau ? (
            <div className="mt-4 rounded-lg border border-accent/25 bg-accent/[0.07] p-4">
              <PastilleDeNiveau niveau={niveau} />
              <p className="mt-2 text-sm leading-normal text-muted-foreground text-pretty">{tNiveaux(`${niveau}.hint`)}</p>
            </div>
          ) : null}
          <p className="mt-6 text-corps font-semibold text-foreground">{tWizard('subtitle')}</p>
        </header>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
          {stage === 'intro' ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{t('intro.description')}</p>
              {error ? <ErrorState message={error} /> : null}
              <Button onClick={handleStart} disabled={pending}>
                {pending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>{t('intro.starting')}</span>
                  </>
                ) : (
                  <span>{t('intro.cta')}</span>
                )}
              </Button>
            </div>
          ) : null}

          {stage === 'scanning' && setup ? (
            <form onSubmit={handleConfirm} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">{t('scan.title')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('scan.description')}</p>
              </div>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                {setup.qrSvg ? (
                  // eslint-disable-next-line @next/next/no-img-element -- inline SVG data URI.
                  <img
                    src={setup.qrSvg}
                    alt={t('scan.qrAlt')}
                    width={180}
                    height={180}
                    className="qr-surface rounded-md border border-border"
                  />
                ) : null}
                <div className="space-y-2 text-sm">
                  <p className="text-muted-foreground">{t('scan.manualHint')}</p>
                  <code className="block break-all rounded-md bg-card px-2 py-1 font-mono text-xs">
                    {setup.secret}
                  </code>
                </div>
              </div>
              <WarningBanner role="status" className="rounded-md p-4">
                <p className="font-semibold">{t('recovery.title')}</p>
                <p className="mt-1 text-xs">{t('recovery.warning')}</p>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm">
                  {setup.recoveryCodes.map((codeValue) => (
                    <li key={codeValue}>{codeValue}</li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={handleDownloadCodes}>
                    <Download className="size-4" aria-hidden="true" />
                    <span>{t('recovery.download')}</span>
                  </Button>
                </div>
              </WarningBanner>
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                  className="mt-0.5 size-4 cursor-pointer rounded border-input accent-primary"
                />
                <span>{t('recovery.ack')}</span>
              </label>
              <div className="space-y-1">
                <label htmlFor="super-admin-totp-code" className="text-xs font-semibold text-muted-foreground">
                  {t('scan.codeLabel')}
                </label>
                <Input
                  profil="code"
                  id="super-admin-totp-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  autoComplete="one-time-code"
                  required
                />
              </div>
              {error ? <ErrorState message={error} /> : null}
              <Button type="submit" disabled={pending || code.length !== 6 || !acknowledged}>
                {pending ? t('scan.verifying') : t('scan.cta')}
              </Button>
            </form>
          ) : null}

          {stage === 'success' ? (
            <div className="space-y-4 text-center">
              <ShieldCheck className="mx-auto size-12 text-accent" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">{t('success.title')}</h2>
              <p className="text-sm text-muted-foreground">{tWizard('successBody')}</p>
              <Button onClick={handleFinish}>{t('success.cta')}</Button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
