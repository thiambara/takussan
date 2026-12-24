'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ListTree } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { PageDesReferentiels } from '@/components/admin/super/referentiels/PageDesReferentiels';
import { EmptyState } from '@/components/feedback';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fetchBusinessEnums } from '@/lib/queries/super-admin';
import type { BusinessEnum, BusinessEnumValue, BusinessEnumsResponse } from '@/types/super-admin';
import type { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * La console des enums métier est en LECTURE SEULE (angle 66 des pistes). La liste vit dans l'enum PHP (ADR-0007) et
 * les libellés affichés dans les dictionnaires du front (principe n° 5). Ajout (TCK-1055), désactivation (TCK-1056) et
 * édition des libellés (TCK-1057) ont été retirés.
 *
 * TCK-3057 (audit 11 § 5) — « Valeurs métier » des Référentiels : la valeur s'affiche par **le libellé du dictionnaire
 * du front**, celui que les agences lisent (« Appartement », jamais « Apartment » ni `apartment`) ; la clé technique
 * n'est qu'en infobulle. Les colonnes FR / EN / WO de l'API ont quitté l'écran (principe n° 5).
 */

/**
 * Le dictionnaire d'une liste, sous `property` : l'espace des libellés que l'application emploie pour ces valeurs (le formulaire du
 * bien, les filtres). Une liste inconnue retombe sur le libellé que l'API rend.
 */
const DICTIONNAIRE_DE_LA_LISTE: Readonly<Record<string, string>> = {
  property_type: 'types',
  contract_type: 'contractTypes',
  title_type: 'titleTypes',
  rent_period: 'rentPeriods',
};

/**
 * P06.12 (TCK-2336) — le nom et la description d'une entrée se lisent au dictionnaire
 * (`admin.businessEnums.<key>.name/description`), par l'identifiant stable `key` que l'API émet ; le français de l'API
 * reste le repli d'une entrée que le dictionnaire ne connaît pas encore.
 */
function useLibellesEnum() {
  const t = useTranslations('admin.businessEnums');
  // L'espace `property` est nommé EN CLAIR : le relevé des espaces de la console (`check-i18n-namespaces`) le lit.
  const tBien = useTranslations('property');
  return {
    nom: (item: BusinessEnum) => (t.has(`${item.key}.name`) ? t(`${item.key}.name`) : item.name),
    description: (item: BusinessEnum) => (t.has(`${item.key}.description`) ? t(`${item.key}.description`) : item.description),
    valeur: (item: BusinessEnum, v: BusinessEnumValue) => {
      const espace = DICTIONNAIRE_DE_LA_LISTE[item.key];
      const cle = espace ? `${espace}.${v.value}` : null;
      // Repli : le libellé FRANÇAIS de l'API, langue de repli du dictionnaire — jamais l'anglais, jamais la clé.
      return cle && tBien.has(cle) ? tBien(cle) : v.labels.fr || v.value;
    },
  };
}

export function EnumList({
  enums,
  selectedKey,
  onSelect,
}: {
  readonly enums: BusinessEnum[];
  readonly selectedKey: string;
  readonly onSelect: (key: string) => void;
}) {
  const t = useTranslations('superAdmin.enums');
  const libelles = useLibellesEnum();
  return (
    <nav className="overflow-hidden rounded-xl border border-border bg-card" aria-label={t('navLabel')} data-component="listes-metier">
      {enums.map((item) => {
        const actif = selectedKey === item.key;
        return (
          <button
            key={item.key}
            type="button"
            aria-current={actif ? 'true' : undefined}
            onClick={() => onSelect(item.key)}
            className={cn(
              'flex h-10 w-full items-center gap-2 border-b border-border px-3 text-left text-ui outline-none last:border-b-0 hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring',
              actif && 'bg-primary/[0.07] font-semibold',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{libelles.nom(item)}</span>
            <span className="tabular-nums text-muted-foreground" aria-hidden="true">
              {item.values.length}
            </span>
            <span className="sr-only">{t('valuesCount', { count: item.values.length })}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function EnumValueTable({ item }: { readonly item: BusinessEnum }) {
  const t = useTranslations('superAdmin.referentiels.valeurs');
  const libelles = useLibellesEnum();

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card" data-component="table-valeurs">
      <table className="min-w-full text-corps md:text-ui">
        <caption className="sr-only">{libelles.nom(item)} — {libelles.description(item)}</caption>
        <thead className="border-b border-border text-left text-detail text-muted-foreground">
          <tr>
            <th scope="col" className="h-10 px-4 font-medium">{t('valeur')}</th>
            <th scope="col" className="h-10 w-32 px-4 text-right font-medium">{t('annonces')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {item.values.map((v) => (
            <tr key={v.value} className={cn(!v.is_active && 'opacity-55')} data-testid={`valeur-${v.value}`}>
              <td className="h-10 px-4">
                <span title={t('cle', { cle: v.value })}>{libelles.valeur(item, v)}</span>
                {!v.is_active ? <span className="ml-2 text-xs text-muted-foreground">{t('inactive')}</span> : null}
              </td>
              <td className="h-10 px-4 text-right tabular-nums">{v.usage_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** TCK-3057 — l'onglet « Valeurs métier » : les quatre listes à gauche, la liste choisie à droite. */
export function ValeursMetier() {
  const t = useTranslations('superAdmin.referentiels.valeurs');
  const tEnums = useTranslations('superAdmin.enums');
  const libelles = useLibellesEnum();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const query = useQuery<BusinessEnumsResponse, ApiError>({
    queryKey: ['super-admin', 'business-enums'],
    queryFn: fetchBusinessEnums,
    staleTime: 30_000,
  });

  const enums = query.data?.data ?? [];
  const selected = enums.find((item) => item.key === selectedKey) ?? enums[0] ?? null;
  const options = enums.map((e) => ({ value: e.key, label: `${libelles.nom(e)} · ${e.values.length}` }));

  return (
    <PageDesReferentiels
      onglet="enums"
      lecture={{
        chargement: query.isPending,
        erreur: query.error,
        donnee: query.data,
        onRetry: () => void query.refetch(),
        vide: selected === null,
        etatVide: (
          <EmptyState
            icon={<ListTree className="size-8" aria-hidden="true" />}
            title={tEnums('empty_title')}
            description={tEnums('empty_description')}
          />
        ),
      }}
    >
      {selected ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4">
          <div className="hidden w-60 flex-none lg:block">
            <EnumList enums={enums} selectedKey={selected.key} onSelect={setSelectedKey} />
          </div>
          <div className="lg:hidden">
            <Select value={selected.key} onValueChange={(v) => setSelectedKey(v ?? null)} items={options}>
              <SelectTrigger className="w-full" aria-label={t('liste')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <EnumValueTable item={selected} />
            <p className="text-detail text-muted-foreground">{t('codeNotice')}</p>
          </div>
        </div>
      ) : null}
    </PageDesReferentiels>
  );
}
