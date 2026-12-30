import { getTranslations } from 'next-intl/server';

import { getMeAction } from '@/app/actions/auth';
import { AgencyDegradedState } from '@/components/dashboard/admin/AgencyDegradedState';
import { MiseEnService } from '@/components/dashboard/admin/MiseEnService';
import { AmorceLectures } from '@/components/providers/AmorceLectures';
import { ChoixDeLAgence } from '@/components/rapports/ChoixDeLAgence';
import { ChoixDeLaPeriode } from '@/components/rapports/ChoixDeLaPeriode';
import { LienDesIndicateurs } from '@/components/rapports/vues/LienDesIndicateurs';
import { PeriodeDuRapport } from '@/components/rapports/vues/pieces';
import { TuilesDuRapport } from '@/components/rapports/TuilesDuRapport';
import { localeDeLaRequete } from '@/i18n/locale-serveur';
import { resolveAgencyOrNull } from '@/lib/access/server-guards';
import { bornesLisibles, moisEnCoursDeLaReponse, moisServiDeLaReponse, periodeALire, type PeriodeDesRapports } from '@/lib/rapports/periode';
import { ongletOuvert } from '@/lib/navigation/rapports';
import { AGENCY_INVITATIONS_COUNT_KEY, fetchPendingInvitationsCount } from '@/lib/queries/agency-queues';
import { fetchThresholdAlerts } from '@/lib/queries/alerts';
import { fetchDashboardAgency } from '@/lib/queries/dashboard-agency';
import type { LectureAmorcee } from '@/lib/queries/lectures-amorcees';
import { unMontantPositif } from '@/lib/format/par-devise';
import { cleMiseEnService, fetchMiseEnService } from '@/lib/queries/mise-en-service';
import { chiffresDeLAgence, etatsDuJourAMarquer, parDevise, seuilsDesAlertes, type ChiffreDuRapport, type SeuilsDesAlertes } from '@/lib/rapports/chiffres';
import { lireLeContexteDesRapports } from '@/lib/rapports/contexte-serveur';
import { apercusDuResume } from '@/lib/rapports/indicateurs';
import { getToken } from '@/lib/session';

import { EquipeDuMois } from './EquipeDuMois';
import { GraphiquesDuRapport } from './GraphiquesDuRapport';
import { devisesDeLaSerie } from './series';

/**
 * TCK-2628 (L2) — la vue d'ensemble de l'admin d'agence (maquette `app-rapports`, « Vue d'ensemble (admin) ») :
 * les chiffres clés (les six, ou les KPI personnalisés de l'agence), chacun un lien ; « Encaissé » et
 * « Occupation » sur 12 mois, une série par graphique ; « Équipe ce mois » quand l'onglet Équipe est ouvert ;
 * « En chiffres », les quatre compteurs de l'ancienne « Activité récente », restés des liens.
 *
 * La carte « Mise en service » (`MiseEnService`, TCK-589) RESTE en tête, hors maquette : le bandeau d'une
 * ligne de l'accueil (`BandeauMiseEnService`, TCK-2622) renvoie ici pour la carte entière, et elle disparaît
 * d'elle-même une fois l'agence prête. Elle et le compte d'invitations sont lus côté serveur et amorcés
 * (TCK-1830), comme sur l'ancienne page. « À traiter » a quitté la page pour l'accueil (`AFaireAdmin`,
 * TCK-2624 : KYC, modération, invitations, impayés). Une lecture qui échoue rend l'état dégradé
 * (`AgencyDegradedState`), la carte de mise en service au-dessus, comme avant.
 *
 * TCK-2791 — `periode` : le mois que l'API résume (« Ce mois · Mois dernier »). Sous « Mois dernier », les états
 * du jour se disent « aujourd'hui », « Équipe » lit le mois servi, et la variation d'« Encaissé » compare ce mois
 * clos au précédent ; le mois en cours, lui, reste celui qui suit le mois servi (`moisEnCoursDeLaReponse`), jamais `period`.
 *
 * TCK-2867 — « 12 mois » (`last_12_months`) : les montants valent pour les douze mois, la tuile « Encaissé » ne dit
 * plus de variation mensuelle, « Équipe » reste le mois en cours (`team-performance` ne lit qu'un mois). La série
 * « Impayés » rejoint le segment du téléphone ; au téléphone, « Agence ▾ » suit la ligne de période.
 */
