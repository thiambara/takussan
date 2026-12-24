'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { RecapitulatifDuGeste } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { StatusBadge, type StatusTone } from '@/components/console';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { lireSaisieMontantIa } from '@/lib/format/montant-ia';
import { patchAdminAiUsage } from '@/lib/queries/super-admin';
import { clesDeLIa, optionsDeLIa } from '@/lib/queries/super-admin-ia';
import { cn } from '@/lib/utils';
import type { AdminAiUsagesResponse, AiUsageRow } from '@/types/super-admin';

import { Jauge, partDuPlafond } from './EnTeteDeLIa';
import { exigeUnMotif } from './codes-erreur-appel';
import { etatDeLUsage, usagesEnIncoherence, usagesParDomaine, usagesSansVision, type EtatDUsage } from './incoherences';
import { modelesPourLeRole } from './natures';
import { MarqueSansTarif, MontantIa, NomTechnique, libelleMontantIa, useEffetDeCoupure, useLibelleDUsage, useTelephoneIa } from './pieces';

const SANS_FORCAGE = '';
const TON_PAR_ETAT: Record<EtatDUsage, StatusTone> = { coupe: 'neutral', aucunModele: 'neutral', echoue: 'attention', plafond: 'attention', actif: 'success' };
const GESTE_DE_REGLAGE = 'platform.ai.manage' as const;

/**
 * TCK-3078 — l'onglet Usages : les usages déclarés (`AiUsageRegistry`), **en français et groupés par domaine** (Radar,
 * Copilote du Fil, Recherche, Pages des lieux, Socle), la clé technique en petit sous le libellé ; Rôle ; « Aujourd'hui /
 * plafond » en F CFA (dollars en infobulle) ; État — « Échoue : sans clé » pour un usage actif dont aucun fournisseur
 * n'est prêt.
 *
 * Gestes, tous sous `platform.ai.manage` : **« Couper… » passe par le récapitulatif** (TCK-3070), qui dit ce que la
 * coupure arrête (`superAdmin.ia.usage.<clé>.effetCoupure`) AVANT tout `PATCH` ; « Rétablir » reste un clic sous le
 * second facteur (il rouvre, il ne coupe rien) ; « Réglages » garde le modèle forcé, le plafond, l'aide du défaut et
 * l'équivalent F CFA. Au téléphone : en lignes, en lecture, sans aucun geste.
 */
/**
 * La table des usages reprend la table de la maquette `console-f13-ia` a-1 : `ui/table` ne pose ni marge de cellule ni
 * style d'en-tête ; 13 px, cellules `px-3` (`pl-4`/`pr-4` aux bords), filet sous chaque cellule, en-têtes de 11 px en
 * capitales, petits boutons de ligne de 28 px.
 */
const TABLE_DE_CONSOLE =
  'text-ui [&_tr]:border-0 [&_td]:border-b [&_td]:border-border [&_th]:border-b [&_th]:border-border [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4';
const ENTETE_DE_CONSOLE = 'h-10 hover:bg-transparent [&>th]:text-[0.6875rem] [&>th]:font-semibold [&>th]:tracking-[0.05em] [&>th]:text-muted-foreground [&>th]:uppercase';
const BOUTON_DE_LIGNE = 'h-[1.75rem] gap-1.5 px-2.5 text-detail leading-normal';

const SUFFIXE_XOF = /([\s\u00a0\u202f]*F)[\s\u00a0\u202f]*CFA$/u;
/** « 512 F CFA » → « 512 » ; un montant en dollars (taux absent) reste tel quel. */
function sansUniteXof(montant: string): string {
  return montant.replace(SUFFIXE_XOF, '');
}
/** « 2 000 F CFA » → « 2 000 F ». */
function uniteXofCourte(montant: string): string {
  return montant.replace(SUFFIXE_XOF, '$1');
}

