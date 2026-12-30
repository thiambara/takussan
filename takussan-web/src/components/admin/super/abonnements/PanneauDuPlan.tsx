'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Users, XIcon } from 'lucide-react';

import { Geste, RecapitulatifDuGeste, type ChangementDuGeste } from '@/components/admin/super/briques';
import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { ApiError } from '@/lib/api';
import { lireNombre } from '@/lib/clavier';
import { useFormatteurs, type Formatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { createAdminPlan, deleteAdminPlan, updateAdminPlan } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { Plan, PlanPayload } from '@/types/super-admin';

import { CLE_DES_PLANS, commissionLue, QUOTAS } from './plans';

/**
 * TCK-3046 (décision 8a) — **le panneau d'un plan** : champs LIBELLÉS (nom, code en lecture seule, prix, commission,
 * essai, quotas, description, actif, ordre), la phrase d'impact, puis :
 *
 *  · « Enregistrer… » → le récapitulatif avant / après (`RecapitulatifDuGeste`, « F CFA » en toutes lettres) → le
 *    second facteur. Le `PATCH` ne porte QUE ce qui change, jamais `code` (l'API le refuse, TCK-3045) ; une borne
 *    vidée part à `null` (l'API fusionne `limits` clé par clé : omise, elle resterait) ;
 *  · « Supprimer le plan » grisé ET dit (« 2 agences l'utilisent ») tant que `agencies_count` > 0 ; sinon le
 *    récapitulatif, puis le `DELETE` ; un 409 `plan.in_use` (une agence l'a eu) est dit ;
 *  · « Nouveau plan… » : le même panneau, vide. Les quotas sont SAISIS : aucun n'est inventé, `limits` est absent
 *    du `POST` quand aucun n'est tapé (AC4).
 *
 * ADR-0135 — les nombres sont des champs TEXTE à profil, lus à l'envoi (« 12, » ne s'efface pas). Un prix ou une
 * commission vide MANQUE (il ne devient pas 0 F) ; un nombre illisible bloque le verbe et se dit sous le champ.
 */

type Quotas = Record<(typeof QUOTAS)[number], string>;

/** Les quotas y sont à plat : chacun suit la relecture pour son compte (TCK-3631). */
interface Brouillon extends Quotas {
  readonly label: string;
  readonly code: string;
  readonly prix: string;
  readonly commission: string;
  /** TCK-4098 — le plafond de la commission par paiement, en FCFA ; vide : sans plafond. */
  readonly plafond: string;
  /** Un seul champ pour les deux contrôles : c'est une seule valeur du plan (`trial_days`). */
  readonly essai: { readonly avec: boolean; readonly jours: string };
  readonly description: string;
  readonly actif: boolean;
  readonly ordre: string;
}

const QUOTAS_VIDES: Quotas = { max_active_listings: '', max_agents: '', max_branches: '' };

function brouillonDe(plan: Plan | null): Brouillon {
  if (!plan) {
    return { label: '', code: '', prix: '', commission: '', plafond: '', essai: { avec: false, jours: '' }, ...QUOTAS_VIDES, description: '', actif: true, ordre: '' };
  }
  const quotas = { ...QUOTAS_VIDES };
  for (const cle of QUOTAS) {
    const v = plan.limits?.[cle];
    if (typeof v === 'number') quotas[cle] = String(v);
  }
  return {
    label: plan.label,
    code: plan.code,
    prix: String(Number(plan.monthly_price_xof)),
    commission: String(Number(plan.platform_fee_pct)),
    plafond: typeof plan.platform_fee_cap_xof === 'number' ? String(plan.platform_fee_cap_xof) : '',
    essai: { avec: plan.trial_days > 0, jours: plan.trial_days > 0 ? String(plan.trial_days) : '' },
    ...quotas,
    description: plan.description ?? '',
    actif: plan.is_active,
    ordre: String(plan.sort_order),
  };
}

const VIDE = Symbol('vide');
const ILLISIBLE = Symbol('illisible');
type Lu = number | typeof VIDE | typeof ILLISIBLE;

/** Une saisie lue : vide, illisible, ou un nombre dans ses bornes. */
function lire(saisie: string, { entier = false, milliers = true, max = Number.POSITIVE_INFINITY } = {}): Lu {
  const s = saisie.trim();
  if (s === '') return VIDE;
  const n = lireNombre(s, milliers);
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > max) return ILLISIBLE;
  if (entier && !Number.isInteger(n)) return ILLISIBLE;
  return n;
}