export async function EnsembleAgence({ periode = 'current_month' }: { readonly periode?: PeriodeDesRapports } = {}) {
  const [t, tActivite, user, contexte, locale] = await Promise.all([
    getTranslations('rapports'),
    getTranslations('dashboard.agencyActivity'),
    getMeAction(),
    lireLeContexteDesRapports(),
    localeDeLaRequete(),
  ]);

  const agencyId = typeof user.agency_id === 'number' ? user.agency_id : null;

  const token = agencyId !== null ? await getToken() : undefined;
  const agence = await lireLAgence(token, agencyId);
  const agencyIsStandard = agence ? agence.kind === 'standard' : undefined;
  // UNE lecture de l'endpoint par affichage (AC3 de TCK-647), séries comprises.
  const [payload, lectures, seuils] = await Promise.all([
    // TCK-2791 — le mois en cours n'écrit rien : la lecture d'avant, à l'identique.
    fetchDashboardAgency({ withTimeseries: true, ...periodeALire(periode) }),
    lecturesDePremierAffichage(token, agencyId, agencyIsStandard),
    ongletOuvert('alertes', contexte) ? lireLesSeuils() : Promise.resolve(undefined),
  ]);
  if (!payload) {
    return (
      <AmorceLectures lectures={lectures}>
        <div className="space-y-7">
          <MiseEnService agencyId={agencyId} />
          <AgencyDegradedState />
        </div>
      </AmorceLectures>
    );
  }

  const data = payload.data;
  const ts = payload.timeseries;
  const moisEnCours = moisEnCoursDeLaReponse(data.period);
  // TCK-2867 — sous « 12 mois », aucun mois servi : ce qui se lit au mois (l'équipe, la variation) prend le mois en cours.
  const moisServi = moisServiDeLaReponse(data.period) ?? moisEnCours;
  const douzeMois = data.period.key === 'last_12_months';
  const etatsDuJour = etatsDuJourAMarquer(data.period);
  const jour = (chemin: string) => (etatsDuJour?.includes(chemin) ? { aujourdhui: true as const } : {});
  const ouvertes = { impayes: ongletOuvert('impayes', contexte), equipe: ongletOuvert('equipe', contexte) };
  const chiffres = chiffresDeLAgence(data, ts ? { months: ts.months, revenue: ts.revenue } : undefined, { moisEnCours, moisServi, etatsDuJour, ouvertes, seuils });

  const penalites = parDevise(data.finance, 'late_fees_outstanding_amount');
  const enChiffres: ChiffreDuRapport[] = [
    { cle: 'bookings', libelle: tActivite('items.bookings.label'), valeur: data.bookings.pending, forme: 'nombre', href: '/app/bookings', ...jour('bookings.pending') },
    { cle: 'maintenance', libelle: tActivite('items.maintenance.label'), valeur: data.maintenance.open, forme: 'nombre', href: '/app/maintenance', ...jour('maintenance.open') },
    { cle: 'customers', libelle: tActivite('items.customers.label'), valeur: data.customers_count, forme: 'nombre', href: '/app/customers', ...jour('customers_count') },
    {
      cle: 'team',
      libelle: tActivite('items.team.label'),
      valeur: data.members_count,
      forme: 'nombre',
      ...((contexte.cheminsAdmin ?? []).includes('/app/agency/team') ? { href: '/app/agency/team' } : {}),
      ...jour('members_count'),
    },
    // Repris des indices de l'ancienne tuile « Revenus du mois » et « Impayés » de l'ancienne vue d'agence : la commission de
    // l'agence sur le mois, et les pénalités de retard à recouvrer quand il y en a. Sans lien : aucune liste ne
    // les détaille pour l'admin (le grand livre des commissions est celui de l'agent, famille 6).
    { cle: 'commission', libelle: douzeMois ? t('commissionsDouzeMois') : t('commissionsDuMois'), valeur: data.finance.commission_month, forme: 'montant', ...parDevise(data.finance, 'commission_month') },
    ...((data.finance.late_fees_outstanding_amount ?? 0) > 0 || unMontantPositif(penalites.montants ?? [])
      ? [
          {
            cle: 'penalites',
            libelle: t('penalitesARecouvrer'),
            valeur: data.finance.late_fees_outstanding_amount ?? 0,
            forme: 'montant' as const,
            ...penalites,
            ...jour('finance.late_fees_outstanding_amount'),
          },
        ]
      : []),
  ];

  return (
    <AmorceLectures lectures={lectures}>
      <div className="space-y-7">
        <div>
          <ChoixDeLaPeriode variante="puces" />
          <div className="flex min-h-11 items-center justify-between gap-3 md:hidden">
            <PeriodeDuRapport periode>{t('periode', bornesLisibles(data.period.start, data.period.end, locale))}</PeriodeDuRapport>
            {contexte.persona === 'admin-agence' && agence?.name ? <ChoixDeLAgence nom={agence.name} variante="ligne" /> : null}
          </div>
        </div>

        {/* TCK-589 — la mise en service en tête : elle disparaît une fois l'agence prête. */}
        <MiseEnService agencyId={agencyId} />

        <section aria-labelledby="rapports-chiffres-cles">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h2 id="rapports-chiffres-cles" className="text-ui font-semibold text-muted-foreground">
              {etatsDuJour ? t('chiffresClesMoisDernier') : douzeMois ? t('chiffresClesDouzeMois') : t('chiffresCles')}
            </h2>
            <LienDesIndicateurs apercus={apercusDuResume(data)} />
          </div>
          <TuilesDuRapport chiffres={chiffres} colonnes={6} visiblesAuTelephone={4} />
        </section>

        {ts ? (
          <GraphiquesDuRapport
            moisEnCours={moisEnCours}
            series={[
              { id: 'encaisse', mois: ts.months, valeurs: ts.revenue, ...devisesDeLaSerie(ts, 'revenue') },
              { id: 'occupation', mois: ts.months, valeurs: ts.occupancy },
              // TCK-2867 — « Impayés » (l'impayé en fin de mois, TCK-2865) : au téléphone, dans le segment (maquette).
              ...(ts.overdue && ts.overdue.length === ts.months.length
                ? [{ id: 'impayes' as const, mois: ts.months, valeurs: ts.overdue, telephoneSeulement: true, ...devisesDeLaSerie(ts, 'overdue') }]
                : []),
            ]}
          />
        ) : null}

        {ouvertes.equipe && agencyId !== null ? (
          <EquipeDuMois agencyId={agencyId} periode={moisServi} moisDernier={data.period.key === 'last_month'} agencyIsStandard={agencyIsStandard} />
        ) : null}

        <section aria-labelledby="rapports-en-chiffres">
          <h2 id="rapports-en-chiffres" className="mb-2.5 text-corps font-semibold">
            {t('enChiffres')}
          </h2>
          <TuilesDuRapport chiffres={enChiffres} />
        </section>
      </div>
    </AmorceLectures>
  );
}

