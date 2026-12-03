'use client';

import { useTranslations } from 'next-intl';

import type { ScheduledTaskCadence } from '@/types/super-admin';

/**
 * TCK-3072 — les mots de la page Santé que plusieurs onglets partagent : une durée lisible (« 4 min », « 1 h 30 »,
 * jamais des secondes brutes au-delà d'une minute), le nom lisible d'une tâche (clé `key` du catalogue de TCK-3071,
 * sinon son nom technique), le nom d'une file, la cadence d'une tâche planifiée.
 */

/** Le dernier segment d'un nom de classe (`App\Jobs\Lease\ApplyLateFeesJob` → `ApplyLateFeesJob`). */
export function nomCourt(type: string): string {
  return type.split('\\').pop() ?? type;
}

/**
 * Le scheduler Laravel nomme une commande par sa ligne de shell complète (`'/opt/…/php' 'artisan' invitations:expire`) :
 * le chemin du binaire est un détail de la machine. Seule la commande artisan est gardée (TCK-383).
 */
export function commandeDeTache(tache: string): string {
  const artisan = /^'[^']*php[^']*' 'artisan' (.+)$/.exec(tache);
  return artisan ? artisan[1] : tache;
}

/** Les découpes d'une durée en secondes — pure, éprouvée seule. */
export function decouperDuree(secondes: number): { unite: 'secondes' | 'minutes' | 'heures' | 'heuresMinutes' | 'jours'; n: number; m?: number } {
  const s = Math.max(0, Math.round(secondes));
  if (s < 60) return { unite: 'secondes', n: s };
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return { unite: 'minutes', n: minutes };
  const heures = Math.floor(minutes / 60);
  if (heures < 24) {
    const reste = minutes % 60;
    return reste === 0 ? { unite: 'heures', n: heures } : { unite: 'heuresMinutes', n: heures, m: reste };
  }
  return { unite: 'jours', n: Math.floor(heures / 24) };
}

export function useLibellesDeSante() {
  const t = useTranslations('superAdmin.sante');
  const tCatalogue = useTranslations('superAdmin.sante.catalogue');

  const duree = (secondes: number): string => {
    const d = decouperDuree(secondes);
    if (d.unite === 'heuresMinutes') return t('duree.heuresMinutes', { h: d.n, m: String(d.m).padStart(2, '0') });
    if (d.unite === 'heures') return t('duree.heures', { h: d.n });
    return t(`duree.${d.unite}`, { n: d.n });
  };

  /** L'écart entre deux instants, en durée lisible (« 12 min ») ; `null` sans l'un d'eux. */
  const ecart = (depuis: string | null | undefined, jusqua: string | null | undefined): string | null => {
    if (!depuis || !jusqua) return null;
    const ms = Date.parse(jusqua) - Date.parse(depuis);
    return Number.isFinite(ms) ? duree(Math.max(0, ms) / 1000) : null;
  };

  /** Le nom lisible d'une tâche, par sa clé de catalogue ; à défaut, son nom technique (dernier segment). */
  const tache = (key: string | null | undefined, technique: string | null | undefined): string => {
    if (key && tCatalogue.has(key)) return tCatalogue(key);
    if (technique) return nomCourt(commandeDeTache(technique));
    return t('taches.sansNom');
  };

  /** Le nom d'une file d'attente ; une file inconnue garde son nom technique. */
  const file = (nom: string): string => (t.has(`files.${nom}`) ? t(`files.${nom}`) : nom);

  /** « chaque jour à 08:00 », « toutes les 30 min »… ; `null` pour `cron` (l'expression se montre en petit). */
  const cadence = (c: ScheduledTaskCadence | null): string | null => {
    if (!c) return null;
    switch (c.kind) {
      case 'every_minutes':
        return t('cadence.minutes', { count: c.minutes });
      case 'hourly':
        return t('cadence.horaire', { minute: String(c.minute).padStart(2, '0') });
      case 'daily':
        return t('cadence.jour', { heure: c.at });
      case 'weekly':
        return t('cadence.semaine', { heure: c.at, jour: t(`cadence.jours.${c.weekday}`) });
      case 'monthly':
        return t('cadence.mois', { heure: c.at, jour: c.day });
      default:
        return null;
    }
  };

  return { duree, ecart, tache, file, cadence };
}
