'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Camera, ChevronDown, Download, ExternalLink, Folder, FolderOpen, Lock, TriangleAlert } from 'lucide-react';

import { PageHeader } from '@/components/console';
import { Pagination } from '@/components/console/Pagination';
import { ErrorState } from '@/components/feedback';
import { BarreDAction } from '@/components/ui/barre-d-action';
import { Button, buttonVariants } from '@/components/ui/button';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Skeleton } from '@/components/ui/skeleton';
import { useDejaOuvert } from '@/hooks/useDejaOuvert';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useTelechargementApi } from '@/hooks/useTelechargementApi';
import {
  archivePreparee,
  cheminDeLArchive,
  nombreDeBauxDuLocataire,
  SEUIL_DE_L_ARCHIVE_DIRECTE,
  voirLeCoffre,
  voirLesTrouvees,
  type ArchivePreparee,
  type DossierDuCoffre,
  type DossierVu,
  type EntreeVue,
} from '@/lib/documents/coffre';
import { ciblesDeRangement } from '@/lib/documents/rangement';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { useArchivesPreparees, useCoffreDeDocuments, useDemanderLArchive, useRechercheDansLeCoffre } from '@/lib/queries/coffre';
import { cn } from '@/lib/utils';
import { jourADakar } from '@/lib/visites/par-le-temps';

import { ChampDeRecherche, useEcrireLaRecherche, useRechercheDansLURL } from './ChampDeRecherche';
import { useLibellesDuCoffre } from './libelles';
import { LigneDuCoffre, TuileDEntree, useMarques } from './LigneDuCoffre';
import { useTelechargementDuCoffre } from './useTelechargementDuCoffre';

/** TCK-1041, TCK-2656 (lot 2) — l'ajout en deux temps n'est chargé qu'à sa première ouverture. */
const AjoutAuCoffre = dynamic(() => import('./ajout/AjoutAuCoffre').then((m) => m.AjoutAuCoffre));

/**
 * TCK-2656 (lot 1) — le coffre de documents du locataire, du bailleur et du prestataire :
 * `GET /api/me/document-vault`, rangé par dossier (« Mon bail », « Quittances 2026 », « Mes pièces »…).
 *
 * Maquette retenue : `app-documents` a, écrans « Locataire — le coffre » et « coffre encore vide »
 * (`CoffreMobile`, `CoffreBureau`). Téléphone : puces par dossier, alerte d'expiration, dossiers
 * repliables, ajout collé en bas. Bureau ≥ 1280 (`xl`) : l'arborescence, la liste, l'aperçu.
 *
 * TCK-2769 — « Chercher un document », le champ de la maquette : la requête part au serveur
 * (`filter[search]` de `GET /api/me/document-vault`, documents générés compris), gardée dans l'URL
 * (`?q=`, `?page=`) ; le coffre chargé n'est jamais filtré côté client. Sous une recherche, les
 * entrées trouvées remplacent les dossiers, avec le total et les pages du serveur. Il remplace le
 * geste « Rechercher » de TCK-2656 (décision 2 (c)).
 *
 * TCK-2770 — « Tout télécharger » sur les dossiers en lot (quittances d'une année, relevés), comme la
 * maquette : au téléphone dans la carte du dossier replié, au bureau à droite de son titre (« (.zip) »).
 * L'archive est servie par l'API ({@link cheminDeLArchive}) ; son état en cours et son échec ont leur
 * propre ligne, distincte de celle d'un document seul.
 *
 * TCK-2812 — au-delà de {@link SEUIL_DE_L_ARCHIVE_DIRECTE} entrées, le geste demande une archive
 * PRÉPARÉE ({@link useDemanderLArchive}) : le dossier dit qu'elle se prépare et qu'on peut quitter la
 * page, puis le bouton la télécharge quand elle est prête ; un échec le dit, avec « Réessayer ». En deçà,
 * le téléchargement direct de TCK-2770 ne change pas.
 *
 * TCK-3152 — l'archive prête dit quand elle a été préparée (un document ajouté depuis n'y est pas), et
 * « Préparer à nouveau » en redemande une ; la télécharger reste un clic.
 *
 * TCK-2729 — le dossier d'un bien d'un bailleur bloqué est en lecture seule : il se lit, rien ne s'y
 * ajoute ni ne s'y remplace, et le coffre le dit une fois.
 *
 * TCK-2898 — chez le bailleur, le dossier d'un bien porte, après ses documents, la ligne de dossier de
 * chaque bail (« Bail de Fatou Kiné Diallo — Contrat, état des lieux · 2 documents »), qui s'ouvre sur
 * ses documents ; chaque bien est listé, même vide (« Aucun document »). Chaque ligne finit par
 * « Télécharger » (`LigneDuCoffre`).
 */

