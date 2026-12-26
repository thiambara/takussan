'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Check } from 'lucide-react';

import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { usePublicationAvecCoordonnees } from '@/components/contact/PublicationAvecCoordonnees';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  etatDuMois,
  ligneOccupant,
  loyerDuBien,
  publicationProposee,
  type EtatDuMois,
} from '@/lib/biens/etat-locatif';
import { useGesteEnVol } from '@/lib/biens/gestes-en-vol';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import type { PropertyListItem } from '@/types/property';

import { LienDuBien } from './LienDuBien';
import { SignalementLoueEncoreEnLigne } from './LoueEncoreEnLigne';
import { PropertyRowActions } from './PropertyRowActions';

/**
 * TCK-2638 — la ligne du mode Gestion : qui occupe le bien, le loyer AVEC sa période, l'état du mois.
 * La carte compacte du téléphone et les cellules du tableau de bureau lisent les mêmes fonctions de
 * `@/lib/biens/etat-locatif`, si bien qu'une carte et une ligne ne peuvent pas dire deux choses.
 * Les gestes ne changent pas : le « ⋯ » est `PropertyRowActions` (« Modifier » en tête), la case
 * est celle de la sélection de `PropertyList`.
 */

const TON: Record<EtatDuMois['ton'], StatusTone> = {
  succes: 'success',
  danger: 'danger',
  avertissement: 'attention',
  neutre: 'neutral',
  info: 'info',
};

/** L'état du mois en une puce ; `court` pour la colonne du tableau (« Retard 6 j »). */
export function PuceEtatDuMois({
  property,
  aujourdhui,
  court = false,
  retardCourt = false,
  alerte = false,
  prixDeVente = false,
}: {
  readonly property: PropertyListItem;
  readonly aujourdhui: Date;
  readonly court?: boolean;
  /**
   * TCK-2638 (AC1) — la carte du téléphone : le RETARD seul prend sa forme courte (« Retard 9 j »).
   * « En retard de 9 j » après un loyer à sept chiffres ne tenait pas sur la ligne de 226 px : la
   * puce passait dessous et la carte gagnait 24 px. Les autres états gardent leur forme longue.
   */
  readonly retardCourt?: boolean;
  /** TCK-2639 — la fiche (« Ce mois ») marque le retard d'un triangle ; la liste, non (maquette a-0). */
  readonly alerte?: boolean;
  /** TCK-3851 — le tableau : un bien à vendre n'a pas d'état du mois ; la colonne dit alors que son montant est un prix. */
  readonly prixDeVente?: boolean;
}) {
  const tGestion = useTranslations('propertyDashboard.gestion');
  const fmt = useFormatteurs();
  const etat = etatDuMois(property, aujourdhui);
  if (!etat) {
    return prixDeVente && loyerDuBien(property)?.periode === null ? (
      <span className="text-detail text-muted-foreground">{tGestion('loyer.prixDeVente')}</span>
    ) : null;
  }
  const forme = court || (retardCourt && etat.cle === 'enRetard') ? 'etatCourt' : 'etat';
  const t = (cle: string, valeurs?: Record<string, string | number>) => tGestion(`${forme}.${cle}`, valeurs);
  let libelle: string;
  switch (etat.cle) {
    case 'enRetard':
    case 'vacantDepuis':
      libelle = t(etat.cle, { jours: etat.jours });
      break;
    case 'loueAPartirDu':
      libelle = t(etat.cle, { date: fmt.jourMois(etat.date, aujourdhui) });
      break;
    case 'aEcheance':
    case 'preavis':
      libelle = etat.date
        ? t(etat.cle, { date: fmt.jourMois(etat.date, aujourdhui) })
        : t(`${etat.cle}SansDate`);
      break;
    default:
      libelle = t(etat.cle);
  }
  return (
    <StatusBadge
      tone={TON[etat.ton]}
      icon={
        etat.cle === 'paye' ? (
          <Check className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
        ) : alerte && etat.cle === 'enRetard' ? (
          <AlertTriangle className="size-3.5" strokeWidth={2} aria-hidden="true" />
        ) : undefined
      }
      label={
        retardCourt && !court && etat.cle === 'enRetard' ? (
          // À l'écran la forme courte ; aux lecteurs d'écran la phrase entière (« En retard de 9 jours »).
          <>
            <span aria-hidden="true">{libelle}</span>
            <span className="sr-only">{tGestion('etatLu.enRetard', { jours: etat.jours ?? 0 })}</span>
          </>
        ) : (
          libelle
        )
      }
      className="whitespace-nowrap"
      data-testid="etat-du-mois"
    />
  );
}