interface Lecture {
  readonly prix: Lu;
  readonly commission: Lu;
  readonly plafond: Lu;
  readonly essai: Lu;
  readonly quotas: Record<(typeof QUOTAS)[number], Lu>;
  readonly ordre: Lu;
}

function lecture(b: Brouillon): Lecture {
  const plafond = lire(b.plafond, { entier: true, max: 999_999_999 });
  return {
    prix: lire(b.prix, { entier: true }),
    commission: lire(b.commission, { milliers: false, max: 100 }),
    // Un plafond de 0 ne se saisit pas : ne rien prélever, c'est un taux de 0 %.
    plafond: plafond === 0 ? ILLISIBLE : plafond,
    essai: b.essai.avec ? lire(b.essai.jours, { entier: true, max: 365 }) : 0,
    quotas: {
      max_active_listings: lire(b.max_active_listings, { entier: true }),
      max_agents: lire(b.max_agents, { entier: true }),
      max_branches: lire(b.max_branches, { entier: true }),
    },
    ordre: lire(b.ordre, { entier: true, max: 65535 }),
  };
}

const nombre = (l: Lu): l is number => typeof l === 'number';

/** Deux saisies d'un champ disent-elles la même valeur ? « 60 000 » et « 60000 » oui ; deux saisies illisibles, non. */
function memeSaisie(cle: keyof Brouillon, a: Brouillon[keyof Brouillon], b: Brouillon[keyof Brouillon]): boolean {
  const valeur = (v: Brouillon[keyof Brouillon]) => {
    if (typeof v === 'boolean') return v;
    if (typeof v !== 'string') {
      const lu = v.avec ? lire(v.jours, { entier: true, max: 365 }) : 0;
      return nombre(lu) ? lu : `avec ${v.jours.trim()}`;
    }
    if (cle === 'label' || cle === 'code' || cle === 'description') return v.trim();
    const lu = lire(v, { milliers: cle !== 'commission' });
    return nombre(lu) ? lu : v.trim();
  };
  return valeur(a) === valeur(b);
}

/** Le brouillon est-il envoyable ? Nom, code, prix et commission présents ; rien d'illisible ; essai d'au moins 1 jour. */
function envoyable(b: Brouillon, l: Lecture, nouveau: boolean): boolean {
  if (b.label.trim() === '' || (nouveau && b.code.trim() === '')) return false;
  if (!nombre(l.prix) || !nombre(l.commission) || l.plafond === ILLISIBLE) return false;
  if (b.essai.avec && !(nombre(l.essai) && l.essai >= 1)) return false;
  if (Object.values(l.quotas).some((q) => q === ILLISIBLE)) return false;
  return l.ordre !== ILLISIBLE;
}

/** Le corps du `POST` : les quotas tapés seuls, `limits` absent sans aucun (AC4) ; les défauts de l'API sinon. */
export function corpsDeCreation(b: Brouillon, l: Lecture): Required<Pick<PlanPayload, 'code' | 'label' | 'monthly_price_xof' | 'platform_fee_pct'>> & PlanPayload {
  const limits: Record<string, number> = {};
  for (const cle of QUOTAS) {
    const q = l.quotas[cle];
    if (nombre(q)) limits[cle] = q;
  }
  return {
    code: b.code.trim(),
    label: b.label.trim(),
    monthly_price_xof: nombre(l.prix) ? l.prix : 0,
    platform_fee_pct: nombre(l.commission) ? l.commission : 0,
    ...(nombre(l.plafond) ? { platform_fee_cap_xof: l.plafond } : {}),
    ...(b.description.trim() ? { description: b.description.trim() } : {}),
    ...(nombre(l.essai) && l.essai > 0 ? { trial_days: l.essai } : {}),
    ...(Object.keys(limits).length > 0 ? { limits } : {}),
    is_active: b.actif,
    ...(nombre(l.ordre) ? { sort_order: l.ordre } : {}),
  };
}

