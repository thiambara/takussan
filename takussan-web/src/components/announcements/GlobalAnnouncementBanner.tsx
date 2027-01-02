'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { dismissAnnouncement, fetchActiveAnnouncements, localizedAnnouncementText } from '@/lib/queries/announcements';
import { useAuth } from '@/context/AuthContext';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { Announcement, AnnouncementsResponse } from '@/types/super-admin';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

// Pas `StatusBadge` : le bandeau est un message plein qui remplit sa surface, et `StatusBadge` ne
// rend que des fonds teintés. Table déclarée dans `scripts/check-status-badge-unique.mjs`.
const SEVERITY_CLASS: Record<Announcement['severity'], string> = {
  info: 'border-background/15 bg-foreground text-background',
  success: 'border-background/15 bg-success text-success-foreground',
  warning: 'border-background/15 bg-warning text-warning-foreground',
  critical: 'border-background/15 bg-destructive text-background',
};

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  critical: ShieldAlert,
};

export function GlobalAnnouncementBanner() {
  useLecturesDuServeur();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const messageErreur = useMessageErreurApi();
  // `/api/announcements/active` is auth-only (auth:sanctum). Don't fetch for
  // anonymous visitors — the banner simply stays hidden until they log in.
  const { user } = useAuth();
  const query = useQuery<AnnouncementsResponse>({
    queryKey: ['announcements', 'active'],
    queryFn: fetchActiveAnnouncements,
    staleTime: 60_000,
    retry: false,
    enabled: Boolean(user),
  });
  // TCK-4105 — dans la première réponse : arrivé après coup, le bandeau poussait toute la page (CLS 0,12).
  useAttendreLesLectures();
  const mutation = useMutation({
    mutationFn: dismissAnnouncement,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['announcements', 'active'] }),
  });

  const announcement = query.data?.data?.[0];
  if (!announcement) return null;

  const copy = localizedAnnouncementText(announcement, locale);

  return (
    <BandeauDAnnonce
      severity={announcement.severity}
      title={copy.title}
      body={copy.body}
      surFermer={() => mutation.mutate(announcement.id)}
      fermetureEnCours={mutation.isPending}
      erreur={mutation.isError ? messageErreur(mutation.error) : null}
    />
  );
}

interface BandeauDAnnonceProps {
  readonly severity: Announcement['severity'];
  readonly title: string;
  readonly body: string;
  /** Absent : la croix est rendue inerte (l'aperçu de la console, TCK-3055). */
  readonly surFermer?: () => void;
  readonly fermetureEnCours?: boolean;
  readonly erreur?: string | null;
  /** TCK-3055 — l'aperçu de la console : le bandeau tel quel, sans ombre ni largeur maximale de page. */
  readonly apercu?: boolean;
  /** TCK-3055 — l'aperçu au téléphone, à l'échelle de son cadre. */
  readonly compact?: boolean;
  readonly className?: string;
}

/**
 * TCK-3055 — la pièce de PRÉSENTATION du bandeau, extraite telle quelle : le bandeau de l'application la rend, et
 * l'aperçu du composeur d'annonces de la console aussi — l'aperçu ne peut pas mentir sur le rendu, c'est le même.
 */
export function BandeauDAnnonce({
  severity,
  title,
  body,
  surFermer,
  fermetureEnCours = false,
  erreur = null,
  apercu = false,
  compact = false,
  className,
}: BandeauDAnnonceProps) {
  const t = useTranslations('announcements');
  const Icon = ICONS[severity];
  const canDismiss = severity !== 'critical';

  return (
    <div
      data-bandeau={apercu ? 'apercu' : 'annonce'}
      data-severite={severity}
      className={cn(
        'border-b',
        compact ? 'px-2 py-1.5' : 'px-4 py-3',
        apercu ? 'rounded-md border' : 'shadow-sm',
        SEVERITY_CLASS[severity],
        className,
      )}
    >
      <div className={cn('flex items-start', compact ? 'gap-1.5' : 'gap-3', !apercu && 'mx-auto max-w-7xl')}>
        <Icon className={cn('mt-0.5 shrink-0', compact ? 'size-3.5' : 'size-5')} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className={cn('font-display font-semibold', compact ? 'text-legende leading-snug' : 'text-sm')}>{title}</p>
          {body ? <p className={cn('mt-0.5 opacity-90', compact ? 'text-legende' : 'text-sm')}>{body}</p> : null}
          {/* P228.05 (TCK-2218) — une fermeture refusée laissait le bandeau en place sans un mot. La couleur
              est celle du bandeau : un rouge sur ces fonds pleins ne se lirait pas. */}
          {erreur ? (
            <p role="alert" className="mt-1 text-xs font-medium">{erreur}</p>
          ) : null}
        </div>
        {/* TCK-572 — 44 px touchables au moins : 32 px visibles (40 sous `sm`, plancher du
            `Button`), plus `after:-inset-2`. Le `::after` part de la boîte de PADDING :
            32 − 2 × 1 px de bordure + 2 × 8 = 46 au-delà de `sm` (54 en deçà). `-inset-1.5`
            donnait 42, mesuré à 1366 px (reprise du 2026-09-24). */}
        {canDismiss && surFermer ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative size-8 shrink-0 text-current after:absolute after:-inset-2 hover:bg-background/15 hover:text-current"
            aria-label={t('dismissAria')}
            onClick={surFermer}
            disabled={fermetureEnCours}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        ) : canDismiss ? (
          <X className={cn('mt-0.5 shrink-0 opacity-80', compact ? 'size-3' : 'size-4')} aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}

/**
 * TCK-3055 — le point de sévérité de la table des annonces de la console : la couleur du bandeau lui-même (la même
 * table), pour qu'un point ne dise pas une autre sévérité que l'aperçu.
 */
export function PointDeSeverite({ severity, className }: { readonly severity: Announcement['severity']; readonly className?: string }) {
  return <span data-severite={severity} aria-hidden="true" className={cn('inline-block size-2 shrink-0 rounded-full', SEVERITY_CLASS[severity], className)} />;
}
