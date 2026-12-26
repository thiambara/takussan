'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { PiedDEnregistrement } from '@/components/profile/sommaire/PiedDEnregistrement';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  PROPERTY_ENUM_NAMESPACES,
  enumLabel,
} from '@/components/property-form/options';
import { propertyTypeValues } from '@/lib/schemas/property';
import {
  useCreateSavedSearchMutation,
  useUpdateSavedSearchMutation,
  type SavedSearch,
  type SavedSearchNotificationFrequency,
} from '@/lib/queries/saved-searches';
import type { PropertyType } from '@/types/property';
import type { ApiError } from '@/lib/api';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

/** La donnée porte la CLÉ ; le libellé est résolu au rendu (patron TCK-286). */
const FREQUENCY_VALUES = ['daily', 'weekly'] as const;

const ENABLED_FREQUENCY: SavedSearchNotificationFrequency = 'daily';
const DISABLED_FREQUENCY: SavedSearchNotificationFrequency = 'off';

// Curated residential subset — the form targets locataires, not the full
// property catalog. The remaining types live on /properties for power users.
const PREFERRED_PROPERTY_TYPES: readonly PropertyType[] = [
  'apartment',
  'house',
  'villa',
  'studio',
  'room',
  'land',
];

/** TCK-3898 — le contrat cherché ; `both` n'est pas une valeur de l'API : la clé `contract_type` est alors absente. */
const CONTRATS = ['rent', 'sale', 'both'] as const;
type ContratCherche = (typeof CONTRATS)[number];

interface SearchPreferencesFormProps {
  readonly initial: SavedSearch | null;
  readonly emailVerified: boolean;
}

type FormValues = {
  contrat: ContratCherche;
  types: ReadonlySet<string>;
  budget: string;
  cities: string;
  alertsEnabled: boolean;
  frequency: SavedSearchNotificationFrequency;
};

function readInitial(initial: SavedSearch | null): FormValues {
  const criteria = (initial?.criteria ?? {}) as Record<string, unknown>;
  const rawTypes = Array.isArray(criteria.type)
    ? (criteria.type as unknown[]).filter((v): v is string => typeof v === 'string')
    : [];
  const rawCities = Array.isArray(criteria.cities)
    ? (criteria.cities as unknown[]).filter((v): v is string => typeof v === 'string')
    : typeof criteria.city === 'string' && criteria.city.length > 0
      ? [criteria.city as string]
      : [];
  const budget =
    typeof criteria.price_max === 'number'
      ? String(criteria.price_max)
      : typeof criteria.price_max === 'string'
        ? criteria.price_max
        : '';
  const freq: SavedSearchNotificationFrequency =
    initial?.notification_frequency &&
    (['off', 'daily', 'weekly'] as const).includes(
      initial.notification_frequency,
    )
      ? initial.notification_frequency
      : DISABLED_FREQUENCY;
  return {
    contrat: criteria.contract_type === 'rent' || criteria.contract_type === 'sale' ? criteria.contract_type : 'both',
    types: new Set(rawTypes),
    budget,
    cities: rawCities.join(', '),
    alertsEnabled: freq !== DISABLED_FREQUENCY,
    frequency: freq === DISABLED_FREQUENCY ? ENABLED_FREQUENCY : freq,
  };
}