const TOUT = 'tout';
const EXPIRE = 'expire';

/** Une pièce dans la fenêtre « expire bientôt » (aujourd'hui compris). */
const expireBientot = (vue: EntreeVue) => vue.echeance?.etat === 'bientot' || vue.echeance?.etat === 'aujourdhui';

/** Au bureau, un dossier de plus de 4 entrées en montre 3, puis « Voir les N autres ». */
const APERCU_DU_DOSSIER = 3;

export function CoffreDeDocuments() {
  const t = useTranslations('documents.coffre');
  const tDl = useTranslations('documents.download');
  const f = useFormatteurs();
  const libelles = useLibellesDuCoffre();
  useLecturesDuServeur();
  const requete = useCoffreDeDocuments();
  const bureau = useMatchesMedia('(min-width: 80rem)');
  const [filtre, setFiltre] = useState<string>(TOUT);
  const [bascules, setBascules] = useState<Readonly<Record<string, boolean>>>({});
  const [choisie, setChoisie] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);
  const ajoutMonte = useDejaOuvert(ajout);
  const { telecharger, enCours, echec } = useTelechargementDuCoffre();
  const archive = useTelechargementApi();
  const { q, page } = useRechercheDansLURL();
  // TCK-2812 — l'état des archives préparées ne se lit que si un dossier dépasse le seuil direct.
  const avecPreparation = (requete.data?.data.folders ?? []).some(
    (f) => (f.kind === 'receipts' || f.kind === 'statements') && f.entries.length > SEUIL_DE_L_ARCHIVE_DIRECTE,
  );
  const preparees = useArchivesPreparees({ enabled: avecPreparation });
  useAttendreLesLectures();
  const demande = useDemanderLArchive();

  if (requete.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('titre')} />
        <div className="space-y-4" aria-busy="true">
          <span className="sr-only">{t('chargement')}</span>
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // P284.05 (TCK-3370) — l'ajout en cours vit sous cette branche : une relecture en panne ne le démonte pas.
  if (erreurRemplaceLEcran(requete) || !requete.data) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('titre')} />
        <ErrorState message={t('echec')} onRetry={() => void requete.refetch()} retryLabel={t('reessayer')} />
      </div>
    );
  }

  const coffre = requete.data.data;
  const vu = voirLeCoffre(coffre, jourADakar(new Date()));
  // Sous impersonation, l'API ne rend aucune cible rattachable : rien ne s'ajoute. Un dossier en
  // lecture seule (TCK-2729) n'en offre pas non plus.
  const peutAjouter = ciblesDeRangement(coffre).length > 0;
  const vide = vu.total === 0;
  // L'accueil du coffre vide est celui du locataire : un bailleur ou un prestataire a ses dossiers.
  const accueil = vide && coffre.folders.every((d) => d.kind === 'lease' || d.kind === 'receipts' || d.kind === 'pieces');

  // TCK-2898 — la liste reste plate (`parent`) : un sous-dossier de bail se rend DANS son bien ; ses
  // documents comptent dans le bien, pour les puces, l'arborescence et le filtre « Expire bientôt ».
  const parFiltre = (d: DossierVu): DossierVu => (filtre === EXPIRE ? { ...d, entrees: d.entrees.filter(expireBientot) } : d);
  const enfantsDe = (d: DossierVu): readonly DossierVu[] =>
    vu.dossiers
      .filter((c) => c.parent === d.key)
      .map(parFiltre)
      .filter((c) => c.entrees.length > 0);
  const compteDe = (d: DossierVu) => d.entrees.length + enfantsDe(d).reduce((somme, c) => somme + c.entrees.length, 0);
  // Les puces et l'arborescence comptent le coffre entier, quel que soit le filtre actif.
  const totalDe = (d: DossierVu) => d.entrees.length + vu.dossiers.filter((c) => c.parent === d.key).reduce((somme, c) => somme + c.entrees.length, 0);
  const racines = vu.dossiers.filter((d) => d.parent === null);
  const visibles: readonly DossierVu[] = racines
    .map(parFiltre)
    .filter((d) => (filtre === TOUT ? true : filtre === EXPIRE ? compteDe(d) > 0 : d.key === filtre));

  const toutes = vu.dossiers.flatMap((d) => d.entrees.map((vue) => ({ vue, dossier: d })));
  const enApercu = toutes.find((x) => x.vue.cle === choisie) ?? toutes[0] ?? null;

  const ouvert = (d: DossierVu) => bascules[d.key] ?? (!d.replieParDefaut || filtre === d.key || filtre === EXPIRE);
  const basculer = (d: DossierVu) => setBascules((b) => ({ ...b, [d.key]: !ouvert(d) }));
  const surTelecharger = (vue: EntreeVue, nom: string) => void telecharger(vue, nom);
  const preparationDe = (d: DossierVu): ArchivePreparee | null =>
    archivePreparee(d) ? (preparees.data?.data.find((a) => a.folder === d.key) ?? null) : null;
  const toutTelecharger = (d: DossierVu) => {
    const chemin = cheminDeLArchive(d);
    if (chemin === null || archive.enCours) return;
    const nomDuFichier = t('archive.nomDuFichier', { nom: libelles.dossier(d.etiquette) });
    if (!archivePreparee(d)) {
      void archive.telecharger(chemin, nomDuFichier);
      return;
    }
    const preparation = preparationDe(d);
    if (preparation?.status === 'ready' && preparation.download_path !== null) {
      void archive.telecharger(preparation.download_path, nomDuFichier);
    } else if (preparation?.status !== 'pending' && !demande.isPending) {
      demande.mutate({ folder: d.key });
    }
  };
  const etatDeLArchive = (d: DossierVu): EtatDuBoutonDArchive => {
    if (archive.enCours) return 'telechargement';
    const preparation = preparationDe(d);
    if (preparation?.status === 'pending' || (demande.isPending && demande.variables?.folder === d.key)) return 'preparation';
    if (preparation?.status === 'ready') return 'prete';
    if (preparation?.status === 'failed') return 'echec';
    return 'pret';
  };
  const boutonArchive = (d: DossierVu, nom: string, bureau: boolean) =>
    cheminDeLArchive(d) === null ? null : (
      <BoutonDArchive bureau={bureau} nom={nom} etat={etatDeLArchive(d)} onClick={() => toutTelecharger(d)} />
    );
  // TCK-3152 — le geste secondaire d'une archive prête : sous le téléchargement au téléphone, avec la note au
  // bureau (à 1280, la liste fait 367 px : deux gestes ne tiennent pas à côté du titre).
  const refaireLArchive = (d: DossierVu, nom: string, className?: string) =>
    archivePreparee(d) && etatDeLArchive(d) === 'prete' ? (
      <button
        type="button"
        onClick={() => demande.mutate({ folder: d.key })}
        disabled={demande.isPending}
        aria-label={t('archive.preparerANouveauNomme', { nom })}
        className={cn(
          'flex-none rounded-md text-ui font-medium text-primary-deep outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-70',
          className,
        )}
      >
        {t('archive.preparerANouveau')}
      </button>
    ) : null;
  // TCK-2812 — sous le dossier, ce que devient l'archive préparée : elle se prépare, elle est prête, ou elle a échoué.
  const noteDArchive = (d: DossierVu, nom: string) => {
    const etat = etatDeLArchive(d);
    if (!archivePreparee(d) || (etat !== 'preparation' && etat !== 'prete' && etat !== 'echec')) return null;
    const prepareeLe = etat === 'prete' ? (preparationDe(d)?.created_at ?? null) : null;
    return (
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <p
          role={etat === 'echec' ? 'alert' : 'status'}
          data-testid="note-d-archive"
          className={cn('text-ui leading-snug', etat === 'echec' ? 'text-destructive' : 'text-muted-foreground')}
        >
          {prepareeLe !== null
            ? t('archive.preparee.preteLe', { nom, date: f.jourMois(prepareeLe), heure: f.heure(prepareeLe) })
            : t(`archive.preparee.${etat}`, { nom })}
        </p>
        {bureau ? refaireLArchive(d, nom) : null}
      </div>
    );
  };

  const libelleAjout = vide ? t('ajouterPremiere') : t('ajouter');
  // Au téléphone, l'action de la maquette (`Bouton taille="grand"`) : 48 px, texte 15, icône 18.
  const boutonAjout = (className?: string, grand = false) => (
    <Button type="button" className={cn(grand && 'text-corps', className)} onClick={() => setAjout(true)}>
      <Camera data-icon="inline-start" className={grand ? 'size-icone' : undefined} strokeWidth={1.75} aria-hidden="true" />
      {libelleAjout}
    </Button>
  );

  // Rien à chercher dans un coffre vide — sauf une recherche déjà dans l'URL, qu'on doit pouvoir effacer.
  const champ = !vide || q !== '' ? <ChampDeRecherche bureau={bureau} /> : null;
  const nombreDeBaux = nombreDeBauxDuLocataire(coffre);
  const lectureSeuleVisible = vu.lectureSeule && (filtre === TOUT || visibles.some((d) => d.lectureSeule));

  return (
    <div className="space-y-5 pb-4 xl:space-y-6">
      <PageHeader
        title={t('titre')}
        description={t('sousTitre', { count: vu.total })}
        actions={
          (bureau && champ) || peutAjouter ? (
            <>
              {bureau ? champ : null}
              {peutAjouter ? boutonAjout('max-md:hidden') : null}
            </>
          ) : undefined
        }
      />

      {/* Téléphone et bureau étroit : le champ sous l'en-tête, pleine largeur (maquette `CoffreMobile`). */}
      {bureau ? null : champ}

      {/* Téléphone et bureau étroit : les puces tiennent lieu d'arborescence. */}
      {!vide && q === '' ? (
        <RangeeDePuces aria-label={t('filtres')} className="-mx-4 -mt-2 xl:hidden">
          <PuceDeFiltre active={filtre === TOUT} compte={vu.total} onClick={() => setFiltre(TOUT)}>
            {t('tout')}
          </PuceDeFiltre>
          {racines
            .filter((d) => totalDe(d) > 0)
            .map((d) => (
              <PuceDeFiltre key={d.key} active={filtre === d.key} compte={totalDe(d)} onClick={() => setFiltre(d.key)}>
                {libelles.dossier(d.etiquette)}
              </PuceDeFiltre>
            ))}
        </RangeeDePuces>
      ) : null}

      {echec ? (
        <p role="alert" className="text-ui text-destructive">
          {tDl(`errors.${echec}`)}
        </p>
      ) : null}
      {enCours ? (
        <p role="status" className="sr-only">
          {tDl('inProgress')}
        </p>
      ) : null}
      {archive.echec ? (
        <p role="alert" data-testid="echec-de-l-archive" className="text-ui text-destructive">
          {t(`archive.errors.${archive.echec}`)}
        </p>
      ) : null}
      {archive.enCours ? (
        <p role="status" className="sr-only">
          {t('archive.enCours')}
        </p>
      ) : null}
      {demande.isError ? (
        <p role="alert" data-testid="echec-de-la-demande-d-archive" className="text-ui text-destructive">
          {demande.error.status === 422 ? t('archive.errors.indisponible') : t('archive.preparee.demandeEchouee')}
        </p>
      ) : null}

      {q !== '' ? (
        <Trouvees q={q} page={page} nombreDeBaux={nombreDeBaux} dossiersDuCoffre={coffre.folders} bureau={bureau} onTelecharger={surTelecharger} />
      ) : (
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* L'arborescence : 220 px au bureau de la maquette (61 pas de 3,6 px). */}
        <nav aria-label={t('arbre')} className="hidden flex-none text-sm xl:block xl:w-[calc(var(--spacing)*61)]">
          <ul>
            <EntreeDArbre actif={filtre === TOUT} compte={vu.total} onClick={() => setFiltre(TOUT)}>
              {t('tousLesDocuments')}
            </EntreeDArbre>
            {racines.map((d) => (
              <EntreeDArbre key={d.key} actif={filtre === d.key} compte={totalDe(d)} onClick={() => setFiltre(d.key)}>
                {libelles.dossier(d.etiquette)}
              </EntreeDArbre>
            ))}
            {vu.expireBientot > 0 ? (
              <EntreeDArbre separe alerte actif={filtre === EXPIRE} compte={vu.expireBientot} onClick={() => setFiltre(EXPIRE)}>
                {t('expireBientot')}
              </EntreeDArbre>
            ) : null}
          </ul>
        </nav>

        <div className="min-w-0 flex-1 space-y-4 xl:space-y-5">
          {accueil ? <Accueil /> : null}
          {lectureSeuleVisible ? (
            <p data-testid="coffre-lecture-seule" className="flex items-start gap-2.5 rounded-xl bg-secondary px-3.5 py-3 text-sm leading-snug text-encre-douce">
              <Lock className="mt-px size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1">{t('lectureSeule')}</span>
            </p>
          ) : null}
          {vu.alerte ? (
            <AlerteDExpiration
              vue={vu.alerte.entree}
              jours={vu.alerte.jours}
              nom={libelles.entree(vu.alerte.entree)}
              remplacable={!vu.alerte.lectureSeule}
            />
          ) : null}

          {visibles.map((d) => {
            const nom = libelles.dossier(d.etiquette);
            const enfants = enfantsDe(d);
            const compte = compteDe(d);
            const entreesVisibles = bureau && d.entrees.length > APERCU_DU_DOSSIER + 1 && bascules[d.key] !== true ? d.entrees.slice(0, APERCU_DU_DOSSIER) : d.entrees;
            const lignesDe = (entrees: readonly EntreeVue[]) =>
              entrees.map((vue) => (
                <LigneDuCoffre
                  key={vue.cle}
                  vue={vue}
                  nom={libelles.entree(vue)}
                  detail={libelles.detail(vue)}
                  bureau={bureau}
                  choisie={bureau && enApercu?.vue.cle === vue.cle}
                  onChoisir={() => setChoisie(vue.cle)}
                  onTelecharger={surTelecharger}
                />
              ));
            const lignes = (
              <ul className="divide-y divide-border">
                {lignesDe(entreesVisibles)}
                {enfants.map((c) => {
                  // Replié par défaut, comme la ligne de dossier de la maquette ; ouvert sous « Expire bientôt ».
                  const sousOuvert = bascules[c.key] ?? filtre === EXPIRE;
                  return (
                    <SousDossier
                      key={c.key}
                      nom={libelles.dossier(c.etiquette)}
                      resume={libelles.resumeDuSousDossier(c)}
                      bureau={bureau}
                      ouvert={sousOuvert}
                      onBasculer={() => setBascules((b) => ({ ...b, [c.key]: !sousOuvert }))}
                    >
                      {lignesDe(c.entrees)}
                    </SousDossier>
                  );
                })}
              </ul>
            );
            const videDuDossier = d.kind === 'property' ? t('aucunDocument') : t(`vide.${d.kind}`);

            if (bureau) {
              return (
                <section key={d.key} aria-label={nom}>
                  <h2 className="flex items-baseline gap-2 px-1 text-corps font-semibold">
                    {nom}
                    {compte > 0 ? <span className="text-sm tabular-nums text-muted-foreground">{compte}</span> : null}
                    {d.lectureSeule ? <MarqueLectureSeule /> : null}
                    {boutonArchive(d, nom, true)}
                  </h2>
                  {compte > 0 ? (
                    <div className="mt-2 overflow-hidden rounded-xl border border-border bg-card">
                      {lignes}
                      {entreesVisibles.length < d.entrees.length ? (
                        <button
                          type="button"
                          onClick={() => setBascules((b) => ({ ...b, [d.key]: true }))}
                          className="block w-full border-t border-border px-4 py-2.5 text-left text-ui font-medium text-primary-deep outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
                        >
                          {t('voirLesAutres', { count: d.entrees.length - entreesVisibles.length })}
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">{videDuDossier}</p>
                  )}
                  {noteDArchive(d, nom)}
                </section>
              );
            }

            const estOuvert = ouvert(d) && compte > 0;
            return (
              <section key={d.key} aria-label={nom}>
                <h2 className="font-display text-lg font-semibold tracking-titre">
                  <button
                    type="button"
                    aria-expanded={estOuvert}
                    disabled={compte === 0}
                    onClick={() => basculer(d)}
                    className="flex h-11 w-full items-center gap-2 rounded-md px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-default"
                  >
                    {estOuvert ? (
                      <FolderOpen className="size-5 flex-none text-primary" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Folder className="size-5 flex-none text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span className="min-w-0 truncate">{nom}</span>
                    {compte > 0 ? (
                      <span className="font-sans text-sm font-semibold tracking-normal tabular-nums text-muted-foreground">{compte}</span>
                    ) : null}
                    {d.lectureSeule ? <MarqueLectureSeule /> : null}
                    {compte > 0 ? (
                      <ChevronDown className={cn('ml-auto size-5 flex-none text-muted-foreground', !estOuvert && '-rotate-90')} aria-hidden="true" />
                    ) : null}
                  </button>
                </h2>
                {compte === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-4 py-3.5 text-sm leading-snug text-muted-foreground">{videDuDossier}</p>
                ) : estOuvert ? (
                  <div className="overflow-hidden rounded-xl border border-border bg-card">{lignes}</div>
                ) : (
                  // Maquette `DossierMobile` : le résumé ouvre le dossier ; « Tout télécharger » à sa droite.
                  <div className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => basculer(d)}
                      className="min-w-0 flex-1 self-stretch rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      <span className="block text-ui leading-snug text-muted-foreground">{libelles.resume(d)}</span>
                      <span className="sr-only">{t('ouvrirDossier', { nom })}</span>
                    </button>
                    {cheminDeLArchive(d) === null ? null : (
                      <div className="flex flex-none flex-col items-end">
                        {boutonArchive(d, nom, false)}
                        {refaireLArchive(d, nom, 'h-11 px-3')}
                      </div>
                    )}
                  </div>
                )}
                {noteDArchive(d, nom)}
              </section>
            );
          })}

        </div>

        {/* L'aperçu : 320 px au bureau de la maquette (89 pas de 3,6 px). */}
        {bureau ? (
          <aside aria-label={t('apercu.titre')} className="flex-none xl:w-[calc(var(--spacing)*89)]">
            {enApercu ? (
              <Apercu vue={enApercu.vue} nom={libelles.entree(enApercu.vue)} dossier={libelles.dossier(enApercu.dossier.etiquette)} onTelecharger={surTelecharger} />
            ) : (
              <Accueil />
            )}
          </aside>
        ) : null}
      </div>
      )}

      {peutAjouter ? <BarreDAction taille="action">{boutonAjout(undefined, true)}</BarreDAction> : null}

      {ajoutMonte && peutAjouter ? (
        <AjoutAuCoffre open={ajout} onOpenChange={setAjout} coffre={coffre} vu={vu} onAjoute={() => void requete.refetch()} />
      ) : null}
    </div>
  );
}

/**
 * TCK-2769 — les entrées du coffre que le SERVEUR trouve pour `q`, à plat, chacune avec son dossier, le
 * total et les pages de l'API. Au bureau, l'aperçu de l'entrée choisie, comme dans le coffre.
 */
function Trouvees({
  q,
  page,
  nombreDeBaux,
  dossiersDuCoffre,
  bureau,
  onTelecharger,
}: {
  readonly q: string;
  readonly page: number;
  readonly nombreDeBaux: number;
  readonly dossiersDuCoffre: readonly DossierDuCoffre[];
  readonly bureau: boolean;
  readonly onTelecharger: (vue: EntreeVue, nom: string) => void;
}) {
  const t = useTranslations('documents.coffre');
  const libelles = useLibellesDuCoffre();
  useLecturesDuServeur();
  const requete = useRechercheDansLeCoffre(q, page);
  useAttendreLesLectures();
  const ecrire = useEcrireLaRecherche();
  const [choisie, setChoisie] = useState<string | null>(null);

  if (requete.isPending) {
    return (
      <div className="space-y-3" aria-busy="true">
        <span className="sr-only">{t('recherche.chargement')}</span>
        <Skeleton className="h-5 w-40 rounded-md" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }

  if (requete.isError || !requete.data) {
    return <ErrorState message={t('recherche.echec')} onRetry={() => void requete.refetch()} retryLabel={t('reessayer')} />;
  }

  const { meta } = requete.data;
  const trouvees = voirLesTrouvees(requete.data.data, jourADakar(new Date()), nombreDeBaux, dossiersDuCoffre);
  const enApercu = trouvees.find((x) => x.vue.cle === choisie) ?? trouvees[0] ?? null;

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <section aria-label={t('recherche.champ')} className="min-w-0 flex-1 space-y-3">
        <p role="status" className="px-1 text-ui text-muted-foreground">
          {t('recherche.resultats', { count: meta.total })}
        </p>
        {trouvees.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-3.5 text-sm leading-snug">
            <p className="font-medium">{t('recherche.aucun', { q })}</p>
            <p className="mt-1 text-muted-foreground">{t('recherche.conseil')}</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <ul className="divide-y divide-border">
              {trouvees.map(({ vue, dossier }) => {
                const nom = libelles.entree(vue);
                return (
                  <LigneDuCoffre
                    key={vue.cle}
                    vue={vue}
                    nom={nom}
                    detail={t('recherche.detail', { dossier: libelles.dossier(dossier), detail: libelles.detail(vue) })}
                    bureau={bureau}
                    choisie={bureau && enApercu?.vue.cle === vue.cle}
                    onChoisir={() => setChoisie(vue.cle)}
                    onTelecharger={onTelecharger}
                  />
                );
              })}
            </ul>
          </div>
        )}
        <Pagination page={meta.current_page} lastPage={meta.last_page} onChange={(suivante: number) => ecrire(q, suivante)} />
      </section>

      {bureau && enApercu ? (
        <aside aria-label={t('apercu.titre')} className="flex-none xl:w-[calc(var(--spacing)*89)]">
          <Apercu vue={enApercu.vue} nom={libelles.entree(enApercu.vue)} dossier={libelles.dossier(enApercu.dossier)} onTelecharger={onTelecharger} />
        </aside>
      ) : null}
    </div>
  );
}

