'use client';

import { CloudOff, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Lot fidélité 5 — la panne telle que la maquette de la PAGE la nomme (`superAdmin.briques.indisponible.pages.<page>`) :
 * chaque maquette dit CE qui n'a pas pu être lu (« L'état de la maintenance n'a pas pu être lu. »), le bureau y ajoute
 * souvent une phrase (« … Rien n'a été changé. »), et quelques-unes changent le titre (« Le Radar n'a pas pu être chargé. »).
 */
export type PanneDeLaPage = 'maintenance' | 'sante' | 'ia' | 'reglages' | 'vitesse' | 'journal' | 'moderation' | 'radar';

interface LectureIndisponibleProps {
  /**
   * Ce qui n'a pas pu être lu : `lecture` (une liste, un bloc — défaut), `compte` (un compteur, une tuile), ou
   * `introuvable` (un 404 : l'objet n'existe pas, ou plus — sans « Réessayer », qui n'y changerait rien).
   */
  // TCK-3083 — `liste` : « Liste momentanément indisponible » (une table de la console).
  readonly quoi?: 'lecture' | 'compte' | 'introuvable' | 'liste';
  /** Relance la lecture. Ignoré pour `introuvable`. */
  readonly onRetry?: () => void;
  /** Lot fidélité 5 — la page dont la maquette nomme la panne (titre et phrase) ; absente : les phrases génériques. */
  readonly panne?: PanneDeLaPage;
  readonly className?: string;
}

/**
 * TCK-3037 (ADR-0142 § 2) — **une lecture en échec n'est pas un refus** : « Momentanément indisponible »,
 * et « Réessayer ». Gris, jamais rouge (maquette `console-accueil` a, états « Une lecture en échec ») ; le message
 * brut de l'API n'est jamais affiché — il dirait l'anglais du framework, ou un refus qui n'en est pas un.
 *
 * Le refus de niveau, lui, rend `PageReservee` : c'est `natureDeLErreurDeConsole` qui les sépare.
 *
 * Passe des briques (2026-12-04) — la forme de `PanneLecture` des maquettes (`f11-pieces`, `f12-pieces`, reprise par
 * les pages de la famille 13) : boîte pleine `bg-muted/50` à filet, `py-14`, le nuage dans un disque blanc de 44 px,
 * titre 15/600, une phrase de 13 px, « Réessayer » à l'icône de reprise.
 */
export function LectureIndisponible({ quoi = 'lecture', onRetry, panne, className }: LectureIndisponibleProps) {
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
      <p className="mt-3 max-w-md text-corps font-semibold">
        {quoi === 'introuvable' || !panne ? t(quoi) : t.has(`pages.${panne}.titre`) ? t(`pages.${panne}.titre`) : t('lecture')}
      </p>
      {quoi === 'introuvable' ? null : (
        <p className="mt-1 max-w-md text-ui text-muted-foreground">
          {!panne ? (
            t('detail')
          ) : t.has(`pages.${panne}.detailAuBureau`) ? (
            <>
              <span className="md:hidden">{t(`pages.${panne}.detail`)}</span>
              <span className="max-md:hidden">{t(`pages.${panne}.detailAuBureau`)}</span>
            </>
          ) : (
            t(`pages.${panne}.detail`)
          )}
        </p>
      )}
      {reprise ? (
        // Lot fidélité 5 — le `BoutonConsole` des maquettes : `px-3`, 13 px, rayon `md` (8 px), icône de 14 px. `sm`
        // donnait 98 px de large (marge de 5,4) et le rayon 10 au téléphone. La hauteur de 32 px de la maquette reste
        // relevée à 40 sous 640 px par le plancher tactile de `Button` (`plancher-tactile-10`), qui ne se rabote pas.
        <Button type="button" variant="outline" onClick={onRetry} className="mt-4 text-ui max-md:rounded-md">
          <RotateCw data-icon="inline-start" className="size-3.5" aria-hidden="true" />
          {t('reessayer')}
        </Button>
      ) : null}
    </div>
  );
}