/**
 * Le loyer et sa période (AC7). `periode="si-autre"` : la colonne « Loyer / mois » du tableau porte
 * déjà le mois, la cellule ne dit que les autres périodes ; un prix de vente se dit tel. `dessous` (TCK-3851) :
 * l'autre période passe sous le montant, sans élargir la colonne ; le prix de vente se dit dans « Ce mois ».
 */
export function MontantDuBien({
  property,
  periode = 'toujours',
  className,
  classePeriode,
}: {
  readonly property: PropertyListItem;
  readonly periode?: 'toujours' | 'si-autre' | 'dessous';
  readonly className?: string;
  /** TCK-2638 (lot B) — la carte Annonces écrit le prix en grand et sa période en petit (maquette a-1). */
  readonly classePeriode?: string;
}) {
  const t = useTranslations('propertyDashboard.gestion.loyer');
  const tPeriodes = useTranslations('property.rentPeriodsShort');
  const fmt = useFormatteurs();
  const loyer = loyerDuBien(property);
  if (!loyer) return <span className={cn('text-muted-foreground', className)}>—</span>;
  const montant = fmt.montantCourt(loyer.montant, loyer.devise);
  const montrerPeriode = loyer.periode !== null && (periode === 'toujours' || loyer.periode !== 'monthly');
  return (
    <span className={cn('whitespace-nowrap font-semibold tabular-nums', className)}>
      {montant}
      {montrerPeriode ? (
        <span className={cn('font-normal text-muted-foreground', periode === 'dessous' && '-mt-0.5 block text-detail leading-tight', classePeriode)}>
          {' '}
          / {tPeriodes(loyer.periode as string)}
        </span>
      ) : null}
      {/* Sous « Loyer / mois », un prix de vente se dit tel ; la carte le dit déjà (« À vendre »). */}
      {loyer.periode === null && periode === 'si-autre' ? (
        <span className="block text-xs font-normal text-muted-foreground">{t('prixDeVente')}</span>
      ) : null}
    </span>
  );
}

/** « Bail jusqu'au … », « Sans locataire », « À vendre » — la deuxième ligne de la carte. */
function texteOccupant(
  property: PropertyListItem,
  aujourdhui: Date,
  t: (cle: string, valeurs?: Record<string, string>) => string,
  jourMois: (valeur: string, maintenant: Date) => string,
): string | null {
  const ligne = ligneOccupant(property, aujourdhui);
  if (!ligne) return null;
  switch (ligne.cle) {
    case 'locataire':
      return ligne.fin
        ? t('locataire', { nom: ligne.nom, date: jourMois(ligne.fin, aujourdhui) })
        : t('locataireSansFin', { nom: ligne.nom });
    case 'sansLocataire':
      return property.owner?.name ? t('sansLocataireDe', { bailleur: property.owner.name }) : t('sansLocataire');
    default:
      return t(ligne.cle);
  }
}

/** La colonne « Locataire » du tableau : le nom, « Sans locataire » ou « À vendre ». */
export function CelluleOccupant({ property, aujourdhui }: { readonly property: PropertyListItem; readonly aujourdhui: Date }) {
  const t = useTranslations('propertyDashboard.gestion.ligne');
  const ligne = ligneOccupant(property, aujourdhui);
  if (!ligne) return <span className="text-muted-foreground">—</span>;
  return ligne.cle === 'locataire' ? ligne.nom : <span className="text-muted-foreground">{t(ligne.cle)}</span>;
}