/**
 * TCK-2898 — la ligne de dossier d'un bail dans le dossier de son bien (maquette `COFFRE_BAILLEUR` :
 * tuile dossier, « Bail de Fatou Kiné Diallo », « Contrat, état des lieux · 2 documents ») ; au toucher,
 * ses documents s'ouvrent dessous, en retrait.
 */
function SousDossier({
  nom,
  resume,
  bureau,
  ouvert,
  onBasculer,
  children,
}: {
  readonly nom: string;
  readonly resume: string;
  readonly bureau: boolean;
  readonly ouvert: boolean;
  readonly onBasculer: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <li data-testid="sous-dossier">
      <button
        type="button"
        aria-expanded={ouvert}
        onClick={onBasculer}
        className={cn(
          'flex w-full items-center gap-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
          bureau ? 'px-4 py-2.5' : 'px-4 py-3',
        )}
      >
        <span className={cn('inline-flex flex-none items-center justify-center rounded-lg bg-secondary text-primary-deep', bureau ? 'size-9' : 'size-10')}>
          {ouvert ? <FolderOpen className="size-5" strokeWidth={1.5} aria-hidden="true" /> : <Folder className="size-5" strokeWidth={1.5} aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className={cn('block truncate font-medium', bureau ? 'text-sm' : 'text-corps')}>{nom}</span>
          <span className={cn('mt-0.5 block truncate text-muted-foreground', bureau ? 'text-xs' : 'text-ui')}>{resume}</span>
        </span>
        <ChevronDown className={cn('size-4 flex-none text-muted-foreground', !ouvert && '-rotate-90')} aria-hidden="true" />
      </button>
      {ouvert ? <ul className="ml-4 divide-y divide-border border-t border-l border-border">{children}</ul> : null}
    </li>
  );
}

function EntreeDArbre({
  actif,
  compte,
  separe,
  alerte,
  onClick,
  children,
}: {
  readonly actif: boolean;
  readonly compte: number;
  readonly separe?: boolean;
  readonly alerte?: boolean;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <li className={cn(separe && 'mt-3 border-t border-border pt-3')}>
      <button
        type="button"
        aria-pressed={actif}
        onClick={onClick}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-lg pr-2 pl-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
          actif ? 'bg-muted font-medium' : 'text-encre-douce',
        )}
      >
        {alerte ? (
          <TriangleAlert className="size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
        ) : actif ? (
          <FolderOpen className="size-4 flex-none text-primary" strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Folder className="size-4 flex-none text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 truncate">{children}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{compte}</span>
      </button>
    </li>
  );
}

/**
 * TCK-2812 — l'état du geste : `pret` (rien de demandé), `telechargement` (un téléchargement en cours),
 * `preparation` (l'archive préparée se bâtit), `prete` (elle attend d'être téléchargée), `echec`.
 */
type EtatDuBoutonDArchive = 'pret' | 'telechargement' | 'preparation' | 'prete' | 'echec';

/**
 * TCK-2770 — « Tout télécharger » d'un dossier en lot. Téléphone : la pastille de 44 px de la maquette
 * (`DossierMobile`) ; bureau : le lien d'accent à droite du titre (`CoffreBureau`), « (.zip) » compris.
 * Pendant la préparation, il le dit et ne se relance pas.
 *
 * TCK-2812 — l'archive préparée : « Préparation… » tant qu'elle se bâtit, « Télécharger l'archive » quand
 * elle est prête, « Réessayer » après un échec.
 */
function BoutonDArchive({
  bureau,
  nom,
  etat,
  onClick,
}: {
  readonly bureau: boolean;
  readonly nom: string;
  readonly etat: EtatDuBoutonDArchive;
  readonly onClick: () => void;
}) {
  const t = useTranslations('documents.coffre.archive');
  const enCours = etat === 'telechargement' || etat === 'preparation';
  const libelle =
    etat === 'telechargement'
      ? t('enCours')
      : etat === 'preparation'
        ? t('enPreparation')
        : etat === 'prete'
          ? bureau
            ? t('telechargerLArchiveZip')
            : t('telechargerLArchive')
          : etat === 'echec'
            ? t('reessayer')
            : bureau
              ? t('toutTelechargerZip')
              : t('toutTelecharger');
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={enCours}
      aria-busy={enCours}
      aria-label={enCours ? undefined : t(etat === 'prete' ? 'telechargerLArchiveNomme' : etat === 'echec' ? 'reessayerNomme' : 'toutTelechargerNomme', { nom })}
      className={cn(
        'outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-progress',
        bureau
          ? 'ml-auto rounded-md font-sans text-ui font-medium tracking-normal text-primary-deep hover:underline'
          : 'inline-flex h-11 flex-none items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-ui font-medium',
      )}
    >
      {bureau ? null : <Download className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />}
      {libelle}
    </button>
  );
}

