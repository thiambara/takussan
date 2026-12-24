'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { cleDEvenement, commenceParUneVoyelle, type ActiviteNommee } from '@/lib/audit-events';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

/**
 * TCK-3077 — **la phrase d'une action**, écrite une fois pour le journal d'audit et pour les « Dernières actions de
 * l'équipe » de l'accueil : la même activité y rend le même texte.
 *
 *  · « **Pape Ndiaye** a débloqué le compte d’Awa Ndiaye » — un gabarit traduit PAR ÉVÉNEMENT
 *    (`superAdmin.journal.actions.<événement>`) ;
 *  · « **Mariama Diallo** a modifié « Pénalité de retard d’un bail neuf » : 5 % → 3 % » — un réglage, un seul changement ;
 *  · « **Ibrahima Fall**, en consultant le compte de Fatou Sow, a ouvert le bail de Studio Point E » — `impersonator` ;
 *  · « Le système … » quand l'auteur manque ; un objet supprimé se dit par son type (« un bien supprimé ») ;
 *  · un événement sans gabarit : « **<auteur>** — <libellé traduit> · <objet> ». Jamais la `description` brute, jamais
 *    « User # », jamais une classe PHP.
 *
 * Le front possède le texte (principe 5) : l'API ne rend que des noms et des clés.
 */

/** Les événements dont la phrase porte l'avant → après quand un seul champ a changé. */
const AVEC_CHANGEMENT = new Set(['super_admin_setting_updated', 'super_admin_feature_flag_updated']);

/** Les événements dont le champ changé est la clé d'un réglage, de la plateforme ou d'une agence (TCK-3379). */
const REGLAGES = new Set(['super_admin_setting_updated', 'agency_setting_updated']);

/** Le libellé traduit d'un événement : le journal d'agence, puis celui de la console, puis les alertes, puis la clé. */
export function useLibelleDEvenement() {
  const tAgence = useTranslations('admin.audit.events');
  const tJournal = useTranslations('superAdmin.journal.evenements');
  const tAlertes = useTranslations('superAdmin.alerts.events');
  return (event: string | null): string => {
    if (!event) return VALEUR_ABSENTE;
    const cle = cleDEvenement(event);
    if (tAgence.has(cle)) return tAgence(cle);
    if (tJournal.has(cle)) return tJournal(cle);
    if (tAlertes.has(cle)) return tAlertes(cle);
    return event;
  };
}

/** « de Moussa Diop », « d’Awa Ndiaye ». */
function useDe() {
  const t = useTranslations('superAdmin.journal.phrase');
  return (nom: string) => (commenceParUneVoyelle(nom) ? t('deElide', { nom }) : t('de', { nom }));
}

/** Le libellé d'un réglage de la plateforme (`lease.late_fee_percent`), sa clé à défaut. */
export function useLibelleDeReglage() {
  const t = useTranslations('superAdmin.platformSettings');
  return (cle: string) => (t.has(`keys.${cle}.label`) ? t(`keys.${cle}.label`) : cle);
}

/** Le nom qu'un objet porte dans la console (« Bail · Studio Point E », « Reversements · octobre 2026 »). */
export function useNomDObjet() {
  const t = useTranslations('superAdmin.journal');
  const reglage = useLibelleDeReglage();
  const f = useFormatteurs();
  return (sujet: ActiviteNommee['subject']): string | null => {
    // `other` : un objet que le résolveur ne nomme pas (une classe hors de sa table) — rien à dire, pas « supprimé ».
    if (!sujet || sujet.type === 'other') return null;
    const { type, label } = sujet;
    if (label === null) return t.has(`supprimes.${type}`) ? t(`supprimes.${type}`) : t('supprimes.other');
    switch (type) {
      case 'lease':
        return t('noms.lease', { label });
      case 'payout_period':
        return t('noms.payout_period', { mois: mois(f, label) });
      case 'platform_setting':
        return reglage(label);
      case 'maintenance_window':
        return t('noms.maintenance_window', { date: f.dateTime(label) });
      case 'privacy_request':
        return t('noms.privacy_request');
      case 'data_export':
        return t('noms.data_export');
      default:
        return label;
    }
  };
}

/** « 2026-10 » → « octobre 2026 » : l'API rend le mois comme une donnée (TCK-3038), le front l'écrit. */
function mois(f: ReturnType<typeof useFormatteurs>, valeur: string): string {
  return /^\d{4}-\d{2}$/.test(valeur) ? f.date(`${valeur}-15T12:00:00Z`, { dateStyle: undefined, month: 'long', year: 'numeric' }) : valeur;
}

