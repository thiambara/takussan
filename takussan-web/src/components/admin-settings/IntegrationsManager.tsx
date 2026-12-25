'use client';

import { useCallback, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2, Loader2, Plug, Plus, Trash2, XCircle } from 'lucide-react';
import { EmptyState } from '@/components/feedback';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { formatDateTime } from '@/lib/format';
import type { Locale } from '@/i18n/config';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormError, FormGlobalError } from '@/components/forms/FormError';
import { traduireChampsErreurs } from '@/lib/schemas/messages';
import { useTraducteurValidation } from '@/hooks/useTraducteurValidation';
import {
  hasWebhookEndpoint,
  integrationFormSchema,
  isPaymentProvider,
  isSmsProvider,
  normaliseIntegrationForm,
  type IntegrationFormValues,
} from '@/lib/schemas/setting';
import {
  createIntegrationAction,
  deleteIntegrationAction,
  testIntegrationAction,
  updateIntegrationAction,
} from '@/app/actions/admin-settings';
import type { Integration, IntegrationTestResult, PaymentProviderSchema } from '@/types/setting';
import { IntegrationWebhookEndpoint } from './IntegrationWebhookEndpoint';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { avecGardeDoubleFacteurAction } from '@/lib/double-facteur';

/**
 * Integration providers manager — TCK-068.
 *
 * Cards-per-provider layout. The create/edit dialog treats credentials as
 * write-only: on edit, an empty input keeps the existing secret intact
 * (the backend never returns secrets in clear text).
 *
 * TCK-293 — chaque carte de paiement porte son adresse de notification
 * (`IntegrationWebhookEndpoint`), préchargée par la page.
 */

interface IntegrationsManagerProps {
  readonly initialIntegrations: Integration[];
  /** TCK-293 — l'adresse de notification de chaque intégration de paiement, par identifiant. */
  readonly initialWebhookUrls?: Readonly<Record<number, string>>;
  /**
   * TCK-602 (ADR-0051 §3) — les champs que chaque fournisseur de paiement exige, lus sur le serveur :
   * le formulaire présente ce que le pilote lit, et rien d'autre.
   */
  readonly paymentProviders?: readonly PaymentProviderSchema[];
}

const PROVIDER_SUGGESTIONS = [
  { value: 'wave', label: 'Wave' },
  { value: 'orange_money', label: 'Orange Money' },
  { value: 'lemon_squeezy', label: 'Lemon Squeezy' },
  { value: 'stripe', label: 'Stripe' },
  { value: 'mailgun', label: 'Mailgun' },
  // TCK-102 — SMS multi-provider. `sms_free` and `sms_expresso` sont
  // réservés (placeholders) tant qu'aucun contrat carrier-direct
  // n'existe ; ils ne figurent pas ici.
  { value: 'sms_orange', label: 'SMS — Orange Sénégal' },
  { value: 'sms_mtarget', label: 'SMS — Mtarget' },
  { value: 'sms_lafricamobile', label: 'SMS — LAfricaMobile' },
];

/**
 * TCK-2676 — le nom d'un fournisseur tel que l'écran le montre : « Orange Money », jamais la valeur
 * d'API `orange_money` (titre du dialogue, confirmation de suppression, nom accessible). Un
 * fournisseur hors de la liste garde l'ancien rendu, tirets bas remplacés par des espaces.
 */
function nomDuFournisseur(provider: string): string {
  return PROVIDER_SUGGESTIONS.find((p) => p.value === provider)?.label ?? provider.replace(/_/g, ' ');
}

function emptyForm(): IntegrationFormValues {
  return {
    provider: '',
    is_active: true,
    api_key: '',
    api_secret: '',
    webhook_url: '',
    notes: '',
    sms_client_id: '',
    sms_client_secret: '',
    sms_sender_address: '',
    sms_sender_name: '',
    sms_username: '',
    sms_password: '',
    sms_sender_id: '',
    sms_service_id: '',
    sms_accountid: '',
    sms_host: '',
    payment_credentials: {},
  };
}