/** La colonne « Fin de bail » (TCK-3851) : la date, ou rien. */
export function CelluleFinDeBail({ property, aujourdhui }: { readonly property: PropertyListItem; readonly aujourdhui: Date }) {
  const fmt = useFormatteurs();
  const ligne = ligneOccupant(property, aujourdhui);
  return ligne?.cle === 'locataire' && ligne.fin ? fmt.jourMois(ligne.fin, aujourdhui) : null;
}

/** L'agent responsable en pastille d'initiales ; son nom dans l'infobulle de la rangée (`LienDuBien`) et pour l'assistance. */
export function CelluleAgent({ property }: { readonly property: PropertyListItem }) {
  const t = useTranslations('propertyDashboard.gestion');
  const source = property.primary_contact_source;
  const agent =
    source === 'designated' || source === 'invitation_order' ? (property.primary_contact ?? null) : null;
  if (!agent) {
    return (
      <span className="grid w-avatar-28 justify-items-center text-muted-foreground" data-coupe="" data-entier={t('agentAucun')}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t('agentAucun')}</span>
      </span>
    );
  }
  return (
    <Avatar size="28" data-coupe={t('colonnes.agent')} data-entier={agent.name}>
      {agent.avatar_url ? <AvatarImage src={agent.avatar_url} alt="" /> : null}
      <AvatarFallback className="text-xs">
        <span aria-hidden="true">{initialesDuNom(agent.name)}</span>
        <span className="sr-only">{agent.name}</span>
      </AvatarFallback>
    </Avatar>
  );
}

function initialesDuNom(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => Array.from(mot)[0] ?? '')
    .join('')
    .toUpperCase();
}

