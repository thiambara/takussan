'use client';

import { CloudOff, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface LectureIndisponibleProps {
  /**
   * Ce qui n'a pas pu être lu : `lecture` (une liste, un bloc — défaut), `compte` (un compteur, une tuile), ou
   * `introuvable` (un 404 : l'objet n'existe pas, ou plus — sans « Réessayer », qui n'y changerait rien).
   */
  // TCK-3083 — `liste` : « Liste momentanément indisponible » (une table de la console).
  readonly quoi?: 'lecture' | 'compte' | 'introuvable' | 'liste';
  /** Relance la lecture. Ignoré pour `introuvable`. */
  readonly onRetry?: () => void;
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — **une lecture en échec n'est pas un refus** : « Lecture momentanément indisponible »,
 * et « Réessayer ». Gris, jamais rouge (maquette `console-accueil` a, états « Une lecture en échec ») ; le message
 * brut de l'API n'est jamais affiché — il dirait l'anglais du framework, ou un refus qui n'en est pas un.
 *
 * Le refus de niveau, lui, rend `PageReservee` : c'est `natureDeLErreurDeConsole` qui les sépare.
 *
 * Passe des briques (2026-12-04) — la forme de `PanneLecture` des maquettes (`f11-pieces`, `f12-pieces`, reprise par
 * les pages de la famille 13) : boîte pleine `bg-muted/50` à filet, `py-14`, le nuage dans un disque blanc de 44 px,
 * titre 15/600, une phrase de 13 px, « Réessayer » à l'icône de reprise.
 */
export function LectureIndisponible({ quoi = 'lecture', onRetry, className }: LectureIndisponibleProps) {
  const t = useTranslations('superAdmin.briques.indisponible');
  const reprise = quoi !== 'introuvable' && onRetry;
  return (
    <div
      role="status"
      data-testid="lecture-indisponible"
      className={cn(
        'flex flex-col items-center rounded-xl border border-border bg-muted/50 px-6 py-14 text-center',
        className,
      )}
    >
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground">
        <CloudOff className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <p className="mt-3 max-w-md text-corps font-semibold">{t(quoi)}</p>
      {quoi === 'introuvable' ? null : <p className="mt-1 max-w-md text-ui text-muted-foreground">{t('detail')}</p>}
      {reprise ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry} className="mt-4">
          <RotateCw data-icon="inline-start" aria-hidden="true" />
          {t('reessayer')}
        </Button>
      ) : null}
    </div>
  );
}
