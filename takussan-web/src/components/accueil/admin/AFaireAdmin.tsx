'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Building2, ShieldCheck, Star, UserPlus, Wallet } from 'lucide-react';

import { ErreurDeBloc, SqueletteDeCarte, ToutEstAJour } from '@/components/accueil/EtatsDeBloc';
import { Disque, TitreBloc, TitreColonne } from '@/components/accueil/pieces';
import { AttribuerDialog } from '@/components/leads/boite/AttribuerDialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { useMinuteCourante } from '@/hooks/useMinuteCourante';
import { anciennete, aUneLigne, totalDe, tranchesNonVides, type Anciennete } from '@/lib/accueil/a-faire';
import { direLesMontants, montantsDe } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AgingBalance } from '@/lib/queries/agency-reporting';
import type { ContactLead } from '@/lib/queries/contact-leads';
import type { ModerationProperty } from '@/lib/queries/property-moderation';
import type { PaymentHistoryRow } from '@/types/invoice';
import { cn } from '@/lib/utils';

import { FeuilleDuBien } from './FeuilleDuBien';
import { useLectureDeLEcheance } from './lecture-de-l-echeance';
import { LigneDeVisite } from './LigneDeVisite';
import {
  FileDuPanneau,
  gesteDeRangee,
  gesteDiscret,
  gesteDuTelephone,
  ImpayesEnLecture,
  LienDeFile,
  LigneDuTelephone,
  LignesEnLecture,
  PanneauEnLecture,
  RangeeDuPanneau,
  RangeeEnLecture,
  type LienDeLaFile,
} from './PanneauAFaire';
import { useFilesDeLAdmin, type FilesDeLAdmin } from './useFilesDeLAdmin';

/**
 * TCK-2624 (ADR-0096, maquette `app-accueil` a, écran « Admin d'agence ») — « À faire maintenant » de
 * l'admin d'agence : ce qui attend SA décision, avec son geste.
 *
 * TCK-3852 (maquette `nd-agence` e) — un seul panneau, le plus urgent d'abord : impayés, visites, demandes, à
 * valider, l'agence. Chaque rangée commence par son délai.
 *
 *  - **Téléphone** : la carte des impayés (montant, tranches), puis une ligne par file avec son verbe.
 *  - **Bureau** : la bande rouge des impayés et l'échéance la plus en retard, puis une bande par file et ses rangées.
 *  - Un seul bouton plein, celui de la tête de file (`files.tete`) : « Relancer tout », sinon la file suivante.
 *
 * Les gestes restent sur l'accueil : valider (feuille du bas, panneau au bureau — décision du porteur
 * du 2026-11-11 sur `FeuilleDuBas`), attribuer (le dialogue de la boîte des demandes), confirmer
 * (l'heure fixée, ou une heure libre de la tranche — le geste de la liste des visites). Au succès, la
 * famille de la file est relue : la ligne quitte la liste ET la pastille de la colonne baisse (même cache).
 *
 * TCK-2775 (décision du porteur du 2026-11-14, n° 16 b) — « Relancer » MÈNE à l'écran Impayés, qui
 * ouvre la relance depuis son adresse (`relance-de-l-adresse.ts`) : la file guidée pour « Relancer
 * tout », la relance de l'échéance pour sa rangée. L'accueil ne charge plus ni le code ni les libellés
 * de la relance (`admin`, `lease`). L'échéance d'exemple est toujours de bail (`useFilesDeLAdmin`).
 *
 * Un geste que l'API refuse (403) devient « Voir » : la ligne mène à l'objet.
 */

const DESTINATIONS = {
  bien: (id: number) => `/app/agency/moderation/properties?selected=${id}`,
  demandes: '/app/leads?filtre=unassigned',
  demande: (id: number) => `/app/leads?filtre=unassigned&ouverte=${id}`,
  visites: '/app/visits?vue=to_confirm',
  avis: '/app/agency/moderation?filter[moderation_status]=pending',
  kyc: '/app/agency/kyc',
  invitations: '/app/agency/team?vue=invitations',
  impayes: '/app/agency/finances?tab=impayes',
  /** TCK-2775 — la file guidée de l'écran Impayés, dans l'ordre de son « Relancer tout ». */
  relancerTout: '/app/agency/finances?tab=impayes&relance=file',
  /** TCK-2775 — la relance d'une échéance ; `bail` la retrouve au-delà des 100 plus en retard. */
  relancer: (row: PaymentHistoryRow) => `/app/agency/finances?tab=impayes&relance=${row.id}${row.lease_id ? `&bail=${row.lease_id}` : ''}`,
} as const;

