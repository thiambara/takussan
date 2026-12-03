'use client';

import { CloudOff } from 'lucide-react';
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
 */
export function LectureIndisponible({ quoi = 'lecture', onRetry, className }: LectureIndisponibleProps) {
  const t = useTranslations('superAdmin.briques.indisponible');
  const reprise = quoi !== 'introuvable' && onRetry;
  return (
    <div
      role="status"
      data-testid="lecture-indisponible"
      className={cn(
        'flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center',
        className,
      )}
    >
      <CloudOff className="size-5 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
      <p className="text-sm font-medium text-muted-foreground">{t(quoi)}</p>
      {reprise ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          {t('reessayer')}
        </Button>
      ) : null}
    </div>
  );
}
