'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  PROPERTY_ENUM_NAMESPACES,
  propertyStatusFilterOptions,
  propertyTypeOptions,
} from '@/components/property-form/options';
import { FILTRES_DE_CONFIANCE } from '@/lib/queries/catalogue-des-biens'; // TCK-3053

const ALL = '__all__';

/**
 * Les paramètres d'URL qui portent un FILTRE — `page` et `sort` n'en sont pas. `filter[public]`
 * (P167.07, TCK-2087) vient du lien de la tuile « Biens publiés » ; TCK-3053 lui donne son contrôle
 * (« Publication »), et « Effacer les filtres » le retire.
 */
const PARAMS_DE_FILTRE = [
  'filter[search]',
  'filter[status]',
  'filter[type]',
  'filter[visibility]',
  'filter[agency_id]',
  'filter[public]',
  'filter[trust]', // TCK-3053
] as const;

interface SuperAdminPropertiesFiltersProps {
  /** `true` quand la liste est en cours de rafraîchissement — alimente l'indicateur d'attente. */
  readonly busy?: boolean;
  /**
   * Lot fidélité 5 (TCK-3053) — `true` quand la liste est vide sous un filtre : l'état vide porte déjà « Effacer les
   * filtres », et la maquette `console-biens` ne le dessine pas dans la rangée. Posé là, il passait à la ligne à 1440
   * et descendait la carte vide d'une rangée.
   */
  readonly sansEffacer?: boolean;
}

/**
 * TCK-132 — filter bar for `/super-admin/properties`. All state is mirrored in
 * the URL query string (`?filter[search]=…&filter[status]=…&…`) so views are
 * shareable. Filtering is delegated to spatie/laravel-query-builder server-side
 * — never on the already-loaded page.
 *
 * TCK-363 — trois changements, tous mesurés sur l'écran :
 *
 * · Le sélecteur d'agence recevait 50 agences en prop (`fetchAdminAgencies({ perPage: 50 })`,
 *   émis au montage de la PAGE) et taisait tout ce qu'il ne montrait pas. `AgencyCombobox`
 *   cherche côté serveur et dit ce qu'il tronque.
 * · La recherche ne partait qu'à la touche Entrée, via un `<form onSubmit>` — donc à un geste
 *   que rien n'annonçait, et jamais si l'utilisateur cliquait ailleurs. Elle est maintenant
 *   temporisée à 300 ms comme les deux autres écrans.
 * · La barre porte « réinitialiser », qu'aucune barre de la console n'avait.
 *
 * TCK-3053 — les filtres de la maquette `console-biens` : Recherche · Agence · Statut · Type · Publication · Confiance.
 * « Publication » écrit `filter[public]` (la tuile « Biens publiés » y arrive, TCK-2087) et remplace le contrôle de
 * visibilité (`filter[visibility]` reste lu de l'URL, et effacé) ; « Confiance » écrit `filter[trust]` (verrou
 * plateforme, signalé, doublon soupçonné, à valider) ; « Effacer les filtres » ; le compte des résultats est passé
 * dans l'en-tête de la page (« 572 biens »).
 */
