'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Building2, User } from 'lucide-react';

// HostWizardData / step list are intentionally trimmed compared to TCK-255:
// the "Votre premier bien" step has been removed so the wizard focuses on
// agency creation + OTP. After completion the user lands on the regular
// property-creation form (`/app/properties/new`) inside the dashboard.

import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/console/StatusBadge';
import { ChoiceCard, ChoiceCardGroup } from '@/components/ui/choice-card';
import { Input } from '@/components/ui/input';
import { CodeDePreproduction } from '@/components/auth/CodeDePreproduction';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { marquerArriveeDeParcours } from '@/lib/arrivee-de-parcours';
import { useAuth } from '@/context/AuthContext';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { ROUTES_LEGALES } from '@/lib/legal-routes';
import { useUserLocation } from '@/components/providers/UserLocationProvider';
import {
  WizardReprenable,
  type WizardStep,
} from '@/components/wizard/WizardReprenable';
import { hostIndividualOnboardAction } from '@/app/actions/onboarding';
import {
  phoneSendOtpAction,
  phoneVerifyOtpAction,
} from '@/app/actions/security';
import {
  formaterTelephone,
  normaliserIndicatif,
  numeroComposable,
  recomposerTelephone,
} from '@/lib/phone';
import { numeroDejaVerifie } from '@/lib/numero-deja-verifie';

import { numeroDuCompte, reprendreLeNumero } from './invite/numero-du-compte';

type Intent = 'individual' | 'professional';

type HostWizardData = {
  intent: Intent;
  agency: { name: string; primary_city: string; currency: string };
  phone_otp: { phone: string; code: string; verified: boolean };
  cgu_accepted: boolean;
};

/** Le bloc du numéro tel que le COMPTE le porte. */
function numeroDeLHote(user: Parameters<typeof numeroDuCompte>[0], indicatif: string): HostWizardData['phone_otp'] {
  const { number, code, verified } = numeroDuCompte(user, indicatif);
  return { phone: number, code, verified };
}

const CURRENCIES = ['XOF', 'XAF', 'EUR', 'USD'] as const;
type Currency = (typeof CURRENCIES)[number];

/**
 * Map an ipapi `currency` (any ISO 4217 code) to one of the four currencies
 * the backend accepts. Returns `null` when the geo currency isn't supported
 * so the caller can fall back to `XOF` (the platform default for Senegal).
 */
function matchSupportedCurrency(raw: string | undefined): Currency | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  return (CURRENCIES as readonly string[]).includes(upper)
    ? (upper as Currency)
    : null;
}

/**
 * TCK-255 — Host individual onboarding wizard.
 *
 * Trois étapes :
 *   1. Intent (individual vs professional)
 *   2. Identity + phone OTP
 *   3. Recap + CGU + publish
 *
 * ⚠ TCK-496 — il y en avait QUATRE : un « mode de paiement » se glissait entre
 * l'identité et le récapitulatif. On y demandait par quel opérateur être payé à
 * quelqu'un qui n'avait pas encore d'annonce, et la réponse n'était lue par
 * rien — le service back reporte lui-même la configuration réelle au premier
 * encaissement. *Ce qui est demandé doit servir à ce qu'on est en train de
 * faire.* La question reste légitime ; c'est son moment qui ne l'était pas.
 *
 * Les trois étapes restantes se défendent chacune : le mode oriente la suite,
 * l'OTP est une exigence de sécurité (`features.md#21`), les CGU sont un
 * consentement.
 *
 * Uses the generic `<WizardReprenable>` (TCK-250) for autosave + resume.
 * On completion, hits `hostIndividualOnboardAction` which creates the
 * agency + owner profile in a single transaction (Laravel side) and pins
 * the new active_profile cookie. The user is then routed to
 * `/app/properties/new` to publish their first listing through the regular
 * property-creation form (no more inline "first property" step in the
 * wizard — TCK-255 follow-up).
 */
