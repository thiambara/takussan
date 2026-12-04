'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, Lock } from 'lucide-react';

import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { CasesDuCode, LONGUEUR_DU_CODE } from '@/components/auth/CasesDuCode';
import { EnrolementDoubleFacteurExige } from '@/components/auth/EnrolementDoubleFacteurExige';
import { EnteteDEntreeDeConsole } from '@/components/auth/EnteteDEntreeDeConsole';
import { useEnvoiDePreuveRecente } from '@/components/auth/GardeDoubleFacteur';
import { Button } from '@/components/ui/button';
import type { CodeDoubleFacteur } from '@/lib/double-facteur';
import type { PlatformLevel } from '@/lib/platform-abilities';

interface EntreeConsoleDoubleFacteurProps {
  readonly code: CodeDoubleFacteur;
  /** TCK-3040 — le niveau de l'appelant, joint par l'API au refus ; absent, l'écran n'en nomme aucun. */
  readonly niveau?: PlatformLevel;
  /** TCK-3040 — qui est connecté, au pied de l'écran (« Connecté en tant que … »). */
  readonly compte?: { readonly nom: string; readonly email: string | null };
}

/**
 * TCK-1203 — l'entrée de la console plateforme refusée faute de second facteur (`EnsureSuperAdmin`).
 *
 * Sans 2FA sur le compte : l'enrôlement, comme `/onboarding/securite` — dont le juge ne connaît que
 * le rôle `super_admin` et renverrait un `viewer` ou un `support` ailleurs. 2FA présente mais pas
 * vue par CE jeton : le code récent, puis la console se relit.
 *
 * TCK-3040 (ADR-0142 ; maquette `console-entree`, approche a) — aux couleurs de la console : liseré, pastille
 * « Console », et le niveau de l'appelant (« Vous entrez dans la console en tant que Support »). Le lien « Utiliser
 * un code de récupération » de la maquette n'est pas rendu : `POST /api/auth/two-factor/step-up` n'accepte qu'un
 * code de l'application, et un lien qui ne mène nulle part serait pire que son absence.
 */
export function EntreeConsoleDoubleFacteur({ code, niveau, compte }: EntreeConsoleDoubleFacteurProps) {
  const t = useTranslations('auth.twoFactorGate');
  const tEntree = useTranslations('superAdmin.entree');
  const router = useRouter();
  const preuve = useEnvoiDePreuveRecente(() => router.refresh());

  if (code === 'two_factor_required') {
    return <EnrolementDoubleFacteurExige motif="superAdmin" destination="/super-admin" />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <EnteteDEntreeDeConsole />
      <main className="flex flex-1 justify-center px-5 pb-10 pt-6 lg:px-4 lg:pt-22">
        <div className="w-full max-w-[26.25rem]">
          <span className="hidden size-12 items-center justify-center rounded-full bg-primary/10 text-primary lg:inline-flex">
            <Lock className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <h1 className="font-display text-affiche-26 font-semibold leading-[1.15] tracking-tight text-balance lg:mt-5 lg:text-affiche-28 lg:leading-[1.1]">
            {t('stepUpTitle')}
          </h1>
          {niveau ? (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-corps text-foreground">
              {tEntree('enteringAs')} <PastilleDeNiveau niveau={niveau} />
            </p>
          ) : null}
          <p className="mt-2 text-sm text-muted-foreground text-pretty">
            {niveau ? tEntree('codeHint') : t('consoleStepUpBody')}
          </p>

          <form onSubmit={(e) => void preuve.valider(e)} className="mt-6">
            <label htmlFor="entree-console-code" className="sr-only">
              {t('codeLabel')}
            </label>
            <CasesDuCode
              id="entree-console-code"
              valeur={preuve.code}
              onChange={preuve.setCode}
              erreur={preuve.erreur !== null && preuve.code.length === LONGUEUR_DU_CODE}
              figee={preuve.envoi}
              aria-describedby={preuve.erreur ? 'entree-console-erreur' : undefined}
              etalees
            />
            {preuve.erreur ? (
              <p id="entree-console-erreur" role="alert" className="mt-3 text-sm text-destructive text-pretty">
                {preuve.erreur}
              </p>
            ) : null}
            <Button
              type="submit"
              className="mt-6 h-11 w-full gap-1.5 rounded-md border-0 px-4 text-corps"
              disabled={preuve.envoi || preuve.code.length !== LONGUEUR_DU_CODE}
            >
              {preuve.envoi ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {preuve.envoi ? t('confirming') : tEntree('enter')}
            </Button>
            <div className="mt-4 flex justify-end text-sm leading-normal">
              <button
                type="button"
                onClick={() => router.replace('/app')}
                disabled={preuve.envoi}
                className="rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                {t('cancel')}
              </button>
            </div>
          </form>

          {compte ? (
            <p className="mt-8 text-ui text-muted-foreground lg:mt-10 lg:border-t lg:border-border lg:pt-4">
              {tEntree('signedInAs', { name: compte.nom })}
              {compte.email ? <span className="hidden lg:inline"> · {compte.email}</span> : null}
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