/** « il y a 2 h », « depuis hier », « 3 jours » : l'âge d'une attente, sous trois tournures. */
function useAge() {
  const t = useTranslations('accueil.aFaire');
  const maintenant = useMinuteCourante();
  const dire = (forme: 'ilYa' | 'depuis' | 'duree', a: Anciennete) => t(`${forme}.${a.unite}`, { n: a.unite === 'hier' ? 1 : a.n });
  return (forme: 'ilYa' | 'depuis' | 'duree', iso: string | null | undefined) => (iso ? dire(forme, anciennete(iso, maintenant)) : null);
}

export function AFaireAdmin({ agencyId }: { readonly agencyId: number }) {
  const t = useTranslations('accueil.admin');
  const tBlocs = useTranslations('accueil.blocs');
  const files = useFilesDeLAdmin(agencyId);

  const [bienOuvert, setBienOuvert] = useState<ModerationProperty | null>(null);
  const [aAttribuer, setAAttribuer] = useState<ContactLead | null>(null);
  // Les objets dont l'API a refusé le geste (403) : leur ligne mène à l'objet, sans geste.
  const [refuses, setRefuses] = useState<ReadonlySet<string>>(new Set());
  const refuser = (cle: string) => setRefuses((avant) => new Set(avant).add(cle));

  const gestes: GestesDeLAdmin = {
    refuses,
    refuser,
    valider: setBienOuvert,
    attribuer: setAAttribuer,
  };

  let corps: ReactNode;
  if (files.bloc === 'chargement') {
    // TCK-2854 (maquette e7) — la forme des files une fois lues : au téléphone, une carte puis des lignes ; au
    // bureau, le panneau, ses bandes et ses rangées.
    corps = (
      <div aria-busy="true" data-slot="a-faire-chargement">
        <span className="sr-only">{tBlocs('chargement')}</span>
        <div className="space-y-3 px-4 md:hidden">
          <SqueletteDeCarte />
          <LignesEnLecture />
        </div>
        <div className="max-md:hidden">
          <PanneauEnLecture />
        </div>
      </div>
    );
  } else if (files.bloc === 'echec') {
    corps = <ErreurDeBloc quoi={tBlocs('quoi.aFaire')} onReessayer={files.reessayer} className="max-md:mx-4" />;
  } else if (files.bloc === 'aJour') {
    corps = <ToutEstAJour basse texte={t('toutEstAJour')} className="max-md:mx-4" />;
  } else {
    corps = (
      <>
        <FilesDuTelephone files={files} gestes={gestes} />
        <PanneauDuBureau files={files} gestes={gestes} />
        {files.enEchec ? <ErreurDeBloc quoi={tBlocs('quoi.uneFile')} onReessayer={files.reessayer} className="mt-3 max-md:mx-4" /> : null}
      </>
    );
  }

  return (
    <section data-slot="a-faire" aria-labelledby="a-faire-titre">
      <div className="md:hidden">
        <TitreBloc id="a-faire-titre">{t('titre')}</TitreBloc>
      </div>
      <div className="mb-2 max-md:hidden">
        <TitreColonne>{t('titre')}</TitreColonne>
      </div>
      <div className="max-md:mt-2">{corps}</div>

      {bienOuvert ? (
        <FeuilleDuBien
          bien={bienOuvert}
          onFermer={() => setBienOuvert(null)}
          onRefuse={() => {
            refuser(`bien-${bienOuvert.id}`);
            setBienOuvert(null);
          }}
        />
      ) : null}
      {aAttribuer ? <AttribuerDialog leadId={aAttribuer.id} agencyId={aAttribuer.agency_id ?? agencyId} onClose={() => setAAttribuer(null)} /> : null}
    </section>
  );
}

