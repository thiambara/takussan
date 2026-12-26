'use client';

import { ApiError } from '@/lib/api';
import { resetPassword } from '@/lib/auth';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Eye, EyeOff, Loader2, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FormError, FormGlobalError } from '@/components/forms/FormError';
import { BASCULE_MOT_DE_PASSE, CIBLE_LIEN_EN_LIGNE } from '@/components/auth/cibles';
import { useTranslations } from 'next-intl';
import { cheminDEntree } from '@/components/auth/liens-de-l-entree';
import { intentionDOubliMemorisee, oublierIntentionDOubli } from '@/components/auth/memoire-de-l-intention';
import { avecRedirection } from '@/lib/redirection-interne';

/** Aucune page de départ mémorisée par « Mot de passe oublié ». */
const SANS_ORIGINE = { redirect: null, action: null } as const;

function ResetPasswordForm() {
  const t = useTranslations('auth.resetPassword');
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const email = searchParams.get('email') ?? '';
  // TCK-781 (P15.07, P13.09) — le lien d'activation du gérant provisionné : jeton de 7 jours côté
  // API, puis l'assistant d'agence après la connexion.
  const activation = searchParams.get('activation') === '1';

  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [globalError, setGlobalError] = useState('');
  const [loading, setLoading] = useState(false);
  // P340.05 (TCK-3946) — l'API a refusé le lien lui-même : le formulaire ne pourra plus aboutir. La valeur est l'adresse
  // d'une nouvelle demande, qui garde la page de départ (TCK-3998).
  const [nouvelleDemande, setNouvelleDemande] = useState<string | null>(null);
  const lienMort = nouvelleDemande !== null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setGlobalError('');
    setLoading(true);

    try {
      await resetPassword({
        token,
        email,
        password,
        password_confirmation: passwordConfirmation,
        ...(activation ? { activation: true } : {}),
      });
      if (activation) {
        router.push(avecRedirection('/auth/login?reset=1', '/onboarding/agency-admin'));
        return;
      }
      // TCK-3998 — la page d'où « Mot de passe oublié » était parti : la connexion la rouvre, session ouverte.
      const origine = intentionDOubliMemorisee() ?? SANS_ORIGINE;
      oublierIntentionDOubli();
      router.push(cheminDEntree('/auth/login', origine, { reset: '1' }));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422 && err.data && typeof err.data === 'object' && 'errors' in err.data) {
          setErrors((err.data as { errors: Record<string, string[]> }).errors);
        } else if (err.codeMetier === 'password_reset.invalid_link' && !activation) {
          setNouvelleDemande(cheminDEntree('/auth/forgot-password', intentionDOubliMemorisee() ?? SANS_ORIGINE));
        } else {
          // Le lien d'activation garde le formulaire : un nouveau lien ordinaire perdrait `activation=1`.
          // TCK-2026 (P192.01) — l'API rend un code stable pour un lien faux ou expiré, et une
          // adresse sans compte sous le même code : l'écran le traduit, le `message` de l'API
          // n'est qu'un repli pour un code que l'écran ne connaît pas.
          setGlobalError(
            err.codeMetier === 'password_reset.invalid_link'
              ? t('invalidBody')
              : (err.proseServeur ?? t('failed')),
          );
        }
      } else {
        setGlobalError(t('networkFailed'));
      }
    } finally {
      setLoading(false);
    }
  }

  if (!token || !email || lienMort) {
    return (
      <div>
        <div className="flex items-center justify-center size-14 rounded-full bg-destructive/10 text-destructive mb-6">
          <AlertTriangle className="size-7" aria-hidden="true" />
        </div>
        <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-balance mb-2">{t('invalidTitle')}</h1>
        <p role={lienMort ? 'alert' : undefined} className="text-muted-foreground text-sm leading-relaxed text-pretty mb-6">
          {t('invalidBody')}
        </p>
        <Link
          href={nouvelleDemande ?? '/auth/forgot-password'}
          className={`${CIBLE_LIEN_EN_LIGNE} inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline`}
        >
          {t('requestNewLink')}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-balance mb-2">
        {t('title')}
      </h1>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty mb-8">
        {t.rich('subtitle', {
          email,
          b: (chunks) => <strong className="text-foreground">{chunks}</strong>,
        })}
      </p>

      <FormGlobalError>{globalError}</FormGlobalError>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="password" className="block text-sm font-medium mb-1.5">
            {t('passwordLabel')}
          </label>
          <div className="relative">
            <Input
              id="password"
              profil="nouveau-mot-de-passe"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'password-error' : undefined}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('passwordPlaceholder')}
              className="pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className={`absolute inset-y-0 right-0 my-auto mr-1 ${BASCULE_MOT_DE_PASSE}`}
              aria-label={showPassword ? t('hidePassword') : t('showPassword')}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FormError id="password-error">{errors.password?.join(' ')}</FormError>
        </div>

        <div>
          <label htmlFor="password_confirmation" className="block text-sm font-medium mb-1.5">
            {t('confirmationLabel')}
          </label>
          <div className="relative">
            <Input
              id="password_confirmation"
              profil="nouveau-mot-de-passe"
              type={showPasswordConfirmation ? 'text' : 'password'}
              enterKeyHint="done"
              required
              minLength={8}
              value={passwordConfirmation}
              aria-invalid={errors.password_confirmation ? true : undefined}
              aria-describedby={
                errors.password_confirmation ? 'password_confirmation-error' : undefined
              }
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              placeholder={t('confirmationPlaceholder')}
              className="pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPasswordConfirmation((v) => !v)}
              className={`absolute inset-y-0 right-0 my-auto mr-1 ${BASCULE_MOT_DE_PASSE}`}
              aria-label={
                showPasswordConfirmation ? t('hideConfirmation') : t('showConfirmation')
              }
            >
              {showPasswordConfirmation ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FormError id="password_confirmation-error">
            {errors.password_confirmation?.join(' ')}
          </FormError>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full rounded-full h-11 text-base font-semibold"
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link
          href="/auth/login"
          className={`${CIBLE_LIEN_EN_LIGNE} font-semibold text-primary underline-offset-4 hover:underline`}
        >
          {t('backToLogin')}
        </Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
