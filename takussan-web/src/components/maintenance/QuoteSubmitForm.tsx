'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus, Trash2 } from 'lucide-react';

import { lireNombre } from '@/lib/clavier';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { ApiError } from '@/lib/api';
import { PIECES_PAR_ENVOI_MAX_MO, piecesDepassentLeCorps } from '@/lib/borne-du-corps';
import { formatCurrency } from '@/lib/format';
import { CURRENCY_METADATA, type CurrencyCode } from '@/lib/format/currency';
import type { Locale } from '@/i18n/config';
import { useSubmitMaintenanceQuote } from '@/lib/queries/maintenance';
import { jourDeLApi } from '@/lib/jour-de-l-api';
import type { MaintenanceQuoteLineKind, MaintenanceRequest } from '@/types/maintenance';

/**
 * Ce que `SubmitQuoteRequest` accepte (`mimes:pdf,jpg,jpeg,png,webp`, 5 Mo, 5 pièces). Le sélecteur
 * n'offre que cela ; un fichier d'un autre type est écarté À LA SÉLECTION, nommé, et les autres
 * restent choisis.
 */
export const QUOTE_ATTACHMENT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];
const MAX_ATTACHMENTS = 5;
/** TCK-1907 (P195.07) — `max:5120` (Ko) de `SubmitQuoteRequest`. La pièce part telle quelle (TCK-542). */
const MAX_ATTACHMENT_MB = 5;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

type LineDraft = { label: string; kind: MaintenanceQuoteLineKind; quantity: string; unit_price: string };

/**
 * ADR-0135 — les champs sont des champs texte : « 1 500 » et « 1,5 » se lisent en nombre. Vide : 0, illisible :
 * NaN — ce que rendait `Number()` sur l'ancien `type="number"`.
 */
function nombreDe(saisie: string): number {
  const n = lireNombre(saisie);
  if (typeof n === 'number') return n;
  return saisie.trim() === '' ? 0 : Number.NaN;
}

const emptyLine = (): LineDraft => ({ label: '', kind: 'labour', quantity: '1', unit_price: '' });

/**
 * TCK-1729 (P133.06) — l'aperçu du total compte comme `MaintenanceQuoteWorkflow::priceLines` :
 * chaque ligne arrondie à l'unité de la devise (au demi supérieur, `CurrencyUnit::round`), puis la
 * somme. En entiers (`BigInt`, facteurs à 2 décimales) : un flottant rendrait 1,5 × 333,33 = 499,99499…
 */
export function quotePreviewTotal(
  lines: readonly Pick<LineDraft, 'quantity' | 'unit_price'>[],
  currency: string,
): number {
  const scale = CURRENCY_METADATA[currency as CurrencyCode]?.decimalPlaces ?? 2;
  const unit = BigInt(10 ** (4 - scale));
  const centiemes = (v: string) => BigInt(Math.round((nombreDe(v) || 0) * 100));
  const zero = BigInt(0);
  const demi = unit / BigInt(2);
  const total = lines.reduce((sum, l) => {
    const produit = centiemes(l.quantity) * centiemes(l.unit_price);
    const arrondi = produit < zero ? (produit - demi) / unit : (produit + demi) / unit;
    return sum + arrondi;
  }, zero);
  return Number(total) / 10 ** scale;
}

function isAccepted(file: File): boolean {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ACCEPTED_TYPES.includes(file.type) || (file.type === '' && ACCEPTED_EXTENSIONS.includes(extension));
}

/**
 * TCK-592 (P11, P12) — le devis du prestataire : des LIGNES (main-d'œuvre, fourniture), une date
 * de validité, une durée. Le montant est calculé par l'API ; le total affiché ici n'est qu'un
 * aperçu. Rendu par la fiche quand `abilities.can_submit_quote` — y compris après un refus, où
 * l'ancien formulaire disparaissait.
 */
