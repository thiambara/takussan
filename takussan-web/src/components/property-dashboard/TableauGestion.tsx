'use client';

import { useTranslations } from 'next-intl';
import type { Ref } from 'react';

import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { PropertyListItem } from '@/types/property';

import { CelluleAgent, CelluleFinDeBail, CelluleOccupant, MontantDuBien, PuceEtatDuMois, VignetteDuBien, lieuDuBien } from './GestionDuBien';
import { LienDuBien } from './LienDuBien';
import { SignalementLoueEncoreEnLigne } from './LoueEncoreEnLigne';
import { PropertyRowActions } from './PropertyRowActions';

/**
 * TCK-3851 (maquette « Assemblée ») — le tableau de la Gestion : un bien par ligne de 37 px à la souris, 48 px au
 * pointeur grossier. Il n'emploie pas `console/DataTable` : un bien y est un `<tbody>` entier, que couvre son lien
 * et qui porte au besoin une seconde ligne (« Loué, mais encore en ligne »), et l'en-tête colle sous la barre de la
 * carte, pas dans un cadre qui défile.
 *
 * Sous `xl`, le tableau défile dans la carte (`min-w`) ; dès `xl`, il y tient, et son en-tête colle sous la barre.
 */
const TETE =
  'h-8 border-b border-border bg-[color-mix(in_srgb,var(--muted)_40%,var(--card))] px-1.5 text-detail text-muted-foreground';
const CELLULE = 'h-[calc(var(--spacing)*10.25)] px-1.5 text-ui pointer-coarse:h-controle-action';

export function TableauGestion({
  biens,
  aujourdhui,
  estSelectionne,
  onBasculer,
  toutSelectionne,
  partiel,
  onToutBasculer,
  refTout,
}: {
  readonly biens: readonly PropertyListItem[];
  readonly aujourdhui: Date;
  readonly estSelectionne: (id: number) => boolean;
  readonly onBasculer: (id: number) => void;
  readonly toutSelectionne: boolean;
  readonly partiel: boolean;
  readonly onToutBasculer: () => void;
  readonly refTout: Ref<HTMLInputElement>;
}) {
  const t = useTranslations('propertyDashboard.gestion');
  const tListe = useTranslations('propertyDashboard.list');
  return (
    <div className="hidden lg:block xl:*:data-[slot=table-container]:overflow-visible">
      <Table className="min-w-[calc(var(--spacing)*263)] border-separate border-spacing-0">
        <TableCaption className="sr-only">{t('caption')}</TableCaption>
        <TableHeader className="xl:sticky xl:top-(--barre-de-la-liste) xl:z-15">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className={cn(TETE, 'pr-0 pl-2')}>
              <CaseDeSelection
                ref={refTout}
                libelle={tListe('selectAll')}
                coche={toutSelectionne}
                partiel={partiel}
                onBasculer={onToutBasculer}
              />
            </TableHead>
            <TableHead scope="col" className={cn(TETE, 'pl-1')}>{t('colonnes.bien')}</TableHead>
            <TableHead scope="col" className={TETE}>{t('colonnes.reference')}</TableHead>
            <TableHead scope="col" className={TETE}>{t('colonnes.bailleur')}</TableHead>
            <TableHead scope="col" className={TETE}>{t('colonnes.locataire')}</TableHead>
            <TableHead scope="col" className={TETE}>{t('colonnes.finDeBail')}</TableHead>
            <TableHead scope="col" className={cn(TETE, 'text-right')}>{t('colonnes.loyer')}</TableHead>
            <TableHead scope="col" className={cn(TETE, 'pl-2.5')}>{t('colonnes.ceMois')}</TableHead>
            <TableHead scope="col" className={TETE}>{t('colonnes.agent')}</TableHead>
            <TableHead scope="col" className={TETE}>
              <span className="sr-only">{t('colonnes.actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {biens.map((bien) => (
          <LigneDuBien
            key={bien.id}
            bien={bien}
            aujourdhui={aujourdhui}
            selectionne={estSelectionne(bien.id)}
            onBasculer={() => onBasculer(bien.id)}
          />
        ))}
      </Table>
    </div>
  );
}

