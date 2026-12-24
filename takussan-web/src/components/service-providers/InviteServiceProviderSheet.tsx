'use client';

/**
 * TCK-260 — Sheet/drawer that posts to
 * `POST /api/agencies/{agencyId}/service-providers/invite` and refreshes
 * the carnet prestataires listing on success.
 *
 * Le Sheet est entièrement contrôlé (parent owns `open` / `onOpenChange`)
 * pour qu'il puisse être déclenché aussi bien depuis le carnet
 * (`/app/maintenance/providers`) que depuis le formulaire de demande de
 * maintenance (TCK-261 réutilisera l'instance avec `prefilledTrades`,
 * `prefilledZones`, et `fromMaintenanceRequestId`).
 *
 * La visibilité du trigger est sous la responsabilité du parent (gated
 * sur `agency.kind` et la permission `invite_service_provider`). Le
 * backend re-vérifie via {@see App\Policies\Profiles\ServiceProviderProfilePolicy}.
 */

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { estProfilPerdu } from '@/lib/profil-perdu';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { erreursSansChamp } from '@/lib/erreurs-sans-champ';
import {
  inviteServiceProvider,
  type InviteServiceProviderPayload,
  type InviteServiceProviderResponse,
} from '@/lib/queries/service-providers';
import { MAINTENANCE_CATEGORIES } from '@/types/maintenance';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

export type InviteServiceProviderSheetProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly agencyId: number;
  /**
   * Pré-remplissage déclenché depuis le formulaire de demande de
   * maintenance — les métiers/zones de la demande sont propagés à
   * l'invitation pour gagner deux clics côté agent.
   */
  readonly prefilledTrades?: readonly string[];
  readonly prefilledZones?: readonly string[];
  readonly fromMaintenanceRequestId?: number;
  /**
   * Callback fired with the freshly-created invitation — utilisé par le
   * formulaire de maintenance (TCK-261) pour pré-sélectionner le
   * prestataire qu'on vient d'inviter.
   */
  readonly onInvited?: (response: InviteServiceProviderResponse) => void;
};

type FormState = {
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  trades: string[];
  intervention_zones: string[];
};

/** Les champs qui montrent leur erreur ; celle de toute autre clé se dit au-dessus des boutons (P287.01). */
const CHAMPS_AFFICHES = ['email', 'first_name', 'last_name', 'phone'] as const;

const DEFAULT_ZONES = [
  'Dakar',
  'Thiès',
  'Mbour',
  'Saint-Louis',
  'Kaolack',
  'Ziguinchor',
];

function emptyForm(
  prefilledTrades?: readonly string[],
  prefilledZones?: readonly string[],
): FormState {
  return {
    email: '',
    first_name: '',
    last_name: '',
    phone: '',
    trades: prefilledTrades ? [...prefilledTrades] : [],
    intervention_zones: prefilledZones ? [...prefilledZones] : [],
  };
}