export function QuoteSubmitForm({ request }: { readonly request: MaintenanceRequest }) {
  const locale = useLocale() as Locale;
  const t = useTranslations('maintenance.intervention.quote_form');
  const tQuote = useTranslations('maintenance.intervention.quote');
  const messageErreur = useMessageErreurApi();
  const mutation = useSubmitMaintenanceQuote(request.id);

  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [validUntil, setValidUntil] = useState('');
  const [duration, setDuration] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [rejectedFiles, setRejectedFiles] = useState<string[]>([]);
  const [tooLargeFiles, setTooLargeFiles] = useState<string[]>([]);
  const [tooManyFiles, setTooManyFiles] = useState(false);
  const [totalTooLarge, setTotalTooLarge] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // TCK-1729 — la devise du devis (celle qu'un premier devis a fixée), sinon le XOF : l'API la tire
  // du bail ou de l'agence, que la demande n'expose pas.
  const currency = request.quote_currency ?? 'XOF';
  const total = quotePreviewTotal(lines, currency);

  const updateLine = (index: number, patch: Partial<LineDraft>) =>
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const pickFiles = (picked: File[]) => {
    const typed = picked.filter(isAccepted);
    setRejectedFiles(picked.filter((f) => !isAccepted(f)).map((f) => f.name));
    // TCK-1907 (P195.07) — une pièce au-delà du plafond de l'API est écartée et nommée au choix,
    // comme « Vos pièces » et `DocumentUploadDialog`, au lieu d'un 422 après la saisie des lignes.
    const accepted = typed.filter((f) => f.size <= MAX_ATTACHMENT_BYTES);
    setTooLargeFiles(typed.filter((f) => f.size > MAX_ATTACHMENT_BYTES).map((f) => f.name));
    // TCK-1889 (P195.02) — une sélection qui porterait le total au-delà de la borne de l'API est
    // refusée entière et dite, comme `MediaDropzone`, au lieu de perdre la sixième pièce en silence.
    if (attachments.length + accepted.length > MAX_ATTACHMENTS) {
      setTooManyFiles(true);
      return;
    }
    setTooManyFiles(false);
    // TCK-2330 (P222.05) — cinq pièces de 5 Mo font la borne même du proxy (25 Mio), que les lignes
    // franchissent : 413 sans corps. Une sélection qui porterait la somme au-delà est refusée de même.
    if (piecesDepassentLeCorps([...attachments, ...accepted])) {
      setTotalTooLarge(true);
      return;
    }
    setTotalTooLarge(false);
    setAttachments((prev) => [...prev, ...accepted]);
  };

  const submit = async () => {
    setLocalError(null);
    const complete = lines.every(
      (l) => l.label.trim() !== '' && nombreDe(l.quantity) > 0 && l.unit_price !== '' && nombreDe(l.unit_price) >= 0,
    );
    if (!complete || !validUntil) {
      setLocalError(t('incomplete'));
      return;
    }
    await mutation.mutateAsync({
      lines: lines.map((l) => ({
        label: l.label.trim(),
        kind: l.kind,
        quantity: nombreDe(l.quantity),
        unit_price: nombreDe(l.unit_price),
      })),
      valid_until: validUntil,
      estimated_duration_days: duration ? nombreDe(duration) : null,
      attachments,
    });
    setLines([emptyLine()]);
    setValidUntil('');
    setDuration('');
    setAttachments([]);
  };

  // Un refus de l'API garde le formulaire tel quel : lignes et pièces restent pour corriger.
  const serverErrors = mutation.error instanceof ApiError ? mutation.error.validationErrors : undefined;
  const attachmentErrors = serverErrors
    ? Object.entries(serverErrors).filter(([field]) => field.startsWith('attachments'))
    : [];

  return (
    <section className="rounded-xl bg-card p-4 sm:p-5">
      <h2 className="font-display text-base font-semibold text-foreground">
        {request.status === 'rejected' ? t('title_again') : t('title')}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">{t('intro')}</p>

      <form
        className="mt-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit().catch(() => undefined);
        }}
      >
        {/* P378.07 (TCK-4078) — le formulaire se vide au succès : ce qui part ne se change plus. */}
        <fieldset disabled={mutation.isPending} className="min-w-0 space-y-4">
          <ol className="space-y-3">
            {lines.map((line, index) => (
              <li key={index} className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_calc(var(--spacing)*36)_calc(var(--spacing)*24)_calc(var(--spacing)*32)_auto]">
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor={`quote-line-label-${index}`} className="mb-1 block text-xs font-medium">
                    {tQuote('line_label')}
                  </label>
                  <Input
                    id={`quote-line-label-${index}`}
                    profil="phrase"
                    placeholder={tQuote('line_label_placeholder')}
                    value={line.label}
                    onChange={(e) => updateLine(index, { label: e.target.value })}
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="mb-1 block text-xs font-medium">{tQuote('line_kind')}</span>
                  <div className="flex gap-1" role="radiogroup" aria-label={tQuote('line_kind')}>
                    {(['labour', 'supply'] as const).map((kind) => (
                      <Button
                        key={kind}
                        type="button"
                        size="sm"
                        role="radio"
                        aria-checked={line.kind === kind}
                        variant={line.kind === kind ? 'default' : 'outline'}
                        className="h-11 flex-1 sm:h-9"
                        onClick={() => updateLine(index, { kind })}
                      >
                        {tQuote(`kinds.${kind}`)}
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor={`quote-line-quantity-${index}`} className="mb-1 block text-xs font-medium">
                    {tQuote('line_quantity')}
                  </label>
                  <Input
                    id={`quote-line-quantity-${index}`}
                    profil="decimal"
                    placeholder={tQuote('line_quantity_placeholder')}
                    value={line.quantity}
                    onChange={(e) => updateLine(index, { quantity: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor={`quote-line-price-${index}`} className="mb-1 block text-xs font-medium">
                    {tQuote('line_unit_price')}
                  </label>
                  <Input
                    id={`quote-line-price-${index}`}
                    profil="montant"
                    placeholder={tQuote('line_unit_price_placeholder')}
                    value={line.unit_price}
                    onChange={(e) => updateLine(index, { unit_price: e.target.value })}
                  />
                </div>
                <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                  {lines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t('remove_line')}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
              <Plus aria-hidden="true" />
              {t('add_line')}
            </Button>
            <p className="text-sm font-medium tabular-nums text-foreground">
              {t('total_preview', { amount: formatCurrency(total, locale, { currency }) })}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="quote-valid-until" className="mb-1.5 block text-sm font-medium">
                {t('valid_until_label')}
              </label>
              {/* P212.06 — `after_or_equal:today` de `SubmitQuoteRequest`, jugé au jour UTC. */}
              <DatePicker
                id="quote-valid-until"
                value={validUntil}
                onValueChange={setValidUntil}
                min={jourDeLApi()}
              />
            </div>
            <div>
              <label htmlFor="quote-duration" className="mb-1.5 block text-sm font-medium">
                {t('duration_label')}
              </label>
              <Input
                id="quote-duration"
                profil="entier"
                placeholder={t('duration_placeholder')}
                min={1}
                max={365}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="quote-attachments" className="mb-1.5 block text-sm font-medium">
              {t('attachments_label')}
            </label>
            <input
              id="quote-attachments"
              type="file"
              multiple
              accept={QUOTE_ATTACHMENT_ACCEPT}
              onChange={(e) => {
                pickFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
              className="block w-full text-sm text-muted-foreground file:mr-3 file:h-11 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted sm:file:h-8"
            />
            {attachments.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs text-foreground">
                {attachments.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2">
                    <span className="truncate">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAttachments((prev) => prev.filter((_, i) => i !== index));
                        setTooManyFiles(false);
                        setTotalTooLarge(false);
                      }}
                    >
                      {t('remove_file')}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {rejectedFiles.length > 0 ? (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {t('file_type_refused', { files: rejectedFiles.join(', ') })}
              </p>
            ) : null}
            {tooLargeFiles.length > 0 ? (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {t('file_too_large', { max: MAX_ATTACHMENT_MB, files: tooLargeFiles.join(', ') })}
              </p>
            ) : null}
            {tooManyFiles ? (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {t('max_files', { max: MAX_ATTACHMENTS })}
              </p>
            ) : null}
            {totalTooLarge ? (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {t('total_too_large', { max: PIECES_PAR_ENVOI_MAX_MO })}
              </p>
            ) : null}
            {attachmentErrors.map(([field, messages]) => (
              <p key={field} role="alert" className="mt-1 text-xs text-destructive">
                {messages[0]}
              </p>
            ))}
          </div>

          {localError ? (
            <p role="alert" className="text-xs text-destructive">{localError}</p>
          ) : null}
          {mutation.isError && attachmentErrors.length === 0 ? (
            <p role="alert" className="text-xs text-destructive">
              {messageErreur(mutation.error, t('failed'))}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" className="h-11 sm:h-9" disabled={mutation.isPending}>
              {mutation.isPending ? t('submitting') : t('submit')}
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