interface GestesDeLAdmin {
  readonly refuses: ReadonlySet<string>;
  readonly refuser: (cle: string) => void;
  readonly valider: (bien: ModerationProperty) => void;
  readonly attribuer: (demande: ContactLead) => void;
}

/** « Bien proposé par Oumy Samb · 350 000 F » : qui propose, et le prix demandé. */
function useLectureDuBien() {
  const t = useTranslations('accueil.admin.bien');
  const f = useFormatteurs();
  return (b: ModerationProperty) => {
    const prix = f.montantCourt(b.price, b.currency ?? 'XOF');
    return {
      court: b.owner?.name ? t('parQui', { bien: b.title, proprietaire: b.owner.name }) : b.title,
      long: b.owner?.name ? t('propose', { proprietaire: b.owner.name, prix }) : prix,
    };
  };
}

/** « Moussa Diallo » · « Villa 4 chambres à Ngor · « Est-elle toujours disponible ? » » */
function useLectureDeLaDemande() {
  const t = useTranslations('accueil.admin.demandes');
  return (d: ContactLead) => {
    const message = d.message?.trim();
    const bien = d.property?.title?.trim();
    return {
      nom: d.name?.trim() || d.email?.trim() || t('sansNom'),
      detail: [bien, message ? `«\u00a0${message}\u00a0»` : null].filter(Boolean).join(' · ') || t('sansMessage'),
    };
  };
}

/** Les impayés d'un coup d'œil : « 16 échéances », « 33 715 000 F », « 9 de moins de 30 jours · … ». */
function useLectureDesImpayes() {
  const t = useTranslations('accueil.admin.impayes');
  const f = useFormatteurs();
  return (i: AgingBalance) => ({
    echeances: t('echeances', { n: i.total.count }),
    montant: direLesMontants(montantsDe(i.total, 'amount', i.currency), f.montantCourt),
    tranches: tranchesNonVides(i)
      .map((tr) => t(`tranches.${tr.cle}`, { n: tr.n }))
      .join(' · '),
  });
}

/* ───────────────────────────────────────────── Téléphone ───────────────────────────────────────────── */