export function InviteServiceProviderSheet({
  open,
  onOpenChange,
  agencyId,
  prefilledTrades,
  prefilledZones,
  fromMaintenanceRequestId,
  onInvited,
}: InviteServiceProviderSheetProps) {
  const tErr = useTranslations('errors');
  const t = useTranslations('serviceProviders.invite');
  const tCategories = useTranslations('serviceProviders.invite.trades');
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token } = useAuth();
  // TCK-1203 — inviter un prestataire exige la 2FA de l'agence (`ServiceProviderInvitationController`).
  const garde = useGardeDoubleFacteur();
  const [form, setForm] = useState<FormState>(() =>
    emptyForm(prefilledTrades, prefilledZones),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  // P287.03 (ADR-0133 § 14) — tout autre refus se dit dans la feuille, pas dans un toast.
  const [refus, setRefus] = useState<string | null>(null);

  const mutation = useMutation<
    InviteServiceProviderResponse,
    ApiError,
    InviteServiceProviderPayload
  >({
    mutationFn: (payload) => {
      if (!token) {
        throw new ApiError(401, { message: tErr('missingToken') });
      }
      return avecGardeDoubleFacteur(() => inviteServiceProvider(token, agencyId, payload), garde);
    },
    onSuccess: async (response) => {
      const otherAgency = response.meta?.existing_sp_other_agency === true;
      // P234.05 (TCK-2280) — un prestataire déjà inscrit garde les métiers de son profil (TCK-262) :
      // le toast les nomme, pour que l'agence sache que ceux qu'elle a cochés ne sont pas retenus.
      const retenus = (response.meta?.retained_trades ?? []).map((metier) =>
        tCategories.has(metier) ? tCategories(metier) : metier,
      );
      toast.add({
        title: t('toasts.success_title'),
        description: !otherAgency
          ? undefined
          : retenus.length > 0
            ? t('toasts.existing_other_agency_trades', { trades: retenus.join(', ') })
            : t('toasts.existing_other_agency'),
        type: 'success',
      });
      setForm(emptyForm(prefilledTrades, prefilledZones));
      setFieldErrors({});
      onOpenChange(false);
      onInvited?.(response);
      await queryClient.invalidateQueries({
        queryKey: ['service-providers', agencyId],
      });
    },
    onError: (error) => {
      if (estProfilPerdu(error)) return;
      if (error.validationErrors && error.messagesDeValidation().length > 0) {
        setFieldErrors(error.validationErrors);
        return;
      }
      const description =
        error.status === 409
          ? t('errors.already_member')
          : error.status === 403
            ? t('errors.forbidden')
            : messageErreur(error);
      setRefus(description);
    },
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  function toggleTrade(value: string) {
    setForm((prev) => ({
      ...prev,
      trades: prev.trades.includes(value)
        ? prev.trades.filter((t) => t !== value)
        : [...prev.trades, value],
    }));
  }

  function toggleZone(value: string) {
    setForm((prev) => ({
      ...prev,
      intervention_zones: prev.intervention_zones.includes(value)
        ? prev.intervention_zones.filter((z) => z !== value)
        : [...prev.intervention_zones, value],
    }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    setFieldErrors({});
    setRefus(null);

    const payload: InviteServiceProviderPayload = {
      email: form.email.trim(),
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      phone: form.phone.trim() || null,
      trades: form.trades,
      intervention_zones: form.intervention_zones,
      ...(fromMaintenanceRequestId !== undefined
        ? { metadata: { from_maintenance_request_id: fromMaintenanceRequestId } }
        : {}),
    };
    mutation.mutate(payload);
  }

  function fieldError(key: string): string | undefined {
    return fieldErrors[key]?.[0];
  }

  // P287.01 — « Annuler » ne passe pas par l'`onOpenChange` de la feuille : l'effacement vit ici pour les deux.
  // Pendant l'envoi, la feuille reste ouverte (« Annuler » y est déjà inerte) : fermée, son refus ne se lirait nulle part.
  function changerOuverture(suivant: boolean) {
    if (mutation.isPending) return;
    if (!suivant) {
      setFieldErrors({});
      setRefus(null);
    }
    onOpenChange(suivant);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={changerOuverture}
    >
      <SheetContent
        side="right"
        className="w-full max-w-md sm:max-w-lg overflow-y-auto p-6"
      >
        <SheetHeader className="mb-6">
          <SheetTitle>{t('title')}</SheetTitle>
          <SheetDescription>{t('subtitle')}</SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-sp-email">{t('fields.email')}</Label>
            <Input
              id="invite-sp-email"
              profil="courriel"
              // Une adresse d'un TIERS : la saisie automatique ne propose pas la sienne.
              autoComplete="off"
              placeholder={t('fields.emailPlaceholder')}
              required
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              aria-invalid={!!fieldError('email')}
              aria-describedby={fieldError('email') ? 'invite-sp-email-error' : undefined}
            />
            {fieldError('email') ? (
              <p id="invite-sp-email-error" role="alert" className="text-xs text-destructive">{fieldError('email')}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="invite-sp-first">{t('fields.first_name')}</Label>
              <Input
                id="invite-sp-first"
                profil="nom"
                autoComplete="off"
                placeholder={t('fields.firstNamePlaceholder')}
                required
                value={form.first_name}
                onChange={(e) => update('first_name', e.target.value)}
                aria-invalid={!!fieldError('first_name')}
                aria-describedby={fieldError('first_name') ? 'invite-sp-first-error' : undefined}
              />
              {fieldError('first_name') ? (
                <p id="invite-sp-first-error" role="alert" className="text-xs text-destructive">{fieldError('first_name')}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-sp-last">{t('fields.last_name')}</Label>
              <Input
                id="invite-sp-last"
                profil="nom"
                autoComplete="off"
                placeholder={t('fields.lastNamePlaceholder')}
                required
                value={form.last_name}
                onChange={(e) => update('last_name', e.target.value)}
                aria-invalid={!!fieldError('last_name')}
                aria-describedby={fieldError('last_name') ? 'invite-sp-last-error' : undefined}
              />
              {fieldError('last_name') ? (
                <p id="invite-sp-last-error" role="alert" className="text-xs text-destructive">{fieldError('last_name')}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-sp-phone">{t('fields.phone')}</Label>
            <Input
              id="invite-sp-phone"
              profil="telephone"
              autoComplete="off"
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              placeholder="+221 77 000 00 00"
              aria-invalid={!!fieldError('phone')}
              aria-describedby={fieldError('phone') ? 'invite-sp-phone-error' : undefined}
            />
            {fieldError('phone') ? (
              <p id="invite-sp-phone-error" role="alert" className="text-xs text-destructive">{fieldError('phone')}</p>
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              {t('fields.trades')}
            </legend>
            <div className="flex flex-wrap gap-2">
              {MAINTENANCE_CATEGORIES.map((cat) => {
                const active = form.trades.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleTrade(cat)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active
                        ? 'border-foreground bg-foreground text-primary-foreground'
                        : 'border-muted bg-card text-muted-foreground hover:border-foreground/50'
                    }`}
                  >
                    {tCategories(cat)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              {t('fields.intervention_zones')}
            </legend>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_ZONES.map((zone) => {
                const active = form.intervention_zones.includes(zone);
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => toggleZone(zone)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active
                        ? 'border-foreground bg-foreground text-primary-foreground'
                        : 'border-muted bg-card text-muted-foreground hover:border-foreground/50'
                    }`}
                  >
                    {zone}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <RefusDansLaSurface
            titre={refus === null ? undefined : t('toasts.error_title')}
            raisons={refus === null ? erreursSansChamp(fieldErrors, CHAMPS_AFFICHES) : [refus]}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => changerOuverture(false)}
              disabled={mutation.isPending}
            >
              {t('cta.cancel')}
            </Button>
            {/* P287.09 — `disabled` seul ferait perdre le focus au navigateur : il reste sur le bouton pendant l'envoi. */}
            <Button type="submit" disabled={mutation.isPending} focusableWhenDisabled={mutation.isPending}>
              {mutation.isPending ? t('cta.submitting') : t('cta.submit')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
