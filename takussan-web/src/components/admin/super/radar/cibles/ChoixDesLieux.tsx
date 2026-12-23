'use client';

import { useState } from 'react';
import { Combobox as Base } from '@base-ui/react/combobox';
import { Check, ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { replierPourRecherche } from '@/components/ui/combobox';
import { useQuartiersDuReferentiel, useVillesDuReferentiel } from '@/lib/queries/referentiel-public';
import { cn } from '@/lib/utils';
import type { RadarTargetNeighborhood } from '@/types/radar';

/**
 * TCK-2469 — les lieux d'une cible se CHOISISSENT dans le référentiel, comme dans les filtres de la recherche publique
 * (`ChoixDuReferentiel`, TCK-633) : mêmes listes (`/api/public/geo/*`). Une faute de frappe n'y entre pas — l'API
 * compare par la clé du référentiel, et un nom qu'il ignore ne retiendrait aucune carte.
 *
 * TCK-3067 (lot fidélité 5) — UN champ, celui de la maquette `f12-collecte` a-4 (« Villes et quartiers · du
 * référentiel ») : les lieux choisis en jetons (« Ngor · Dakar »), puis la saisie. Le référentiel ne liste les quartiers
 * que d'une ville à la fois (`city` exigé) : la liste montre ceux de la « ville ouverte » — celle du premier lieu de la
 * cible, sinon Dakar —, et chaque ville se propose deux fois quand on la tape : « toute la ville » (un critère de ville)
 * ou « ses quartiers » (elle devient la ville ouverte, sans rien ajouter). Les quartiers en attente de vérification ne
 * sont pas proposés.
 */

const SEPARATEUR = '\u001f';
/** La ville ouverte d'une cible sans lieu : le marché du Radar (les sites lus sont dakarois). */
const VILLE_PAR_DEFAUT = 'Dakar';
/** Sans frappe, la liste ne montre que les quartiers de la ville ouverte ; en tapant, au plus ce nombre de lignes. */
const LIGNES_AU_PLUS = 60;

type Genre = 'ville' | 'quartier' | 'ouvrir';

interface Lieu {
  readonly value: string;
  readonly label: string;
  readonly indice?: string;
}

const valeur = (genre: Genre, nom: string, ville = '') => [genre, nom, ville].join(SEPARATEUR);

function lire(value: string): { genre: Genre; nom: string; ville: string } {
  const [genre, nom, ville] = value.split(SEPARATEUR);
  return { genre: genre as Genre, nom, ville: ville ?? '' };
}

interface ChoixDesLieuxProps {
  readonly id: string;
  readonly villes: readonly string[];
  readonly quartiers: readonly RadarTargetNeighborhood[];
  readonly onVilles: (villes: string[]) => void;
  readonly onQuartiers: (quartiers: RadarTargetNeighborhood[]) => void;
  readonly decritPar?: string;
  readonly desactive?: boolean;
}

export function ChoixDesLieux({ id, villes, quartiers, onVilles, onQuartiers, decritPar, desactive = false }: ChoixDesLieuxProps) {
  const t = useTranslations('superAdmin.pages.radar.targets.form');
  const [ouvert, setOuvert] = useState(false);
  const [frappe, setFrappe] = useState('');
  const [villeOuverte, setVilleOuverte] = useState<string>(
    () => quartiers.find((q) => q.city)?.city ?? villes[0] ?? VILLE_PAR_DEFAUT,
  );

  const referentiel = useVillesDuReferentiel();
  const toutesLesVilles = referentiel.data?.data ?? [];
  // Un nom par option : trois paires d'homonymes du référentiel se départagent par la région, que les critères ne
  // portent pas — l'API compare la ville par son nom.
  const noms = [...new Set(toutesLesVilles.map((v) => v.name))];
  const villeChoisie = toutesLesVilles.find((v) => v.name === villeOuverte);
  const referentielQuartiers = useQuartiersDuReferentiel(villeChoisie?.id ?? null);

  const choisis: Lieu[] = [
    ...quartiers.map((q) => ({
      value: valeur('quartier', q.name, q.city ?? ''),
      label: q.city ? t('placeIn', { name: q.name, city: q.city }) : q.name,
    })),
    ...villes.map((nom) => ({ value: valeur('ville', nom), label: nom, indice: t('placeWholeCity') })),
  ];

  const desQuartiers: Lieu[] = (referentielQuartiers.data?.data ?? [])
    .filter((q) => q.status === 'approved')
    .map((q) => ({ value: valeur('quartier', q.name, villeOuverte), label: t('placeIn', { name: q.name, city: villeOuverte }) }));
  const requete = replierPourRecherche(frappe);
  const trouve = (l: Lieu) => replierPourRecherche(l.label).includes(requete);
  const items: Lieu[] =
    requete === ''
      ? desQuartiers
      : [
          ...desQuartiers.filter(trouve),
          ...noms
            .filter((nom) => replierPourRecherche(nom).includes(requete))
            .flatMap((nom) => [
              { value: valeur('ville', nom), label: nom, indice: t('placeWholeCity') },
              ...(nom === villeOuverte ? [] : [{ value: valeur('ouvrir', nom), label: nom, indice: t('placeOpenCity') }]),
            ]),
        ].slice(0, LIGNES_AU_PLUS);

  const chargement = referentiel.isLoading || (villeChoisie !== undefined && referentielQuartiers.isLoading);

  return (
    <Base.Root<Lieu, true>
      multiple
      items={items}
      filter={null}
      autoHighlight
      disabled={desactive}
      value={choisis}
      isItemEqualToValue={(a, b) => a.value === b.value}
      open={ouvert}
      onOpenChange={(suivant) => {
        setOuvert(suivant);
        if (!suivant) setFrappe('');
      }}
      inputValue={frappe}
      onInputValueChange={(suivant, { reason }) => {
        if (reason === 'input-change') setFrappe(suivant);
      }}
      onValueChange={(suivantes, { reason }) => {
        // Échap liste fermée retirait toutes les puces d'un coup (même garde que `ComboboxMultiple`).
        if (reason === 'escape-key') return;
        setFrappe('');
        const ouvrir = suivantes.map((l) => lire(l.value)).find((l) => l.genre === 'ouvrir');
        if (ouvrir) {
          setVilleOuverte(ouvrir.nom);
          return;
        }
        const lus = suivantes.map((l) => lire(l.value));
        onVilles(lus.filter((l) => l.genre === 'ville').map((l) => l.nom));
        onQuartiers(lus.filter((l) => l.genre === 'quartier').map((l) => ({ name: l.nom, city: l.ville === '' ? null : l.ville })));
      }}
    >
      <Base.Chips
        className={cn(
          'flex min-h-[2.375rem] w-full flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5',
          'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15',
        )}
      >
        <Base.Value>
          {(lieux: Lieu[]) =>
            lieux.map((lieu) => (
              <Base.Chip
                key={lieu.value}
                className="inline-flex h-[1.625rem] items-center gap-1 rounded-full bg-primary/10 pr-1.5 pl-2.5 text-detail font-medium text-primary-deep"
              >
                {lieu.label}
                {lieu.indice ? <span className="font-normal">· {lieu.indice}</span> : null}
                <Base.ChipRemove
                  aria-label={t('remove', { name: lieu.label })}
                  className="relative inline-flex size-3 items-center justify-center rounded-full hover:bg-primary/15 after:absolute after:-inset-2"
                >
                  <X aria-hidden className="size-3" />
                </Base.ChipRemove>
              </Base.Chip>
            ))
          }
        </Base.Value>
        <Base.Input
          id={id}
          aria-describedby={decritPar}
          placeholder={t('placesPlaceholder')}
          className="h-6 min-w-32 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-ui"
        />
      </Base.Chips>
      <Base.Portal>
        <Base.Positioner sideOffset={4} className="isolate z-[1100] outline-none">
          <Base.Popup className="max-h-[min(var(--available-height),var(--spacing)*80)] w-(--anchor-width) min-w-56 overflow-y-auto rounded-lg bg-popover py-1 text-popover-foreground shadow-md ring-1 ring-border">
            <Base.Empty>
              {chargement ? null : (
                <p className="px-3 py-2 text-ui text-muted-foreground">
                  {requete === '' ? t('placesOpenHint', { city: villeOuverte }) : t('noPlace')}
                </p>
              )}
            </Base.Empty>
            <Base.List>
              {(lieu: Lieu) => {
                const ouvrir = lire(lieu.value).genre === 'ouvrir';
                return (
                  <Base.Item
                    key={lieu.value}
                    value={lieu}
                    className="relative flex min-h-9 w-full cursor-default items-center gap-2 py-1.5 pr-3 pl-8 text-ui outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    {ouvrir ? (
                      <ChevronRight aria-hidden className="absolute left-2 size-4 text-muted-foreground" />
                    ) : (
                      <Base.ItemIndicator className="absolute left-2 flex size-4 items-center justify-center">
                        <Check aria-hidden className="size-4" />
                      </Base.ItemIndicator>
                    )}
                    {lieu.label}
                    {lieu.indice ? <span className="text-detail text-muted-foreground"> · {lieu.indice}</span> : null}
                  </Base.Item>
                );
              }}
            </Base.List>
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