export function HostIndividualWizard() {
  const t = useTranslations('onboarding.host');
  const tWizard = useTranslations('wizardDrafts.component');
  const router = useRouter();
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const { location, loading: locationLoading } = useUserLocation();

  // Reuse the user's geo-IP context (resolved once site-wide via
  // `UserLocationProvider`, cached 24h in localStorage) to pre-fill the
  // city / currency / dialing-code defaults. The user can still override
  // every value in the form — this just removes friction on the happy path.
  const initialData: HostWizardData = useMemo(() => {
    const fullName = user
      ? [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
      : '';
    const geoCity = location?.city?.trim() ?? '';
    const geoCurrency = matchSupportedCurrency(location?.currency) ?? 'XOF';
    const indicatif = normaliserIndicatif(location?.country_calling_code);

    return {
      intent: 'individual',
      agency: {
        name: fullName ? t('defaults.spaceNameOf', { name: fullName }) : '',
        primary_city: geoCity,
        currency: geoCurrency,
      },
      // TCK-566 — le numéro connu, remis en E.164 ; sinon RIEN. L'indicatif
      // géo était amorcé ici comme VALEUR (`+221`) : un clic en tête du champ
      // et les chiffres passaient devant lui (`780143710+221`, relu tel quel
      // au récapitulatif puis enregistré par l'envoi du code). Il est
      // désormais le préfixe affiché de `<PhoneInput>`, jamais une valeur.
      //
      // Users who already verified their phone (registration, prior
      // onboarding, profile flow) skip the OTP UI; the backend service
      // mirrors this — `phone_verified_at !== null` ⇒ no fresh OTP check.
      phone_otp: numeroDeLHote(user, indicatif),
      cgu_accepted: false,
    };
  }, [user, t, location]);

  // TCK-566 — un brouillon relu repasse par la même normalisation que
  // `initialData`. L'ancien autosave a écrit, pour un compte sans numéro, le
  // téléphone amorcé à l'indicatif (`+221`) : réinjecté brut, il rendait ce
  // brouillon fantôme différent de l'état vierge (qui porte `''`), donc jamais
  // supprimé ; et une forme corrompue (`780143710+221`) laissait « Envoyer le
  // code » inactif sans explication.
  const indicatifGeo = normaliserIndicatif(location?.country_calling_code);
  //
  // TCK-2372 (P249.03) — un brouillon écrit avant porte encore `preferences`
  // (le « Type de bien principal », retiré : rien ne le lisait). La clé est
  // retirée à la relecture : gardée, elle rendait le brouillon fantôme hérité
  // différent de l'état vierge, donc jamais supprimé.
  const relireBrouillon = useCallback(
    (data: HostWizardData): HostWizardData => {
      const { preferences: _retire, ...reste } = data as HostWizardData & { preferences?: unknown };
      // P340.02 (TCK-3938) — le brouillon garde la SAISIE, jamais la vérification : seul le compte la dit.
      const { number, code, verified } = reprendreLeNumero(
        { number: reste.phone_otp?.phone },
        numeroDuCompte(user, indicatifGeo),
        indicatifGeo,
      );
      return { ...reste, phone_otp: { phone: number, code, verified } };
    },
    [indicatifGeo, user],
  );

  // P340.03 (TCK-3940) — l'API a refusé le numéro (ce n'est pas celui du compte) : une fois le compte relu, le
  // récapitulatif reprend son numéro et son état. Rouvrir la saisie ne suffirait pas : si le numéro du compte est
  // vérifié, demander un code pour un autre est refusé aussi (`phone.change_requires_proof`).
  const [numeroAReprendre, setNumeroAReprendre] = useState(false);
  const numeroRepris = useCallback(() => setNumeroAReprendre(false), []);

  const handleComplete = useCallback(
    async (data: HostWizardData) => {
      // Defensive: the gate is also enforced by `canAdvance` on the recap
      // step, but we re-check here so a corrupt resumed draft doesn't
      // sneak through.
      if (!data.cgu_accepted) {
        toast.add({
          title: t('errors.cguTitle'),
          description: t('errors.cguBody'),
          type: 'error',
        });
        return;
      }
      if (!data.phone_otp.verified) {
        toast.add({
          title: t('errors.otpTitle'),
          description: t('errors.otpBody'),
          type: 'error',
        });
        return;
      }

      const result = await hostIndividualOnboardAction({
        agency: data.agency,
        phone_otp: { phone: data.phone_otp.phone, code: data.phone_otp.code },
        cgu_accepted: data.cgu_accepted,
      });

      if (!result.ok) {
        toast.add({
          title: t('errors.submitTitle'),
          description: result.message,
          type: 'error',
        });
        if (result.errors?.['phone_otp.phone'] && (await refreshUser()) === 'ouverte') setNumeroAReprendre(true);
        return;
      }

      await refreshUser();
      // TCK-2615 — l'arrivée qui suit l'assistant n'ouvre aucune fenêtre de bienvenue.
      marquerArriveeDeParcours('assistant');
      // TCK-625 — le message dit ce qui s'est passé. Il annonçait « votre premier bien est en
      // brouillon » : aucun bien n'est créé ici, l'API ne crée que l'espace. Et « Professionnel »
      // n'était jamais lu : le choix menait au même endroit que « Particulier ». Il mène
      // désormais à la demande de transformation de l'espace en agence, vérifiée par l'équipe.
      if (data.intent === 'professional') {
        toast.add({ title: t('success.title'), description: t('success.bodyProfessional'), type: 'success' });
        router.push('/app/settings/agency/upgrade');
        return;
      }
      toast.add({ title: t('success.title'), description: t('success.body'), type: 'success' });
      router.push('/app/properties/new');
    },
    [refreshUser, router, t, toast],
  );

  const steps: WizardStep<HostWizardData>[] = useMemo(
    () => [
      {
        id: 'intent',
        title: t('steps.intent.title'),
        subtitle: t('steps.intent.subtitle'),
        render: ({ data, setData }) => (
          <IntentStep data={data} setData={setData} />
        ),
      },
      {
        id: 'identity',
        title: t('steps.identity.title'),
        subtitle: t('steps.identity.subtitle'),
        canAdvance: (d) =>
          (d.agency?.name ?? '').trim() !== '' &&
          (d.agency?.primary_city ?? '').trim() !== '' &&
          (d.agency?.currency ?? '') !== '' &&
          (d.phone_otp?.phone ?? '').trim() !== '' &&
          d.phone_otp?.verified === true,
        render: ({ data, setData }) => (
          <IdentityStep data={data} setData={setData} />
        ),
      },
      {
        id: 'recap',
        title: t('steps.recap.title'),
        subtitle: t('steps.recap.subtitle'),
        canAdvance: (d) => Boolean(d.cgu_accepted) && d.phone_otp?.verified === true,
        render: ({ data, setData }) => (
          <RecapStep data={data} setData={setData} numeroAReprendre={numeroAReprendre} onNumeroRepris={numeroRepris} />
        ),
      },
    ],
    [t, numeroAReprendre, numeroRepris],
  );

  // Wait one beat for the geo-IP lookup to settle before mounting the
  // wizard so `initialData` carries city/currency/dialing-code defaults on
  // the very first render — otherwise `WizardReprenable`'s internal
  // `useState(initialData)` would freeze the empty defaults in place.
  // Even on a cache hit the skeleton shows for at least one render tick:
  // `UserLocationProvider` defers its state update by a microtask so the
  // write leaves the effect's synchronous body. Brief, but not "invisible" —
  // this comment said synchronously, and it stopped being true when that
  // deferral landed.
  if (locationLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex w-full max-w-4xl flex-col gap-4"
      >
        <span className="sr-only">{tWizard('loading')}</span>
        <div className="h-1 w-full rounded-full bg-muted" />
        <div className="h-8 w-2/3 rounded-lg bg-muted motion-safe:animate-pulse" />
        <div className="h-28 rounded-xl bg-muted motion-safe:animate-pulse" />
        <div className="h-28 rounded-xl bg-muted motion-safe:animate-pulse" />
      </div>
    );
  }

  return (
    <WizardReprenable<HostWizardData>
      storageKey="host-individual-wizard"
      initialData={initialData}
      relireBrouillon={relireBrouillon}
      steps={steps}
      onComplete={handleComplete}
    />
  );
}

