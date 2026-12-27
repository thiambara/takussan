'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  AvailabilityGrid,
  slotsFromState,
  stateFromSlots,
  DAYS,
  type AvailabilityState,
} from '@/components/service-providers/AvailabilityGrid';
import { TRADE_OPTIONS, TradesMultiSelect } from '@/components/service-providers/TradesMultiSelect';
import { EchecDeLecture } from '@/components/feedback';
import { ValeurChangeeAilleurs } from '@/components/forms';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { PiedDEnregistrement } from '@/components/profile/sommaire/PiedDEnregistrement';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useMyProfiles } from '@/hooks/useProfiles';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import { lectureManquante } from '@/lib/nature-de-l-erreur';
import type { AvailabilitySlot } from '@/lib/service-provider-onboarding';
import type { ApiResponse } from '@/types/api';

type SpSettings = {
  id: number;
  trades: string[];
  intervention_zones: string[];
  hourly_rate: number | string | null;
  visit_fee: number | null;
  available_slots: AvailabilitySlot[];
};

type TradesPatch = Partial<{
  trades: string[];
  intervention_zones: string[];
  hourly_rate: number | null;
  visit_fee: number | null;
}>;

const settingsKey = (id: number) => ['me', 'sp-settings', id] as const;

/**
 * TCK-592 (P16) — la section prestataire du profil : métiers, zones, tarifs, disponibilités, les
 * mêmes contrôles que l'assistant d'inscription. Ils ne s'éditaient que
 * dans l'assistant, et `PATCH …/trades` effaçait les métiers à chaque édition des zones : l'API
 * n'écrit plus que les clés présentes. Enregistrés UN PAR UN jusqu'à TCK-2635 : un seul bouton depuis.
 */
export function ProfileServiceProviderSection() {
  const profiles = useMyProfiles();
  const spId = profiles.data?.data.find((p) => p.type === 'service_provider')?.numeric_id ?? null;
  const settings = useApiQuery<ApiResponse<SpSettings>>(
    settingsKey(spId ?? 0),
    `/api/me/profiles/${spId}`,
    { enabled: spId !== null },
  );

  // TCK-3881 (P335.07) — rien seulement quand le compte n'a pas de profil de prestataire ; un chargement ou
  // une panne se disent.
  if (profiles.data && spId === null) return null;
  if (spId !== null && settings.data) {
    return <SpSettingsForm key={settings.data.data.id} id={spId} settings={settings.data.data} />;
  }
  const lectures = [profiles, settings];
  return lectures.some(lectureManquante) ? <EchecDeLecture lectures={lectures} /> : <Skeleton className="h-48 rounded-xl" />;
}

/** Les zones telles que la saisie les envoie : séparées par des virgules, sans vide. */
function zonesSaisies(saisie: string): string[] {
  return saisie.split(',').map((z) => z.trim()).filter(Boolean);
}

