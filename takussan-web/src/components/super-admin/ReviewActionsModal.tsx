'use client';

import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import {
  approveAdminAgencyUpgradeRequest,
  rejectAdminAgencyUpgradeRequest,
  type AdminAgencyUpgradeRequestBase,
} from '@/lib/queries/super-admin';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { Geste } from '@/components/admin/super/briques/Geste';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';

/**
 * TCK-268 — Decision modal for the agency upgrade review console.
 *
 * Exposes both `approve` and `reject` flows behind one component so the
 * detail page can lift the open/close state without duplicating form
 * boilerplate. The `comment` field is optional in `approve` mode and
 * required (min 5 chars) in `reject` mode — the submit button stays
 * disabled until the constraint is met to avoid round-trips for an
 * inevitable 422.
 */
export type ReviewMode = 'approve' | 'reject';

/**
 * TCK-2730 — l'API refuse l'approbation tant que l'abonnement ouvert porte des dérogations
 * (`409 agency_upgrade.subscription_has_overrides`) et les rend dans `overrides`. Le message est
 * celui de l'API ; la liste se nomme avec les libellés du panneau des dérogations
 * (`billing.agencySubscription.overrides`), où le super-admin les retire.
 */
const CODE_DEROGATIONS = 'agency_upgrade.subscription_has_overrides';
const LIBELLE_DEROGATION = {
  max_active_listings: 'listings',
  max_agents: 'agents',
  max_branches: 'branches',
} as const;

type Derogation = { readonly libelle: 'fee' | 'cap' | 'listings' | 'agents' | 'branches'; readonly valeur: number };

function derogationsDe(erreur: ApiError): Derogation[] {
  if (erreur.codeMetier !== CODE_DEROGATIONS) return [];
  const corps = erreur.data as { overrides?: { platform_fee_pct?: unknown; platform_fee_cap_xof?: unknown; limits?: unknown } };
  if (!corps.overrides) return [];
  const liste: Derogation[] = [];
  if (typeof corps.overrides.platform_fee_pct === 'number') {
    liste.push({ libelle: 'fee', valeur: corps.overrides.platform_fee_pct });
  }
  if (typeof corps.overrides.platform_fee_cap_xof === 'number') {
    liste.push({ libelle: 'cap', valeur: corps.overrides.platform_fee_cap_xof });
  }
  const limites = corps.overrides.limits;
  if (limites && typeof limites === 'object') {
    for (const [cle, valeur] of Object.entries(limites as Record<string, unknown>)) {
      const libelle = LIBELLE_DEROGATION[cle as keyof typeof LIBELLE_DEROGATION];
      if (libelle && typeof valeur === 'number') liste.push({ libelle, valeur });
    }
  }
  return liste;
}

const REJECT_MIN_CHARS = 5;

export interface ReviewActionsModalProps {
  readonly open: boolean;
  readonly mode: ReviewMode;
  readonly requestId: number;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDecided?: (decision: ReviewMode, request: AdminAgencyUpgradeRequestBase) => void;
  /**
   * TCK-3086 — la page des passages nomme la demande et dit la conséquence : le titre (« Rejeter la demande de
   * Fatou Sow ? »), la ligne sous le titre (la conséquence de l'approbation, ou l'agence), une note sous le champ, les
   * motifs fréquents en jetons (un clic remplit le motif) et le verbe de confirmation. Absents : les libellés d'avant.
   */
  readonly titre?: string;
  readonly description?: ReactNode;
  readonly note?: ReactNode;
  readonly motifs?: readonly string[];
  readonly libelleConfirmer?: string;
  readonly libelleMotifs?: string;
}

