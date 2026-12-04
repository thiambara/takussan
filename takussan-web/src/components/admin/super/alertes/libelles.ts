'use client';

import { useTranslations } from 'next-intl';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { jourDeLApi } from '@/lib/jour-de-l-api';
import { gesteDeLaRoute } from '@/lib/navigation/inventaire-console';
import type { AlerteDeclenchee, EnvoiDAlerte, FamilleDAlerte } from '@/lib/queries/alertes';

/**
 * TCK-3039 (ADR-0142 § 7) — ce que la page « Alertes » ÉCRIT à partir de ce que l'API rend : le libellé et la phrase
 * d'un événement (l'API ne sert que la clé, TCK-600), le détail d'un déclenchement (composé des seules clés de
 * `detail` que l'API laisse passer, du libellé de l'objet et de l'auteur), le lien vers l'objet (seulement si sa
 * page est ouverte au niveau), la raison d'un envoi refusé (`error_code`). Jamais une URL de webhook : un envoi
 * se nomme par son canal ou son adresse e-mail.
 */

/** Le libellé d'un événement ; sa clé si le dictionnaire ne le connaît pas encore (rendu jamais cassé). */
export function useLibelleEvenement() {
  const t = useTranslations('superAdmin.alerts');
  return (event: string) => (t.has(`events.${event}`) ? t(`events.${event}`) : event);
}

/** La phrase qui explique quand l'événement sonne (dialogue de règle). `null` si elle n'est pas écrite. */
export function usePhraseEvenement() {
  const t = useTranslations('superAdmin.alerts');
  return (event: string) => (t.has(`phrases.${event}`) ? t(`phrases.${event}`) : null);
}

export function useLibelleFamille() {
  const t = useTranslations('superAdmin.alerts.families');
  return (famille: FamilleDAlerte | string) => (t.has(famille) ? t(famille) : famille);
}

export function useLibelleCanal() {
  const t = useTranslations('superAdmin.alerts.channels');
  return (canal: string) => (t.has(canal) ? t(canal) : canal);
}

/** Un destinataire prévenu : l'adresse d'un e-mail, le NOM du canal d'un webhook (jamais son URL ni son hôte brut). */
export function useLibelleDestinataire() {
  const canal = useLibelleCanal();
  return (envoi: Pick<EnvoiDAlerte, 'channel' | 'recipient_label'>) =>
    envoi.channel === 'email' ? envoi.recipient_label : canal(envoi.channel);
}

/** « il y a 12 min », « 13:50 », « hier 18:22 », « 2 nov. ». */
export function useQuand() {
  const t = useTranslations('superAdmin.alerts.when');
  const { heure, jourMois } = useFormatteurs();
  return (iso: string | null | undefined, maintenant: Date = new Date()) => {
    if (!iso) return '—';
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return '—';
    const minutes = Math.floor((maintenant.getTime() - instant.getTime()) / 60_000);
    if (minutes >= 0 && minutes < 1) return t('justNow');
    if (minutes >= 0 && minutes < 60) return t('minutesAgo', { n: minutes });
    // Le jour civil de Dakar (UTC+0, sans heure d'été), `AAAA-MM-JJ` : une clé de comparaison, jamais un affichage.
    const jour = (d: Date) => jourDeLApi(d);
    if (jour(instant) === jour(maintenant)) return heure(instant);
    const hier = new Date(maintenant.getTime() - 86_400_000);
    if (jour(instant) === jour(hier)) return t('yesterdayAt', { heure: heure(instant) });
    return jourMois(instant, maintenant);
  };
}

/** « il y a 3 h », « il y a 2 j », « jamais » — la colonne « Dernière fois » des règles. */
export function useDepuis() {
  const t = useTranslations('superAdmin.alerts.when');
  const { jourMois } = useFormatteurs();
  return (iso: string | null | undefined, maintenant: Date = new Date()) => {
    if (!iso) return t('never');
    const minutes = Math.floor((maintenant.getTime() - new Date(iso).getTime()) / 60_000);
    if (minutes < 1) return t('justNow');
    if (minutes < 60) return t('minutesAgo', { n: minutes });
    if (minutes < 24 * 60) return t('hoursAgo', { n: Math.floor(minutes / 60) });
    if (minutes < 7 * 24 * 60) return t('daysAgo', { n: Math.floor(minutes / (24 * 60)) });
    return jourMois(iso, maintenant);
  };
}