export function AiUsagesPanel() {
  const t = useTranslations('superAdmin.ia.usages');
  const tRoles = useTranslations('superAdmin.pages.ai.roles.names');
  const tIaRoles = useTranslations('superAdmin.ia.roles');
  const tBandeau = useTranslations('superAdmin.ia.bandeau');
  const libelle = useLibelleDUsage();
  const effetDeCoupure = useEffetDeCoupure();
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const queryClient = useQueryClient();
  const telephone = useTelephoneIa();
  const lecteur = usePeutAgir('platform.ai.view');
  const [regle, setRegle] = useState<AiUsageRow | null>(null);
  // P274.04 — le forçage que l'API a refusé faute de motif : le champ s'ouvre pour lui, et pour lui seul.
  const [forcageRefuse, setForcageRefuse] = useState<string | null>(null);
  const [aCouper, setACouper] = useState<AiUsageRow | null>(null);
  const usages = useQuery(optionsDeLIa.usages(lecteur));
  const fournisseurs = useQuery(optionsDeLIa.fournisseurs(lecteur));

  const ecrire = useMutation({
    mutationFn: ({ key, payload }: { key: string; payload: Parameters<typeof patchAdminAiUsage>[1] }) =>
      avecGardeDoubleFacteur(() => patchAdminAiUsage(key, payload), garde),
    onSuccess: (data) => {
      queryClient.setQueryData(clesDeLIa.usages(), data);
      setRegle(null);
      setForcageRefuse(null);
    },
    onError: (e, { payload }) => {
      if (exigeUnMotif(e)) setForcageRefuse(`${payload.forced_provider}/${payload.forced_model}`);
    },
  });
  const erreur = ecrire.isError ? messageErreur(ecrire.error, t('echec')) : null;

  const taux = usages.data?.meta.usd_to_xof;
  const lignes = usages.data?.data ?? [];
  const incoherences = new Map(usagesEnIncoherence(lignes, fournisseurs.data?.data ?? []).map((i) => [i.usage.key, i]));
  const sansVision = new Set(usagesSansVision(lignes, fournisseurs.data?.data ?? []).map((u) => u.key));
  // P274.07 — un usage à captures joue deux rôles : les deux se lisent.
  const rolesJoues = (u: AiUsageRow) => (u.played_roles ?? [{ role: u.role }]).map((r) => tRoles(r.role)).join(', ');
  const pannePartielle = (u: AiUsageRow) => (sansVision.has(u.key) ? <span className="mt-1 block text-detail whitespace-normal text-warning">{tBandeau('sansVision')}</span> : null);
  const groupes = usagesParDomaine(lignes);
  const optionsPour = (role: AiUsageRow['role']) => (fournisseurs.data?.data ?? [])
    .filter((p) => p.selectable)
    .flatMap((p) => modelesPourLeRole(p, role).map((m) => ({ value: `${p.key}/${m}`, label: `${p.legal_name} · ${m}` })));

  const etatDe = (u: AiUsageRow) => etatDeLUsage(u, fournisseurs.data?.data ?? []);
  const libelleDEtat = (u: AiUsageRow): string => {
    switch (etatDe(u)) {
      case 'coupe': return t('etatCoupe');
      case 'aucunModele': return tIaRoles('etatAucun');
      case 'echoue': return incoherences.get(u.key)?.cleAbsente ? (telephone ? t('echoueTelephone') : t('etatEchoue')) : t('echoueNonPret');
      case 'plafond': return t('etatPlafond');
      case 'actif': return t('etatActif');
    }
  };
  const etat = (u: AiUsageRow) => <StatusBadge label={libelleDEtat(u)} tone={TON_PAR_ETAT[etatDe(u)]} />;

  const nomDeLUsage = (u: AiUsageRow) => {
    const lu = libelle(u.key);
    return (
      <span className="block min-w-0">
        <span className="block truncate font-medium leading-tight">{lu}</span>
        {lu !== u.key ? <NomTechnique>{u.key}</NomTechnique> : null}
      </span>
    );
  };

  const depense = (u: AiUsageRow) => {
    const part = partDuPlafond(u.spent_today_usd, u.daily_budget_usd);
    return (
      <span className="flex items-center gap-2.5">
        {part !== null ? <Jauge part={part} className="w-16 flex-none" /> : null}
        <span className="whitespace-nowrap tabular-nums">
          <MontantIa usd={u.spent_today_usd} taux={taux} />{' '}
          <span className="text-muted-foreground">
            / {u.daily_budget_usd === null ? t('sansPlafond') : <MontantIa usd={u.daily_budget_usd} taux={taux} />}
          </span>
        </span>
      </span>
    );
  };

  const contenu = telephone ? (
    <div className="-mx-4 space-y-0" data-testid="usages-au-telephone">
      {groupes.map((g) => (
        <section key={g.domaine} aria-label={t(`domaines.${g.domaine}`)}>
          <p className="px-4 pt-4 pb-1.5 text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t(`domaines.${g.domaine}`)}</p>
          <ul className="divide-y divide-border border-y border-border bg-card">
            {g.usages.map((u) => (
              <li key={u.key} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.9375rem] leading-snug font-semibold">{libelle(u.key)}</span>
                  <span className={cn('block text-[0.8125rem]', TON_PAR_ETAT[etatDe(u)] === 'attention' ? 'text-warning' : 'text-muted-foreground')}>
                    {etatDe(u) === 'actif' ? rolesJoues(u) : libelleDEtat(u)}
                  </span>
                  {pannePartielle(u)}
                  <MarqueSansTarif modeles={u.unpriced} />
                </span>
                {/* Maquette `TelUsages` : la dépense en chiffre seul, l'unité une fois, sous le plafond (« 512 » / « / 2 000 F »). */}
                <span className="flex-none text-right text-[0.875rem] tabular-nums">
                  <span className="whitespace-nowrap" title={libelleMontantIa(u.spent_today_usd, taux)} data-montant-ia="">
                    {sansUniteXof(libelleMontantIa(u.spent_today_usd, taux))}
                  </span>
                  <span className="block text-detail text-muted-foreground">
                    / {u.daily_budget_usd === null ? t('sansPlafond') : uniteXofCourte(libelleMontantIa(u.daily_budget_usd, taux))}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="p-4 text-[0.8125rem] text-muted-foreground">{t('auBureau')}</p>
    </div>
  ) : (
    <Table className={cn('min-w-[56rem] table-fixed', TABLE_DE_CONSOLE)} aria-label={t('legende')}>
      <TableHeader>
        <TableRow className={ENTETE_DE_CONSOLE}>
          <TableHead>{t('colonnes.usage')}</TableHead>
          <TableHead className="w-[9.375rem]">{t('colonnes.role')}</TableHead>
          <TableHead className="w-[13.125rem]">{t('colonnes.aujourdhui')}</TableHead>
          <TableHead className="w-[12.5rem]">{t('colonnes.etat')}</TableHead>
          <TableHead className="w-[11.25rem]"><span className="sr-only">{t('colonnes.actions')}</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groupes.map((g) => [
          <TableRow key={`domaine-${g.domaine}`} className="h-[2rem] bg-muted/40 hover:bg-muted/40">
            <TableCell colSpan={5} className="py-0 text-detail font-semibold tracking-[0.05em] text-muted-foreground uppercase">
              {t(`domaines.${g.domaine}`)}
            </TableCell>
          </TableRow>,
          ...g.usages.map((u) => (
            <TableRow key={u.key} data-usage={u.key} className={cn('h-[3rem]', (incoherences.has(u.key) || sansVision.has(u.key)) && 'bg-warning/[0.07]')}>
              <TableCell className="max-w-0">{nomDeLUsage(u)}</TableCell>
              <TableCell className="text-muted-foreground">
                {rolesJoues(u)}
                {u.forced ? <span className="block text-detail">{t('force', { modele: u.forced.model })}</span> : null}
              </TableCell>
              <TableCell>{depense(u)}</TableCell>
              <TableCell>{etat(u)}{pannePartielle(u)}<MarqueSansTarif modeles={u.unpriced} /></TableCell>
              <TableCell className="text-right">
                <Geste geste={GESTE_DE_REGLAGE}>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" className={BOUTON_DE_LIGNE} onClick={() => { ecrire.reset(); setRegle(u); }}>{t('reglages')}</Button>
                    {u.enabled ? (
                      <Button size="sm" variant="outline" className={BOUTON_DE_LIGNE} onClick={() => setACouper(u)}>{t('couper')}</Button>
                    ) : (
                      <Button size="sm" variant="outline" className={BOUTON_DE_LIGNE} disabled={ecrire.isPending} onClick={() => ecrire.mutate({ key: u.key, payload: { enabled: true } })}>
                        {t('retablir')}
                      </Button>
                    )}
                  </div>
                </Geste>
              </TableCell>
            </TableRow>
          )),
        ])}
      </TableBody>
    </Table>
  );

  return (
    <div className="space-y-4 max-md:pt-5" data-testid="onglet-usages">
      {erreur && !regle ? <p className="text-sm text-destructive" role="alert">{erreur}</p> : null}
      <EtatDeLecture chargement={usages.isPending && lecteur} erreur={usages.error} donnee={usages.data} onRetry={() => void usages.refetch()} quoi="liste" panne="ia">
        {contenu}
      </EtatDeLecture>
      {telephone ? null : <p className="text-detail text-muted-foreground">{t('aide')}</p>}

      {regle ? (
        <ReglagesDeLUsage
          row={regle}
          titre={libelle(regle.key)}
          taux={taux}
          options={optionsPour(regle.role)}
          optionsError={fournisseurs.isError ? t('fournisseursIllisibles', { message: messageErreur(fournisseurs.error) }) : null}
          pending={ecrire.isPending}
          error={erreur}
          forcageRefuse={forcageRefuse}
          onClose={() => { ecrire.reset(); setRegle(null); setForcageRefuse(null); }}
          onSave={(payload) => ecrire.mutate({ key: regle.key, payload })}
        />
      ) : null}

      <RecapitulatifDuGeste<AdminAiUsagesResponse>
        ouvert={aCouper !== null}
        surChangementOuvert={(o) => { if (!o) setACouper(null); }}
        titre={aCouper ? t('recapCouper.titre', { usage: libelle(aCouper.key) }) : ''}
        largeur={540}
        effet={
          aCouper ? (
            <p>
              {effetDeCoupure(aCouper.key) ?? t('recapCouper.effetGenerique', { usage: libelle(aCouper.key) })}{' '}
              {aCouper.daily_budget_usd !== null
                ? t('recapCouper.aujourdhui', { depense: libelleMontantIa(aCouper.spent_today_usd, taux), plafond: libelleMontantIa(aCouper.daily_budget_usd, taux) })
                : t('recapCouper.aujourdhuiSansPlafond', { depense: libelleMontantIa(aCouper.spent_today_usd, taux) })}
            </p>
          ) : null
        }
        libelleConfirmer={t('recapCouper.verbe')}
        libelleRenoncer={t('recapCouper.renoncer')}
        ton="destructive"
        repliDErreur={t('echec')}
        surConfirmer={() => patchAdminAiUsage((aCouper as AiUsageRow).key, { enabled: false })}
        surSucces={(donnees) => {
          queryClient.setQueryData(clesDeLIa.usages(), donnees);
        }}
      />
    </div>
  );
}

function ReglagesDeLUsage({ row, titre, taux, options, optionsError, pending, error, forcageRefuse, onClose, onSave }: {
  readonly row: AiUsageRow;
  readonly titre: string;
  readonly taux: string | undefined;
  readonly options: { value: string; label: string }[];
  readonly optionsError: string | null;
  readonly pending: boolean;
  readonly error: string | null;
  readonly forcageRefuse: string | null;
  readonly onClose: () => void;
  readonly onSave: (payload: Parameters<typeof patchAdminAiUsage>[1]) => void;
}) {
  const t = useTranslations('superAdmin.pages.ai.usages');
  const tMotif = useTranslations('superAdmin.pages.ai.chain');
  const [motif, setMotif] = useState('');
  const forcageInitial = row.forced ? `${row.forced.provider}/${row.forced.model}` : SANS_FORCAGE;
  const [forced, setForced] = useState(forcageInitial);
  const motifRequis = forcageRefuse !== null && forced === forcageRefuse;
  // `daily_budget_usd` est le plafond EFFECTIF : le défaut du code quand rien n'est posé. Pré-remplir le
  // champ avec lui et le renvoyer à chaque enregistrement épinglerait le défaut en surcharge ; on ne
  // montre donc que la surcharge réelle, et on n'envoie le plafond que s'il a été touché.
  const surcharge = row.daily_budget_usd !== null && row.daily_budget_usd !== row.default_daily_budget_usd;
  const [budget, setBudget] = useState(surcharge ? (row.daily_budget_usd ?? '') : '');
  const [budgetTouched, setBudgetTouched] = useState(false);
  // Une chaîne décimale et non un nombre (ADR-0086) : `null` ici refuse la saisie, `''` retire le plafond.
  const plafondLu = budget.trim() === '' ? null : lireSaisieMontantIa(budget);
  const saisieInvalide = budget.trim() !== '' && plafondLu === null;
  const equivalent = plafondLu !== null ? libelleMontantIa(plafondLu, taux) : null;
  // TCK-2450 — un forçage devenu non sélectionnable reste lisible : l'API accepte qu'il soit gardé, sans le faire appeler.
  const forcageAbsent = row.forced !== null && !options.some((o) => o.value === forcageInitial);
  const items = [{ value: SANS_FORCAGE, label: t('noForcedModel') }, ...options, ...(forcageAbsent ? [{ value: forcageInitial, label: forcageInitial }] : [])];

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle className="pr-6 break-words">{titre}</DialogTitle>
          {titre !== row.key ? <NomTechnique>{row.key}</NomTechnique> : null}
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label id="forced-model">{t('forcedModel')}</Label>
            <Select value={forced} onValueChange={(v) => setForced(v ?? SANS_FORCAGE)} items={items}>
              <SelectTrigger className="w-full min-w-0" aria-labelledby="forced-model"><SelectValue /></SelectTrigger>
              <SelectContent>{items.map((o) => <SelectItem key={o.value || 'role'} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            {optionsError ? <p className="text-sm text-destructive" role="alert">{optionsError}</p> : null}
          </div>
          {motifRequis ? (
            <div className="space-y-1">
              <Label htmlFor="forced-reason">{tMotif('overrideReason')}</Label>
              <Textarea profil="texte-long" placeholder={tMotif('overrideReasonPlaceholder')} id="forced-reason" value={motif} maxLength={500} onChange={(e) => setMotif(e.target.value)} />
              <p className="text-xs text-muted-foreground">{tMotif('overrideHint')}</p>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="daily-budget">{t('dailyBudget')}</Label>
            <Input
              profil="decimal"
              id="daily-budget"
              value={budget}
              placeholder={row.default_daily_budget_usd ?? undefined}
              aria-invalid={saisieInvalide}
              aria-describedby="daily-budget-hint"
              onChange={(e) => { setBudget(e.target.value); setBudgetTouched(true); }}
            />
            <p id="daily-budget-hint" className="text-xs text-muted-foreground">
              {row.default_daily_budget_usd === null ? t('budgetNoDefaultHint') : t('budgetDefaultHint', { default: libelleMontantIa(row.default_daily_budget_usd, taux) })}
            </p>
            {equivalent !== null ? <p className="text-xs text-muted-foreground">{t('budgetEquivalent', { xof: equivalent })}</p> : null}
            {saisieInvalide ? <p className="text-sm text-destructive" role="alert">{t('budgetInvalid')}</p> : null}
          </div>
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button
            disabled={pending || saisieInvalide || (motifRequis && motif.trim() === '')}
            onClick={() => {
              const [provider, ...model] = forced.split('/');
              onSave({
                // Seulement s'il a changé : un forçage retiré ou sorti de la configuration n'empêche pas d'abaisser le plafond.
                ...(forced !== forcageInitial ? {
                  forced_provider: forced === SANS_FORCAGE ? null : provider,
                  forced_model: forced === SANS_FORCAGE ? null : model.join('/'),
                } : {}),
                ...(motifRequis ? { override_reason: motif.trim() } : {}),
                ...(budgetTouched ? { daily_budget_usd: plafondLu } : {}),
              });
            }}
          >
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