/** Le corps du `PATCH` : ce qui change, et rien d'autre — jamais `code`. */
export function corpsDeModification(plan: Plan, b: Brouillon, l: Lecture): PlanPayload {
  const corps: PlanPayload = {};
  if (b.label.trim() !== plan.label) corps.label = b.label.trim();
  const description = b.description.trim() || null;
  if (description !== (plan.description ?? null)) corps.description = description;
  if (nombre(l.prix) && l.prix !== Number(plan.monthly_price_xof)) corps.monthly_price_xof = l.prix;
  if (nombre(l.commission) && l.commission !== Number(plan.platform_fee_pct)) corps.platform_fee_pct = l.commission;
  const plafond = nombre(l.plafond) ? l.plafond : null;
  if (l.plafond !== ILLISIBLE && plafond !== (plan.platform_fee_cap_xof ?? null)) corps.platform_fee_cap_xof = plafond;
  const essai = nombre(l.essai) ? l.essai : plan.trial_days;
  if (essai !== plan.trial_days) corps.trial_days = essai;
  const limits: Record<string, number | null> = {};
  for (const cle of QUOTAS) {
    const q = l.quotas[cle];
    const apres = nombre(q) ? q : null;
    const avant = typeof plan.limits?.[cle] === 'number' ? plan.limits[cle] : null;
    if (q !== ILLISIBLE && apres !== avant) limits[cle] = apres;
  }
  if (Object.keys(limits).length > 0) corps.limits = limits;
  if (b.actif !== plan.is_active) corps.is_active = b.actif;
  if (nombre(l.ordre) && l.ordre !== plan.sort_order) corps.sort_order = l.ordre;
  return corps;
}

interface PanneauDuPlanProps {
  /** `null` : « Nouveau plan… ». */
  readonly plan: Plan | null;
  /** Ferme sans demander : « Annuler », et une suppression réussie. */
  readonly surFermer: () => void;
  /** Échap et la croix : demande d'abord si un champ est modifié. Sans lui, ferme. */
  readonly surQuitter?: () => void;
  /** Combien de champs sont modifiés, valeur illisible comprise ; `0` au démontage. À passer stable. */
  readonly onModifies?: (nombre: number) => void;
}

type GesteOuvert = 'enregistrer' | 'creer' | 'supprimer' | null;