function FilesDuTelephone({ files, gestes }: { readonly files: FilesDeLAdmin; readonly gestes: GestesDeLAdmin }) {
  const t = useTranslations('accueil.admin');
  const tFaire = useTranslations('accueil.aFaire');
  const f = useFormatteurs();
  const age = useAge();
  const lireBien = useLectureDuBien();
  const lireImpayes = useLectureDesImpayes();
  const { etats, tete } = files;
  const bien = files.bien?.data[0] ?? null;
  const demande = files.demandes?.data[0] ?? null;
  const visite = files.visites?.data[0] ?? null;
  const impayes = aUneLigne(etats.impayes) && files.impayes ? lireImpayes(files.impayes) : null;
  const autresFiles = [etats.visites, etats.demandes, etats.bien, etats.avis, etats.kyc, etats.invitations].some(aUneLigne);
  return (
    <div data-slot="a-faire-telephone" className="space-y-3 px-4 md:hidden">
      {etats.impayes.etat === 'chargement' ? <SqueletteDeCarte /> : null}
      {impayes ? (
        <section aria-label={t('groupes.impayes')} className="rounded-2xl border border-destructive/20 bg-destructive/6 p-4">
          <div className="flex items-start gap-3">
            <Disque icone={Wallet} ton="danger" />
            <div className="min-w-0 flex-1">
              <p className="text-corps font-semibold">{t('impayes.carte', { n: totalDe(etats.impayes) })}</p>
              <p className="mt-0.5 font-display text-affiche-22 leading-tight font-semibold tabular-nums tracking-titre text-destructive">{impayes.montant}</p>
              <p className="mt-1 text-sm text-encre-douce">{impayes.tranches}</p>
            </div>
          </div>
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <Link
              href={DESTINATIONS.impayes}
              aria-label={tFaire('toutVoirDe', { file: t('groupes.impayes') })}
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
            >
              {tFaire('toutVoir')}
            </Link>
            <Link href={DESTINATIONS.relancerTout} className={cn(buttonVariants({ size: 'lg' }), 'font-semibold')}>
              {t('impayes.relancer')}
            </Link>
          </div>
        </section>
      ) : null}
      {autresFiles ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {aUneLigne(etats.visites) ? (
            <LigneDuTelephone
              titre={t('visites.carte', { n: etats.visites.total })}
              detail={visite?.scheduled_at ? t('visites.laPlusProche', { quand: f.date(visite.scheduled_at, { weekday: 'short', day: 'numeric', month: 'short' }) }) : ''}
              action={
                <Link href={DESTINATIONS.visites} className={gesteDuTelephone(tete === 'visites')}>
                  {t('voir')}
                </Link>
              }
            />
          ) : null}
          {aUneLigne(etats.demandes) && demande ? (
            <LigneDuTelephone
              titre={t('demandes.carte', { n: etats.demandes.total })}
              detail={t('demandes.plusAncienne', { quand: age('ilYa', demande.created_at) ?? '' })}
              action={
                <Button variant={tete === 'demandes' ? 'default' : 'secondary'} className={gesteDuTelephone(tete === 'demandes')} onClick={() => gestes.attribuer(demande)}>
                  {t('demandes.attribuer')}
                </Button>
              }
            />
          ) : null}
          {aUneLigne(etats.bien) && bien ? (
            <LigneDuTelephone
              vignette={bien.main_photo_url}
              titre={t('bien.carte', { n: etats.bien.total })}
              detail={lireBien(bien).court}
              quand={age('depuis', bien.submitted_at)}
              // Le geste refusé, « Voir » prend sa place : un seul lien vers le bien.
              href={gestes.refuses.has(`bien-${bien.id}`) ? undefined : DESTINATIONS.bien(bien.id)}
              action={
                gestes.refuses.has(`bien-${bien.id}`) ? (
                  <Link href={DESTINATIONS.bien(bien.id)} className={gesteDuTelephone()}>
                    {t('voir')}
                  </Link>
                ) : (
                  <Button variant={tete === 'bien' ? 'default' : 'secondary'} className={gesteDuTelephone(tete === 'bien')} onClick={() => gestes.valider(bien)}>
                    {t('bien.valider')}
                  </Button>
                )
              }
            />
          ) : null}
          {aUneLigne(etats.avis) ? (
            <LigneDuTelephone
              titre={t('avis.carte', { n: etats.avis.total })}
              detail={t('avis.plusAncien', { duree: age('duree', files.avis?.data[0]?.created_at) ?? '' })}
              action={
                <Link href={DESTINATIONS.avis} className={gesteDuTelephone(tete === 'avis')}>
                  {t('avis.moderer')}
                </Link>
              }
            />
          ) : null}
          {aUneLigne(etats.kyc) && files.kyc ? (
            <LigneDuTelephone
              titre={t('kyc.titre')}
              detail={t(`kyc.statut.${files.kyc === 'rejected' ? 'rejected' : 'pending'}`)}
              action={
                <Link href={DESTINATIONS.kyc} className={gesteDuTelephone(tete === 'kyc')}>
                  {t('kyc.completer')}
                </Link>
              }
            />
          ) : null}
          {aUneLigne(etats.invitations) ? (
            <LigneDuTelephone
              titre={t('invitations.carte', { n: etats.invitations.total })}
              detail={t('invitations.detail')}
              action={
                <Link href={DESTINATIONS.invitations} className={gesteDuTelephone(tete === 'invitations')}>
                  {t('voir')}
                </Link>
              }
            />
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/* ───────────────────────────────────────────── Bureau ───────────────────────────────────────────── */

function PanneauDuBureau({ files, gestes }: { readonly files: FilesDeLAdmin; readonly gestes: GestesDeLAdmin }) {
  const t = useTranslations('accueil.admin');
  const tFaire = useTranslations('accueil.aFaire');
  const age = useAge();
  const lireBien = useLectureDuBien();
  const lireDemande = useLectureDeLaDemande();
  const { etats, tete } = files;
  const bien = files.bien?.data[0] ?? null;
  const avecBien = aUneLigne(etats.bien) && bien !== null;
  const avecAvis = aUneLigne(etats.avis);
  const avecKyc = aUneLigne(etats.kyc) && files.kyc !== null;
  const avecInvitations = aUneLigne(etats.invitations);
  const demandes = aUneLigne(etats.demandes) ? (files.demandes?.data ?? []) : [];
  const visites = aUneLigne(etats.visites) ? (files.visites?.data ?? []) : [];

  /** Un seul lien par file : « Voir les 10 autres » quand elle en compte plus que ses rangées, sinon « Tout voir ». */
  const lienVers = (href: string, titre: string, autres: number, nomDesAutres: string): LienDeLaFile =>
    autres > 0 ? { href, texte: tFaire('autres', { n: autres }), nom: nomDesAutres } : { href, texte: tFaire('toutVoir'), nom: tFaire('toutVoirDe', { file: titre }) };
  const autresVisites = totalDe(etats.visites) - visites.length;
  const autresDemandes = totalDe(etats.demandes) - demandes.length;
  // Sans l'échéance d'exemple, aucune n'est montrée : le lien les vise toutes.
  const autresImpayes = files.echeance ? totalDe(etats.impayes) - 1 : 0;

  return (
    <div data-slot="a-faire-bureau" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card max-md:hidden">
      {etats.impayes.etat === 'chargement' ? <ImpayesEnLecture /> : null}
      {aUneLigne(etats.impayes) && files.impayes ? (
        <Impayes files={files} impayes={files.impayes} lien={lienVers(DESTINATIONS.impayes, t('groupes.impayes'), autresImpayes, t('impayes.autres', { n: autresImpayes }))} />
      ) : null}

      {visites.length > 0 ? (
        <FileDuPanneau
          titre={t('groupes.visites')}
          compte={totalDe(etats.visites)}
          lien={lienVers(DESTINATIONS.visites, t('groupes.visites'), autresVisites, t('visites.autres', { n: autresVisites }))}
        >
          {visites.map((v, n) => (
            <LigneDeVisite key={v.id} v={v} tete={tete === 'visites' && n === 0} refusee={gestes.refuses.has(`visite-${v.id}`)} onRefus={() => gestes.refuser(`visite-${v.id}`)} />
          ))}
        </FileDuPanneau>
      ) : null}

      {demandes.length > 0 ? (
        <FileDuPanneau
          titre={t('groupes.demandes')}
          compte={totalDe(etats.demandes)}
          lien={lienVers(DESTINATIONS.demandes, t('groupes.demandes'), autresDemandes, t('demandes.autres', { n: autresDemandes }))}
        >
          {demandes.map((d, n) => {
            const l = lireDemande(d);
            const premier = tete === 'demandes' && n === 0;
            return (
              <RangeeDuPanneau
                key={d.id}
                icone={UserPlus}
                quand={age('ilYa', d.created_at)}
                titre={l.nom}
                detail={l.detail}
                gestes={
                  <>
                    <Link href={DESTINATIONS.demande(d.id)} className={gesteDiscret}>
                      {t('voir')}
                    </Link>
                    <Button variant={premier ? 'default' : 'secondary'} className={gesteDeRangee(premier)} onClick={() => gestes.attribuer(d)}>
                      {t('demandes.attribuer')}
                    </Button>
                  </>
                }
              />
            );
          })}
        </FileDuPanneau>
      ) : null}

      {avecBien || avecAvis ? (
        <FileDuPanneau titre={t('groupes.aValider')} compte={totalDe(etats.bien) + totalDe(etats.avis)}>
          {avecBien && bien ? (
            <RangeeDuPanneau
              icone={ShieldCheck}
              quand={age('depuis', bien.submitted_at)}
              vignette={bien.main_photo_url}
              titre={bien.title}
              detail={lireBien(bien).long}
              gestes={
                gestes.refuses.has(`bien-${bien.id}`) ? (
                  <Link href={DESTINATIONS.bien(bien.id)} className={gesteDeRangee()}>
                    {t('voir')}
                  </Link>
                ) : (
                  <>
                    <Link href={DESTINATIONS.bien(bien.id)} className={gesteDiscret}>
                      {t('voir')}
                    </Link>
                    <Button variant={tete === 'bien' ? 'default' : 'secondary'} className={gesteDeRangee(tete === 'bien')} onClick={() => gestes.valider(bien)}>
                      {t('bien.valider')}
                    </Button>
                  </>
                )
              }
            />
          ) : null}
          {avecAvis ? (
            <RangeeDuPanneau
              icone={Star}
              quand={age('duree', files.avis?.data[0]?.created_at)}
              titre={t('avis.carte', { n: totalDe(etats.avis) })}
              detail={t('avis.attendDepuis', { duree: age('duree', files.avis?.data[0]?.created_at) ?? '' })}
              gestes={
                <Link href={DESTINATIONS.avis} className={gesteDeRangee(tete === 'avis')}>
                  {t('avis.moderer')}
                </Link>
              }
            />
          ) : null}
        </FileDuPanneau>
      ) : null}

      {avecKyc || avecInvitations ? (
        <FileDuPanneau titre={t('groupes.agence')}>
          {avecKyc ? (
            <RangeeDuPanneau
              icone={ShieldCheck}
              titre={t('kyc.titre')}
              detail={t(`kyc.statut.${files.kyc === 'rejected' ? 'rejected' : 'pending'}`)}
              gestes={
                <Link href={DESTINATIONS.kyc} className={gesteDeRangee(tete === 'kyc')}>
                  {t('kyc.completer')}
                </Link>
              }
            />
          ) : null}
          {avecInvitations ? (
            <RangeeDuPanneau
              icone={Building2}
              titre={t('invitations.carte', { n: totalDe(etats.invitations) })}
              detail={t('invitations.detail')}
              gestes={
                <Link href={DESTINATIONS.invitations} className={gesteDeRangee(tete === 'invitations')}>
                  {t('voir')}
                </Link>
              }
            />
          ) : null}
        </FileDuPanneau>
      ) : null}
    </div>
  );
}

/** Les impayés en tête du panneau : le total et ses tranches, puis l'échéance la plus en retard. */
function Impayes({ files, impayes, lien }: { readonly files: FilesDeLAdmin; readonly impayes: AgingBalance; readonly lien: LienDeLaFile }) {
  const t = useTranslations('accueil.admin');
  const lireImpayes = useLectureDesImpayes();
  const lireEcheance = useLectureDeLEcheance();
  const lu = lireImpayes(impayes);
  const { echeance } = files;
  return (
    <section data-slot="impayes-a-faire" aria-label={t('groupes.impayes')} className="divide-y divide-destructive/15">
      <div className="flex min-h-16 items-center gap-3 bg-destructive/5 px-4 py-2">
        <div className="w-21 flex-none leading-tight">
          <h3 className="text-sm font-semibold text-destructive">{t('groupes.impayes')}</h3>
          <p className="text-detail tabular-nums text-encre-douce">{lu.echeances}</p>
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-display text-xl leading-tight font-semibold tabular-nums tracking-titre">{lu.montant}</p>
            <LienDeFile lien={lien} className="relative before:absolute before:-inset-x-2 before:top-1/2 before:h-controle before:-translate-y-1/2" />
          </div>
          <p className="mt-0.5 text-ui text-encre-douce">{lu.tranches}</p>
        </div>
        <Link href={DESTINATIONS.relancerTout} className={gesteDeRangee(true)}>
          {t('impayes.relancerTout')}
        </Link>
      </div>
      {files.echeanceEnLecture ? <RangeeEnLecture /> : null}
      {echeance ? (
        <ul>
          <RangeeDuPanneau
            icone={Wallet}
            quand={t('impayes.jours', { n: echeance.days_late ?? 0 })}
            titre={[lireEcheance.nom(echeance), echeance.property?.title?.trim()].filter(Boolean).join(' · ')}
            detail={`${lireEcheance.montantDu(echeance)} · ${lireEcheance.periode(echeance)}`}
            gestes={
              <>
                <Link href={DESTINATIONS.impayes} className={gesteDiscret}>
                  {t('voir')}
                </Link>
                <Link href={DESTINATIONS.relancer(echeance)} className={gesteDeRangee()}>
                  {t('impayes.relancerUn')}
                </Link>
              </>
            }
          />
        </ul>
      ) : null}
    </section>
  );
}