/** TCK-2729 — le dossier lui-même dit qu'il est figé : dans un coffre mixte, l'avis seul ne nomme pas lequel. */
function MarqueLectureSeule() {
  const t = useTranslations('documents.coffre');
  return (
    <span className="inline-flex flex-none items-center gap-1 self-center font-sans text-legende font-medium tracking-normal text-muted-foreground">
      <Lock className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
      {t('dossierLectureSeule')}
    </span>
  );
}

function Accueil() {
  const t = useTranslations('documents.coffre.accueil');
  return (
    <div className="rounded-xl bg-secondary px-4 py-4">
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-card text-primary-deep">
        <FolderOpen className="size-5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <h2 className="mt-3 font-display text-xl leading-tight font-semibold tracking-titre">{t('titre')}</h2>
      <p className="mt-1.5 text-sm leading-snug text-encre-douce">{t('texte')}</p>
    </div>
  );
}

function AlerteDExpiration({
  vue,
  jours,
  nom,
  remplacable,
}: {
  readonly vue: EntreeVue;
  readonly jours: number;
  readonly nom: string;
  readonly remplacable: boolean;
}) {
  const t = useTranslations('documents.coffre.alerte');
  const id = remplacable && vue.geste.geste === 'ouvrir' ? vue.geste.documentId : null;
  return (
    <p data-testid="alerte-d-expiration" className="flex items-center gap-2.5 rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-3 text-sm leading-snug">
      <TriangleAlert className="size-icone flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {t.rich('texte', { nom: () => <span className="font-semibold">{nom}</span>, jours })}
      </span>
      {id !== null ? (
        <Link href={`/app/documents/${id}`} className="flex-none rounded-md font-semibold text-primary-deep outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
          {t('remplacer')}
        </Link>
      ) : null}
    </p>
  );
}