export function ReviewActionsModal({
  open,
  mode,
  requestId,
  onOpenChange,
  onDecided,
  titre,
  description,
  note,
  motifs,
  libelleConfirmer,
  libelleMotifs,
}: ReviewActionsModalProps) {
  const t = useTranslations('superAdmin.reviewModal');
  const tDerogations = useTranslations('billing.agencySubscription.overrides');
  const messageErreur = useMessageErreurApi();
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [derogations, setDerogations] = useState<Derogation[]>([]);
  const toast = useToast();

  // Reset state via the parent's close handler — keeps render pure
  // (no setState inside an effect) and matches Radix Dialog conventions.
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setComment('');
      setError(null);
      setDerogations([]);
    }
    onOpenChange(next);
  };

  const mutation = useMutation({
    mutationFn: () =>
      mode === 'approve'
        ? approveAdminAgencyUpgradeRequest(requestId, comment.trim() === '' ? null : comment.trim())
        : rejectAdminAgencyUpgradeRequest(requestId, comment.trim()),
    onSuccess: (decision) => {
      toast.add({
        title: mode === 'approve' ? t('toastApprovedTitle') : t('toastRejectedTitle'),
        description:
          mode === 'approve'
            ? t('toastApprovedBody')
            : t('toastRejectedBody'),
        type: 'success',
      });
      onDecided?.(mode, decision);
      handleOpenChange(false);
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setError(messageErreur(e));
        setDerogations(derogationsDe(e));
      } else {
        setError(t('genericError'));
      }
    },
  });

  const trimmedLength = comment.trim().length;
  const submitDisabled =
    mutation.isPending ||
    (mode === 'reject' && trimmedLength < REJECT_MIN_CHARS);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDerogations([]);
    if (mode === 'reject' && trimmedLength < REJECT_MIN_CHARS) {
      // Defensive — the disabled button should already prevent this.
      setError(t('minCharsError', { min: String(REJECT_MIN_CHARS) }));
      return;
    }
    mutation.mutate();
  }

  const isApprove = mode === 'approve';
  const Icon = isApprove ? CheckCircle2 : XCircle;
  const accent = isApprove ? 'text-accent' : 'text-destructive';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className={`size-5 ${accent}`} aria-hidden="true" />
            <span>{titre ?? (isApprove ? t('approveTitle') : t('rejectTitle'))}</span>
          </DialogTitle>
          <DialogDescription>
            {description ?? (isApprove ? t('approveDescription') : t('rejectDescription'))}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* TCK-3086 — les motifs fréquents : un jeton remplit le motif, qui reste modifiable. */}
          {!isApprove && motifs && motifs.length > 0 ? (
            <div className="space-y-1.5" data-testid="motifs-frequents">
              {libelleMotifs ? <p className="text-sm font-medium text-foreground">{libelleMotifs}</p> : null}
              <div className="flex flex-wrap gap-1.5">
                {motifs.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={comment === m}
                    onClick={() => setComment(m)}
                    className={`inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring max-md:h-9 max-md:text-sm ${
                      comment === m ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-encre-douce hover:bg-muted'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="review-comment">
              {isApprove ? t('commentLabel') : t('reasonLabel')}
              {isApprove ? null : <span className="ml-1 text-destructive">*</span>}
            </Label>
            <Textarea
              profil="texte-long"
              id="review-comment"
              required={!isApprove}
              minLength={isApprove ? undefined : REJECT_MIN_CHARS}
              maxLength={2000}
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={isApprove ? t('commentPlaceholder') : t('reasonPlaceholder')}
            />
            {/* TCK-3086 — le compteur « n / 2000 » vaut aussi pour le commentaire facultatif de l'approbation. */}
            <p className="text-xs text-muted-foreground">
              {t('charCount', { count: String(trimmedLength) })}{' '}
              {!isApprove && trimmedLength < REJECT_MIN_CHARS
                ? t('charMinimum', { min: String(REJECT_MIN_CHARS) })
                : null}
            </p>
          </div>
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}

          {error ? <ErrorState message={error} /> : null}
          {derogations.length > 0 ? (
            <ul className="space-y-1 text-sm" aria-label={tDerogations('title')}>
              {derogations.map((d) => (
                <li key={d.libelle} className="flex justify-between gap-4">
                  <span className="text-muted-foreground">{tDerogations(d.libelle)}</span>
                  <span className="font-medium tabular-nums">{d.valeur}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {t('cancel')}
            </Button>
            {/* TCK-3037 (ADR-0142 § 2) — approuver ou refuser (sans geste déclaré) : `super_admin` seul. */}
            <Geste geste={GESTE_SUPER_ADMIN}>
              <Button
                type="submit"
                disabled={submitDisabled}
                variant={isApprove ? 'default' : 'destructive'}
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>{t('sending')}</span>
                  </>
                ) : (
                  <span>{libelleConfirmer ?? (isApprove ? t('confirmApprove') : t('confirmReject'))}</span>
                )}
              </Button>
            </Geste>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
