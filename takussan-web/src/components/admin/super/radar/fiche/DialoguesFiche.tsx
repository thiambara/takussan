'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchRadarListings, radarKeys } from '@/lib/queries/radar';
import { fetchGlobalSearch } from '@/lib/queries/super-admin-coque';
import { cn } from '@/lib/utils';
import {
  RADAR_DISCARD_REASONS,
  type RadarDiscardReason,
  type RadarDuplicateTarget,
  type RadarMatch,
} from '@/types/radar';
import { MOTIFS_ECART_RADAR } from '../codes-radar';
import { estDoublonDejaFerme } from './RadarMatchesPanel';
import { useMessageEchecFiche } from './useMessageEchecFiche';

const MANUEL = '__manuel__';
const cleDe = (match: RadarMatch) => `${match.kind}:${match.id}`;

function Radio({ name, value, checked, onChange, children, disabled = false }: {
  readonly name: string;
  readonly value: string;
  readonly checked: boolean;
  readonly onChange: (value: string) => void;
  readonly children: ReactNode;
  readonly disabled?: boolean;
}) {
  return (
    <label className={cn('flex items-start gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="mt-0.5 accent-primary"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export function ErreurDialogue({ erreur }: { readonly erreur: unknown }) {
  const message = useMessageEchecFiche();
  if (!erreur) return null;
  return <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{message(erreur)}</p>;
}

interface DialogueDoublonProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** L'annonce qu'on ferme : son titre pour la question, son numéro pour ne pas se proposer elle-même. */
  readonly listingId: number;
  readonly titre: string;
  readonly matches: readonly RadarMatch[];
  /** « Doublon de celui-ci » : ce rapprochement est déjà choisi. */
  readonly prefill: RadarMatch | null;
  readonly pending: boolean;
  readonly erreur: unknown;
  readonly onConfirm: (cible: RadarDuplicateTarget) => void;
}

/** Au moins deux caractères avant de chercher ; 300 ms de calme entre deux frappes. */
const RECHERCHE_MIN = 2;
/** La recherche globale refuse moins de 3 caractères (422, `AdminGlobalSearchService::FREE_TEXT_MIN`). */
const RECHERCHE_BIENS_MIN = 3;
const RECHERCHE_DELAI_MS = 300;

interface Trouve {
  readonly cle: string;
  readonly cible: RadarDuplicateTarget;
  readonly libelle: string;
}

/**
 * TCK-3066 (audit 12, chantier D) — « Une autre annonce ou un autre bien » : une recherche par titre ou numéro, plus
 * d'identifiant à saisir. Les annonces du Radar par `filter[search]` (titre, quartier, numéro de l'annonce), les biens
 * du catalogue par la recherche globale de la console (`platform.search.global`, référence `PR-…` ou titre) — sous son
 * geste seulement.
 */
function useRechercheDeDoublon(q: string, listingId: number) {
  const t = useTranslations('superAdmin.pages.radar.listing.fiche.duplicateSearch');
  const cherche = q.trim();
  const actif = cherche.length >= RECHERCHE_MIN;
  const chercheLesBiens = usePeutAgir('platform.search.global');
  const annonces = useQuery({
    queryKey: [...radarKeys.all, 'duplicate-search', cherche] as const,
    queryFn: () => fetchRadarListings({ search: cherche, perPage: 6, sort: '-created_at' }),
    enabled: actif,
    staleTime: 30_000,
  });
  const biens = useQuery({
    queryKey: ['super-admin', 'search', cherche] as const,
    queryFn: ({ signal }) => fetchGlobalSearch(cherche, signal),
    enabled: cherche.length >= RECHERCHE_BIENS_MIN && chercheLesBiens,
    staleTime: 30_000,
  });
  const trouves: Trouve[] = [
    ...(annonces.data?.data ?? [])
      .filter((l) => l.id !== listingId && l.stage !== 'duplicate')
      .slice(0, 5)
      .map((l) => ({
        cle: `listing:${l.id}`,
        cible: { of_listing_id: l.id } as RadarDuplicateTarget,
        libelle: t('listing', { id: l.id, title: l.extracted?.title?.value || '—' }),
      })),
    ...(biens.data?.data ?? [])
      .filter((hit) => hit.type === 'property')
      .slice(0, 5)
      .map((hit) => ({
        cle: `property:${hit.id}`,
        cible: { of_property_id: hit.id } as RadarDuplicateTarget,
        libelle: t('property', { title: hit.label, reference: hit.sublabel ?? `#${hit.id}` }),
      })),
  ];
  return { actif, trouves, enCours: annonces.isFetching || biens.isFetching };
}

/**
 * TCK-2387, TCK-3066 — « doublon de » : la cible se choisit parmi les rapprochements, ou se cherche (titre ou numéro
 * d'une autre annonce du Radar, référence ou titre d'un bien du catalogue). Exactement UNE cible part, jamais les deux.
 * Le composant se monte à l'ouverture : son état repart du rapprochement prérempli.
 */
export function DialogueDoublon({ open, onOpenChange, listingId, titre, matches, prefill, pending, erreur, onConfirm }: DialogueDoublonProps) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const tRecherche = useTranslations('superAdmin.pages.radar.listing.fiche.duplicateSearch');
  const fmt = useFormatteurs();
  const nom = useId();
  const [choix, setChoix] = useState<string>(prefill ? cleDe(prefill) : matches.length === 0 ? MANUEL : '');
  const [saisie, setSaisie] = useState('');
  const [q, setQ] = useState('');
  const [trouve, setTrouve] = useState<Trouve | null>(null);
  const recherche = useRechercheDeDoublon(q, listingId);

  useEffect(() => {
    const minuterie = setTimeout(() => setQ(saisie), RECHERCHE_DELAI_MS);
    return () => clearTimeout(minuterie);
  }, [saisie]);

  const choisi = matches.find((m) => cleDe(m) === choix);
  const valide = choix === MANUEL ? trouve !== null : choisi !== undefined;

  const confirmer = () => {
    if (choix === MANUEL) {
      if (trouve) onConfirm(trouve.cible);
    } else if (choisi) {
      onConfirm(choisi.kind === 'listing' ? { of_listing_id: choisi.id } : { of_property_id: choisi.id });
    }
  };

  const libelle = (m: RadarMatch) => {
    const titreCible = m.target.title || t('matches.untitled');
    const prix = m.target.price == null ? '' : ` · ${fmt.montant(m.target.price, 'XOF')}`;
    return `${titreCible}${prix} (${t(`matches.kinds.${m.kind}`)} n° ${m.id})`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('dialogs.duplicate.title')}</DialogTitle>
          <DialogDescription>{tRecherche('question', { title: titre })}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (valide && !pending) confirmer();
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-1 text-[0.75rem] font-medium text-muted-foreground">{t('dialogs.duplicate.matches')}</legend>
            {matches.map((m) => (
              <Radio
                key={cleDe(m)}
                name={nom}
                value={cleDe(m)}
                checked={choix === cleDe(m)}
                onChange={setChoix}
                disabled={estDoublonDejaFerme(m)}
              >
                {libelle(m)}
                {estDoublonDejaFerme(m) ? ` — ${t('dialogs.duplicate.alreadyDuplicate')}` : ''}
              </Radio>
            ))}
            <Radio name={nom} value={MANUEL} checked={choix === MANUEL} onChange={setChoix}>
              {t('dialogs.duplicate.manual')}
            </Radio>
          </fieldset>

          {choix === MANUEL ? (
            <div className="space-y-2 rounded-md bg-muted/40 p-3">
              <Label htmlFor={`${nom}-q`} className="sr-only">{tRecherche('label')}</Label>
              <Input
                profil="recherche"
                id={`${nom}-q`}
                placeholder={tRecherche('label')}
                value={saisie}
                onChange={(event) => {
                  setSaisie(event.target.value);
                  setTrouve(null);
                }}
              />
              {!recherche.actif ? (
                saisie.trim() !== '' ? <p className="text-[0.75rem] text-muted-foreground">{tRecherche('short')}</p> : null
              ) : recherche.trouves.length > 0 ? (
                <fieldset className="space-y-1.5" aria-busy={recherche.enCours}>
                  <legend className="sr-only">{tRecherche('results')}</legend>
                  {recherche.trouves.map((r) => (
                    <Radio key={r.cle} name={`${nom}-trouve`} value={r.cle} checked={trouve?.cle === r.cle} onChange={() => setTrouve(r)}>
                      {r.libelle}
                    </Radio>
                  ))}
                </fieldset>
              ) : (
                <p className="text-[0.75rem] text-muted-foreground" role="status">
                  {recherche.enCours ? tRecherche('searching') : tRecherche('none')}
                </p>
              )}
            </div>
          ) : null}

          <p className="text-[0.75rem] text-muted-foreground">{tRecherche('next')}</p>
          <ErreurDialogue erreur={erreur} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('dialogs.cancel')}</Button>
            <Button type="submit" disabled={!valide || pending}>
              {pending ? t('gestures.working') : t('dialogs.duplicate.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DialogueEcartProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly pending: boolean;
  readonly erreur: unknown;
  readonly onConfirm: (motif: RadarDiscardReason) => void;
}

/** TCK-2387 — écarter : un motif de la liste fermée (`RadarDiscardReason`), jamais de texte libre. */
export function DialogueEcart({ open, onOpenChange, pending, erreur, onConfirm }: DialogueEcartProps) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const tMotifs = useTranslations('superAdmin.pages.radar.reasons');
  const nom = useId();
  const [motif, setMotif] = useState<RadarDiscardReason | ''>('');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('dialogs.discard.title')}</DialogTitle>
          <DialogDescription>{t('dialogs.discard.description')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (motif !== '' && !pending) onConfirm(motif);
          }}
        >
          <fieldset className="space-y-2">
            <legend className="sr-only">{t('dialogs.discard.title')}</legend>
            {RADAR_DISCARD_REASONS.map((valeur) => (
              <Radio key={valeur} name={nom} value={valeur} checked={motif === valeur} onChange={(v) => setMotif(v as RadarDiscardReason)}>
                {tMotifs(MOTIFS_ECART_RADAR[valeur])}
              </Radio>
            ))}
          </fieldset>
          <ErreurDialogue erreur={erreur} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('dialogs.cancel')}</Button>
            <Button type="submit" variant="destructive" disabled={motif === '' || pending}>
              {pending ? t('gestures.working') : t('dialogs.discard.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