export function IntegrationsManager({
  initialIntegrations,
  initialWebhookUrls = {},
  paymentProviders = [],
}: IntegrationsManagerProps) {
  const t = useTranslations('adminSettings.integrations');
  // À la RACINE du dictionnaire : `t` est cantonné à `adminSettings.integrations` et ne peut pas
  // résoudre un `validation.setting.…`.
  const tValidation = useTraducteurValidation();
  const locale = useLocale() as Locale;
  const [integrations, setIntegrations] = useState<Integration[]>(initialIntegrations);
  const [testResults, setTestResults] = useState<
    Record<number, { kind: 'success' | 'error'; message: string } | 'loading' | undefined>
  >({});
  const [dialogMode, setDialogMode] = useState<'closed' | 'create' | { edit: Integration }>('closed');
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  // TCK-761 (P15.04) — créer, modifier, tester ou supprimer une intégration exige la 2FA de
  // l'admin (`IntegrationController@store|update|test|destroy`) : un refus ouvre la boîte de la
  // coque, puis le geste est rejoué. Hors de la coque (`null`), le refus s'affiche comme avant.
  const garde = useGardeDoubleFacteur();

  const handleTest = useCallback((integration: Integration) => {
    setTestResults((prev) => ({ ...prev, [integration.id]: 'loading' }));
    startTransition(async () => {
      const result = await avecGardeDoubleFacteurAction(() => testIntegrationAction(integration.id, espaceDeLOnglet()), garde);
      if (!result.ok) {
        setTestResults((prev) => ({
          ...prev,
          [integration.id]: { kind: 'error', message: result.message },
        }));
        return;
      }
      const payload = result.data as IntegrationTestResult;
      setTestResults((prev) => ({
        ...prev,
        [integration.id]: {
          kind: payload.ok ? 'success' : 'error',
          message: payload.message,
        },
      }));
      if (payload.ok && payload.last_used_at) {
        setIntegrations((prev) =>
          prev.map((i) =>
            i.id === integration.id ? { ...i, last_used_at: payload.last_used_at ?? null } : i,
          ),
        );
      }
    });
  }, [garde]);

  const handleToggle = useCallback((integration: Integration) => {
    startTransition(async () => {
      const result = await avecGardeDoubleFacteurAction(
        () => updateIntegrationAction(integration.id, { is_active: !integration.is_active }, espaceDeLOnglet()),
        garde,
      );
      if (!result.ok) {
        setRowError({ id: integration.id, message: result.message });
        return;
      }
      if (result.data) {
        setIntegrations((prev) =>
          prev.map((i) => (i.id === integration.id ? (result.data as Integration) : i)),
        );
      }
    });
  }, [garde]);

  const handleDelete = useCallback((integration: Integration) => {
    const ok = window.confirm(t('confirmDelete', { provider: nomDuFournisseur(integration.provider) }));
    if (!ok) return;
    startTransition(async () => {
      const result = await avecGardeDoubleFacteurAction(() => deleteIntegrationAction(integration.id, espaceDeLOnglet()), garde);
      if (!result.ok) {
        setRowError({ id: integration.id, message: result.message });
        return;
      }
      setIntegrations((prev) => prev.filter((i) => i.id !== integration.id));
    });
  }, [t, garde]);

  const handleCreate = useCallback(
    async (values: IntegrationFormValues) => {
      const parsed = integrationFormSchema.safeParse(values);
      if (!parsed.success) {
        // `fieldErrors` porte des CLÉS (`validation.setting.…`), pas des libellés : sans cette
        // résolution, `<FormError>` affiche `validation.setting.providerRequired` (TCK-292, lot L).
        return {
          ok: false as const,
          errors: traduireChampsErreurs(
            parsed.error.flatten().fieldErrors as Record<string, string[]>,
            tValidation,
          ),
        };
      }
      const payload = normaliseIntegrationForm(parsed.data, 'create');
      const result = await avecGardeDoubleFacteurAction(() => createIntegrationAction(payload, espaceDeLOnglet()), garde);
      if (!result.ok) {
        return {
          ok: false as const,
          errors: result.errors ?? { provider: [result.message] },
        };
      }
      if (result.data) setIntegrations((prev) => [result.data as Integration, ...prev]);
      return { ok: true as const };
    },
    [tValidation, garde],
  );

  const handleEdit = useCallback(
    async (integration: Integration, values: IntegrationFormValues) => {
      const parsed = integrationFormSchema.safeParse(values);
      if (!parsed.success) {
        // `fieldErrors` porte des CLÉS (`validation.setting.…`), pas des libellés : sans cette
        // résolution, `<FormError>` affiche `validation.setting.providerRequired` (TCK-292, lot L).
        return {
          ok: false as const,
          errors: traduireChampsErreurs(
            parsed.error.flatten().fieldErrors as Record<string, string[]>,
            tValidation,
          ),
        };
      }
      const payload = normaliseIntegrationForm(parsed.data, 'edit');
      const result = await avecGardeDoubleFacteurAction(
        () => updateIntegrationAction(integration.id, payload, espaceDeLOnglet()),
        garde,
      );
      if (!result.ok) {
        return {
          ok: false as const,
          errors: result.errors ?? { provider: [result.message] },
        };
      }
      if (result.data) {
        setIntegrations((prev) =>
          prev.map((i) => (i.id === integration.id ? (result.data as Integration) : i)),
        );
      }
      return { ok: true as const };
    },
    [tValidation, garde],
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button type="button" onClick={() => setDialogMode('create')}>
          <Plus aria-hidden="true" />
          <span>{t('add')}</span>
        </Button>
      </div>

      {integrations.length === 0 ? (
        <EmptyState
          icon={<Plug className="size-8" aria-hidden="true" />}
          title={t('empty_title')}
          description={t('empty_description')}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {integrations.map((integration) => {
            const testState = testResults[integration.id];
            // TCK-3450 — la carte se lit, se coupe et se supprime ; l'API refuse le test et les identifiants.
            const fournisseurRetire = integration.health_status === 'provider_retired';
            return (
              <article
                key={integration.id}
                className="space-y-3 rounded-xl border border-border bg-card p-5"
              >
                <header className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Plug className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-semibold capitalize text-foreground">
                        {nomDuFournisseur(integration.provider)}
                      </h3>
                      <p className="text-xs text-pretty tabular-nums text-muted-foreground">
                        {fournisseurRetire ? t('statusProviderRetired') : integration.is_active ? t('statusActive') : t('statusInactive')}
                        {integration.last_used_at
                          ? t('lastTest', {
                            // TCK-292 — la locale ACTIVE, plus `fr-FR` en dur : la date
                            // s'affichait en français quelle que soit la langue choisie.
                            // TCK-2676 — le format commun de l'application, sans les secondes.
                            date: formatDateTime(integration.last_used_at, locale),
                          })
                          : null}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={integration.is_active ? 'outline' : 'default'}
                    onClick={() => handleToggle(integration)}
                    disabled={isPending}
                  >
                    {integration.is_active ? t('deactivate') : t('activate')}
                  </Button>
                </header>

                {testState === 'loading' ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    <span>{t('testing')}</span>
                  </div>
                ) : testState ? (
                  <div
                    role="status"
                    className={`flex items-center gap-2 text-xs ${
                      testState.kind === 'success' ? 'text-success' : 'text-destructive'
                    }`}
                  >
                    {testState.kind === 'success' ? (
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{testState.message}</span>
                  </div>
                ) : null}

                {rowError?.id === integration.id ? (
                  <FormError>{rowError.message}</FormError>
                ) : null}

                {hasWebhookEndpoint(integration.provider) ? (
                  <IntegrationWebhookEndpoint
                    integrationId={integration.id}
                    provider={integration.provider}
                    initialUrl={initialWebhookUrls[integration.id] ?? null}
                  />
                ) : null}

                <div className="flex flex-wrap gap-2 pt-2">
                  {fournisseurRetire ? null : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleTest(integration)}
                        disabled={isPending}
                      >
                        {t('test')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDialogMode({ edit: integration })}
                        disabled={isPending}
                      >
                        {t('configure')}
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    // TCK-2676 — un libellé, plus une poubelle seule collée à « Configurer » : poussé
                    // au bout de la rangée, le nom accessible commence par le texte visible.
                    aria-label={t('deleteAria', { provider: nomDuFournisseur(integration.provider) })}
                    className="ms-auto text-muted-foreground hover:text-destructive"
                    onClick={() => handleDelete(integration)}
                    disabled={isPending}
                  >
                    <Trash2 aria-hidden="true" />
                    <span>{t('delete')}</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {dialogMode !== 'closed' ? (
        <IntegrationDialog
          open
          onClose={() => setDialogMode('closed')}
          mode={dialogMode === 'create' ? 'create' : 'edit'}
          integration={dialogMode === 'create' ? undefined : dialogMode.edit}
          onCreate={handleCreate}
          onEdit={handleEdit}
          paymentProviders={paymentProviders}
        />
      ) : null}
    </div>
  );
}

interface IntegrationDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: 'create' | 'edit';
  readonly integration?: Integration;
  readonly onCreate: (
    values: IntegrationFormValues,
  ) => Promise<{ ok: true } | { ok: false; errors: Record<string, string[]> }>;
  readonly onEdit: (
    integration: Integration,
    values: IntegrationFormValues,
  ) => Promise<{ ok: true } | { ok: false; errors: Record<string, string[]> }>;
  readonly paymentProviders: readonly PaymentProviderSchema[];
}

function IntegrationDialog({
  open,
  onClose,
  mode,
  integration,
  onCreate,
  onEdit,
  paymentProviders,
}: IntegrationDialogProps) {
  const t = useTranslations('adminSettings.integrations');
  const tCommon = useTranslations('common.actions');
  const [values, setValues] = useState<IntegrationFormValues>(() => {
    if (mode === 'edit' && integration) {
      const meta =
        integration.metadata && typeof integration.metadata === 'object'
          ? (integration.metadata as Record<string, unknown>)
          : {};
      const readMeta = (key: string) => String(meta[key] ?? '');
      return {
        ...emptyForm(),
        provider: integration.provider,
        is_active: integration.is_active,
        notes: readMeta('notes'),
        // Pre-fill the non-secret SMS fields stored in metadata so the
        // user sees the current sender address / host / sender id /
        // service id without re-typing. Secrets remain blank — the
        // backend never returns them.
        sms_sender_address: readMeta('sender_address'),
        sms_sender_name: readMeta('sender_name'),
        sms_sender_id: readMeta('sender_id'),
        sms_service_id: readMeta('service_id'),
        sms_host: readMeta('host'),
      };
    }
    return emptyForm();
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [isSubmitting, setSubmitting] = useState(false);
  // TCK-602 — un fournisseur de paiement dont le serveur a donné le schéma : ses champs remplacent
  // les champs génériques (clé d'API / secret), qu'aucun pilote de paiement ne lisait tels quels.
  const schemaDePaiement = isPaymentProvider(values.provider.trim())
    ? paymentProviders.find((p) => p.key === values.provider.trim())
    : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    const result =
      mode === 'edit' && integration
        ? await onEdit(integration, values)
        : await onCreate(values);
    setSubmitting(false);
    if (result.ok) {
      onClose();
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create'
              ? t('dialog.createTitle')
              : t('dialog.editTitle', { provider: integration ? nomDuFournisseur(integration.provider) : '' })}
          </DialogTitle>
          <DialogDescription>{t('dialog.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="int-provider" className="mb-1.5 block text-sm font-medium">
              {t('fields.provider')} <span className="text-destructive">*</span>
            </label>
            <Input
              id="int-provider"
              profil="identifiant"
              list="int-provider-suggestions"
              value={values.provider}
              onChange={(e) => setValues((v) => ({ ...v, provider: e.target.value }))}
              disabled={mode === 'edit'}
              placeholder="wave, stripe, mailgun…"
              required
            />
            <datalist id="int-provider-suggestions">
              {PROVIDER_SUGGESTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </datalist>
            <FormError>{errors.provider?.[0]}</FormError>
          </div>
          <SmsProviderFieldset
            provider={values.provider}
            mode={mode}
            values={values}
            errors={errors}
            onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
          />
          {schemaDePaiement ? (
            <PaymentProviderFieldset
              schema={schemaDePaiement}
              mode={mode}
              values={values.payment_credentials}
              errors={errors}
              onChange={(name, value) =>
                setValues((current) => ({
                  ...current,
                  payment_credentials: { ...current.payment_credentials, [name]: value },
                }))
              }
            />
          ) : null}
          {!isSmsProvider(values.provider) && !schemaDePaiement ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <SecretInput
                  id="int-api-key"
                  label={t('fields.apiKey')}
                  placeholder={mode === 'edit' ? t('fields.secretUnchanged') : ''}
                  value={values.api_key}
                  onChange={(v) => setValues((current) => ({ ...current, api_key: v }))}
                  error={errors.api_key?.[0] ?? errors['credentials.api_key']?.[0]}
                />
                <SecretInput
                  id="int-api-secret"
                  label={t('fields.apiSecret')}
                  placeholder={mode === 'edit' ? t('fields.secretUnchanged') : ''}
                  value={values.api_secret}
                  onChange={(v) => setValues((current) => ({ ...current, api_secret: v }))}
                  error={errors.api_secret?.[0] ?? errors['credentials.api_secret']?.[0]}
                />
              </div>
              <div>
                <label htmlFor="int-webhook" className="mb-1.5 block text-sm font-medium">
                  {t('fields.webhook')}
                </label>
                <Input
                  id="int-webhook"
                  profil="url"
                  value={values.webhook_url}
                  onChange={(e) => setValues((v) => ({ ...v, webhook_url: e.target.value }))}
                  placeholder={t('fields.webhookPlaceholder')}
                />
                <FormError>{errors.webhook_url?.[0]}</FormError>
              </div>
            </>
          ) : null}
          <div>
            <label htmlFor="int-notes" className="mb-1.5 block text-sm font-medium">
              {t('fields.notes')}
            </label>
            <Textarea
              id="int-notes"
              profil="texte-long"
              value={values.notes}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
              rows={2}
              placeholder={t('fields.notesPlaceholder')}
            />
            <FormError>{errors.notes?.[0]}</FormError>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.is_active}
              onChange={(e) => setValues((v) => ({ ...v, is_active: e.target.checked }))}
              className="size-4 accent-primary"
            />
            <span>{t('fields.isActive')}</span>
          </label>
          {errors.root?.[0] ? <FormGlobalError>{errors.root[0]}</FormGlobalError> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
              {tCommon('cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  <span>{t('dialog.saving')}</span>
                </>
              ) : (
                <span>{mode === 'create' ? t('dialog.submitCreate') : tCommon('save')}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface SmsProviderFieldsetProps {
  readonly provider: string;
  readonly mode: 'create' | 'edit';
  readonly values: IntegrationFormValues;
  readonly errors: Record<string, string[]>;
  readonly onChange: (patch: Partial<IntegrationFormValues>) => void;
}

/**
 * TCK-102 — Provider-specific credential fields for the multi-provider
 * SMS router (Orange / Mtarget / LAfricaMobile). Renders nothing for
 * non-SMS providers — the dialog falls back to its generic fields.
 *
 * Display strategy: secrets (passwords / client_secret / accountid /
 * username) use {@see SecretInput}; non-secret display values
 * (sender_address, sender_id, host, …) are plain inputs because the
 * backend stores them in `metadata` rather than `credentials`.
 */
function SmsProviderFieldset({
  provider,
  mode,
  values,
  errors,
  onChange,
}: SmsProviderFieldsetProps) {
  // TCK-292 — le hook se place AVANT la sortie anticipée : un `useTranslations`
  // posé après le `return null` serait un hook conditionnel, refusé par le
  // React Compiler (ADR-0015).
  const t = useTranslations('adminSettings.integrations');
  if (!isSmsProvider(provider)) return null;
  const editPlaceholder = mode === 'edit' ? t('fields.secretUnchanged') : '';

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs leading-relaxed text-foreground">
        {t.rich('artp', {
          b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
        })}
      </div>

      {provider === 'sms_orange' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SecretInput
            id="int-orange-client-id"
            label={t('fields.clientId')}
            placeholder={editPlaceholder}
            value={values.sms_client_id}
            onChange={(v) => onChange({ sms_client_id: v })}
            error={errors.sms_client_id?.[0] ?? errors['credentials.client_id']?.[0]}
          />
          <SecretInput
            id="int-orange-client-secret"
            label={t('fields.clientSecret')}
            placeholder={editPlaceholder}
            value={values.sms_client_secret}
            onChange={(v) => onChange({ sms_client_secret: v })}
            error={errors.sms_client_secret?.[0] ?? errors['credentials.client_secret']?.[0]}
          />
          <div>
            <label htmlFor="int-orange-sender-address" className="mb-1.5 block text-sm font-medium">
              {t('fields.senderAddress')}
            </label>
            <Input
              id="int-orange-sender-address"
              profil="identifiant"
              value={values.sms_sender_address}
              onChange={(e) => onChange({ sms_sender_address: e.target.value })}
              placeholder="tel:+221771234567"
              autoComplete="off"
            />
            <FormError>{errors.sms_sender_address?.[0]}</FormError>
          </div>
          <div>
            <label htmlFor="int-orange-sender-name" className="mb-1.5 block text-sm font-medium">
              {t('fields.senderName')}
            </label>
            <Input
              id="int-orange-sender-name"
              profil="reference"
              value={values.sms_sender_name}
              onChange={(e) => onChange({ sms_sender_name: e.target.value })}
              placeholder="TAKUSSAN"
              maxLength={11}
              autoComplete="off"
            />
            <FormError>{errors.sms_sender_name?.[0]}</FormError>
          </div>
        </div>
      ) : null}

      {provider === 'sms_mtarget' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SecretInput
            id="int-mtarget-username"
            label={t('fields.username')}
            placeholder={editPlaceholder}
            value={values.sms_username}
            onChange={(v) => onChange({ sms_username: v })}
            error={errors.sms_username?.[0] ?? errors['credentials.username']?.[0]}
          />
          <SecretInput
            id="int-mtarget-password"
            label={t('fields.password')}
            placeholder={editPlaceholder}
            value={values.sms_password}
            onChange={(v) => onChange({ sms_password: v })}
            error={errors.sms_password?.[0] ?? errors['credentials.password']?.[0]}
          />
          <div>
            <label htmlFor="int-mtarget-sender-id" className="mb-1.5 block text-sm font-medium">
              {t('fields.senderIdMtarget')}
            </label>
            <Input
              id="int-mtarget-sender-id"
              profil="reference"
              value={values.sms_sender_id}
              onChange={(e) => onChange({ sms_sender_id: e.target.value })}
              placeholder="TAKUSSAN"
              maxLength={11}
              autoComplete="off"
            />
            <FormError>{errors.sms_sender_id?.[0]}</FormError>
          </div>
          <div>
            <label htmlFor="int-mtarget-service-id" className="mb-1.5 block text-sm font-medium">
              {t('fields.serviceId')}
            </label>
            <Input
              id="int-mtarget-service-id"
              profil="identifiant"
              value={values.sms_service_id}
              onChange={(e) => onChange({ sms_service_id: e.target.value })}
              placeholder={t('fields.serviceIdPlaceholder')}
              autoComplete="off"
            />
            <FormError>{errors.sms_service_id?.[0]}</FormError>
          </div>
        </div>
      ) : null}

      {provider === 'sms_lafricamobile' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SecretInput
            id="int-lam-accountid"
            label={t('fields.accountId')}
            placeholder={editPlaceholder}
            value={values.sms_accountid}
            onChange={(v) => onChange({ sms_accountid: v })}
            error={errors.sms_accountid?.[0] ?? errors['credentials.accountid']?.[0]}
          />
          <SecretInput
            id="int-lam-password"
            label={t('fields.password')}
            placeholder={editPlaceholder}
            value={values.sms_password}
            onChange={(v) => onChange({ sms_password: v })}
            error={errors.sms_password?.[0] ?? errors['credentials.password']?.[0]}
          />
          <div>
            <label htmlFor="int-lam-sender-id" className="mb-1.5 block text-sm font-medium">
              {t('fields.senderIdLam')}
            </label>
            <Input
              id="int-lam-sender-id"
              profil="identifiant"
              value={values.sms_sender_id}
              onChange={(e) => onChange({ sms_sender_id: e.target.value })}
              placeholder="Takussan"
              maxLength={11}
              autoComplete="off"
            />
            <FormError>{errors.sms_sender_id?.[0]}</FormError>
          </div>
          <div>
            <label htmlFor="int-lam-host" className="mb-1.5 block text-sm font-medium">
              {t('fields.hostLam')}
            </label>
            <Input
              id="int-lam-host"
              profil="url"
              value={values.sms_host}
              onChange={(e) => onChange({ sms_host: e.target.value })}
              placeholder="https://lampush-tls.lafricamobile.com"
              autoComplete="off"
            />
            <FormError>{errors.sms_host?.[0]}</FormError>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface PaymentProviderFieldsetProps {
  readonly schema: PaymentProviderSchema;
  readonly mode: 'create' | 'edit';
  readonly values: Readonly<Record<string, string>>;
  readonly errors: Record<string, string[]>;
  readonly onChange: (name: string, value: string) => void;
}

/**
 * TCK-602 (ADR-0051 §3) — les champs du schéma d'un fournisseur de paiement, un par clé que son
 * pilote lit ; l'erreur `credentials.<clé>` de l'API s'affiche sous le champ qu'elle nomme. Un
 * secret reste en écriture seule : en édition, vide = inchangé (le serveur fusionne).
 */
function PaymentProviderFieldset({ schema, mode, values, errors, onChange }: PaymentProviderFieldsetProps) {
  const t = useTranslations('adminSettings.integrations');
  const libelle = (name: string) => (t.has(`paymentFields.${name}`) ? t(`paymentFields.${name}`) : name);
  return (
    <fieldset className="grid gap-4 md:grid-cols-2" data-testid="payment-provider-fields">
      <legend className="mb-2 text-sm text-muted-foreground md:col-span-2">{t('paymentFields.legend')}</legend>
      {schema.fields.map((field) => {
        const id = `int-pay-${field.name}`;
        const erreur = errors[`credentials.${field.name}`]?.[0];
        return field.secret ? (
          <SecretInput
            key={field.name}
            id={id}
            label={libelle(field.name)}
            placeholder={mode === 'edit' ? t('fields.secretUnchanged') : ''}
            value={values[field.name] ?? ''}
            onChange={(v) => onChange(field.name, v)}
            error={erreur}
          />
        ) : (
          <div key={field.name}>
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
              {libelle(field.name)}
            </label>
            <Input
              id={id}
              profil="identifiant"
              value={values[field.name] ?? ''}
              onChange={(e) => onChange(field.name, e.target.value)}
              placeholder={mode === 'edit' ? t('fields.secretUnchanged') : ''}
              autoComplete="off"
            />
            <FormError>{erreur}</FormError>
          </div>
        );
      })}
    </fieldset>
  );
}

interface SecretInputProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (v: string) => void;
  readonly placeholder?: string;
  readonly error?: string;
}

/**
 * Secret input — TCK-068. Renders a masked `<input type="password">` with a
 * visibility toggle. The value is never pre-populated with the stored secret
 * (the backend marks credentials as hidden).
 */
function SecretInput({ id, label, value, onChange, placeholder, error }: SecretInputProps) {
  const t = useTranslations('adminSettings.integrations');
  const [reveal, setReveal] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          // ADR-0135 — `mot-de-passe` règle le clavier ; le `type` reste calculé (le bouton « Afficher »).
          profil="mot-de-passe"
          type={reveal ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="pr-16"
        />
        <button
          type="button"
          onClick={() => setReveal((r) => !r)}
          className="absolute inset-y-0 right-0 flex items-center pr-2 text-xs text-muted-foreground underline"
        >
          {reveal ? t('secret.hide') : t('secret.reveal')}
        </button>
      </div>
      <FormError>{error}</FormError>
    </div>
  );
}