function LigneDuBien({
  bien,
  aujourdhui,
  selectionne,
  onBasculer,
}: {
  readonly bien: PropertyListItem;
  readonly aujourdhui: Date;
  readonly selectionne: boolean;
  readonly onBasculer: () => void;
}) {
  const t = useTranslations('propertyDashboard.gestion');
  const tListe = useTranslations('propertyDashboard.list');
  const lieu = lieuDuBien(bien);
  const signale = bien.occupancy?.to_mark_rented === true;
  const fond = selectionne ? 'bg-primary/5 hover:bg-primary/5' : 'hover:bg-transparent group-hover/bien:bg-muted/30';
  const cellule = (classes?: string) => cn(CELLULE, !signale && 'border-b border-border group-last/bien:border-b-0', classes);
  return (
    <TableBody data-bien="" className="group/bien relative">
      <TableRow className={cn('border-0', fond)}>
        <TableCell className={cellule('pr-0 pl-2')}>
          <CaseDeSelection libelle={tListe('selectOne', { title: bien.title })} coche={selectionne} onBasculer={onBasculer} />
        </TableCell>
        <TableCell className={cellule('w-full max-w-0 pl-1')}>
          <span className="flex items-center gap-2">
            <VignetteDuBien property={bien} taille="rangee" />
            <LienDuBien id={bien.id} className="min-w-0 flex-1">
              <span data-coupe="" className="flex items-baseline">
                <span data-morceau="" className={cn('truncate font-medium text-foreground', lieu && 'max-w-[82%] flex-none')}>
                  {bien.title}
                </span>{' '}
                {lieu ? (
                  <span data-morceau="" className="min-w-0 truncate pl-1 text-detail text-muted-foreground">· {lieu}</span>
                ) : null}
              </span>
            </LienDuBien>
          </span>
        </TableCell>
        <TableCell className={cellule('text-detail text-muted-foreground')}>{bien.reference_number}</TableCell>
        <TableCell data-coupe={t('colonnes.bailleur')} className={cellule('max-w-[calc(var(--spacing)*33.33)] truncate')}>
          {bien.owner?.name ?? '—'}
        </TableCell>
        <TableCell data-coupe={t('colonnes.locataire')} className={cellule('max-w-[calc(var(--spacing)*31.67)] truncate')}>
          <CelluleOccupant property={bien} aujourdhui={aujourdhui} />
        </TableCell>
        <TableCell className={cellule('text-muted-foreground')}>
          <CelluleFinDeBail property={bien} aujourdhui={aujourdhui} />
        </TableCell>
        <TableCell className={cellule('text-right')}>
          <MontantDuBien property={bien} periode="dessous" className="font-medium" />
        </TableCell>
        <TableCell className={cellule('pl-2.5')}>
          <PuceEtatDuMois property={bien} aujourdhui={aujourdhui} court prixDeVente />
        </TableCell>
        <TableCell className={cellule('*:pointer-events-none')}>
          <CelluleAgent property={bien} />
        </TableCell>
        <TableCell className={cellule('pr-2 pl-0')}>
          <div className="relative z-10">
            <PropertyRowActions property={bien} layout="menu" />
          </div>
        </TableCell>
      </TableRow>
      {signale ? (
        <TableRow className={cn('border-0', fond)}>
          <TableCell className="border-b border-border group-last/bien:border-b-0" />
          <TableCell colSpan={9} className="border-b border-border group-last/bien:border-b-0 pr-2 pb-1.5 pl-[calc(var(--spacing)*11)]">
            <SignalementLoueEncoreEnLigne property={bien} forme="rangee" />
          </TableCell>
        </TableRow>
      ) : null}
    </TableBody>
  );
}

/** La case d'une rangée ou de l'en-tête, au-dessus du lien étiré : 29 px à la souris, 44 px au doigt. */
export function CaseDeSelection({
  ref,
  libelle,
  coche,
  partiel = false,
  onBasculer,
}: {
  readonly ref?: Ref<HTMLInputElement>;
  readonly libelle: string;
  readonly coche: boolean;
  /** Une partie seulement de la page est cochée : la case le dit. */
  readonly partiel?: boolean;
  readonly onBasculer: () => void;
}) {
  return (
    <label className="relative z-10 grid size-8 cursor-pointer place-items-center pointer-coarse:size-controle">
      <input
        ref={(el) => {
          if (el) el.indeterminate = partiel;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
        type="checkbox"
        aria-label={libelle}
        checked={coche}
        onChange={onBasculer}
        className="size-4 cursor-pointer rounded border-border accent-primary"
      />
    </label>
  );
}
