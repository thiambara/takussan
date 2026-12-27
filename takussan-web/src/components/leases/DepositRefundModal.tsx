'use client';

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useForm, useWatch } from 'react-hook-form';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { attendreLaRelecture } from '@/lib/attendre-la-relecture';
import { lireNombre } from '@/lib/clavier';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { neufAChaqueOuverture } from '@/components/ui/neuf-a-chaque-ouverture';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useResolveurValidation } from '@/hooks/useApiForm';
import { apiRequest, ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { buildDepositRefundSchema, type DepositRefundFormValues } from '@/lib/schemas/lease';
import { useQueryClient } from '@tanstack/react-query';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { PIECES_PAR_ENVOI_MAX_MO, piecesDepassentLeCorps } from '@/lib/borne-du-corps';
import { marquerUneEcriture } from '@/lib/marque-d-ecriture';

/**
 * TCK-2148 (P222.04) — ce que `RefundDepositRequest` admet : `uploads` `max:10`, `uploads.*`
 * `max:10240` (Ko). Les pièces partent telles quelles, sans réduction (pièce justificative, TCK-542).
 */
const MAX_ATTACHMENTS = 10;
const MAX_ATTACHMENT_MB = 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

interface DepositRefundModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly leaseId: number;
  readonly depositRemaining: number;
  readonly currency: string;
  /** TCK-4061 — une vente annulée : on rend à l'acheteur ce qu'il a versé, pas une caution. */
  readonly vente?: boolean;
}

/**
 * TCK-088 — Modal "Rembourser la caution".
 *
 * Pré-remplit le montant à `depositRemaining` (cas le plus fréquent — full
 * refund), impose le motif si l'utilisateur le baisse, propose un sélecteur
 * multi-fichiers pour les justificatifs et envoie le tout en multipart.
 *
 * La validation côté client double la garde serveur (schema partagé sous
 * `lib/schemas/lease.ts`) — l'idée n'est pas de remplacer la validation
 * Laravel mais d'éviter un round-trip pour les erreurs triviales.
 */
export const DepositRefundModal = neufAChaqueOuverture(DepositRefundModalContenu);

