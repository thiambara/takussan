import Image from 'next/image';
import { notFound, permanentRedirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowLeft, ArrowRight, Building2, ChevronRight, FileText, ShieldCheck } from 'lucide-react';

import { EmptyState, ErrorState } from '@/components/feedback';
import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { BogolanPattern } from '@/components/property/cards/BogolanPattern';
import { PropertyCardStandard } from '@/components/property/cards/PropertyCardStandard';
import { CARD_SIZES_SEARCH_GRID } from '@/components/property/card-image-sizes';
import { CarteDeGuide } from '@/components/guides/CarteDeGuide';
import { BlocIndiceDuLieu } from '@/components/public/indice/BlocIndiceDuLieu';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { cheminLocalise } from '@/i18n/routing';
import { type MaillonDuFil, jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import { type Guide, guidesDeLaLangue } from '@/lib/guides/contenu';
import { estLangueDeGuide } from '@/lib/guides/langues';
import { DonneesStructurees } from '@/lib/jsonld';
import { elementsDeBiens, jsonLdListe } from '@/lib/jsonld-liste';
import { jsonLdLieu } from '@/lib/jsonld-lieu';
import {
  type LieuDto,
  CLE_DE_CONTRAT,
  CONTRATS_DE_LIEU,
  SEGMENTS_DE_TYPE,
  cheminDuLieu,
  cleDuTitre,
  nomDuLieu,
} from '@/lib/places/lieux';
import { guidesDuLieu } from '@/lib/places/guides-du-lieu';
import { type PropsDuLieu, pageDuLieu } from '@/lib/places/page-du-lieu';
import { lireIndice } from '@/lib/queries/indice';
import { cn } from '@/lib/utils';

import { type Traducteur, TexteDuLieu } from './TexteDuLieu';

/** Le chemin de la ville d'un lieu. */
function cheminDeLaVille(lieu: LieuDto): string {
  return cheminDuLieu({ ville: lieu.type === 'city' ? lieu.slug : (lieu.city?.slug ?? lieu.slug) });
}

function Titre({ id, titre, sous }: { readonly id: string; readonly titre: string; readonly sous?: string }) {
  return (
    <div className="mb-4 min-w-0">
      <h2 id={id} className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
        {titre}
      </h2>
      {sous ? <p className="mt-1 text-sm text-muted-foreground">{sous}</p> : null}
    </div>
  );
}

/** Les compteurs par contrat et par type, chacun vers sa déclinaison (`…/rent/apartment`). */
function CompteursDuLieu({ lieu, base, t }: { readonly lieu: LieuDto; readonly base: { ville: string; quartier?: string }; readonly t: Traducteur }) {
  const contrats = CONTRATS_DE_LIEU.filter((c) => (lieu.counts.contracts[c]?.total ?? 0) > 0);
  if (contrats.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-display text-lg font-semibold tracking-tight text-foreground">
        {t('counts.title', { count: lieu.counts.total, place: lieu.name })}
      </h2>
      <div className="mt-3 grid gap-5">
        {contrats.map((contrat) => {
          const c = lieu.counts.contracts[contrat];
          const types = SEGMENTS_DE_TYPE.filter((type) => (c.types[type] ?? 0) > 0);
          return (
            <div key={contrat}>
              <LienLocalise
                href={cheminDuLieu({ ...base, contrat })}
                prefetch={false}
                className="flex items-baseline justify-between border-b border-border pb-2 font-display text-base font-semibold text-foreground hover:text-primary-deep"
              >
                {t(`contracts.${CLE_DE_CONTRAT[contrat]}`)}
                <span className="tabular-nums">{c.total}</span>
              </LienLocalise>
              {types.length > 0 ? (
                <ul className="mt-1">
                  {types.map((type) => (
                    <li key={type}>
                      <LienLocalise
                        href={cheminDuLieu({ ...base, contrat, type })}
                        prefetch={false}
                        className="flex min-h-11 items-center justify-between text-sm text-encre-douce hover:text-foreground lg:min-h-9"
                      >
                        {t(`types.${type}`)}
                        <span className="tabular-nums text-muted-foreground">{c.types[type]}</span>
                      </LienLocalise>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** La pagination : des liens `<a>` (un robot les suit), la page 1 sans `?page`. */
function Pagination({ base, page, derniere, t }: { readonly base: string; readonly page: number; readonly derniere: number; readonly t: Traducteur }) {
  if (derniere <= 1) return null;
  const lien = (n: number) => (n <= 1 ? base : `${base}?page=${n}`);
  const classe = 'inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted';
  return (
    <nav aria-label={t('pagination.label')} className="mt-8 flex flex-wrap items-center justify-between gap-3">
      {page > 1 ? (
        <LienLocalise href={lien(page - 1)} prefetch={false} rel="prev" className={classe}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('pagination.previous')}
        </LienLocalise>
      ) : <span />}
      <p className="text-sm tabular-nums text-muted-foreground">{t('pagination.status', { page, total: derniere })}</p>
      {page < derniere ? (
        <LienLocalise href={lien(page + 1)} prefetch={false} rel="next" className={classe}>
          {t('pagination.next')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </LienLocalise>
      ) : <span />}
    </nav>
  );
}

/** Les quartiers d'une ville en tuiles photo (maquette ville A) : ceux qui ont une page indexable, puis les autres en ligne. */
function QuartiersEnTuiles({ lieu, t }: { readonly lieu: LieuDto; readonly t: Traducteur }) {
  const tous = lieu.neighborhoods ?? [];
  const avecPage = tous.filter((q) => q.indexable);
  const autres = tous.filter((q) => !q.indexable && q.counts.total > 0);
  if (avecPage.length === 0 && autres.length === 0) return null;
  return (
    <section aria-labelledby="quartiers" className="mt-14">
      <Titre id="quartiers" titre={t('neighbourhoods.title', { city: lieu.name })} sous={avecPage.length > 0 ? t('neighbourhoods.subtitle', { count: avecPage.length }) : undefined} />
      {avecPage.length > 0 ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          {avecPage.map((q) => (
            <li key={q.slug}>
              <LienLocalise href={cheminDuLieu({ ville: lieu.slug, quartier: q.slug })} prefetch={false} className="group block">
                <div className={cn('relative aspect-4/3 overflow-hidden rounded-xl', q.photo ? 'bg-muted' : 'bg-secondary')}>
                  {q.photo ? (
                    <Image src={q.photo} alt="" fill sizes="(min-width: 1024px) 16vw, (min-width: 640px) 31vw, 46vw" className="object-cover" />
                  ) : (
                    // Sans photo posée (ADR-0109) : le repli des tuiles de l'accueil (`TuileDeQuartier`), le motif
                    // bogolan à 6 % — jamais la photo d'un bien prise pour celle du quartier.
                    <span aria-hidden="true" data-testid="motif-de-tuile" className="absolute inset-0 text-foreground opacity-[0.06]">
                      <BogolanPattern className="h-full w-full" color="currentColor" />
                    </span>
                  )}
                </div>
                <p className="mt-2 font-display text-base font-semibold text-foreground group-hover:text-primary-deep">{q.name}</p>
                <p className="text-sm tabular-nums text-muted-foreground">{t('neighbourhoods.tileCount', { count: q.counts.total })}</p>
              </LienLocalise>
            </li>
          ))}
        </ul>
      ) : null}
      {autres.length > 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {t('neighbourhoods.others')}{' '}
          {autres.map((q, i) => (
            <span key={q.slug}>
              {i > 0 ? ', ' : ''}
              <LienLocalise href={cheminDuLieu({ ville: lieu.slug, quartier: q.slug })} prefetch={false} className="underline underline-offset-4 hover:text-foreground">
                {q.name}
              </LienLocalise>{' '}
              ({q.counts.total})
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}

function AgencesDuLieu({ lieu, t }: { readonly lieu: LieuDto; readonly t: Traducteur }) {
  if (lieu.agencies.length === 0) return null;
  return (
    <section aria-labelledby="agences">
      <Titre id="agences" titre={t('agencies.title', { place: lieu.name })} />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {lieu.agencies.map((a) => (
          <li key={a.id}>
            <LienLocalise href={`/agencies/${encodeURIComponent(a.slug)}`} prefetch={false} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 hover:border-primary/40">
              <span className="relative inline-flex size-10 flex-none items-center justify-center overflow-hidden rounded-full bg-secondary text-primary-deep">
                {a.logo_url ? <Image src={a.logo_url} alt="" fill sizes="2.5rem" className="object-cover" /> : <Building2 className="size-5" aria-hidden="true" />}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 truncate text-sm font-semibold text-foreground">
                  {a.name}
                  {a.is_verified ? <ShieldCheck className="size-4 flex-none text-success" role="img" aria-label={t('agencies.verified')} /> : null}
                </span>
                <span className="block text-xs text-muted-foreground">{t('agencies.count', { count: a.listings_count, place: lieu.name })}</span>
              </span>
            </LienLocalise>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * TCK-3028 (suite) — les guides liés (maquettes quartier A et ville A) : ceux dont `related.places` vise ce lieu
 * ou sa ville (`guidesDuLieu`), en cartes, quatre au plus ; rien sans guide lié.
 */
async function GuidesDuLieu({ guides, lieu, t }: { readonly guides: readonly Guide[]; readonly lieu: LieuDto; readonly t: Traducteur }) {
  if (guides.length === 0) return null;
  // Les cartes (composant serveur asynchrone) rendues ici : la page reste un arbre synchrone une fois attendue.
  const cartes = await Promise.all(guides.map((g) => CarteDeGuide({ guide: g })));
  const estVille = lieu.type === 'city';
  return (
    <section aria-labelledby="guides-lies">
      <div className="mb-4 flex items-end justify-between gap-4">
        <Titre
          id="guides-lies"
          titre={estVille ? t('guides.titleCity', { place: lieu.name }) : t('guides.title')}
          sous={estVille ? undefined : t('guides.subtitle')}
        />
        <LienLocalise href="/guides" prefetch={false} className="mb-4 inline-flex min-h-11 flex-none items-center gap-1 text-sm font-medium text-primary-deep underline-offset-4 hover:underline lg:min-h-9">
          {t('guides.all')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </LienLocalise>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cartes.map((carte, i) => (
          <li key={guides[i]!.slug} className="flex [&>a]:w-full">
            {carte}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FilDuLieu({ maillons, t }: { readonly maillons: readonly MaillonDuFil[]; readonly t: Traducteur }) {
  return (
    <nav aria-label={t('breadcrumbAria')} className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      {maillons.map((m, i) => (
        <span key={`${i}-${m.libelle}`} className="inline-flex items-center gap-1">
          {i > 0 ? <ChevronRight className="size-3.5" aria-hidden="true" /> : null}
          {m.href ? (
            <LienLocalise href={m.href} prefetch={false} className="underline-offset-4 hover:text-foreground hover:underline">
              {m.libelle}
            </LienLocalise>
          ) : (
            <span aria-current="page" className="text-foreground">{m.libelle}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function LieuIndisponible({ t }: { readonly t: Traducteur }) {
  return (
    <>
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="mx-auto max-w-3xl px-4 py-20 focus:outline-none sm:px-6 lg:px-8">
        <h1 className="mb-6 font-display text-2xl font-semibold text-foreground sm:text-3xl">{t('unavailable.title')}</h1>
        <ErrorState message={t('unavailable.body')} />
      </main>
      <Footer />
    </>
  );
}

/**
 * TCK-3028 (ADR-0141 § 1) — une page de lieu : ville, quartier, et leurs déclinaisons par contrat et par
 * type. Maquettes retenues : quartier A et ville A (« le guide d'abord ») — le texte signé et la photo ouvrent
 * la page, compteurs et indice dans une colonne à côté au bureau, puis les annonces.
 *
 * - Segment inconnu, lieu inconnu, quartier en attente ou refusé : `notFound()` dans le CORPS (le seul qui
 *   porte le 404, cf. `agencies/[slug]/page.tsx`). Aucune frontière de suspension au-dessus.
 * - Quartier fusionné : le proxy répond 301 vers la cible pour un document ; une navigation client (RSC), qui
 *   ne passe pas par lui, reçoit ici le `permanentRedirect` de Next.
 * - Les annonces et le texte sont RENDUS PAR LE SERVEUR (AC3) : aucun `useEffect`, aucun `<Suspense>`.
 */
export async function PageDuLieu(props: PropsDuLieu) {
  const donnees = await pageDuLieu(props, await getLocale());
  if (donnees.etat === 'introuvable') notFound();
  if (donnees.etat === 'fusionne') permanentRedirect(cheminLocalise(donnees.cible, donnees.locale));
  const t: Traducteur = await getTranslations('places');
  if (donnees.etat === 'indisponible') return <LieuIndisponible t={t} />;

  const { lieu, demande, locale, resultat, compte, page, cheminDeBase } = donnees;
  // TCK-3032 — l'indice du lieu (dernière période), lu ici pour que le bloc reste un rendu synchrone.
  const ti: Traducteur = await getTranslations('priceIndex');
  const indice = await lireIndice(demande.quartier ? `${demande.ville}/${demande.quartier}` : demande.ville);
  const estVille = lieu.type === 'city';
  const facette = demande.contrat !== undefined;
  const base = { ville: demande.ville, ...(demande.quartier ? { quartier: demande.quartier } : {}) };
  // TCK-3028 (suite) — les guides liés, sur la page du lieu (comme les agences), dans les langues des guides
  // seulement : sous `/wo`, aucun bloc (`/wo/guides/…` redirige vers le français).
  const guides = !facette && estLangueDeGuide(locale) ? guidesDuLieu(await guidesDeLaLangue(locale), base) : [];
  const titre = facette ? t(cleDuTitre(demande.contrat, demande.type), { place: nomDuLieu(lieu) }) : lieu.name;

  // Le fil : Accueil › ville › quartier › contrat › type ; le dernier maillon est la page.
  const maillons: MaillonDuFil[] = [{ libelle: t('breadcrumbHome'), href: '/' }];
  const ville = estVille ? { name: lieu.name } : lieu.city;
  if (ville) maillons.push({ libelle: ville.name, href: cheminDeLaVille(lieu) });
  if (!estVille) maillons.push({ libelle: lieu.name, href: cheminDuLieu(base) });
  if (demande.contrat) maillons.push({ libelle: t(`contracts.${CLE_DE_CONTRAT[demande.contrat]}`), href: cheminDuLieu({ ...base, contrat: demande.contrat }) });
  if (demande.contrat && demande.type) maillons.push({ libelle: t(`types.${demande.type}`), href: cheminDuLieu({ ...base, contrat: demande.contrat, type: demande.type }) });
  const dernier = maillons.length - 1;
  maillons[dernier] = { libelle: maillons[dernier]!.libelle };

  const biens = resultat?.data ?? [];
  const itemList = biens.length > 0 ? jsonLdListe(elementsDeBiens(biens), locale, (page - 1) * (resultat?.meta.per_page ?? 0)) : null;
  const rechercheLibre = new URLSearchParams({ city: ville?.name ?? lieu.name });
  if (!estVille) rechercheLibre.set('location', lieu.name);
  // `sort=relevance` (l'ordre par défaut) : une URL de liste qui porte un autre paramètre que le lieu n'est
  // PAS redirigée vers la page de lieu par le proxy — sans lui, « Affiner » ramènerait ici.
  rechercheLibre.set('sort', 'relevance');

  return (
    <>
      <DonneesStructurees donnees={jsonLdLieu(lieu, cheminDeBase, locale)} />
      <DonneesStructurees donnees={jsonLdFilDAriane(maillons, locale)} />
      {itemList ? <DonneesStructurees donnees={itemList} /> : null}
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="pb-16 focus:outline-none">
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
          <FilDuLieu maillons={maillons} t={t} />
          <header className="mt-4 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary-deep">
              {estVille ? t('kicker.city', { region: lieu.region.name }) : t('kicker.neighbourhood', { city: lieu.city?.name ?? '' })}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{titre}</h1>
          </header>
          {lieu.photo && !facette ? (
            <div className="relative mt-5 aspect-4/3 overflow-hidden rounded-xl bg-muted sm:aspect-21/9">
              <Image src={lieu.photo} alt={t('photoAlt', { place: lieu.name })} fill priority sizes="(min-width: 1280px) 1216px, 100vw" className="object-cover" />
            </div>
          ) : null}

          <div className="mt-8 grid gap-10 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              {lieu.text && !facette ? (
                <TexteDuLieu texte={lieu.text} locale={locale} replie={compte > 0} t={t} />
              ) : null}
              {lieu.text && facette ? (
                <p className="text-base leading-relaxed text-encre-douce">
                  {/* TCK-3132 — le chapô peut être en français sous `/en` et `/wo` ; le lien, lui, est traduit. */}
                  <span lang={lieu.text.locale}>{lieu.text.intro}</span>{' '}
                  <LienLocalise href={cheminDuLieu(base)} prefetch={false} className="font-medium text-primary-deep underline underline-offset-4">
                    {t('guideOf', { place: lieu.name })}
                  </LienLocalise>
                </p>
              ) : null}
            </div>
            <aside className="min-w-0 space-y-6 lg:col-span-5">
              <CompteursDuLieu lieu={lieu} base={base} t={t} />
              {/* TCK-3032 — l'indice des prix du lieu (cases publiées seulement) ; aucun indice de courte durée. */}
              {demande.contrat === 'short-stay' ? null : (
                <BlocIndiceDuLieu
                  resultat={indice}
                  t={t}
                  ti={ti}
                  nom={lieu.name}
                  locale={locale}
                  contrat={demande.contrat}
                  type={demande.type}
                />
              )}
            </aside>
          </div>

          {estVille ? <QuartiersEnTuiles lieu={lieu} t={t} /> : null}

          <div className="mt-14 space-y-14">
            <section id="annonces" aria-labelledby="titre-annonces" className="scroll-mt-28">
              <div className="mb-4 flex items-end justify-between gap-4">
                <Titre
                  id="titre-annonces"
                  titre={facette ? titre : t('listings.title', { place: lieu.name })}
                  sous={compte > 0 ? t('listings.count', { count: compte }) : undefined}
                />
                {compte > 0 ? (
                  <LienLocalise href={`/properties?${rechercheLibre.toString()}`} prefetch={false} className="mb-4 inline-flex min-h-11 flex-none items-center gap-1 text-sm font-medium text-primary-deep underline-offset-4 hover:underline lg:min-h-9">
                    {t('listings.refine')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </LienLocalise>
                ) : null}
              </div>
              {biens.length > 0 ? (
                <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                  {biens.map((bien, index) => (
                    <li key={bien.id} className="w-full [&>article]:w-full">
                      <PropertyCardStandard property={bien} index={index} sizes={CARD_SIZES_SEARCH_GRID} />
                    </li>
                  ))}
                </ul>
              ) : compte > 0 && resultat === null ? (
                <ErrorState message={t('listings.unavailable')} />
              ) : (
                <EmptyState
                  icon={<Building2 className="size-6" aria-hidden="true" />}
                  title={t('listings.empty', { place: lieu.name })}
                  description={t('listings.emptyBody')}
                  action={
                    !estVille || facette ? (
                      <LienLocalise href={facette ? cheminDuLieu(base) : cheminDeLaVille(lieu)} prefetch={false} className="inline-flex h-10 items-center rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-foreground hover:bg-muted">
                        {t('listings.emptyAction', { place: facette ? lieu.name : (lieu.city?.name ?? lieu.name) })}
                      </LienLocalise>
                    ) : undefined
                  }
                />
              )}
              {resultat ? <Pagination base={cheminDeBase} page={page} derniere={resultat.meta.last_page} t={t} /> : null}
            </section>

            {!facette ? <AgencesDuLieu lieu={lieu} t={t} /> : null}

            {await GuidesDuLieu({ guides, lieu, t })}

            {!estVille && lieu.city ? (
              <nav aria-label={t('neighbourhoods.title', { city: lieu.city.name })} className={cn('border-t border-border pt-8')}>
                <LienLocalise href={cheminDeLaVille(lieu)} prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary-deep underline-offset-4 hover:underline lg:min-h-9">
                  <FileText className="size-4" aria-hidden="true" />
                  {t('allNeighbourhoods', { city: lieu.city.name })}
                </LienLocalise>
              </nav>
            ) : null}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