export function PanneauDuPlan({ plan, surFermer, surQuitter = surFermer, onModifies }: PanneauDuPlanProps) {
  const t = useTranslations('superAdmin.abonnements.panneau');
  const tPlans = useTranslations('superAdmin.abonnements.plans');
  const tRecap = useTranslations('superAdmin.abonnements.recap');
  const fmt = useFormatteurs();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { remplacer } = useVueDansLUrl();
  const titre = useRef<HTMLHeadingElement>(null);
  const id = useId();
  // TCK-3631 (P303.03) — un champ changé par un collègue suit la relecture s'il n'est pas touché : gardé, il se
  // présenterait comme « modifié », avec l'ancien prix prêt à partir.
  const saisie = useSaisieRelue(brouillonDe(plan), memeSaisie);
  const b = saisie.valeurs;
  const [ouvert, setOuvert] = useState<GesteOuvert>(null);
  const [enUsage, setEnUsage] = useState(false);

  const nouveau = plan === null;
  const l = lecture(b);
  const pret = envoyable(b, l, nouveau);
  const corps = plan ? corpsDeModification(plan, b, l) : null;
  const modifie = corps !== null && Object.keys(corps).length > 0;
  const agences = plan?.agencies_count ?? 0;
  const negociees = plan?.fee_override_count ?? 0;

  useEffect(() => {
    titre.current?.focus();
  }, []);
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      surQuitter();
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, [surQuitter]);
  const nombreDeModifies = saisie.modifies.size;
  useEffect(() => {
    onModifies?.(nombreDeModifies);
    return () => onModifies?.(0);
  }, [onModifies, nombreDeModifies]);

  const changer = saisie.saisir;
  const invalider = () => queryClient.invalidateQueries({ queryKey: CLE_DES_PLANS });

  const essaiLu = (jours: number) => (jours > 0 ? tPlans('essaiJours', { count: jours }) : tPlans('sansEssai'));
  const quotasDe = (q: Record<string, number | null | undefined>) =>
    QUOTAS.map((cle) => (typeof q[cle] === 'number' ? fmt.nombre(q[cle] as number) : tPlans('sansLimite'))).join(' · ');

  const changements: ChangementDuGeste[] = plan && corps ? changementsDe(plan, corps, { fmt, tRecap, tPlans, essaiLu, quotasDe }) : [];
  const nom = b.label.trim() || plan?.label || '';
  const effetEnregistrer =
    plan && corps?.platform_fee_pct !== undefined ? (
      <>
        {/* Toutes les agences du plan ont une commission négociée : aucune ne paiera la nouvelle. */}
        {agences > 0 && agences === negociees ? (
          <p>
            {tRecap('enregistrer.effetCommissionNegociees', {
              count: agences,
              avant: commissionLue(plan.platform_fee_pct, fmt),
              apres: commissionLue(corps.platform_fee_pct, fmt),
            })}
          </p>
        ) : (
          <>
            <p>
              {tRecap('enregistrer.effetCommission', {
                count: agences - negociees,
                avant: commissionLue(plan.platform_fee_pct, fmt),
                apres: commissionLue(corps.platform_fee_pct, fmt),
              })}
            </p>
            {negociees > 0 ? <p className="mt-1 text-muted-foreground">{t('negociees', { count: negociees })}</p> : null}
          </>
        )}
      </>
    ) : (
      <p>{tRecap('enregistrer.effet', { count: agences })}</p>
    );

  const champ = (cle: string) => `${id}-${cle}`;
  const erreur = (lu: Lu) => (lu === ILLISIBLE ? <p className="mt-1 text-detail text-destructive">{t('champs.illisible')}</p> : null);

  /** Sous un champ touché, la valeur que le plan a prise entre-temps, telle que la table la dit. */
  const conflit = (cle: keyof Brouillon, champId: string, valeur: string) =>
    saisie.changees.has(cle) ? <ValeurChangeeAilleurs valeur={valeur} champId={champ(champId)} onReprendre={() => saisie.reprendre(cle)} /> : null;

  return (
    <aside
      aria-labelledby={champ('titre')}
      data-testid="panneau-plan"
      className="flex w-full min-w-0 flex-col rounded-xl border border-border bg-card xl:sticky xl:top-4 xl:max-h-[calc(100dvh-8rem)] xl:w-[28.75rem] xl:flex-none xl:self-start"
    >
      <div className="flex flex-none items-start gap-2 border-b border-border py-3.5 pl-5 pr-3">
        <div className="min-w-0 flex-1">
          <h2
            ref={titre}
            id={champ('titre')}
            tabIndex={-1}
            className="truncate rounded-sm text-action font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            {plan ? t('titre', { nom: plan.label }) : t('titreNouveau')}
          </h2>
          {plan ? (
            <p className="mt-0.5 text-[0.8125rem] tabular-nums text-muted-foreground">
              {t('sousTitre', {
                agences: tPlans('telephone.agences', { count: agences }),
                prix: Number(plan.monthly_price_xof) === 0 ? tPlans('gratuit') : fmt.montantCourt(Number(plan.monthly_price_xof), 'XOF'),
              })}
              {modifie ? <span className="text-primary"> · {t('modifie')}</span> : null}
            </p>
          ) : null}
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-8 flex-none text-foreground" onClick={surQuitter}>
          <XIcon className="size-5" aria-hidden="true" />
          <span className="sr-only">{t('fermer')}</span>
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <Champ id={champ('nom')} libelle={t('champs.nom')}>
            <Input id={champ('nom')} profil="mots" placeholder={t('champs.nomExemple')} value={b.label} onChange={(e) => changer('label', e.target.value)} />
            {conflit('label', 'nom', plan?.label ?? '')}
          </Champ>
          <Champ id={champ('code')} libelle={t('champs.code')} aide={nouveau ? t('champs.codeAideNouveau') : t('champs.codeAide')}>
            <Input
              id={champ('code')}
              profil="reference"
              placeholder={t('champs.codeExemple')}
              value={b.code}
              readOnly={!nouveau}
              className={cn(!nouveau && 'bg-muted/50 text-muted-foreground')}
              onChange={(e) => changer('code', e.target.value)}
            />
          </Champ>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Champ id={champ('prix')} libelle={t('champs.prix')} suffixe="F">
            <Input id={champ('prix')} profil="montant" placeholder={t('champs.prixExemple')} value={b.prix} onChange={(e) => changer('prix', e.target.value)} />
            {erreur(l.prix)}
            {conflit('prix', 'prix', Number(plan?.monthly_price_xof) === 0 ? tPlans('gratuit') : fmt.montantCourt(Number(plan?.monthly_price_xof), 'XOF'))}
          </Champ>
          <Champ
            id={champ('commission')}
            libelle={t('champs.commission')}
            suffixe="%"
            aide={plan && !saisie.changees.has('commission') && nombre(l.commission) && l.commission !== Number(plan.platform_fee_pct) ? (
              <span className="font-medium text-primary">{t('champs.etait', { valeur: commissionLue(plan.platform_fee_pct, fmt) })}</span>
            ) : undefined}
          >
            <Input id={champ('commission')} profil="decimal" placeholder={t('champs.commissionExemple')} value={b.commission} onChange={(e) => changer('commission', e.target.value)} />
            {erreur(l.commission)}
            {conflit('commission', 'commission', commissionLue(plan?.platform_fee_pct, fmt))}
          </Champ>
        </div>
        <Champ id={champ('plafond')} libelle={t('champs.plafond')} suffixe="F" aide={t('champs.plafondAide')}>
          <Input id={champ('plafond')} profil="montant" placeholder={t('champs.plafondExemple')} value={b.plafond} onChange={(e) => changer('plafond', e.target.value)} />
          {l.plafond === ILLISIBLE ? <p className="mt-1 text-detail text-destructive">{t('champs.plafondRefus')}</p> : null}
          {conflit('plafond', 'plafond', typeof plan?.platform_fee_cap_xof === 'number' ? fmt.montantCourt(plan.platform_fee_cap_xof, 'XOF') : t('champs.sansPlafond'))}
        </Champ>

        <div className="space-y-2">
          <span className="block text-[0.8125rem] font-medium" id={champ('essai-groupe')}>{t('champs.essai')}</span>
          <RadioGroup
            aria-labelledby={champ('essai-groupe')}
            value={b.essai.avec ? 'avec' : 'sans'}
            onValueChange={(v) => changer('essai', { ...b.essai, avec: v === 'avec' })}
            className="flex flex-wrap gap-4"
          >
            <label className="flex items-center gap-2 text-[0.8125rem] font-medium">
              <Radio id={champ('essai-sans')} value="sans" />
              {t('champs.sansEssai')}
            </label>
            <label className="flex items-center gap-2 text-[0.8125rem] font-medium">
              <Radio id={champ('essai-avec')} value="avec" />
              {t('champs.avecEssai')}
            </label>
          </RadioGroup>
          {b.essai.avec ? (
            <Champ id={champ('essai')} libelle={t('champs.essaiJours')}>
              <Input id={champ('essai')} profil="entier" placeholder={t('champs.essaiExemple')} value={b.essai.jours} onChange={(e) => changer('essai', { ...b.essai, jours: e.target.value })} className="w-[8rem]" />
              {erreur(l.essai)}
            </Champ>
          ) : null}
          {/* Le focus va au choix relu : le champ des jours n'est pas encore monté quand la reprise rouvre l'essai. */}
          {conflit('essai', (plan?.trial_days ?? 0) > 0 ? 'essai-avec' : 'essai-sans', essaiLu(plan?.trial_days ?? 0))}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-[0.8125rem] font-medium">{t('champs.quotas')}</legend>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['max_active_listings', 'annonces'],
                ['max_agents', 'agents'],
                ['max_branches', 'agences'],
              ] as const
            ).map(([cle, libelle]) => (
              <Champ key={cle} id={champ(cle)} libelle={t(`champs.${libelle}`)} discret>
                <Input
                  id={champ(cle)}
                  profil="entier"
                  placeholder={t(`champs.${libelle}Exemple`)}
                  value={b[cle]}
                  onChange={(e) => changer(cle, e.target.value)}
                  data-testid={`plan-quota-${cle}`}
                />
                {erreur(l.quotas[cle])}
                {conflit(cle, cle, typeof plan?.limits?.[cle] === 'number' ? fmt.nombre(plan.limits[cle]) : tPlans('sansLimite'))}
              </Champ>
            ))}
          </div>
          <p className="text-detail text-muted-foreground">{t('champs.quotasAide')}</p>
        </fieldset>

        <Champ id={champ('description')} libelle={t('champs.description')}>
          <Textarea
            id={champ('description')}
            profil="message"
            rows={2}
            placeholder={t('champs.descriptionExemple')}
            value={b.description}
            onChange={(e) => changer('description', e.target.value)}
          />
          {conflit('description', 'description', plan?.description ?? '')}
        </Champ>

        <div className="grid grid-cols-[1fr_8rem] items-end gap-3">
          <label className="flex min-h-10 items-center gap-2.5 text-sm">
            <Switch checked={b.actif} onCheckedChange={(v) => changer('actif', v)} />
            <span>
              {t('champs.actif')} <span className="text-muted-foreground">· {t('champs.actifAide')}</span>
            </span>
          </label>
          <Champ id={champ('ordre')} libelle={t('champs.ordre')}>
            <Input id={champ('ordre')} profil="entier" placeholder={t('champs.ordreExemple')} value={b.ordre} onChange={(e) => changer('ordre', e.target.value)} />
            {erreur(l.ordre)}
            {conflit('ordre', 'ordre', fmt.nombre(plan?.sort_order ?? 0))}
          </Champ>
        </div>

        {plan ? (
          <div className="rounded-lg border border-warning/30 bg-warning/[0.06] px-3.5 py-3 text-[0.8125rem] leading-snug" data-testid="plan-impact">
            <p className="flex items-start gap-1.5 font-semibold">
              <Users className="mt-0.5 size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
              {t('impact', { count: agences })}
            </p>
            {negociees > 0 ? <p className="mt-1 text-encre-douce">{t('negociees', { count: negociees })}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-none items-center gap-2 border-t border-border px-5 py-3">
        {plan ? (
          <Geste geste={GESTE_SUPER_ADMIN}>
            <span className="mr-auto flex flex-col">
              <Button
                type="button"
                variant="ghost"
                className="h-7 justify-start px-0 text-[0.8125rem] text-destructive hover:bg-transparent hover:underline disabled:text-muted-foreground"
                disabled={agences > 0}
                aria-describedby={agences > 0 ? champ('supprimer-bloque') : undefined}
                onClick={() => {
                  setEnUsage(false);
                  setOuvert('supprimer');
                }}
              >
                {t('supprimer')}
              </Button>
              {agences > 0 ? (
                <span id={champ('supprimer-bloque')} className="text-[0.6875rem] text-muted-foreground" data-testid="plan-supprimer-bloque">
                  {t('supprimerBloque', { count: agences })}
                </span>
              ) : null}
            </span>
          </Geste>
        ) : (
          <span className="mr-auto" />
        )}
        <Button type="button" variant="ghost" onClick={surFermer}>
          {t('annuler')}
        </Button>
        <Geste geste={GESTE_SUPER_ADMIN}>
          {plan ? (
            <Button type="button" disabled={!pret || !modifie} onClick={() => setOuvert('enregistrer')} data-testid="plan-enregistrer">
              {t('enregistrer')}
            </Button>
          ) : (
            <Button type="button" disabled={!pret} onClick={() => setOuvert('creer')} data-testid="plan-creer">
              {t('creer')}
            </Button>
          )}
        </Geste>
      </div>

      {plan && corps ? (
        <RecapitulatifDuGeste
          ouvert={ouvert === 'enregistrer'}
          surChangementOuvert={(o) => setOuvert(o ? 'enregistrer' : null)}
          titre={tRecap('enregistrer.titre', { nom })}
          sousTitre={tRecap('enregistrer.sousTitre', { count: agences })}
          effet={effetEnregistrer}
          changements={changements}
          libelleConfirmer={tRecap('enregistrer.verbe')}
          libelleRenoncer={tRecap('enregistrer.renoncer')}
          ton="primary"
          confirmerInactif={!pret || !modifie}
          surConfirmer={() => updateAdminPlan(plan.id, corps)}
          surSucces={async () => {
            toast.add({ title: tRecap('enregistrer.succes', { nom }), type: 'success' });
            await invalider();
          }}
        />
      ) : null}
      {nouveau ? (
        <RecapitulatifDuGeste
          ouvert={ouvert === 'creer'}
          surChangementOuvert={(o) => setOuvert(o ? 'creer' : null)}
          titre={tRecap('creer.titre', { nom })}
          effet={
            <p>
              {tRecap('creer.effet', {
                actif: b.actif ? 'oui' : 'non',
                prix: nombre(l.prix) ? fmt.montant(l.prix, 'XOF') : '',
                commission: nombre(l.commission) ? commissionLue(l.commission, fmt) : '',
              })}
            </p>
          }
          libelleConfirmer={tRecap('creer.verbe')}
          libelleRenoncer={tRecap('creer.renoncer')}
          ton="primary"
          confirmerInactif={!pret}
          surConfirmer={() => createAdminPlan(corpsDeCreation(b, l))}
          surSucces={async (reponse) => {
            toast.add({ title: tRecap('creer.succes', { nom }), type: 'success' });
            await invalider();
            remplacer({ plan: reponse.data.id });
          }}
        />
      ) : null}
      {plan ? (
        <RecapitulatifDuGeste
          ouvert={ouvert === 'supprimer'}
          surChangementOuvert={(o) => setOuvert(o ? 'supprimer' : null)}
          titre={tRecap('supprimer.titre', { nom: plan.label })}
          effet={<p>{tRecap('supprimer.effet')}</p>}
          apres={
            enUsage ? (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="plan-en-usage">
                {tRecap('supprimer.enUsage')}
              </p>
            ) : null
          }
          libelleConfirmer={tRecap('supprimer.verbe')}
          libelleRenoncer={tRecap('supprimer.renoncer')}
          ton="destructive"
          confirmerInactif={agences > 0 || enUsage}
          surConfirmer={() => deleteAdminPlan(plan.id)}
          surErreur={(err) => {
            // TCK-3046 — un plan à 0 agence active peut garder des abonnements terminés : l'API refuse (409).
            if (err instanceof ApiError && err.codeMetier === 'plan.in_use') {
              setEnUsage(true);
              return true;
            }
            return false;
          }}
          surSucces={async () => {
            toast.add({ title: tRecap('supprimer.succes', { nom: plan.label }), type: 'success' });
            surFermer();
            await invalider();
          }}
        />
      ) : null}
    </aside>
  );
}

function Champ({
  id,
  libelle,
  aide,
  suffixe,
  discret,
  children,
}: {
  readonly id: string;
  readonly libelle: ReactNode;
  readonly aide?: ReactNode;
  readonly suffixe?: string;
  readonly discret?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={cn('mb-1 block', discret ? 'text-detail text-muted-foreground' : 'text-[0.8125rem] font-medium')}>
        {libelle}
        {suffixe ? <span className="font-normal text-muted-foreground"> ({suffixe})</span> : null}
      </label>
      {children}
      {aide ? <p className="mt-1 text-detail text-muted-foreground">{aide}</p> : null}
    </div>
  );
}

interface OutilsDuRecap {
  readonly fmt: Formatteurs;
  readonly tRecap: ReturnType<typeof useTranslations>;
  readonly tPlans: ReturnType<typeof useTranslations>;
  readonly essaiLu: (jours: number) => string;
  readonly quotasDe: (q: Record<string, number | null | undefined>) => string;
}

/** L'avant / après du récapitulatif : une ligne par champ qui change, montants en « F CFA » (décision 7a). */
function changementsDe(plan: Plan, corps: PlanPayload, { fmt, tRecap, tPlans, essaiLu, quotasDe }: OutilsDuRecap): ChangementDuGeste[] {
  const lignes: ChangementDuGeste[] = [];
  const ligne = (cle: string, avant: ReactNode, apres: ReactNode) => lignes.push({ cle, libelle: tRecap(`champs.${cle}`), avant, apres });
  const montant = (v: number) => (v === 0 ? tPlans('gratuit') : fmt.montant(v, 'XOF'));
  if (corps.platform_fee_pct !== undefined) ligne('commission', commissionLue(plan.platform_fee_pct, fmt), commissionLue(corps.platform_fee_pct, fmt));
  const plafond = (v: number | null | undefined) => (typeof v === 'number' ? fmt.montant(v, 'XOF') : tRecap('sansPlafond'));
  if (corps.platform_fee_cap_xof !== undefined) ligne('plafond', plafond(plan.platform_fee_cap_xof), plafond(corps.platform_fee_cap_xof));
  if (corps.monthly_price_xof !== undefined) ligne('prix', montant(Number(plan.monthly_price_xof)), montant(corps.monthly_price_xof));
  if (corps.trial_days !== undefined) ligne('essai', essaiLu(plan.trial_days), essaiLu(corps.trial_days));
  if (corps.limits !== undefined) ligne('quotas', quotasDe(plan.limits ?? {}), quotasDe({ ...plan.limits, ...corps.limits }));
  if (corps.label !== undefined) ligne('label', plan.label, corps.label);
  if (corps.description !== undefined) ligne('description', plan.description || tRecap('vide'), corps.description || tRecap('vide'));
  if (corps.is_active !== undefined) ligne('actif', plan.is_active ? tPlans('oui') : tPlans('non'), corps.is_active ? tPlans('oui') : tPlans('non'));
  if (corps.sort_order !== undefined) ligne('ordre', fmt.nombre(plan.sort_order), fmt.nombre(corps.sort_order));
  return lignes;
}