function parseCities(raw: string): string[] {
  return raw
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

/**
 * TCK-1839 (P185.01) — en édition, le profil part des critères existants et ne remplace que les
 * quatre clés qu'il porte (`contract_type`, `type`, `cities`, `price_max`) : une alerte enregistrée depuis la
 * recherche garde ses autres critères. Une clé vidée par le formulaire est retirée. Les villes ne
 * se réécrivent que si leur saisie a changé ; alors `cities` remplace `city`.
 */
function buildCriteria(
  values: FormValues,
  baseline: FormValues,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const criteria: Record<string, unknown> = { ...existing };
  delete criteria.contract_type;
  delete criteria.type;
  delete criteria.price_max;
  if (values.contrat !== 'both') criteria.contract_type = values.contrat;
  if (values.types.size > 0) criteria.type = Array.from(values.types);

  const cities = parseCities(values.cities);
  const citiesChanged = cities.join(',') !== parseCities(baseline.cities).join(',');
  if (citiesChanged) {
    delete criteria.city;
    delete criteria.cities;
    if (cities.length > 0) criteria.cities = cities;
  }

  // ADR-0135 — le budget est un champ texte : « 150 000 » vaut 150000.
  const budgetNum = values.budget.trim() === '' ? null : Number(values.budget.replace(/[\s\u202f\u00a0]/g, ''));
  if (typeof budgetNum === 'number' && Number.isFinite(budgetNum) && budgetNum > 0) {
    criteria.price_max = budgetNum;
  }
  return criteria;
}

export function SearchPreferencesForm({
  initial,
  emailVerified,
}: SearchPreferencesFormProps) {
  const t = useTranslations('profile.searchPreferences');
  const idFormulaire = useId();
  const tCommon = useTranslations('common.actions');
  // TCK-292 — le vocabulaire des types de bien vient du dictionnaire, pas d'une table locale.
  const tType = useTranslations(PROPERTY_ENUM_NAMESPACES.type);
  const messageErreur = useMessageErreurApi();
  const baseline = useMemo(() => readInitial(initial), [initial]);
  const frequencyOptions = FREQUENCY_VALUES.map((value) => ({
    value,
    label: t(`frequency.${value}`),
  }));
  const [values, setValues] = useState<FormValues>(baseline);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // TCK-2635 — « Enregistrer » n'est actif que sur une modification, comptée réglage par réglage.
  const memesTypes =
    values.types.size === baseline.types.size && [...values.types].every((type) => baseline.types.has(type));
  const memesVilles = parseCities(values.cities).join('\u0000') === parseCities(baseline.cities).join('\u0000');
  const alertesModifiees =
    values.alertsEnabled !== baseline.alertsEnabled ||
    (values.alertsEnabled && values.frequency !== baseline.frequency);
  const modifications =
    Number(values.contrat !== baseline.contrat) +
    Number(!memesTypes) +
    Number(values.budget.trim() !== baseline.budget.trim()) +
    Number(!memesVilles) +
    Number(values.alertsEnabled !== baseline.alertsEnabled) +
    Number(values.alertsEnabled && values.frequency !== baseline.frequency);

  // Le formulaire crée tant que la lecture est vide : sans l'attendre, un second envoi créerait une seconde recherche.
  const createMutation = useCreateSavedSearchMutation({ attendreLaRelecture: true });
  const updateMutation = useUpdateSavedSearchMutation();
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const toggleType = (type: string, next: boolean) => {
    setValues((v) => {
      const out = new Set(v.types);
      if (next) out.add(type);
      else out.delete(type);
      return { ...v, types: out };
    });
  };

  const handleAlertsToggle = (next: boolean) => {
    if (!emailVerified && next) return;
    setValues((v) => ({ ...v, alertsEnabled: next }));
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const criteria = buildCriteria(values, baseline, initial?.criteria ?? {});
    const effectiveFreq: SavedSearchNotificationFrequency =
      values.alertsEnabled && emailVerified
        ? values.frequency
        : DISABLED_FREQUENCY;

    try {
      if (initial) {
        await updateMutation.mutateAsync({
          id: initial.id,
          criteria,
          // TCK-3993 — la clé absente garde la fréquence : l'adresse vérifiée n'est exigée que pour ACTIVER (TCK-136).
          ...(alertesModifiees ? { notification_frequency: effectiveFreq } : {}),
        });
      } else {
        await createMutation.mutateAsync({
          name: t('defaultName'),
          criteria,
          notification_frequency: effectiveFreq,
        });
      }
      setFeedback({ ok: true, message: t('saved') });
    } catch (err) {
      const apiErr = err as ApiError;
      setFeedback({
        ok: false,
        message: messageErreur(apiErr, t('saveError')),
      });
    }
  }

  return (
    <form id={idFormulaire} className="space-y-4" onSubmit={handleSubmit} data-testid="search-prefs-form">
      <div className="grid gap-3 md:grid-cols-2">
        <fieldset className="space-y-2 md:col-span-2">
          <legend className="text-xs font-semibold text-muted-foreground">{t('contractLabel')}</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {CONTRATS.map((contrat) => (
              <label
                key={contrat}
                className={
                  'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ' +
                  (values.contrat === contrat
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted')
                }
              >
                <input
                  type="radio"
                  name={`${idFormulaire}-contrat`}
                  className="size-4 accent-primary"
                  checked={values.contrat === contrat}
                  onChange={() => setValues((v) => ({ ...v, contrat }))}
                />
                <span>{t(`contract.${contrat}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2 md:col-span-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {t('typeLabel')}
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PREFERRED_PROPERTY_TYPES.map((type) => {
              const checked = values.types.has(type);
              return (
                <label
                  key={type}
                  className={
                    'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ' +
                    (checked
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted')
                  }
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={checked}
                    onChange={(e) => toggleType(type, e.target.checked)}
                    data-testid={`pref-type-${type}`}
                  />
                  <span>{enumLabel(tType, propertyTypeValues, type)}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="pref-budget"
            className="text-xs font-semibold text-muted-foreground"
          >
            {t('budgetLabel')}
          </label>
          <Input
            id="pref-budget"
            profil="montant"
            min={0}
            value={values.budget}
            onChange={(e) =>
              setValues((v) => ({ ...v, budget: e.target.value.replace(/[^\d\s\u202f\u00a0]/g, '') }))
            }
            placeholder={t('budgetPlaceholder')}
            data-testid="pref-budget"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="pref-cities"
            className="text-xs font-semibold text-muted-foreground"
          >
            {t('citiesLabel')}
          </label>
          <Input
            id="pref-cities"
            profil="lieu"
            value={values.cities}
            onChange={(e) =>
              setValues((v) => ({ ...v, cities: e.target.value }))
            }
            placeholder={t('citiesPlaceholder')}
            data-testid="pref-cities"
          />
          <p className="text-xs text-muted-foreground">{t('citiesHint')}</p>
        </div>
      </div>

      <div
        className="flex flex-col gap-2 rounded-md bg-card/60 px-3 py-3 md:flex-row md:items-center md:justify-between md:gap-4"
        data-testid="pref-alerts-block"
      >
        <div>
          <p className="text-sm font-semibold text-foreground">{t('alertsTitle')}</p>
          {emailVerified ? (
            <p className="text-xs text-muted-foreground">
              {t('alertsDescription')}
            </p>
          ) : (
            <p className="text-xs text-primary" data-testid="pref-alerts-unverified">
              {t('alertsUnverified')}{' '}
              {/* TCK-632 — vers les coordonnées du profil, qui ajoutent l'adresse (compte ouvert par
                  téléphone) et renvoient le lien ; `/auth/verify-email` ne savait que renvoyer. */}
              <Link
                href="/app/profile/contact"
                className="font-semibold underline"
              >
                {t('verifyEmailCta')}
              </Link>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              role="switch"
              className="size-4 accent-primary disabled:opacity-60"
              checked={values.alertsEnabled && emailVerified}
              disabled={!emailVerified}
              onChange={(e) => handleAlertsToggle(e.target.checked)}
              aria-label={t('alertsToggleAria')}
              data-testid="pref-alerts-toggle"
            />
            <span className="text-foreground">
              {values.alertsEnabled && emailVerified ? t('enabled') : t('disabled')}
            </span>
          </label>
          {values.alertsEnabled && emailVerified ? (
            <Select
              value={values.frequency}
              onValueChange={(value) =>
                setValues((v) => ({
                  ...v,
                  frequency: (value ?? v.frequency) as SavedSearchNotificationFrequency,
                }))
              }
              items={frequencyOptions as unknown as Array<{ value: string; label: string }>}
            >
              <SelectTrigger
                aria-label={t('frequencyAria')}
                data-testid="pref-alerts-frequency"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {frequencyOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          className={
            'text-sm ' + (feedback.ok ? 'text-success' : 'text-destructive')
          }
          data-testid="pref-feedback"
        >
          {feedback.message}
        </p>
      ) : null}

      <div>
        <Link
          href="/app/saved-searches"
          className="inline-flex min-h-8 items-center rounded-sm text-xs font-semibold text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('manageSavedSearches')}
        </Link>
      </div>

      {/* TCK-2635 — un seul « Enregistrer », actif sur une modification. */}
      <PiedDEnregistrement
        modifications={modifications}
        bouton={
          <Button type="submit" form={idFormulaire} disabled={isSubmitting || modifications === 0} data-testid="pref-save">
            {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
            {tCommon('save')}
          </Button>
        }
      />
    </form>
  );
}
