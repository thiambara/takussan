'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldCheck } from 'lucide-react';
import { StatusBadge } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import { RangeeDeSecurite } from './RangeeDeSecurite';
import { Input } from '@/components/ui/input';
import {
  twoFactorConfirmAction,
  twoFactorDisableAction,
  twoFactorEnableAction,
  twoFactorRegenerateAction,
} from '@/app/actions/security';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { useAuth } from '@/context/AuthContext';
import { avecGardeDoubleFacteurAction } from '@/lib/double-facteur';

/**
 * TCK-069 — 2FA sub-section.
 *
 * Three states:
 *  - disabled  → « Activer la double authentification » button.
 *  - setup     → enabled but not confirmed: show secret + otpauth URL + 6-digit code form.
 *  - active    → "Désactiver" (une phrase à sa place si le facteur est imposé) + "Régénérer les codes de récupération" + "Remplacer l'appareil".
 *
 * TCK-610 — remplacer l'appareil (téléphone changé) : le geste se lit d'abord (ce qu'il remplace),
 * puis `enable` sous step-up prépare un NOUVEAU secret ; `confirm` le prouve et remplace l'ancien,
 * codes de secours compris. Jusque-là l'ancien appareil reste valide : abandonner ne casse rien.
 *
 * Recovery codes are only shown immediately after confirm/regenerate — the
 * backend never re-emits them (security invariant).
 */

interface TwoFactorSectionProps {
  enabled: boolean;
  /** TCK-3677 — imposée au compte : elle se renouvelle, elle ne se désactive pas (422 `two_factor_mandatory`). */
  readonly imposee?: boolean;
}

