import type { StatusTone } from '@/components/console';
import type { RadarCrawlStatus } from '@/types/radar';

/** TCK-3067 — le ton d'un passage de collecte : la seule table de tons de son état (ligne d'un site, table des passages). */
export const TON_DU_PASSAGE: Record<RadarCrawlStatus, StatusTone> = {
  queued: 'neutral',
  running: 'info',
  finished: 'success',
  failed: 'danger',
};