/** « Publier l'annonce » : le même `POST …/publish` que le menu, coordonnées demandées s'il en manque. */
export function PublierLAnnonce({ property, className }: { readonly property: PropertyListItem; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.gestion');
  const tActions = useTranslations('propertyDashboard.actions');
  const router = useRouter();
  const [retour, setRetour] = useState<{ readonly ok: boolean; readonly texte: string } | null>(null);
  const publication = usePublicationAvecCoordonnees(property.id, {
    onPublie: (statut) => {
      setRetour({ ok: true, texte: statut === 'pending_review' ? tActions('sentForReview') : tActions('published') });
      router.refresh();
    },
    onEchec: (message) => setRetour({ ok: false, texte: message || tActions('error') }),
  });
  // Contre-vérification de TCK-2638 (verif-commercial) — un statut, une duplication ou une suppression
  // en vol depuis le « ⋯ » du même bien (registre `gestes-en-vol`) ferme aussi « Publier l'annonce » :
  // sinon deux actions serveur partent sur le même bien. Le sens inverse l'est déjà : la publication
  // se marque dans le registre (`usePublicationAvecCoordonnees` → `pendantLeGeste`).
  const gesteEnVol = useGesteEnVol(property.id);
  // P257.03 (ADR-0139) — le geste est celui que l'API accorde sur ce bien.
  if (property.abilities?.publish !== true || !publicationProposee(property)) return null;
  return (
    <span className={cn('relative z-10 mt-1.5 flex flex-wrap items-center gap-x-2', className)}>
      <button
        type="button"
        onClick={() => {
          setRetour(null);
          publication.publier();
        }}
        disabled={publication.enCours || gesteEnVol}
        aria-label={t('publierPour', { title: property.title })}
        className="relative rounded-sm text-sm font-medium text-primary outline-none before:absolute before:inset-x-0 before:top-1/2 before:h-controle before:-translate-y-1/2 hover:underline focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50"
      >
        {t('publier')}
      </button>
      {retour ? (
        <span role={retour.ok ? 'status' : 'alert'} className={cn('text-xs', retour.ok ? 'text-success' : 'text-destructive')}>
          {retour.texte}
        </span>
      ) : null}
      {publication.dialogue}
    </span>
  );
}

const VIGNETTE = {
  carte: { classes: 'size-15 rounded-xl', sizes: '60px' },
  ligne: { classes: 'size-10 rounded-lg', sizes: '40px' },
  rangee: { classes: 'size-8 rounded-md', sizes: '32px' },
} as const;

/** La vignette : 60 px sur la carte, 40 dans la fiche du bailleur, 29 dans la rangée du tableau (TCK-3851). */
export function VignetteDuBien({ property, taille }: { readonly property: PropertyListItem; readonly taille: keyof typeof VIGNETTE }) {
  const classes = cn(
    'relative block shrink-0 overflow-hidden bg-muted',
    VIGNETTE[taille].classes,
  );
  if (!property.main_photo_url) return <span aria-hidden="true" className={classes} />;
  return (
    <span className={classes}>
      <Image src={property.main_photo_url} alt="" fill sizes={VIGNETTE[taille].sizes} className="object-cover" />
    </span>
  );
}

/** Le quartier, sinon la ville : la maquette dit « Mermoz », pas « Dakar ». */
export function lieuDuBien(property: PropertyListItem): string | null {
  return property.location?.quarter || property.location?.city || null;
}

/**
 * La carte compacte du téléphone (sous `lg`) : vignette de 60 px, trois lignes — titre · quartier,
 * l'occupant, le loyer avec sa période et l'état du mois. La carte ENTIÈRE ouvre le bien (lien
 * étiré) ; à droite, le « ⋯ » et la case de sélection, chacun avec sa cible de 44 px, hors de la
 * photo.
 */
export function CarteGestion({
  property,
  aujourdhui,
  selectionne,
  onBasculer,
  libelleCase,
}: {
  readonly property: PropertyListItem;
  readonly aujourdhui: Date;
  readonly selectionne: boolean;
  readonly onBasculer: () => void;
  readonly libelleCase: string;
}) {
  const t = useTranslations('propertyDashboard.gestion.ligne');
  const fmt = useFormatteurs();
  const lieu = lieuDuBien(property);
  const occupant = texteOccupant(property, aujourdhui, t, fmt.jourMois);
  return (
    <li
      data-testid="carte-gestion"
      data-bien=""
      className={cn('relative flex gap-2.5 py-2 pr-1 pl-4', selectionne && 'bg-primary/5')}
    >
      <span className="mt-1.5">
        <VignetteDuBien property={property} taille="carte" />
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <LienDuBien id={property.id} className="block text-corps leading-snug font-semibold text-foreground">
          <span data-coupe="" className="flex">
            <span data-morceau="" className="min-w-0 truncate">{property.title}</span>{' '}
            {lieu ? <span data-morceau="" className="max-w-[48%] flex-none truncate pl-1">· {lieu}</span> : null}
          </span>
        </LienDuBien>
        {occupant ? <p data-coupe="" className="truncate text-ui text-muted-foreground">{occupant}</p> : null}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <MontantDuBien property={property} className="text-sm" />
          <PuceEtatDuMois property={property} aujourdhui={aujourdhui} retardCourt />
        </div>
        <PublierLAnnonce property={property} />
        <SignalementLoueEncoreEnLigne property={property} forme="ligne" />
      </div>
      <div className="relative z-10 -my-2 flex shrink-0 flex-col items-center justify-between">
        <span className="grid size-11 place-items-center">
          <PropertyRowActions property={property} layout="menu" />
        </span>
        <label className="grid size-11 cursor-pointer place-items-center">
          <input
            type="checkbox"
            aria-label={libelleCase}
            checked={selectionne}
            onChange={onBasculer}
            className="size-5 cursor-pointer rounded-md accent-primary"
          />
        </label>
      </div>
    </li>
  );
}