/** Une valeur d'avant → après, lisible : un pourcentage pour un champ `…_percent`, Oui / Non, « — » pour le vide. */
export function useValeurDuJournal() {
  const t = useTranslations('superAdmin.journal.valeurs');
  const f = useFormatteurs();
  return (champ: string, valeur: unknown): string => {
    if (valeur === null || valeur === undefined || valeur === '') return VALEUR_ABSENTE;
    if (typeof valeur === 'boolean') return valeur ? t('oui') : t('non');
    const nombre = typeof valeur === 'number' ? valeur : typeof valeur === 'string' && /^-?\d+(\.\d+)?$/.test(valeur) ? Number(valeur) : null;
    if (nombre !== null) {
      return /(percent|pct)$/.test(champ) ? f.pourcentage(nombre / 100, { maximumFractionDigits: 2 }) : f.nombre(nombre);
    }
    if (typeof valeur === 'string') return valeur;
    if (Array.isArray(valeur)) return valeur.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ');
    return JSON.stringify(valeur);
  };
}

/** Le libellé d'un champ d'avant → après : un réglage par son nom, un champ connu traduit, sinon sa clé. */
export function useLibelleDeChamp() {
  const t = useTranslations('superAdmin.journal.champs');
  const reglage = useLibelleDeReglage();
  return (activite: ActiviteNommee, champ: string) => {
    if (activite.subject?.type === 'platform_setting' || (activite.event !== null && REGLAGES.has(activite.event))) return reglage(champ);
    return t.has(champ) ? t(champ) : champ;
  };
}

/** La phrase d'une activité, en nœuds (les noms en gras). */
export function usePhraseDAction() {
  const t = useTranslations('superAdmin.journal');
  const libelle = useLibelleDEvenement();
  const nomDObjet = useNomDObjet();
  const de = useDe();
  const valeur = useValeurDuJournal();
  const reglage = useLibelleDeReglage();
  const f = useFormatteurs();
  const gras = (morceaux: ReactNode) => <strong className="font-semibold text-foreground">{morceaux}</strong>;

  return (a: ActiviteNommee): ReactNode => {
    const changements = a.changes ?? [];
    const evenement = a.event ? cleDEvenement(a.event) : '';
    let objet = nomDObjet(a.subject);
    // Un réglage sans objet journalisé se nomme par le champ qui a changé.
    if (objet === null && a.event === 'super_admin_setting_updated' && changements.length === 1) objet = reglage(changements[0].field);
    const brut = a.subject?.label ?? null;

    const auteur = a.causer ? (a.causer.name ?? t('phrase.inconnu')) : t('phrase.systeme');
    const operateur = a.impersonator ? (a.impersonator.name ?? t('phrase.inconnu')) : null;

    if (evenement === '' || !t.has(`actions.${evenement}`)) {
      const suffixe = objet ? 'Objet' : '';
      const valeurs = { b: gras, auteur, operateur: operateur ?? '', deAuteur: de(auteur), libelle: libelle(a.event), objet: objet ?? '' };
      return operateur !== null
        ? t.rich(`phrase.consultationSansGabarit${suffixe}`, valeurs)
        : t.rich(`phrase.sansGabarit${suffixe}`, valeurs);
    }

    const ficheType = a.subject && t.has(`fiches.${a.subject.type}`) ? a.subject.type : 'autre';
    const deObjet = objet !== null ? de(objet) : '';
    const valeurs = {
      objet: objet ?? '',
      deObjet,
      deMois: brut && a.subject?.type === 'payout_period' ? de(mois(f, brut)) : deObjet,
      fiche: t(`fiches.${ficheType}`, {
        // Le bail se dit « le bail de Studio Point E », pas « le bail de Bail · Studio Point E ».
        deObjet: a.subject?.type === 'lease' && a.subject.label !== null ? de(a.subject.label) : deObjet,
        objet: objet ?? '',
      }),
    };
    let action = t(`actions.${evenement}`, valeurs);
    if (a.event && AVEC_CHANGEMENT.has(a.event) && changements.length === 1) {
      const [c] = changements;
      action = t('phrase.changement', { action, avant: valeur(c.field, c.before), apres: valeur(c.field, c.after) });
    }

    return operateur !== null
      ? t.rich('phrase.consultation', { b: gras, operateur, deAuteur: de(auteur), action })
      : t.rich('phrase.simple', { b: gras, auteur, action });
  };
}

interface PhraseDActionProps {
  readonly activite: ActiviteNommee;
  readonly className?: string;
}

/** La phrase d'une activité du journal (cf. le docblock du module). */
export function PhraseDAction({ activite, className }: PhraseDActionProps) {
  const phrase = usePhraseDAction();
  return (
    <span className={cn(className)} data-testid="phrase-d-action">
      {phrase(activite)}
    </span>
  );
}