export function SuperAdminPropertiesFilters({ busy, sansEffacer = false }: SuperAdminPropertiesFiltersProps) {
  const t = useTranslations('superAdmin.properties.filters');
  // TCK-292 — les trois vocabulaires d'enum viennent du dictionnaire ; `property-form/options` ne
  // porte plus que l'espace de noms et la fabrique. Hooks posés AVANT toute sortie anticipée.
  const tStatus = useTranslations(PROPERTY_ENUM_NAMESPACES.status);
  const tType = useTranslations(PROPERTY_ENUM_NAMESPACES.type);
  const router = useRouter();
  const searchParams = useSearchParams();

  const currentSearch = searchParams.get('filter[search]') ?? '';
  const currentStatus = searchParams.get('filter[status]') ?? '';
  const currentType = searchParams.get('filter[type]') ?? '';
  const currentAgency = searchParams.get('filter[agency_id]') ?? '';
  const currentTrust = searchParams.get('filter[trust]') ?? ''; // TCK-3053
  const currentPublic = searchParams.get('filter[public]') ?? ''; // TCK-3053
  const tConfiance = useTranslations('superAdmin.biens.filtres'); // TCK-3053

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value && value !== ALL) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
      params.delete('page');
      router.replace(`?${params.toString()}`);
    },
    [router, searchParams],
  );

  const filtresPoses = PARAMS_DE_FILTRE.some((cle) => (searchParams.get(cle) ?? '') !== '');
  // TCK-363 (D8) — le bouton est actif dès que le geste FERAIT quelque chose : `reinitialiser()`
  // vide l'URL, donc la pagination aussi. Sur `?page=7` sans filtre, un bouton désactivé disait
  // à l'utilisateur qu'il était déjà à l'état par défaut alors qu'il était page 7.
  const surPageInterieure = (searchParams.get('page') ?? '1') !== '1';
  const reinitialiser = useCallback(() => router.replace('?'), [router]);

  return (
    // TCK-3053 — la rangée de la maquette `console-biens` (des listes « Libellé Valeur » de 32 px, sans cadre), et
    // « Effacer les filtres » au bout ; la recherche prend toute la largeur au téléphone.
    <div data-testid="super-admin-properties-filters" className="flex flex-wrap items-center gap-2 max-md:gap-3">
      <DebouncedSearchInput
        id="super-admin-properties-search"
        className="w-full md:w-[13.75rem] md:[&_input]:h-selecteur-petit"
        value={currentSearch}
        onCommit={(next) => updateParam('filter[search]', next || null)}
        placeholder={t('searchPlaceholder')}
        aria-label={t('searchLabel')}
        busy={busy}
      />
      {/* CLO-11 — au téléphone, une seule rangée qui défile (Confiance d'abord, maquette `console-biens`) ; au bureau,
          la rangée de la maquette : Agence · Statut · Type · Publication · Confiance. */}
      <div className="flex items-center gap-2 max-md:-mx-4 max-md:w-[calc(100%+2rem)] max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:contents">
        <AgencyCombobox
          compacte
          value={currentAgency}
          onChange={(next) => updateParam('filter[agency_id]', next || null)}
          label={t('agency')}
          className="max-md:h-9"
        />
        <FilterSelect
          label={t('status')}
          value={currentStatus || ALL}
          onChange={(v) => updateParam('filter[status]', v === ALL ? null : v)}
          options={[{ value: ALL, label: t('allStatuses') }, ...propertyStatusFilterOptions(tStatus)]}
        />
        <FilterSelect
          label={t('type')}
          value={currentType || ALL}
          onChange={(v) => updateParam('filter[type]', v === ALL ? null : v)}
          options={[{ value: ALL, label: t('allTypes') }, ...propertyTypeOptions(tType)]}
        />
        {/* TCK-3053 — « Publication » : `filter[public]=1` (les biens en ligne, TCK-2036) ; l'API n'a pas de « hors ligne ». */}
        <FilterSelect
          label={tConfiance('publication')}
          value={currentPublic || ALL}
          onChange={(v) => updateParam('filter[public]', v === ALL ? null : v)}
          options={[
            { value: ALL, label: tConfiance('toutes') },
            { value: '1', label: tConfiance('publies') },
          ]}
        />
        {/* TCK-3053 — « Confiance » : le filtre de la colonne du même nom ; premier au téléphone. */}
        <FilterSelect
          label={tConfiance('confiance')}
          value={currentTrust || ALL}
          onChange={(v) => updateParam('filter[trust]', v === ALL ? null : v)}
          options={[
            { value: ALL, label: tConfiance('toutes') },
            ...FILTRES_DE_CONFIANCE.map((v) => ({ value: v, label: tConfiance(`confiances.${v}`) })),
          ]}
          className="max-md:order-first"
        />
        {sansEffacer ? null : (
          <Button variant="ghost" size="sm" onClick={reinitialiser} disabled={!filtresPoses && !surPageInterieure} className="flex-none max-md:h-9">
            {tConfiance('effacer')}
          </Button>
        )}
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange((next ?? ALL) as string)} items={options}>
      {/* TCK-3053 — « Statut Tous » : le libellé dans le déclencheur, comme la maquette `console-biens`. */}
      <SelectTrigger aria-label={label} className={cn('w-auto flex-none gap-1.5 max-md:data-[size=default]:h-9', className)}>
        <span className="font-normal text-muted-foreground">{label}</span>
        <SelectValue className="font-medium" />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