// --- Step components ----------------------------------------------------

type StepProps = {
  data: HostWizardData;
  setData: (next: HostWizardData) => void;
};

function IntentStep({ data, setData }: StepProps) {
  const t = useTranslations('onboarding.host.steps.intent');
  const setIntent = (intent: Intent) => setData({ ...data, intent });

  return (
    <ChoiceCardGroup legend={t('legend')}>
      <ChoiceCard
        name="intent"
        value="individual"
        checked={data.intent === 'individual'}
        onSelect={() => setIntent('individual')}
        icon={<User className="size-5" aria-hidden />}
        title={t('options.individual.title')}
        description={t('options.individual.body')}
      />

      <ChoiceCard
        name="intent"
        value="professional"
        checked={data.intent === 'professional'}
        onSelect={() => setIntent('professional')}
        icon={<Building2 className="size-5" aria-hidden />}
        title={t('options.professional.title')}
        description={t('options.professional.body')}
      >
        {/* TCK-625 — le chemin professionnel EXISTE : l'espace se crée ici, puis sa
            transformation en agence se demande depuis `/app/settings/agency/upgrade`. L'avis
            renvoyait au support par courriel et laissait le choix sans effet. */}
        <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-4 text-sm">
          <p className="font-medium text-foreground">{t('professionalNotice.title')}</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            {t('professionalNotice.body')}
          </p>
        </div>
      </ChoiceCard>
    </ChoiceCardGroup>
  );
}