export function TwoFactorSection({ enabled: initialEnabled, imposee = false }: TwoFactorSectionProps) {
  const t = useTranslations('profile.security.twoFactor');
  const tCommon = useTranslations('common.actions');
  const [enabled, setEnabled] = useState(initialEnabled);
  const [setup, setSetup] = useState<{
    secret: string;
    qrUrl: string;
    qrSvg: string | null;
  } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');
  const [showDisable, setShowDisable] = useState(false);
  // TCK-610 — `annonce` : le geste « Remplacer l'appareil » s'explique avant de partir ;
  // `nouveauQr` : le QR affiché est celui du NOUVEL appareil.
  const [remplacement, setRemplacement] = useState<'annonce' | 'nouveauQr' | null>(null);
  const [appareilRemplace, setAppareilRemplace] = useState(false);
  // TCK-3998 — le secret du nouvel appareil ne vit que dix minutes : passé ce délai, aucun code ne le confirme plus.
  const [secretExpire, setSecretExpire] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // TCK-1203 — renouveler l'appareil et régénérer les codes exigent un TOTP récent (step-up).
  const garde = useGardeDoubleFacteur();
  // TCK-2160 (P202.02) — `two_factor_enabled` se lit dans le contexte, par le dialogue de
  // suppression du compte notamment : la confirmation et la coupure le relisent, comme TCK-2042.
  const { refreshUser } = useAuth();

  function handleEnable() {
    setError(null);
    startTransition(async () => {
      const result = await avecGardeDoubleFacteurAction(() => twoFactorEnableAction(), garde);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      // TCK-078 — prefer the inline SVG data URI returned by the API
      // (no external call); keep qr_url for the manual-paste fallback.
      setSetup({
        secret: result.data.secret,
        qrUrl: result.data.qr_url,
        qrSvg: result.data.qr_svg ?? null,
      });
    });
  }

  function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await twoFactorConfirmAction(code);
      setSecretExpire(!result.ok && result.code === 'two_factor_renewal_missing');
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setEnabled(true);
      setSetup(null);
      setCode('');
      setAppareilRemplace(remplacement === 'nouveauQr');
      setRemplacement(null);
      setRecoveryCodes(result.data.recovery_codes);
      await refreshUser();
    });
  }

  function handleDisable(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await twoFactorDisableAction({ password: disablePassword });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setEnabled(false);
      setAppareilRemplace(false);
      setShowDisable(false);
      setDisablePassword('');
      setRecoveryCodes(null);
      await refreshUser();
    });
  }

  function handleRemplacer() {
    setError(null);
    setAppareilRemplace(false);
    startTransition(async () => {
      // Le même `enable` que l'enrôlement : sur une 2FA active, l'API exige un TOTP récent et ne
      // touche pas au secret en place. Refusé, l'explication reste affichée avec le message.
      const result = await avecGardeDoubleFacteurAction(() => twoFactorEnableAction(), garde);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setRemplacement('nouveauQr');
      setSecretExpire(false);
      setCode('');
      setSetup({
        secret: result.data.secret,
        qrUrl: result.data.qr_url,
        qrSvg: result.data.qr_svg ?? null,
      });
    });
  }

  function abandonnerLaConfiguration() {
    setSetup(null);
    setCode('');
    setRemplacement(null);
    setSecretExpire(false);
  }

  function handleRegenerate() {
    setError(null);
    setAppareilRemplace(false);
    startTransition(async () => {
      const result = await avecGardeDoubleFacteurAction(() => twoFactorRegenerateAction(), garde);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setRecoveryCodes(result.data.recovery_codes);
    });
  }

  // TCK-078 — QR is now rendered server-side via bacon/bacon-qr-code and
  // returned as an inline SVG data URI. This keeps the TOTP secret on our
  // infra (the previous api.qrserver.com proxy leaked it to a third party
  // and added an external availability dependency). The otpauth URL stays
  // around as a copy-paste fallback below the image.
  const qrImageSrc = setup?.qrSvg ?? null;

  // TCK-2635 — une rangée de la carte « Sécurité » (maquette `RangeeSecurite`) : « Activer » à droite,
  // ce qu'il ouvre (code QR, codes de secours) et les gestes d'un facteur actif dépliés dessous.
  return (
    <RangeeDeSecurite
      icone={ShieldCheck}
      titre={t('title')}
      statut={<StatusBadge tone={enabled ? 'success' : 'attention'} label={enabled ? t('enabled') : t('disabled')} />}
      detail={t('explication')}
      action={
        !enabled && !setup ? (
          <Button size="sm" onClick={handleEnable} disabled={pending} aria-label={t('enable')}>
            {pending ? t('initializing') : t('enableShort')}
          </Button>
        ) : undefined
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {secretExpire ? (
        <Button type="button" variant="outline" onClick={handleRemplacer} disabled={pending}>
          {t('remplacer.nouveauSecret')}
        </Button>
      ) : null}

      {setup ? (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            {qrImageSrc ? (
              // eslint-disable-next-line @next/next/no-img-element -- SVG inline (data URI) rendu par l'API : aucun chargeur distant à optimiser (même choix que TotpEnrollment).
              <img
                src={qrImageSrc}
                alt={t('qrAlt')}
                width={200}
                height={200}
                className="rounded-md border border-border"
              />
            ) : null}
            <div className="space-y-2 text-sm">
              {remplacement === 'nouveauQr' ? (
                <p className="font-semibold text-foreground">{t('remplacer.nouvelAppareil')}</p>
              ) : null}
              <p className="text-muted-foreground">
                {t('scanHint')}
              </p>
              <code className="block break-all rounded-md bg-card px-2 py-1 font-mono text-xs">
                {setup.secret}
              </code>
              <p className="text-xs text-muted-foreground">
                {t('confirmHint')}
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="totp-code" className="text-xs font-semibold text-muted-foreground">
              {t('codeLabel')}
            </label>
            <Input
              id="totp-code"
              profil="code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              autoComplete="one-time-code"
              required
            />
          </div>

          <div className="flex gap-2">
            <Button type="submit" disabled={pending || code.length !== 6}>
              {pending
                ? t('verifying')
                : remplacement === 'nouveauQr'
                  ? t('remplacer.confirmer')
                  : t('confirmAndEnable')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={abandonnerLaConfiguration}
              disabled={pending}
            >
              {tCommon('cancel')}
            </Button>
          </div>
        </form>
      ) : null}

      {appareilRemplace ? (
        <p role="status" className="text-sm text-foreground">
          {t('remplacer.fait')}
        </p>
      ) : null}

      {recoveryCodes ? (
        <div
          role="status"
          className="rounded-md border border-warning/30 bg-warning/10 p-4 text-sm text-warning"
        >
          <p className="font-semibold">{t('recoveryTitle')}</p>
          <p className="mt-1 text-xs">
            {t('recoveryHint')}
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
            {recoveryCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          {/*
            TCK-481 — ce bouton n'avait PAS d'encre a lui : il heritait le text-warning du
            bandeau tout en repeignant son fond, soit #8a5410 sur l'aplat bg-warning/20
            (4,10:1 au repos) et #8a5410 sur #8a5410 AU SURVOL — 1,00:1, le libelle de la
            couleur de son fond, exactement le defaut de TCK-471. Il pose desormais SON fond
            et SON encre : 6,26:1 au repos, 5,24:1 au survol.

            Les deux fonds sont OPAQUES, et c'est mesure, pas stylistique. Un survol
            translucide (hover:bg-warning/15, la forme de CalendarPage.tsx et de
            BrandingBanner.tsx) ne se compose PAS sur le blanc du bouton : background-color
            REMPLACE, l'aplat se pose donc sur le bandeau teinte qui est dessous et rend
            #e3d7c7 — 4,41:1, sous le seuil.

            Ce commentaire est HORS de la balise ouvrante, et ce n'est pas une preference :
            un commentaire // entre deux attributs rend scripts/check-heritage-encre.mjs
            AVEUGLE sur cet element (ses apostrophes ouvrent une chaine que sa lecture ne
            referme jamais), et la garde reste verte sur le defaut meme. Mesure ici le
            2026-08-30, ablation a l'appui.
          */}
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(recoveryCodes.join('\n'))}
            className="mt-3 rounded-md bg-card px-3 py-1 text-xs font-semibold text-warning shadow-sm hover:bg-secondary"
          >
            {t('copyAll')}
          </button>
        </div>
      ) : null}

      {enabled && !setup && remplacement === 'annonce' ? (
        <div className="space-y-3 rounded-md border border-border bg-card p-4 text-sm">
          <p className="font-semibold text-foreground">{t('remplacer.titre')}</p>
          <p className="text-muted-foreground">{t('remplacer.explication')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleRemplacer} disabled={pending}>
              {pending ? t('initializing') : t('remplacer.continuer')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setError(null);
                setRemplacement(null);
              }}
              disabled={pending}
            >
              {tCommon('cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      {enabled && !setup && remplacement === null ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleRegenerate} disabled={pending}>
            {t('regenerate')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setError(null);
              setAppareilRemplace(false);
              setRemplacement('annonce');
            }}
            disabled={pending}
          >
            {t('remplacer.action')}
          </Button>
          {imposee ? (
            <p className="w-full text-sm text-muted-foreground">{t('imposee')}</p>
          ) : !showDisable ? (
            <Button
              variant="ghost"
              onClick={() => setShowDisable(true)}
              className="text-destructive hover:text-destructive"
              disabled={pending}
            >
              {t('disable')}
            </Button>
          ) : (
            <form onSubmit={handleDisable} className="flex w-full flex-col gap-2 sm:flex-row">
              <Input
                profil="mot-de-passe"
                placeholder={t('passwordPlaceholder')}
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <Button type="submit" variant="outline" disabled={pending || !disablePassword}>
                {t('confirmDisable')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowDisable(false);
                  setDisablePassword('');
                }}
                disabled={pending}
              >
                {tCommon('cancel')}
              </Button>
            </form>
          )}
        </div>
      ) : null}
    </RangeeDeSecurite>
  );
}