function DepositRefundModalContenu({
  open,
  onOpenChange,
  leaseId,
  depositRemaining,
  currency,
  vente = false,
}: DepositRefundModalProps) {
  const t = useTranslations('lease.deposit');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  // TCK-1203 — restituer une caution exige la 2FA de l'agence (`LeaseDepositRefundController@store`).
  const garde = useGardeDoubleFacteur();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [tooLargeFiles, setTooLargeFiles] = useState<string[]>([]);
  const [tooManyFiles, setTooManyFiles] = useState(false);
  const [totalTooLarge, setTotalTooLarge] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const schema = useMemo(() => buildDepositRefundSchema(depositRemaining), [depositRemaining]);

  // TCK-292 (lot J) — `buildDepositRefundSchema` porte des CLÉS de message, pas des libellés :
  // `zodResolver` nu afficherait `validation.lease.refundExceedsDeposit` à l'utilisateur.
  const resolver = useResolveurValidation(schema);

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<DepositRefundFormValues>({
    resolver,
    defaultValues: {
      amount: depositRemaining,
      reason: '',
    },
  });

  // `useWatch` et non `watch()` : cf. `react-hooks/incompatible-library` (React Compiler).
  const amount = Number(useWatch({ control, name: 'amount' }) ?? 0);
  const retained = Math.max(depositRemaining - amount, 0);
  const isPartial = amount + 0.001 < depositRemaining;

  async function onSubmit(values: DepositRefundFormValues) {
    setGlobalError(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('amount', String(values.amount));
      if (values.reason) fd.append('reason', values.reason);
      selectedFiles.forEach((file) => fd.append('uploads[]', file));

      await avecGardeDoubleFacteur(
        () =>
          apiRequest(`/api/leases/${leaseId}/deposit-refund`, {
            method: 'POST',
            body: fd,
            formData: true,
            token: token ?? undefined,
          }),
        garde,
      );
      marquerUneEcriture();

      // Le montant proposé vient de la lecture : rouvert avant elle, le dialogue proposerait de rendre deux fois la même caution.
      await attendreLaRelecture(queryClient, ['leases', 'detail', leaseId], ['leases', 'deposit-refund', leaseId]);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiError) {
        const validation = err.validationErrors;
        if (validation) {
          for (const [field, messages] of Object.entries(validation)) {
            const message = messages[0];
            if (!message) continue;
            if (field === 'amount' || field === 'reason') {
              setError(field, { message });
            } else {
              setGlobalError(message);
            }
          }
          if (!validation.amount && !validation.reason) {
            setGlobalError(messageErreur(err));
          }
        } else {
          setGlobalError(messageErreur(err));
        }
      } else {
        setGlobalError(t('error_generic'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleFiles(event: React.ChangeEvent<HTMLInputElement>): void {
    const files = Array.from(event.target.files ?? []);
    // TCK-2148 — jugées au choix, comme le devis (TCK-1907, TCK-1889), au lieu d'un 422 qui
    // refusait toute la restitution après l'envoi : la pièce trop lourde est écartée et nommée,
    // une sélection au-delà de la borne est refusée entière et dite.
    const accepted = files.filter((f) => f.size <= MAX_ATTACHMENT_BYTES);
    setTooLargeFiles(files.filter((f) => f.size > MAX_ATTACHMENT_BYTES).map((f) => f.name));
    const tooMany = accepted.length > MAX_ATTACHMENTS;
    setTooManyFiles(tooMany);
    // TCK-2330 (P222.05) — trois pièces de 9 Mo, chacune admise, dépassent la borne du proxy
    // (25 Mio) : la somme se juge sous la constante commune au devis, refusée entière et dite.
    const tooHeavy = !tooMany && piecesDepassentLeCorps(accepted);
    setTotalTooLarge(tooHeavy);
    setSelectedFiles(tooMany || tooHeavy ? [] : accepted);
  }

  // P287.09 — fermé pendant l'envoi, le dialogue rouvert laisserait rendre la même caution deux fois.
  function changerOuverture(suivant: boolean): void {
    if (submitting) return;
    onOpenChange(suivant);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={changerOuverture}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(vente ? 'vente.cta' : 'modal.title')}</DialogTitle>
          <DialogDescription>{t('modal.subtitle')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
        >
          {globalError && <ErrorState message={globalError} />}

          <div className="space-y-1">
            <Label htmlFor="deposit-refund-amount">{t('modal.amount_label')}</Label>
            <Input
              id="deposit-refund-amount"
              profil="montant"
              placeholder={t('modal.amount_placeholder')}
              aria-describedby={errors.amount?.message ? 'deposit-refund-amount-error' : undefined}
              // ADR-0135 — champ texte : « 150 000 » se lit en nombre ; vide ou illisible reste NaN, comme `valueAsNumber`.
              {...register('amount', {
                setValueAs: (v: unknown) => {
                  const n = lireNombre(String(v ?? ''));
                  return typeof n === 'number' ? n : Number.NaN;
                },
              })}
            />
            <p className="text-xs text-muted-foreground">
              {t(vente ? 'vente.remaining' : 'modal.remaining', {
                amount: fmt.nombre(depositRemaining),
                currency,
              })}
            </p>
            {errors.amount?.message && (
              <p id="deposit-refund-amount-error" role="alert" className="text-xs text-destructive">
                {errors.amount.message}
              </p>
            )}
          </div>

          <div className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
            <p>
              {t('modal.breakdown_refund', {
                amount: fmt.nombre(amount),
                currency,
              })}
            </p>
            {retained > 0 && (
              <p className="mt-1 font-medium text-warning">
                {t('modal.breakdown_retained', {
                  amount: fmt.nombre(retained),
                  currency,
                })}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="deposit-refund-reason">
              {t('modal.reason_label')}
              {isPartial && <span className="ml-1 text-destructive">*</span>}
            </Label>
            <Textarea
              profil="texte-long"
              id="deposit-refund-reason"
              rows={3}
              placeholder={t('modal.reason_placeholder')}
              aria-describedby={errors.reason?.message ? 'deposit-refund-reason-error' : undefined}
              {...register('reason')}
            />
            {errors.reason?.message && (
              <p id="deposit-refund-reason-error" role="alert" className="text-xs text-destructive">
                {errors.reason.message}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="deposit-refund-files">{t('modal.attachments_label')}</Label>
            <input
              id="deposit-refund-files"
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              onChange={handleFiles}
              className="block w-full rounded-md border border-border bg-card p-2 text-sm"
            />
            {selectedFiles.length > 0 && (
              <ul className="text-xs text-muted-foreground">
                {selectedFiles.map((file) => (
                  <li key={file.name}>{file.name}</li>
                ))}
              </ul>
            )}
            {tooLargeFiles.length > 0 && (
              <p role="alert" className="text-xs text-destructive">
                {t('modal.file_too_large', { max: MAX_ATTACHMENT_MB, files: tooLargeFiles.join(', ') })}
              </p>
            )}
            {tooManyFiles && (
              <p role="alert" className="text-xs text-destructive">
                {t('modal.max_files', { max: MAX_ATTACHMENTS })}
              </p>
            )}
            {totalTooLarge && (
              <p role="alert" className="text-xs text-destructive">
                {t('modal.total_too_large', { max: PIECES_PAR_ENVOI_MAX_MO })}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => changerOuverture(false)} disabled={submitting}>
              {t('modal.cancel')}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? t('modal.submitting') : t('modal.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