function IdentityStep({ data, setData }: StepProps) {
  const t = useTranslations('onboarding.host.steps.identity');

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="agency-name">{t('fields.spaceName')}</Label>
          <Input
            id="agency-name"
            profil="nom"
            autoComplete="organization"
            placeholder={t('placeholders.spaceName')}
            value={data.agency.name}
            onChange={(e) =>
              setData({ ...data, agency: { ...data.agency, name: e.target.value } })
            }
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="agency-city">{t('fields.primaryCity')}</Label>
          <Input
            id="agency-city"
            profil="lieu"
            placeholder={t('placeholders.primaryCity')}
            value={data.agency.primary_city}
            onChange={(e) =>
              setData({
                ...data,
                agency: { ...data.agency, primary_city: e.target.value },
              })
            }
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="agency-currency">{t('fields.currency')}</Label>
          <Select
            value={data.agency.currency}
            onValueChange={(value) =>
              setData({
                ...data,
                agency: { ...data.agency, currency: value ?? '' },
              })
            }
            // TCK-2616 — le code (`XOF`) part à l'API ; la personne lit « F CFA ».
            items={CURRENCIES.map((c) => ({ value: c, label: t(`currencies.${c}`) }))}
          >
            <SelectTrigger id="agency-currency" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`currencies.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <PhoneOtpField data={data} setData={setData} />
    </div>
  );
}

function PhoneOtpField({ data, setData }: StepProps) {
  const t = useTranslations('onboarding.host.steps.identity');
  const toast = useToast();
  const { refreshUser } = useAuth();
  const [sendPending, startSend] = useTransition();
  const [verifyPending, startVerify] = useTransition();
  // P340.03 (TCK-3940) — le numéro qui a REÇU le code. L'API juge un code contre le numéro du compte, donc contre
  // celui-là : dès que la saisie en diffère, le champ du code disparaît et un nouvel envoi est dû.
  const [numeroDuCode, setNumeroDuCode] = useState<string | null>(null);
  // TCK-620 (ADR-0060) — le code que l'API rend hors production.
  const [otpApercu, setOtpApercu] = useState<string | null>(null);
  const { location } = useUserLocation();
  const indicatif = normaliserIndicatif(location?.country_calling_code);
  const numeroPret = numeroComposable(data.phone_otp.phone);

  /**
   * Le numéro est vérifié : par ce code, ou déjà (`phone.already_verified`). Le compte est relu : lui seul fera foi au
   * retour sur l'assistant (P340.02).
   */
  const noterVerifie = async () => {
    setData({
      ...data,
      // TCK-1362 (P84.03) — le code vérifié quitte l'état : sinon le brouillon serveur, gardé
      // jusqu'à 90 jours, en gardait la seule copie en clair (l'API le garde haché, 5 min).
      phone_otp: { ...data.phone_otp, code: '', verified: true },
    });
    toast.add({
      title: t('otp.verifiedTitle'),
      description: t('otp.verifiedBody'),
      type: 'success',
    });
    await refreshUser();
  };

  const handleSend = () => {
    const phone = data.phone_otp.phone;
    if (!numeroComposable(phone)) return;
    startSend(async () => {
      // Persist the typed phone alongside the OTP request — the wizard is
      // the first place the user enters a phone number, so the user record
      // is empty until we forward it here.
      const res = await phoneSendOtpAction(phone);
      if (!res.ok) {
        if (numeroDejaVerifie(res)) {
          await noterVerifie();
          return;
        }
        toast.add({
          title: t('otp.errors.sendFailed'),
          description: res.message,
          type: 'error',
        });
        return;
      }
      // Pull the freshly-persisted phone (and reset verification state)
      // into the auth context so the rest of the app stays in sync.
      await refreshUser();
      setNumeroDuCode(phone);
      setOtpApercu(res.data?.codeApercu ?? null);
      toast.add({
        title: t('otp.sentTitle'),
        // TCK-589 — le code part par SMS ; l'API ne le rend qu'hors production (TCK-620, ADR-0060).
        description: t('otp.sentBody'),
        type: 'success',
      });
    });
  };

  const handleVerify = () => {
    if (data.phone_otp.code.length !== 6) return;
    startVerify(async () => {
      const res = await phoneVerifyOtpAction(data.phone_otp.code);
      if (!res.ok && !numeroDejaVerifie(res)) {
        toast.add({
          title: t('otp.errors.verifyFailed'),
          description: res.message,
          type: 'error',
        });
        return;
      }
      await noterVerifie();
    });
  };

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">{t('otp.heading')}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-pretty text-muted-foreground">
            {t('otp.body')}
          </p>
        </div>
        <StatusBadge
          tone={data.phone_otp.verified ? 'success' : 'attention'}
          label={data.phone_otp.verified ? t('otp.statusVerified') : t('otp.statusPending')}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-1">
          <Label htmlFor="phone-otp-phone">{t('fields.phone')}</Label>
          <PhoneInput
            id="phone-otp-phone"
            indicatif={indicatif}
            value={data.phone_otp.phone}
            onValueChange={(phone) =>
              setData({
                ...data,
                phone_otp: {
                  ...data.phone_otp,
                  phone,
                  // Editing the phone invalidates a previous OTP — the
                  // user has to re-send and re-verify.
                  code: '',
                  verified: false,
                },
              })
            }
            disabled={data.phone_otp.verified}
          />
        </div>
        {/* `items-start` + `mt-4.5` : le bouton s'aligne sur le CHAMP, pas sur la
            ligne d'aide que `<PhoneInput>` pose en dessous (TCK-566). La marge
            reprend la hauteur du libellé : `text-sm leading-none` (14 px) + `gap-1`. */}
        <div className="flex items-start sm:mt-4.5">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full px-4 sm:w-auto"
            onClick={handleSend}
            disabled={sendPending || data.phone_otp.verified || !numeroPret}
          >
            {sendPending ? t('otp.sending') : t('otp.sendCta')}
          </Button>
        </div>
      </div>

      {numeroDuCode !== null && numeroDuCode === data.phone_otp.phone && !data.phone_otp.verified ? (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-1">
              <Label htmlFor="phone-otp-code">{t('fields.otpCode')}</Label>
              <Input
                id="phone-otp-code"
                profil="code"
                placeholder="123456"
                maxLength={6}
                className="tabular-nums tracking-widest"
                value={data.phone_otp.code}
                onChange={(e) =>
                  setData({
                    ...data,
                    phone_otp: {
                      ...data.phone_otp,
                      code: e.target.value.replace(/\D/g, '').slice(0, 6),
                    },
                  })
                }
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                className="h-11 w-full px-4 sm:w-auto"
                onClick={handleVerify}
                disabled={verifyPending || data.phone_otp.code.length !== 6}
              >
                {verifyPending ? t('otp.verifying') : t('otp.verifyCta')}
              </Button>
            </div>
          </div>
          <CodeDePreproduction
            code={otpApercu}
            onUtiliser={(code) =>
              setData({ ...data, phone_otp: { ...data.phone_otp, code } })
            }
          />
        </>
      ) : null}
    </div>
  );
}

type RecapStepProps = StepProps & {
  readonly numeroAReprendre: boolean;
  readonly onNumeroRepris: () => void;
};

function RecapStep({ data, setData, numeroAReprendre, onNumeroRepris }: RecapStepProps) {
  const { user } = useAuth();
  const t = useTranslations('onboarding.host.steps.recap');
  const tDevises = useTranslations('onboarding.host.steps.identity.currencies');
  const { location } = useUserLocation();
  const indicatif = normaliserIndicatif(location?.country_calling_code);
  useEffect(() => {
    if (!numeroAReprendre) return;
    setData({ ...data, phone_otp: numeroDeLHote(user, indicatif) });
    onNumeroRepris();
  }, [numeroAReprendre, onNumeroRepris, data, setData, user, indicatif]);
  const telephone = data.phone_otp.phone
    ? formaterTelephone(recomposerTelephone(data.phone_otp.phone, indicatif))
    : '';

  const rows: Array<{ label: string; value: string }> = [
    { label: t('rows.spaceName'), value: data.agency.name || '—' },
    {
      label: t('rows.primaryCity'),
      value: data.agency.primary_city || '—',
    },
    {
      label: t('rows.currency'),
      value: tDevises.has(data.agency.currency) ? tDevises(data.agency.currency) : data.agency.currency || '—',
    },
    { label: t('rows.phone'), value: telephone || '—' },
    {
      label: t('rows.phoneVerified'),
      value: data.phone_otp.verified ? t('rows.yes') : t('rows.no'),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl className="divide-y divide-border rounded-xl border border-border">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm"
          >
            <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 text-right font-medium break-words text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>

      {!data.phone_otp.verified ? (
        <p className="rounded-lg border border-warning/20 bg-warning/10 px-4 py-3 text-sm text-warning">
          {t('warnings.otpRequired')}
        </p>
      ) : null}

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm transition-colors has-[:checked]:border-primary/40 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring">
        <input
          type="checkbox"
          checked={data.cgu_accepted}
          onChange={(e) =>
            setData({ ...data, cgu_accepted: e.target.checked })
          }
          className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none"
        />
        <span className="leading-relaxed text-foreground">
          {t.rich('cgu.label', {
            link: (chunks) => (
              <LienLocalise
                href={ROUTES_LEGALES.terms}
                target="_blank"
                rel="noopener"
                className="text-primary underline-offset-4 hover:underline"
              >
                {chunks}
              </LienLocalise>
            ),
          })}
        </span>
      </label>
    </div>
  );
}