function memesListes(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Un tarif saisi tel que l'API le reçoit : vide = `null`. Le champ est un champ texte (ADR-0135) : « 5 000 » vaut 5000. */
function tarif(saisie: string): number | null {
  const chiffres = saisie.replace(/[\s\u202f\u00a0]/g, '');
  return chiffres === '' ? null : Number(chiffres);
}

/** ADR-0135 — le tarif est un champ texte : seuls les chiffres (et l'espace des milliers) entrent, comme sous `type="number"`. */
function chiffresSeuls(saisie: string): string {
  return saisie.replace(/[^\d\s\u202f\u00a0]/g, '');
}

interface SaisieDuPrestataire {
  readonly metiers: string[];
  /** Les champs texte, tels que tapés. */
  readonly zones: string;
  readonly horaire: string;
  readonly visite: string;
  readonly creneaux: AvailabilityState;
}

function saisieDe(settings: SpSettings): SaisieDuPrestataire {
  return {
    metiers: settings.trades,
    zones: settings.intervention_zones.join(', '),
    horaire: settings.hourly_rate !== null ? String(settings.hourly_rate) : '',
    visite: settings.visit_fee !== null ? String(settings.visit_fee) : '',
    creneaux: stateFromSlots(settings.available_slots),
  };
}

/** Deux saisies d'un champ qui partiraient à l'API sous la même forme sont la même. */
function memeSaisie(cle: keyof SaisieDuPrestataire, a: unknown, b: unknown): boolean {
  if (cle === 'metiers') return memesListes(a as string[], b as string[]);
  if (cle === 'zones') return memesListes(zonesSaisies(a as string), zonesSaisies(b as string));
  if (cle === 'creneaux') return JSON.stringify(slotsFromState(a as AvailabilityState)) === JSON.stringify(slotsFromState(b as AvailabilityState));
  return tarif(a as string) === tarif(b as string);
}

/**
 * TCK-2635 — UN formulaire, UN « Enregistrer » (il y en avait un par réglage, quatre à l'écran) :
 * les mêmes contrôles, et à l'enregistrement les mêmes routes — `PATCH …/trades` ne reçoit que les
 * clés modifiées (métiers, zones, tarifs ; l'API n'écrit que les clés présentes), `PATCH
 * …/availability` part seulement si les disponibilités ont changé.
 * TCK-3635 (P303.10) — les réglages relus pendant la saisie (le même compte sur deux appareils) suivent la règle de
 * `lib/saisie-relue`.
 */
function SpSettingsForm({ id, settings }: { readonly id: number; readonly settings: SpSettings }) {
  const t = useTranslations('profile.serviceProvider');
  const idFormulaire = useId();
  const messageErreur = useMessageErreurApi();
  const tMetiers = useTranslations('serviceProviders.onboarding.trades.options');
  const tCreneaux = useTranslations('serviceProviders.onboarding.availability');
  const enregistree = saisieDe(settings);
  const { valeurs, modifies, changees, saisir, reprendre } = useSaisieRelue(enregistree, memeSaisie);
  const [saved, setSaved] = useState(false);

  const metiers = useApiMutation<unknown, TradesPatch>(
    { path: `/api/me/profiles/${id}/trades`, method: 'PATCH' },
    // La saisie se compare aux réglages relus (`useSaisieRelue`) : elle paraîtrait encore à enregistrer.
    { attendreLaRelecture: true, invalidate: [settingsKey(id)] },
  );
  const disponibilites = useApiMutation<unknown, { available_slots: AvailabilitySlot[] }>(
    { path: `/api/me/profiles/${id}/availability`, method: 'PATCH' },
    // La saisie se compare aux réglages relus (`useSaisieRelue`) : elle paraîtrait encore à enregistrer.
    { attendreLaRelecture: true, invalidate: [settingsKey(id)] },
  );

  const patch: TradesPatch = {};
  if (modifies.has('metiers')) patch.trades = valeurs.metiers;
  if (modifies.has('zones')) patch.intervention_zones = zonesSaisies(valeurs.zones);
  if (modifies.has('horaire')) patch.hourly_rate = tarif(valeurs.horaire);
  if (modifies.has('visite')) patch.visit_fee = tarif(valeurs.visite);
  const modifications = modifies.size;

  const creneauxLisibles = DAYS.flatMap((jour) =>
    enregistree.creneaux[jour].map((periode) => `${tCreneaux(`days.${jour}`)} ${tCreneaux(`periods.${periode}.label`)}`),
  ).join(', ');
  const metiersLisibles = TRADE_OPTIONS.filter((m) => enregistree.metiers.includes(m)).map((m) => tMetiers(m)).join(', ');
  const ligneDeRelecture = (cle: keyof SaisieDuPrestataire, champId: string, valeur: string) =>
    changees.has(cle) ? <ValeurChangeeAilleurs valeur={valeur} champId={champId} onReprendre={() => reprendre(cle)} /> : null;
  const enCours = metiers.isPending || disponibilites.isPending;
  const erreur = metiers.error ?? disponibilites.error;

  async function enregistrer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    metiers.reset();
    disponibilites.reset();
    try {
      if (Object.keys(patch).length > 0) await metiers.mutateAsync(patch);
      if (modifies.has('creneaux')) await disponibilites.mutateAsync({ available_slots: slotsFromState(valeurs.creneaux) });
      setSaved(true);
    } catch {
      // L'échec se lit sur la mutation (`erreur`) ; la saisie reste.
    }
  }

  return (
    // TCK-2635 — à nu sous le titre de la section (« Profil professionnel » et son aide) ; le titre de la
    // carte d'avant reste pour l'assistance.
    <section aria-label={t('title')}>
      <form id={idFormulaire} onSubmit={(e) => void enregistrer(e)} className="space-y-6">
        <SettingBlock title={t('trades')}>
          <TradesMultiSelect value={valeurs.metiers} onChange={(v) => saisir('metiers', v)} premiereCaseId="sp-profile-metiers" />
          {ligneDeRelecture('metiers', 'sp-profile-metiers', metiersLisibles)}
        </SettingBlock>

        <SettingBlock title={t('zones')}>
          <Input
            id="sp-profile-zones"
            profil="lieu"
            aria-label={t('zones')}
            value={valeurs.zones}
            placeholder={t('zonesPlaceholder')}
            onChange={(e) => saisir('zones', e.target.value)}
          />
          {ligneDeRelecture('zones', 'sp-profile-zones', enregistree.zones)}
        </SettingBlock>

        <SettingBlock title={t('rates')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sp-profile-hourly" className="mb-1 block text-xs font-semibold text-muted-foreground">
                {t('hourlyRate')}
              </label>
              <Input id="sp-profile-hourly" profil="montant" placeholder={t('hourlyRatePlaceholder')} min={0} value={valeurs.horaire} onChange={(e) => saisir('horaire', chiffresSeuls(e.target.value))} />
              {ligneDeRelecture('horaire', 'sp-profile-hourly', enregistree.horaire)}
            </div>
            <div>
              <label htmlFor="sp-profile-visit" className="mb-1 block text-xs font-semibold text-muted-foreground">
                {t('visitFee')}
              </label>
              <Input id="sp-profile-visit" profil="montant" placeholder={t('visitFeePlaceholder')} min={0} value={valeurs.visite} onChange={(e) => saisir('visite', chiffresSeuls(e.target.value))} />
              {ligneDeRelecture('visite', 'sp-profile-visit', enregistree.visite)}
            </div>
          </div>
        </SettingBlock>

        <SettingBlock title={t('availability')}>
          <AvailabilityGrid value={valeurs.creneaux} onChange={(v) => saisir('creneaux', v)} premiereCaseId="sp-profile-creneaux" />
          {ligneDeRelecture('creneaux', 'sp-profile-creneaux', creneauxLisibles)}
        </SettingBlock>

        <PiedDEnregistrement
          modifications={modifications}
          bouton={
            <Button type="submit" form={idFormulaire} disabled={enCours || modifications === 0}>
              {enCours ? t('saving') : t('save')}
            </Button>
          }
        >
          {saved && modifications === 0 ? <span role="status" className="text-xs text-muted-foreground">{t('saved')}</span> : null}
          {erreur ? <span role="alert" className="text-xs text-destructive">{messageErreur(erreur, t('failed'))}</span> : null}
        </PiedDEnregistrement>
      </form>
    </section>
  );
}

/** Un réglage et son titre ; l'enregistrement est celui du formulaire entier. */
function SettingBlock({ title, children }: { readonly title: string; readonly children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-border pt-4 first-of-type:border-t-0 first-of-type:pt-0">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}