function texte(valeur: unknown): string | null {
  if (valeur === null || valeur === undefined || valeur === '') return null;
  if (typeof valeur === 'string' || typeof valeur === 'number' || typeof valeur === 'boolean') return String(valeur);
  return null;
}

/** Le détail d'un déclenchement, en une ligne. */
export function useDetailDAlerte() {
  const t = useTranslations('superAdmin.alerts.detail');
  return (alerte: AlerteDeclenchee): string => {
    const d = alerte.detail ?? {};
    const sujet = alerte.subject?.label ?? null;
    const auteur = alerte.actor?.name ?? null;
    switch (alerte.event) {
      case 'ops_failed_jobs_spike': {
        const n = Number(d.failed_jobs_1h);
        return Number.isFinite(n) ? t('failedJobs', { n }) : t('failedJobsUnknown');
      }
      case 'ops_queue_stalled': {
        const s = Number(d.oldest_pending_seconds);
        return Number.isFinite(s) && s > 0 ? t('queueStalled', { n: Math.max(1, Math.round(s / 60)) }) : t('queueStalledUnknown');
      }
      case 'ops_health_degraded': {
        const enPanne = d.failing && typeof d.failing === 'object' ? Object.keys(d.failing as object) : [];
        return enPanne.length > 0 ? t('healthFailing', { services: enPanne.join(', ') }) : t('healthDegraded');
      }
      case 'ops_critical_job_failed': {
        const tache = texte(d.job);
        return tache ? t('criticalJob', { job: tache.split('\\').pop() ?? tache }) : t('criticalJobUnknown');
      }
      case 'webhook_processing_failed':
        return [texte(d.provider), texte(d.channel), texte(d.error_code)].filter(Boolean).join(' · ') || '—';
      default:
        if (auteur && sujet) return t('actorOnSubject', { auteur, sujet });
        return sujet ?? auteur ?? '—';
    }
  };
}

/** Le lien vers l'objet d'une alerte, ou `null` (aucun objet, ou sa page n'est pas ouverte au niveau). */
export function useLienDAlerte() {
  const t = useTranslations('superAdmin.alerts.links');
  const peut = useAutorisation();
  return (alerte: AlerteDeclenchee): { href: string; libelle: string } | null => {
    const cible = cibleDe(alerte);
    if (!cible) return null;
    const geste = gesteDeLaRoute(cible.href.split('?')[0]);
    if (geste === null || !peut(geste)) return null;
    return { href: cible.href, libelle: t(cible.cle) };
  };
}

function cibleDe(alerte: AlerteDeclenchee): { href: string; cle: string } | null {
  switch (alerte.event) {
    case 'ops_failed_jobs_spike':
    case 'ops_critical_job_failed':
      return { href: '/super-admin/system/jobs', cle: 'jobs' };
    case 'ops_queue_stalled':
    case 'ops_health_degraded':
      return { href: '/super-admin/system/health', cle: 'health' };
  }
  const s = alerte.subject;
  if (!s) return null;
  switch (s.type) {
    case 'agency':
      return { href: `/super-admin/agencies/${s.id}`, cle: 'agency' };
    case 'user':
      return { href: `/super-admin/users/${s.id}`, cle: 'user' };
    case 'payout':
      return { href: '/super-admin/payouts', cle: 'payouts' };
    case 'radar_listing':
      return { href: `/super-admin/radar/${s.id}`, cle: 'radarListing' };
    case 'privacy_request':
      return { href: '/super-admin/privacy-requests', cle: 'privacyRequests' };
    default:
      return null;
  }
}

/** Pourquoi un envoi a été refusé, en clair (`SendAdminAlert::errorCode()`). */
export function useRaisonDEchec() {
  const t = useTranslations('superAdmin.alerts.failure');
  const canal = useLibelleCanal();
  return (code: string | null | undefined, channel: string): string => {
    const c = canal(channel);
    if (!code) return t('unknown', { canal: c });
    if (code === 'http_404' || code === 'http_410') return t('notFound', { canal: c });
    if (code === 'http_401' || code === 'http_403') return t('unauthorized', { canal: c });
    if (code.startsWith('http_')) return t('httpRefused', { canal: c, statut: code.slice(5) });
    if (code === 'timeout') return t('timeout', { canal: c });
    if (code === 'connection_failed') return t('connectionFailed', { canal: c });
    if (code === 'smtp_refused') return t('smtpRefused');
    if (code === 'recipient_removed') return t('recipientRemoved');
    return t('unknown', { canal: c });
  };
}
