'use client';

import { useCallback, useRef, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import { UploadCloud, FileText, X } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  FormGlobalError,
  FormInput,
  FormSelect,
  FormTextarea,
} from '@/components/forms';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { useApiForm } from '@/hooks/useApiForm';
import { usePersonnelActif } from '@/hooks/usePersonnelActif';
import {
  DOCUMENT_MAX_SIZE_BYTES,
  DOCUMENT_MIME_ACCEPT,
  useUploadDocument,
} from '@/lib/queries/documents';
import {
  documentUploadSchema,
  type DocumentUploadFormValues,
} from '@/lib/schemas/document';
import type { DocumentableType } from '@/types/document';

import {
  DOCUMENT_TYPE_UPLOAD_ORDER,
  DOCUMENTABLE_UPLOAD_ORDER,
} from './constants';

interface DocumentUploadDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /**
   * Pre-fills the documentable target, e.g. when the dialog is opened from
   * a property/lease/customer detail page.
   */
  readonly defaultDocumentable?: {
    type: DocumentableType;
    id: number;
    label?: string;
  };
  /** Appelé après un dépôt réussi (TCK-700). */
  readonly onUploaded?: () => void;
}

export function DocumentUploadDialog({
  open,
  onOpenChange,
  defaultDocumentable,
  onUploaded,
}: DocumentUploadDialogProps) {
  const t = useTranslations('documents.upload');
  const tTypes = useTranslations('documents.types');
  const tEntities = useTranslations('documents.entities');
  const tCommon = useTranslations('common');
  const uploadDocument = useUploadDocument();
  const { renouvelerCleIdempotence } = uploadDocument;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // TCK-2759 (ADR-0099, amendement du 2026-11-12) — « Visible par le client », décochée par défaut :
  // le personnel qui dépose sur une fiche client garde la pièce pour l'agence, sauf choix contraire.
  const [visibleParLeClient, setVisibleParLeClient] = useState(false);
  const personnel = usePersonnelActif();

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<
    DocumentUploadFormValues,
    unknown
  >({
    schema: documentUploadSchema,
    defaultValues: {
      name: '',
      type: 'other',
      documentable_type: defaultDocumentable?.type ?? 'property',
      documentable_id: defaultDocumentable?.id ?? 0,
      description: '',
      expiry_date: '',
    },
    onSubmit: async (values) => {
      if (!file) {
        throw new Error(t('no_file_error'));
      }
      const caseMontree = personnel && values.documentable_type === 'customer';
      await uploadDocument.mutateAsync({
        file,
        name: values.name,
        type: values.type,
        documentable_type: values.documentable_type,
        documentable_id: values.documentable_id,
        description: values.description || undefined,
        expiry_date: values.expiry_date || undefined,
        // TCK-2759 — la case n'existe que pour le personnel, sur une fiche client ; ailleurs, le champ
        // ne part pas (l'API refuserait `true` hors d'une fiche, et le client ne le pose jamais).
        is_internal: caseMontree ? !visibleParLeClient : undefined,
      });
      return undefined;
    },
    onSuccess: () => {
      form.reset();
      setFile(null);
      setVisibleParLeClient(false);
      onOpenChange(false);
      onUploaded?.();
    },
  });

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        // TCK-4097 — le dialogue reste monté : la pièce suivante est un autre envoi.
        renouvelerCleIdempotence();
        setFile(null);
        setFileError(null);
        setVisibleParLeClient(false);
        form.reset({
          name: '',
          type: 'other',
          documentable_type: defaultDocumentable?.type ?? 'property',
          documentable_id: defaultDocumentable?.id ?? 0,
          description: '',
          expiry_date: '',
        });
      }
      onOpenChange(next);
    },
    [defaultDocumentable, form, onOpenChange, renouvelerCleIdempotence],
  );

  const handleFiles = useCallback(
    (list: FileList | null) => {
      if (!list || list.length === 0) return;
      const picked = list[0];
      if (picked.size > DOCUMENT_MAX_SIZE_BYTES) {
        setFileError(t('too_large'));
        return;
      }
      setFileError(null);
      setFile(picked);
      if (!form.getValues('name')) {
        form.setValue('name', picked.name.replace(/\.[^.]+$/, ''));
      }
    },
    [form, t],
  );

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      handleFiles(event.dataTransfer.files);
    },
    [handleFiles],
  );

  const disableTargetType = Boolean(defaultDocumentable);
  const cible = useWatch({ control: form.control, name: 'documentable_type' });
  const montrerLaCase = personnel && cible === 'customer';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {defaultDocumentable?.label
              ? t('description_named', { label: defaultDocumentable.label })
              : t('description_generic')}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            if (!file) {
              e.preventDefault();
              setFileError(t('select_file_error'));
              return;
            }
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          <FormGlobalError>{globalError}</FormGlobalError>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            htmlFor="document-upload-input"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground transition-colors hover:border-primary/60"
          >
            {file ? (
              <>
                <FileText className="size-6 text-primary" aria-hidden="true" />
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">
                    {file.name}
                  </span>
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-destructive"
                    onClick={(e) => {
                      e.preventDefault();
                      setFile(null);
                      if (inputRef.current) inputRef.current.value = '';
                    }}
                    aria-label={t('remove_file_aria')}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <span className="text-xs">
                  {t('size_mo', { size: (file.size / (1024 * 1024)).toFixed(2) })}
                </span>
              </>
            ) : (
              <>
                <UploadCloud className="size-6 text-primary" aria-hidden="true" />
                <span className="text-sm font-medium text-foreground">
                  {t('dropzone_title')}
                </span>
                <span className="text-xs">{t('dropzone_hint')}</span>
              </>
            )}
            <input
              id="document-upload-input"
              ref={inputRef}
              type="file"
              accept={DOCUMENT_MIME_ACCEPT}
              className="sr-only"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
          {fileError ? (
            <p role="alert" className="text-xs text-destructive">
              {fileError}
            </p>
          ) : null}

          <FormInput<DocumentUploadFormValues>
            control={form.control}
            name="name"
            label={t('name_label')}
            required
            placeholder={t('name_placeholder')}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormSelect<DocumentUploadFormValues>
              control={form.control}
              name="type"
              label={t('category_label')}
              options={DOCUMENT_TYPE_UPLOAD_ORDER.map((value) => ({
                value,
                label: tTypes(value),
              }))}
            />
            <FormDatePicker<DocumentUploadFormValues>
              control={form.control}
              name="expiry_date"
              label={t('expiry_label')}
            />
          </div>

          {/* TCK-2639 (ADR-0099 § 5) — préattaché à sa cible (la fiche d'un bien, d'un bail…), le dialogue
              ne montre ni le type ni l'identifiant de la cible : la description la nomme déjà, et un
              identifiant ne se saisit jamais. */}
          {disableTargetType ? null : (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormSelect<DocumentUploadFormValues>
              control={form.control}
              name="documentable_type"
              label={t('attached_to_label')}
              options={DOCUMENTABLE_UPLOAD_ORDER.map((value) => ({
                value,
                label: tEntities(value),
              }))}
            />
            <FormInput<DocumentUploadFormValues>
              control={form.control}
              name="documentable_id"
              label={t('entity_id_label')}
              type="number"
              required
            />
          </div>
          )}

          <FormTextarea<DocumentUploadFormValues>
            control={form.control}
            name="description"
            label={t('description_label')}
            rows={2}
          />

          {/* TCK-2759 — la fiche client et la bibliothèque (cible « client ») ; jamais pour un client. */}
          {montrerLaCase ? (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5">
              <Checkbox
                className="mt-0.5"
                checked={visibleParLeClient}
                onCheckedChange={(coche) => setVisibleParLeClient(coche === true)}
              />
              <span className="min-w-0 text-sm font-medium leading-tight text-foreground">
                {t('visible_label')}
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{t('visible_hint')}</span>
              </span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting || !file}>
              {isSubmitting ? t('submitting') : t('submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