function Apercu({
  vue,
  nom,
  dossier,
  onTelecharger,
}: {
  readonly vue: EntreeVue;
  readonly nom: string;
  readonly dossier: string;
  readonly onTelecharger: (vue: EntreeVue, nom: string) => void;
}) {
  const t = useTranslations('documents.coffre');
  const f = useFormatteurs();
  const marques = useMarques()(vue);
  const e = vue.entree;
  const geste = vue.geste;
  const paires: [string, string][] = [];
  if (e.date) paires.push([t('apercu.date'), f.date(e.date)]);
  paires.push([t('apercu.rangeDans'), dossier]);
  if (e.kind === 'generated' && e.title && vue.nature !== 'releve' && vue.nature !== 'attestation') paires.push([t('apercu.reference'), e.title]);
  if (e.kind === 'generated') paires.push([t('apercu.fichier'), 'PDF']);

  return (
    <section data-testid="apercu-du-coffre" className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Aucune première page n'est servie : la tuile du document tient lieu d'aperçu. */}
      <div className="flex justify-center bg-muted px-5 py-8">
        <TuileDEntree vue={vue} className="size-16 rounded-xl" iconeClassName="size-8" />
      </div>
      <div className="p-4">
        <p className="text-corps leading-snug font-semibold">{nom}</p>
        {marques ? <div className="mt-2 flex flex-wrap items-center gap-1.5">{marques}</div> : null}
        <dl className="mt-3 divide-y divide-border border-y border-border">
          {paires.map(([libelle, valeur]) => (
            <div key={libelle} className="flex items-baseline justify-between gap-3 py-2 text-ui">
              <dt className="text-muted-foreground">{libelle}</dt>
              <dd className="min-w-0 truncate text-right font-medium">{valeur}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex gap-2">
          {geste.geste === 'telecharger' ? (
            <Button type="button" className="flex-1" onClick={() => onTelecharger(vue, nom)}>
              <Download data-icon="inline-start" aria-hidden="true" />
              {t('telecharger')}
            </Button>
          ) : geste.geste === 'ouvrir' ? (
            <>
              <Link href={`/app/documents/${geste.documentId}`} className={cn(buttonVariants(), 'flex-1')}>
                <ExternalLink data-icon="inline-start" aria-hidden="true" />
                {t('ouvrir')}
              </Link>
              {/* TCK-2898 — la pièce se télécharge aussi d'ici, sans passer par sa fiche. */}
              <Button type="button" variant="outline" size="icon" aria-label={t('telechargerNomme', { nom })} onClick={() => onTelecharger(vue, nom)}>
                <Download aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