/**
 * TCK-2801 — les seuils des alertes actives (« seuil d'alerte : 10 % » sous « Taux d'impayés »), lus seulement
 * quand la persona ouvre l'onglet Alertes. Un sous-texte : une lecture en échec n'en pose aucun, la vue se rend.
 */
async function lireLesSeuils(): Promise<SeuilsDesAlertes | undefined> {
  try {
    const alertes = await fetchThresholdAlerts();
    return alertes ? seuilsDesAlertes(alertes.data) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * L'agence, LUE (`resolveAgencyOrNull` est `cache()`é : la garde vient de la lire) : son `kind` (invitations) et,
 * TCK-2867, son nom (« Agence ▾ » du téléphone).
 */
async function lireLAgence(token: string | null | undefined, agencyId: number | null) {
  if (agencyId === null || !token) return null;
  return resolveAgencyOrNull(token, agencyId, 'reports (ensemble)', 'decision');
}

/**
 * TCK-1830 (P136.05), repris de l'ancienne `/app/overview/agency` — la carte de mise en service et le compte
 * d'invitations (« Équipe ce mois »), lus ici et amorcés dans TanStack sous les clés de `MiseEnService` et de
 * `pendingInvitationsCountQueryOptions` : la carte est là au premier rendu. Une lecture en échec n'amorce rien,
 * le navigateur lit comme avant. Pas d'invitations pour une agence `individual`.
 */
async function lecturesDePremierAffichage(
  token: string | null | undefined,
  agencyId: number | null,
  agencyIsStandard: boolean | undefined,
): Promise<LectureAmorcee[]> {
  if (!token || agencyId === null) return [];
  const lectures: Array<[readonly unknown[], () => Promise<unknown>]> = [[cleMiseEnService(agencyId), () => fetchMiseEnService(token, agencyId)]];
  if (agencyIsStandard !== false) lectures.push([AGENCY_INVITATIONS_COUNT_KEY, () => fetchPendingInvitationsCount(token)]);
  const resultats = await Promise.allSettled(lectures.map(([, lire]) => lire()));
  const lueA = Date.now();
  return resultats.flatMap((r, i) => (r.status === 'fulfilled' ? [{ cle: [...lectures[i]![0]], donnee: r.value, lueA }] : []));
}
