'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, TriangleAlert, Undo2 } from 'lucide-react';
import { DialogueDeSortie } from '@/components/forms/DialogueDeSortie';
import { useGardeDeSortie } from '@/hooks/useGardeDeSortie';
import { PageDeConsole, RecapitulatifDuGeste, usePeutAgir, type ChangementDuGeste } from '@/components/admin/super/briques';
import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import { fetchAdminAiUsages, fetchPlatformSettings, patchPlatformSettings } from '@/lib/queries/super-admin';
import { equivalentXofIa, lireSaisieMontantIa } from '@/lib/format/montant-ia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type {
  PlatformSetting,
  PlatformSettingCategory,
  PlatformSettingsGrouped,
  PlatformSettingsResponse,
  PlatformSettingValue,
} from '@/types/super-admin';
import type { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

type SettingValue = PlatformSettingValue;
type Draft = Record<string, SettingValue>;

/**
 * TCK-3075 (audit 13 § 7, décisions 7a et 6a) — **Paramètres › Plateforme** : les 27 réglages de toute la plateforme,
 * un sommaire collant des sept catégories (ancres, compteur de modifications), une seule barre d'enregistrement, et
 * rien ne part sans le récapitulatif « avant → après » puis le second facteur (`RecapitulatifDuGeste`).
 *
 * L'API reçoit déjà le brouillon entier (`PATCH admin/settings`, `bulkUpdate`) : le front n'envoie que les clés
 * modifiées de TOUTES les sections, en un seul appel. Quitter la page avec une modification non enregistrée demande
 * confirmation (lien de la console, `beforeunload`). Au téléphone, la page se lit : aucun champ, aucune barre.
 */

// TCK-2979 — `ai` : le plafond IA du jour par agence. L'ordre des sept catégories est gardé (audit § 7, « à garder »).
export const categoryOrder: PlatformSettingCategory[] = ['currency', 'limits', 'boost', 'rentals', 'crm', 'radar', 'ai', 'support'];

/** TCK-292 — la donnée porte la CLÉ, le rendu la résout : la clé de chaque catégorie est la catégorie elle-même. */
export const CATEGORY_TITLE_NAMESPACE = 'superAdmin.platformSettings.categories' as const;

/** TCK-2979 — la clé en dollars du catalogue, affichée avec son équivalent en XOF. */
const CLE_DU_PLAFOND_IA_PAR_AGENCE = 'ai.daily_budget_per_agency_usd';

/** TCK-3617 — le clavier de chaque réglage en texte : le contact de l'assistance. */
const PROFIL_DU_TEXTE: Partial<Record<string, 'telephone' | 'courriel'>> = { 'support.phone': 'telephone', 'support.email': 'courriel' };

const ancre = (categorie: string) => `categorie-${categorie}`;

/**
 * La valeur telle qu'elle partira : un entier ou un décimal saisi devient un nombre (« 480 » et 480 sont la même
 * valeur — sans quoi une saisie inchangée compterait une modification fantôme), un décimal vide d'une clé qui
 * l'admet devient `null` (« aucun plafond », TCK-651). Une saisie illisible reste telle quelle, pour être refusée.
 */
export function valeurNormalisee(setting: PlatformSetting, value: SettingValue): SettingValue {
  if (setting.type === 'integer' && typeof value === 'string') {
    return /^\s*-?\d+\s*$/.test(value) ? Number(value) : value;
  }
  // TCK-3617 — un texte vide d'une clé qui l'admet : rien n'est réglé.
  if (setting.type === 'text') return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
  if (setting.type === 'decimal') {
    if (value === null || value === undefined || value === '') return setting.nullable ? null : value;
    if (typeof value === 'string') {
      const lu = value.replace(',', '.').trim();
      return /^-?\d+(\.\d+)?$/.test(lu) ? Number(lu) : value;
    }
  }
  return value;
}

function memeValeur(setting: PlatformSetting, a: SettingValue, b: SettingValue): boolean {
  return JSON.stringify(valeurNormalisee(setting, a)) === JSON.stringify(valeurNormalisee(setting, b));
}

function tousLesReglages(groupes: PlatformSettingsGrouped): PlatformSetting[] {
  return categoryOrder.flatMap((c) => groupes[c] ?? []);
}

/** L'écran de la page (`/super-admin/settings`), monté par la page serveur après `garderPageDeConsole`. */
export function PageDesParametres() {
  const t = useTranslations('superAdmin.pages.settings');
  const telephone = useMatchesMedia('(width < 48rem)');
  const peutRegler = usePeutAgir(GESTE_SUPER_ADMIN);
  const query = useQuery<PlatformSettingsResponse, ApiError>({
    queryKey: ['super-admin', 'platform-settings'],
    queryFn: fetchPlatformSettings,
    staleTime: 30_000,
  });
  const groupes = query.data?.data;

  return (
    <PageDeConsole
      title={t('title')}
      description={t('subtitle')}
      sousNavigation
      lecture={{ chargement: query.isPending, erreur: query.error, donnee: query.data, onRetry: () => void query.refetch(), panne: 'reglages' }}
    >
      {groupes ? (
        telephone || !peutRegler ? (
          <ReglagesEnLecture groupes={groupes} />
        ) : (
          <ReglagesDeLaPlateforme groupes={groupes} />
        )
      ) : null}
    </PageDeConsole>
  );
}

/** Une valeur lue : options traduites, liste « 3, 7, 15 », vide = « aucun plafond ». */
export function useValeurLisible() {
  const t = useTranslations('superAdmin.platformSettings');
  const fmt = useFormatteurs();
  return (setting: PlatformSetting, brute: SettingValue): string => {
    const value = valeurNormalisee(setting, brute);
    if (value === null || value === undefined || value === '') {
      if (setting.type === 'text') return t('valeurs.nonRenseigne');
      return setting.nullable ? t('valeurs.aucunPlafond') : t('valeurs.vide');
    }
    // TCK-2525 — une option sans libellé (un code de devise) reste telle quelle.
    const option = (o: string) => (t.has(`keys.${setting.key}.options.${o}`) ? t(`keys.${setting.key}.options.${o}`) : o);
    if (typeof value === 'boolean') return value ? t('enabled') : t('disabled');
    if (Array.isArray(value)) return (value as (string | number)[]).map((v) => (typeof v === 'string' ? option(v) : fmt.nombre(v))).join(', ');
    if (typeof value === 'number') return fmt.nombre(value);
    return setting.type === 'select' ? option(value) : value;
  };
}

function ReglagesEnLecture({ groupes }: { readonly groupes: PlatformSettingsGrouped }) {
  const t = useTranslations('superAdmin.platformSettings');
  const lisible = useValeurLisible();
  return (
    <div className="space-y-4" data-testid="parametres-lecture">
      <p className="text-ui text-muted-foreground">{t('telephone')}</p>
      {categoryOrder.map((categorie) => {
        const reglages = groupes[categorie] ?? [];
        if (reglages.length === 0) return null;
        return (
          <section key={categorie} aria-labelledby={`${ancre(categorie)}-titre`}>
            <h2 id={`${ancre(categorie)}-titre`} className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              {t(`categories.${categorie}`)}
            </h2>
            <dl className="divide-y divide-border rounded-xl bg-card ring-1 ring-border">
              {reglages.map((s) => (
                <div key={s.key} className="flex min-h-13 items-center gap-3 px-4 py-2">
                  <dt className="min-w-0 flex-1 text-corps">{t(`keys.${s.key}.label`)}</dt>
                  <dd className="flex-none text-right text-corps font-semibold tabular-nums">{lisible(s, s.value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}

function ReglagesDeLaPlateforme({ groupes }: { readonly groupes: PlatformSettingsGrouped }) {
  const t = useTranslations('superAdmin.platformSettings');
  const queryClient = useQueryClient();
  const lisible = useValeurLisible();
  const reglages = tousLesReglages(groupes);
  // TCK-3567 (P303.01), TCK-3579 (P303.09) — un réglage changé par un collègue suit la relecture s'il n'est pas touché.
  const parCle = new Map(reglages.map((s) => [s.key, s]));
  const saisie = useSaisieRelue<Draft>(Object.fromEntries(reglages.map((s) => [s.key, s.value])), (cle, a, b) => {
    const setting = parCle.get(cle);
    return setting !== undefined && memeValeur(setting, a, b);
  });
  const draft = saisie.valeurs;
  const [recapOuvert, setRecapOuvert] = useState(false);
  const [enregistre, setEnregistre] = useState(false);

  const modifies = reglages.filter((s) => saisie.modifies.has(s.key));
  const n = modifies.length;
  const erreurClient = validerLeBrouillon(reglages, draft, t);
  const garde = useGardeDeSortie(n > 0, saisie.annuler);

  const changements: ChangementDuGeste[] = modifies.map((s) => {
    const apres = lisible(s, draft[s.key]);
    const effet = t.has(`keys.${s.key}.effect`) ? t(`keys.${s.key}.effect`, { valeur: apres }) : t(`keys.${s.key}.description`);
    return { cle: s.key, libelle: t(`keys.${s.key}.label`), avant: lisible(s, s.value), apres, effet };
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-6 pb-6 lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label={t('sommaireAria')} className="hidden lg:block" data-testid="sommaire-des-reglages">
          <div className="sticky top-5 space-y-0.5 text-ui">
            <p className="mb-2 px-2.5 text-legende font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('sommaire')}</p>
            {categoryOrder.map((categorie) => {
              const liste = groupes[categorie] ?? [];
              if (liste.length === 0) return null;
              const compte = liste.filter((s) => modifies.includes(s)).length;
              return (
                <a
                  key={categorie}
                  href={`#${ancre(categorie)}`}
                  data-testid={`sommaire-${categorie}`}
                  className={cn(
                    'flex h-8 items-center gap-2 rounded-md px-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                    compte > 0 ? 'bg-primary/10 font-medium text-foreground' : 'text-encre-douce',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{t(`categories.${categorie}`)}</span>
                  {compte > 0 ? (
                    <span
                      className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1.5 text-legende font-semibold tabular-nums text-primary-foreground"
                      aria-label={t('sommaireModifs', { n: compte })}
                    >
                      {compte}
                    </span>
                  ) : null}
                </a>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 space-y-5">
          {categoryOrder.map((categorie) => {
            const liste = groupes[categorie] ?? [];
            // Une section sans clé est masquée (audit § 7, « à garder »).
            if (liste.length === 0) return null;
            return (
              <section key={categorie} id={ancre(categorie)} aria-labelledby={`${ancre(categorie)}-titre`} className="scroll-mt-6">
                <h2 id={`${ancre(categorie)}-titre`} className="mb-1.5 text-corps font-semibold">
                  {t(`categories.${categorie}`)}
                </h2>
                <div className="rounded-xl bg-card ring-1 ring-border">
                  {liste.map((setting) => (
                    <SettingField
                      key={setting.key}
                      setting={setting}
                      value={draft[setting.key]}
                      modifie={modifies.includes(setting)}
                      onChange={(value) => {
                        setEnregistre(false);
                        saisie.saisir(setting.key, value);
                      }}
                      surReprendre={saisie.changees.has(setting.key) ? () => saisie.reprendre(setting.key) : undefined}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          {enregistre && n === 0 ? (
            <p role="status" className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground ring-1 ring-border">
              <Check className="size-4 text-success" aria-hidden="true" />
              {t('saved')}
            </p>
          ) : null}
        </div>
      </div>

      {n > 0 ? (
        <div
          data-testid="barre-d-enregistrement"
          className="sticky bottom-0 z-20 -mx-4 -mb-6 border-t border-border bg-card/95 px-4 py-3 backdrop-blur md:-mx-6 md:-mb-8 md:px-6 lg:-mx-8 lg:px-8"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-2 flex-none rounded-full bg-primary" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-corps">
              <strong className="font-semibold">{t('barre.modifications', { n })}</strong>
              <span className="text-muted-foreground"> · {changements.map((c) => c.libelle).join(', ')}</span>
            </p>
            {erreurClient ? (
              <p role="alert" className="basis-full text-ui text-destructive md:order-last">
                {erreurClient}
              </p>
            ) : null}
            <Button type="button" variant="ghost" onClick={saisie.annuler}>
              {t('barre.annuler')}
            </Button>
            <Button type="button" onClick={() => setRecapOuvert(true)} disabled={erreurClient !== null}>
              {t('barre.verifier')}
            </Button>
          </div>
        </div>
      ) : null}

      <RecapitulatifDuGeste
        ouvert={recapOuvert}
        surChangementOuvert={setRecapOuvert}
        titre={t('recap.titre', { n })}
        effet={<p>{t('recap.effet', { n })}</p>}
        changements={changements}
        libelleConfirmer={t('recap.verbe', { n })}
        libelleRenoncer={t('recap.renoncer')}
        ton="primary"
        largeur={600}
        // TCK-1203 — `bulkUpdate` exige un step-up : la brique ouvre la garde, puis rejoue. Seules les clés
        // modifiées partent, toutes sections confondues, en un seul appel.
        surConfirmer={() => patchPlatformSettings(Object.fromEntries(modifies.map((s) => [s.key, valeurNormalisee(s, draft[s.key])])))}
        surSucces={async (reponse) => {
          queryClient.setQueryData(['super-admin', 'platform-settings'], reponse);
          saisie.annuler();
          setEnregistre(true);
        }}
      />
      <DialogueDeSortie ouvert={garde.ouvert} rester={garde.rester} partir={garde.partir} nombre={n} />
    </>
  );
}

/** TCK-2979 — l'équivalent en XOF d'un montant IA saisi en dollars, au taux de la console IA. */
function EquivalentXofDuPlafondIa({ valeur }: { readonly valeur: PlatformSettingValue | undefined }) {
  const t = useTranslations('superAdmin.pages.ai.usages');
  const usages = useQuery({ queryKey: ['super-admin', 'ai', 'usages'], queryFn: fetchAdminAiUsages });
  const saisie = valeur === null || valeur === undefined ? '' : String(valeur);
  const equivalent = equivalentXofIa(saisie === '' ? null : lireSaisieMontantIa(saisie), usages.data?.meta.usd_to_xof);
  return equivalent === null ? null : <p className="mt-1 text-xs text-muted-foreground">{t('budgetEquivalent', { xof: equivalent })}</p>;
}

export function SettingField({
  setting,
  value,
  modifie = false,
  onChange,
  surReprendre,
}: {
  readonly setting: PlatformSetting;
  readonly value: SettingValue;
  readonly modifie?: boolean;
  readonly onChange: (value: SettingValue) => void;
  /** TCK-3579 — la valeur enregistrée a changé pendant la saisie : la ligne le dit, et ce geste la reprend. */
  readonly surReprendre?: () => void;
}) {
  const t = useTranslations('superAdmin.platformSettings');
  const fmt = useFormatteurs();
  const lisible = useValeurLisible();
  const libelleOption = (option: string): string =>
    t.has(`keys.${setting.key}.options.${option}`) ? t(`keys.${setting.key}.options.${option}`) : option;
  const auDefaut = memeValeur(setting, value, setting.default_value);
  const auteur = setting.updated_by
    ? setting.updated_at
      ? t('updatedByOn', { name: setting.updated_by.name, date: fmt.date(setting.updated_at) })
      : t('updatedBy', { name: setting.updated_by.name })
    : null;

  return (
    <div
      data-testid={`reglage-${setting.key}`}
      className={cn(
        'grid grid-cols-1 items-start gap-3 border-b border-border px-4 py-2.5 last:border-b-0 xl:grid-cols-[minmax(0,1fr)_15rem] xl:gap-6',
        modifie && 'bg-primary/[0.04] shadow-[inset_2px_0_0_var(--primary)]',
      )}
    >
      <div className="min-w-0">
        {/* TCK-600 — l'API ne sert plus que la clé ; le libellé et sa phrase se traduisent ici. */}
        <Label htmlFor={setting.key} className="text-corps font-medium">{t(`keys.${setting.key}.label`)}</Label>
        <p className="text-legende leading-snug text-pretty text-muted-foreground">{t(`keys.${setting.key}.description`)}</p>
        {setting.requires_restart ? (
          <p className="mt-1 flex items-center gap-1.5 text-legende text-warning">
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
            {t('redemarrage')}
          </p>
        ) : null}
        {modifie ? (
          <p className="mt-1 text-legende text-primary-deep">{t('modifieAvant', { valeur: lisible(setting, setting.value) })}</p>
        ) : null}
        {!auDefaut || auteur ? (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-legende text-muted-foreground">
            {!auDefaut ? <span>{t('parDefaut', { valeur: lisible(setting, setting.default_value) })}</span> : null}
            {!auDefaut && auteur ? <span aria-hidden="true">·</span> : null}
            {auteur ? <span>{auteur}</span> : null}
            {!auDefaut ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                onClick={() => onChange(setting.default_value)}
              >
                <Undo2 className="size-3" aria-hidden="true" />
                {t('revenirAuDefaut')}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="min-w-0">
        {setting.type === 'select' ? (
          <Select
            value={String(value)}
            onValueChange={(next) => {
              if (next !== null) onChange(next);
            }}
            items={(setting.options ?? []).map((option) => ({ value: option, label: libelleOption(option) }))}
          >
            <SelectTrigger id={setting.key} className="w-full bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(setting.options ?? []).map((option) => (
                <SelectItem key={option} value={option}>
                  {libelleOption(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {setting.type === 'multi_select' ? (
          <div id={setting.key} tabIndex={-1} className="flex flex-wrap gap-2">
            {(setting.options ?? []).map((option) => {
              const selected = Array.isArray(value) && (value as string[]).includes(option);
              return (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant={selected ? 'secondary' : 'outline'}
                  aria-pressed={selected}
                  className={cn('min-w-14', selected && 'ring-1 ring-foreground/20', option === 'XOF' && selected && 'cursor-not-allowed')}
                  onClick={() => {
                    // XOF reste toujours cochée, et ne se décoche pas.
                    if (option === 'XOF' && selected) return;
                    const current = Array.isArray(value) ? (value as string[]) : [];
                    onChange(selected ? current.filter((item) => item !== option) : [...current, option]);
                  }}
                >
                  {selected ? <Check aria-hidden="true" /> : null}
                  {option}
                </Button>
              );
            })}
          </div>
        ) : null}

        {setting.type === 'integer' ? (
          <Input
            profil="entier"
            id={setting.key}
            min={1}
            placeholder={t('integerPlaceholder')}
            value={String(value ?? '')}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : null}

        {/* TCK-651 — un décimal vide se lit « aucun plafond » quand la clé l'admet, jamais zéro. */}
        {setting.type === 'decimal' ? (
          <Input
            profil="decimal"
            id={setting.key}
            min={0}
            placeholder={setting.nullable ? t('noLimit') : t('decimalPlaceholder')}
            value={value === null || value === undefined ? '' : String(value)}
            // ADR-0135 — champ texte : la virgule du pavé décimal devient le point que l'API attend.
            onChange={(event) => onChange(event.target.value === '' && setting.nullable ? null : event.target.value.replace(',', '.'))}
          />
        ) : null}
        {setting.key === CLE_DU_PLAFOND_IA_PAR_AGENCE ? <EquivalentXofDuPlafondIa valeur={value} /> : null}

        {setting.type === 'text' ? (
          <Input
            profil={PROFIL_DU_TEXTE[setting.key] ?? 'mots'}
            id={setting.key}
            placeholder={t('valeurs.nonRenseigne')}
            value={String(value ?? '')}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : null}

        {setting.type === 'boolean' ? (
          <div className="flex h-controle items-center gap-3">
            <input
              id={setting.key}
              type="checkbox"
              role="switch"
              checked={value === true}
              onChange={(event) => onChange(event.target.checked)}
              className="size-4 shrink-0 cursor-pointer rounded border-input accent-primary"
            />
            <span className="text-sm text-foreground">{value === true ? t('enabled') : t('disabled')}</span>
          </div>
        ) : null}

        {setting.type === 'integer_list' ? <IntegerListInput id={setting.key} value={value} onChange={onChange} /> : null}
        {surReprendre ? <ValeurChangeeAilleurs valeur={lisible(setting, setting.value)} champId={setting.key} onReprendre={surReprendre} /> : null}
      </div>
    </div>
  );
}

/**
 * TCK-651 — une liste d'entiers se saisit « 3, 7, 15 ». Le brouillon porte la liste lue ; un jeton qui n'est pas un
 * entier y reste tel quel, pour que la page le refuse avant l'envoi.
 */
function parseIntegerList(text: string): (number | string)[] {
  return text
    .split(/[\s,;]+/)
    .filter((token) => token !== '')
    .map((token) => (/^\d+$/.test(token) ? Number(token) : token));
}

function IntegerListInput({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: SettingValue;
  readonly onChange: (value: SettingValue) => void;
}) {
  const t = useTranslations('superAdmin.platformSettings');
  const list = Array.isArray(value) ? (value as (number | string)[]) : [];
  const [text, setText] = useState(list.join(', '));
  // Le texte saisi reste affiché tant qu'il dit la même liste que le brouillon ; une annulation ou un
  // enregistrement (liste triée par l'API) le remplace.
  const shown = JSON.stringify(parseIntegerList(text)) === JSON.stringify(list) ? text : list.join(', ');

  return (
    <Input
      profil="entier"
      id={id}
      placeholder={t('integerListPlaceholder')}
      value={shown}
      onChange={(event) => {
        setText(event.target.value);
        onChange(parseIntegerList(event.target.value) as SettingValue);
      }}
    />
  );
}

/** Les validations avant envoi (audit § 7, « à garder ») : XOF reste acceptée, les jours se lisent en entiers. */
function validerLeBrouillon(settings: PlatformSetting[], draft: Draft, t: (key: string) => string): string | null {
  const supportedCurrencies = draft['currency.supported'];
  if (Array.isArray(supportedCurrencies) && !(supportedCurrencies as string[]).includes('XOF')) {
    return t('errors.xofRequired');
  }
  for (const setting of settings) {
    const value = draft[setting.key];
    if (setting.type === 'integer_list'
      && (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'number'))) {
      return t('errors.integerList');
    }
  }
  return null;
}
