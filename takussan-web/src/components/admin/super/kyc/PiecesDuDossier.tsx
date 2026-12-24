'use client';

import { useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Expand, FileText, X } from 'lucide-react';

import { PdfViewer } from '@/components/files/PdfViewer';
import { KycEcheance } from '@/components/kyc/KycEcheance';
import { lienPieceKyc } from '@/lib/lien-piece-kyc';
import type { PieceKyc } from '@/lib/queries/file-kyc';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

/** Les trois pièces qu'un dossier d'agence porte (`KycWorkflowService::AGENCY_REQUIRED_DOCUMENTS`), dans cet ordre. */
export const DOCUMENTS_REQUIS = ['rccm', 'ninea', 'director_id'] as const;

const estImage = (piece: PieceKyc) => (piece.mime_type ?? '').startsWith('image/');

/**
 * TCK-3433 (P289.07) — l'image d'une pièce ; qui ne se charge pas (fichier perdu, lien expiré, panne) laisse place à un
 * texte qui constate sans dire pourquoi. L'échec est celui d'un LIEN : renouvelé par la file, il fait réessayer.
 */
function ImageDePiece({ lien, alt, testid, sombre = false }: { readonly lien: string; readonly alt: string; readonly testid?: string; readonly sombre?: boolean }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const [lienEnEchec, setLienEnEchec] = useState<string | null>(null);
  if (lienEnEchec === lien) {
    return (
      <span className={cn('flex flex-col items-center gap-1 px-1 text-center text-detail', sombre ? 'opacity-70' : 'text-muted-foreground')}>
        <FileText className="size-6 flex-none" strokeWidth={1.5} aria-hidden="true" />
        {t('pieceIllisible')}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- lien signé de 15 min, servi par le relais : pas d'optimiseur.
    <img src={lien} alt={alt} onError={() => setLienEnEchec(lien)} className="max-h-full max-w-full object-contain" data-testid={testid} />
  );
}

/**
 * TCK-3085 — une pièce, lue DANS la console : une image en `<img>`, un PDF par `PdfViewer` (sans lien vers un nouvel
 * onglet). Le lien passe toujours par le relais du front (`lienPieceKyc`, TCK-1519) : l'API garde la pièce sous
 * `auth:sanctum`, une navigation directe rendrait 401. Le lien signé vit 15 min ; la file le renouvelle (TCK-1024).
 */
export function ApercuDePiece({ piece, hauteur, sombre = false, className }: { readonly piece: PieceKyc; readonly hauteur: number; readonly sombre?: boolean; readonly className?: string }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tDocuments = useTranslations('kyc.documents');
  const lien = lienPieceKyc(piece.signed_url);
  if (estImage(piece)) {
    return (
      <div className={cn('flex items-center justify-center overflow-hidden rounded-md', sombre ? '' : 'bg-muted', className)} style={{ height: hauteur }}>
        <ImageDePiece lien={lien} alt={t('pieceAlt', { piece: tDocuments(piece.document_type) })} testid={`apercu-${piece.document_type}`} sombre={sombre} />
      </div>
    );
  }
  return (
    // `text-foreground` : la visionneuse plein écran pose `text-background` (fond sombre) ; le cadre du PDF reste clair.
    <div className={cn('text-foreground', className)} data-testid={`apercu-${piece.document_type}`}>
      <PdfViewer url={lien} filename={piece.file_name} height={hauteur} enLigne />
    </div>
  );
}

/** Une vignette : la pièce (ou « Manquante »), son nom et son échéance. Un clic l'ouvre dans la visionneuse. */
function VignetteDePiece({ type, piece, onOuvrir }: { readonly type: string; readonly piece: PieceKyc | undefined; readonly onOuvrir: () => void }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tDocuments = useTranslations('kyc.documents');
  const nom = tDocuments(type);
  if (!piece) {
    return (
      <div className="min-w-0" data-testid={`vignette-${type}`}>
        <div className="flex h-[6rem] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/40 text-detail text-muted-foreground max-md:h-28">
          <FileText className="size-5" strokeWidth={1.5} aria-hidden="true" />
          {t('documentMissing')}
        </div>
        <p className="mt-1.5 truncate text-detail font-medium max-md:text-sm">{nom}</p>
      </div>
    );
  }
  return (
    <div className="min-w-0" data-testid={`vignette-${type}`}>
      <button
        type="button"
        onClick={onOuvrir}
        aria-label={t('ouvrirLaPiece', { piece: nom })}
        className="flex h-[6rem] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40 p-2 outline-none transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring max-md:h-28"
      >
        {estImage(piece) ? (
          <ImageDePiece lien={lienPieceKyc(piece.signed_url)} alt="" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-detail text-muted-foreground">
            <FileText className="size-6 text-primary" strokeWidth={1.5} aria-hidden="true" />
            {t('formatPdf')}
          </span>
        )}
      </button>
      {/* Téléphone (maquette `console-f09-kyc` a-1) : le nom seul, 14/500 sur 21 ; le numéro au bureau. */}
      <p className="mt-1.5 truncate text-detail font-medium max-md:text-onglet max-md:leading-normal">
        {nom}
        {piece.document_number ? <span className="max-md:hidden">{` · ${piece.document_number}`}</span> : null}
      </p>
      {piece.document_expires_at ? (
        <KycEcheance value={piece.document_expires_at} />
      ) : (
        <p className="truncate text-[0.6875rem] text-muted-foreground max-md:text-ui max-md:leading-normal">{t('sansEcheance')}</p>
      )}
    </div>
  );
}

/**
 * TCK-3085 — les pièces du dossier : vignettes, « côte à côte » (RCCM et pièce du dirigeant, pour comparer le nom du
 * gérant — au bureau), et la visionneuse plein écran (« 1 / 3 »). Aucune pièce ne s'ouvre dans un nouvel onglet.
 */
export function PiecesDuDossier({ documents }: { readonly documents: readonly PieceKyc[] }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const pieceDe = (type: string) => documents.find((d) => d.document_type === type);
  const presentes = DOCUMENTS_REQUIS.map(pieceDe).filter((p): p is PieceKyc => p !== undefined);
  const [ouverte, setOuverte] = useState<number | null>(null);
  const ouvrir = (piece: PieceKyc) => setOuverte(presentes.indexOf(piece));
  const rccm = pieceDe('rccm');
  const dirigeant = pieceDe('director_id');

  return (
    <>
      <div>
        <p className="mb-2 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {t('piecesTitre', { n: String(presentes.length), total: String(DOCUMENTS_REQUIS.length) })}
          <span className="normal-case tracking-normal xl:hidden"> · {t('touchezPourAgrandir')}</span>
        </p>
        <div className="grid grid-cols-3 gap-2.5 lg:gap-3">
          {DOCUMENTS_REQUIS.map((type) => {
            const piece = pieceDe(type);
            return <VignetteDePiece key={type} type={type} piece={piece} onOuvrir={() => piece && ouvrir(piece)} />;
          })}
        </div>
      </div>

      {rccm && dirigeant ? (
        <section className="hidden rounded-lg border border-border bg-muted/40 xl:block" data-testid="kyc-cote-a-cote" aria-label={t('coteACote')}>
          <div className="flex min-h-9 items-center gap-2 border-b border-border px-3 text-detail">
            <span className="font-medium">{t('coteACote')}</span>
            <span className="text-muted-foreground">· {t('comparezLeGerant')}</span>
            <button type="button" onClick={() => ouvrir(rccm)} className="ml-auto flex items-center gap-1 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
              <Expand className="size-3.5 stroke-2" aria-hidden="true" />
              {t('agrandir')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 p-3">
            <ApercuDePiece piece={rccm} hauteur={300} />
            <ApercuDePiece piece={dirigeant} hauteur={300} />
          </div>
        </section>
      ) : null}

      <VisionneuseDePieces pieces={presentes} index={ouverte} onIndex={setOuverte} />
    </>
  );
}

/** La visionneuse plein écran : une pièce à la fois, « 1 / 3 », précédente et suivante. `index` nul : fermée. */
export function VisionneuseDePieces({ pieces, index, onIndex }: { readonly pieces: readonly PieceKyc[]; readonly index: number | null; readonly onIndex: (i: number | null) => void }) {
  const t = useTranslations('superAdmin.pages.kyc');
  const tDocuments = useTranslations('kyc.documents');
  const fmt = useFormatteurs();
  const piece = index === null ? undefined : pieces[index];
  const i = index ?? 0;

  return (
    <DialogPrimitive.Root open={piece !== undefined} onOpenChange={(ouvert) => !ouvert && onIndex(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          className="fixed inset-0 z-50 flex flex-col bg-foreground text-background outline-none"
          data-testid="kyc-visionneuse"
        >
          {piece ? (
            <>
              <div className="flex h-14 flex-none items-center gap-1 pr-4 pl-1">
                <DialogPrimitive.Close aria-label={t('fermerLaVisionneuse')} className="inline-flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring">
                  <X className="size-5 stroke-2" aria-hidden="true" />
                </DialogPrimitive.Close>
                <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-base font-semibold">{tDocuments(piece.document_type)}</DialogPrimitive.Title>
                <span className="flex-none text-sm tabular-nums opacity-70" data-testid="kyc-visionneuse-position">
                  {t('position', { n: String(i + 1), total: String(pieces.length) })}
                </span>
              </div>
              <div className="relative flex min-h-0 flex-1 items-center justify-center px-12">
                <ApercuDePiece piece={piece} hauteur={640} sombre className="h-full max-h-full w-full max-w-4xl" />
                <button
                  type="button"
                  aria-label={t('piecePrecedente')}
                  disabled={i === 0}
                  onClick={() => onIndex(i - 1)}
                  className="absolute top-1/2 left-1 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40"
                >
                  <ChevronLeft className="size-6 stroke-2" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={t('pieceSuivante')}
                  disabled={i >= pieces.length - 1}
                  onClick={() => onIndex(i + 1)}
                  className="absolute top-1/2 right-1 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-40"
                >
                  <ChevronRight className="size-6 stroke-2" aria-hidden="true" />
                </button>
              </div>
              <p className="flex-none px-4 pt-4 pb-[calc(var(--spacing)*6+env(safe-area-inset-bottom))] text-center text-sm opacity-70">
                {[piece.document_number, piece.document_expires_at ? t('expireLe', { date: fmt.date(piece.document_expires_at) }) : t('sansEcheance')].filter(Boolean).join(' · ')}
              </p>
            </>
          ) : null}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
