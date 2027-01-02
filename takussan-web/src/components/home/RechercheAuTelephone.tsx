'use client';

import { useRef, type RefObject } from 'react';
import { ArrowLeft, MapPin } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { SearchAutocomplete } from '@/components/search/SearchAutocomplete';
import {
  SelecteurDeTransaction,
  type SelecteurDeTransactionProps,
  type Transaction,
} from '@/components/search/SelecteurDeTransaction';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { SuiviDeLaFenetre } from '@/lib/fenetre';

interface RechercheAuTelephoneProps {
  readonly ouverte: boolean;
  readonly onOuverteChange: (ouverte: boolean) => void;
  /** La pastille de la barre, qui reprend le focus à la fermeture. */
  readonly pastille: RefObject<HTMLButtonElement | null>;
  readonly imposer: Readonly<Record<string, string>>;
  readonly placeholder: string;
  readonly value: string;
  readonly onQueryChange: (valeur: string) => void;
  readonly onValider: () => void;
  readonly onRetraitDesFiltres: () => void;
  readonly transaction: Transaction;
  readonly onTransactionChange: (valeur: Transaction) => void;
  readonly libellesTransaction: SelecteurDeTransactionProps['libelles'];
  readonly onRechercher: () => void;
}

/**
 * L'écran de saisie que la pastille de recherche ouvre sous `lg` (TCK-549, TCK-563, TCK-2497). TCK-4105 —
 * sorti de `Navbar`, qui est dans le JavaScript de départ de toutes les pages publiques : la barre le charge
 * quand la page est au repos.
 */
export function RechercheAuTelephone({
  ouverte,
  onOuverteChange,
  pastille,
  imposer,
  placeholder,
  value,
  onQueryChange,
  onValider,
  onRetraitDesFiltres,
  transaction,
  onTransactionChange,
  libellesTransaction,
  onRechercher,
}: RechercheAuTelephoneProps) {
  const t = useTranslations('nav');
  const zoneSaisieRef = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={ouverte} onOpenChange={(suivante) => onOuverteChange(suivante)}>
      <SheetContent
        side="top"
        finalFocus={pastille}
        initialFocus={() => zoneSaisieRef.current?.querySelector<HTMLInputElement>('input') ?? true}
        // ADR-0133, amendement (TCK-2997) — en saisie, calée sur la fenêtre visible : la liste des
        // suggestions s'arrête au haut du clavier au lieu de passer dessous. « Rechercher » reste : la
        // saisie est optimiste, et un focus posé sans clavier ne doit retirer aucun geste.
        className="lg:hidden h-dvh max-h-dvh bg-background max-lg:saisie:top-[var(--vue-top,0px)] max-lg:saisie:h-[var(--vue-h,100dvh)] max-lg:saisie:max-h-[var(--vue-h,100dvh)]"
      >
        <SuiviDeLaFenetre />
        <div className="flex items-center gap-1 border-b border-border px-2 py-2">
          <SheetClose
            aria-label={t('searchSurface.back')}
            render={<Button variant="ghost" size="icon" className="size-11 rounded-full" />}
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </SheetClose>
          <SheetTitle className="font-display tracking-tight">{t('searchSurface.title')}</SheetTitle>
        </div>
        {/* Le champ est celui de la barre de bureau — même autocomplétion, mêmes URL. Il
            passe en 16 px : sous cette taille, Safari iOS zoome la page au focus.
            TCK-2497 (« Riche et complet ») — la surface `ecran` range la liste SOUS le champ
            et sous Louer · Acheter + « Rechercher » (`sousLeChamp`), dans le reste de la
            hauteur : elle ne les recouvre plus jamais (AC1). Avant, elle se posait en
            absolu par-dessus les deux. */}
        <div ref={zoneSaisieRef} className="flex min-h-0 flex-1 flex-col pt-4">
          <SearchAutocomplete
            variant="hero"
            surface="ecran"
            icone={MapPin}
            imposer={imposer}
            placeholder={placeholder}
            className="flex min-h-0 flex-1 flex-col [&_input]:text-base"
            value={value}
            onQueryChange={onQueryChange}
            onValider={onValider}
            onRetraitDesFiltres={onRetraitDesFiltres}
            sousLeChamp={
              <div className="flex items-center gap-2">
                <SelecteurDeTransaction
                  valeur={transaction}
                  onChange={onTransactionChange}
                  libelles={libellesTransaction}
                  className="min-w-0 flex-1 [&>button]:h-11"
                />
                <Button
                  type="button"
                  onClick={onRechercher}
                  className="h-11 shrink-0 rounded-full px-5 text-sm font-semibold"
                >
                  {t('search')}
                </Button>
              </div>
            }
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
