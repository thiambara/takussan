'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronRight, MapPinned, Search, XIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { PhotoDeTete } from '@/components/admin/super/PhotosDeQuartiers';
import { TextesDuLieu } from '@/components/admin/super/TextesDuLieu';
import { PageDesReferentiels } from '@/components/admin/super/referentiels/PageDesReferentiels';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Combobox, type OptionDeListe } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useApiQuery } from '@/hooks/useApiQuery';
import {
  lienDeLaSource,
  lireLaFiche,
  listerLesQuartiers,
  referentielsKeys,
  type EtatDePhoto,
  type EtatDeTexte,
  type FiltresDesQuartiers,
  type QuartierDuReferentiel,
} from '@/lib/queries/referentiels';
import { cn } from '@/lib/utils';
import type { GeoCity } from '@/types/geo';

const UNE_HEURE = 60 * 60 * 1000;

/** La table de tons des deux colonnes (maquette `console-referentiels`, écran « Quartiers »). */
const TON_PHOTO: Record<EtatDePhoto, StatusTone> = { commons: 'info', uploaded: 'success', none: 'neutral' };
const TON_TEXTE: Record<EtatDeTexte, StatusTone> = { published: 'success', draft: 'attention', none: 'neutral' };

/**
 * TCK-3057 (audit 11 § 5, décision 4a) — Référentiels › Quartiers : les quartiers APPROUVÉS (la file des propositions
 * est dans « Propositions »), filtrés par ville, par nom et par l'absence de texte ; le résumé de la ville entière
 * (`meta.summary`, TCK-3056) ; une table compacte — quartier, ville, annonces, **Photo**, **Texte** — dont chaque ligne
 * ouvre la **fiche du quartier** : photo de tête, texte de la page (FR, EN), les 5 dernières annonces, la page publique.
 *
 * La fiche se pose À CÔTÉ de la table dès 1280 px (`xl`), en panneau superposé au-dessous (AC-F6).
 *
 * ⚠ Aucun `useMemo` / `useCallback` : le React Compiler s'en charge (ADR-0015).
 */
export function QuartiersDuReferentiel() {
  const t = useTranslations('superAdmin.referentiels.quartiers');
  const idVille = useId();
  const idRecherche = useId();
  const [villeId, setVilleId] = useState<number | null>(null);
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [texte, setTexte] = useState<FiltresDesQuartiers['texte']>('all');
  const [page, setPage] = useState(1);
  const [choisi, setChoisi] = useState<number | null>(null);

  const villes = useApiQuery<{ readonly data: GeoCity[] }>(['geo', 'cities', null], '/api/public/geo/cities', { staleTime: UNE_HEURE });
  const optionsDeVille: OptionDeListe[] = (villes.data?.data ?? []).map((v) => ({ value: String(v.id), label: v.name }));
  const nomDeVille = optionsDeVille.find((o) => o.value === String(villeId))?.label ?? null;

  const filtres: FiltresDesQuartiers = { villeId, recherche, texte, page };
  const liste = useQuery({ queryKey: referentielsKeys.quartiers(filtres), queryFn: () => listerLesQuartiers(filtres) });
  const lignes = liste.data?.data ?? [];
  const meta = liste.data?.meta;
  const resume = meta?.summary;
  const optionsDeTexte = [
    { value: 'all', label: t('filtreTexte.all') },
    { value: 'none', label: t('filtreTexte.none') },
  ];

  return (
    <PageDesReferentiels onglet="geo">
      <div className="space-y-3">
        <form
          role="search"
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setRecherche(saisie.trim());
            setPage(1);
          }}
        >
          <div className="w-full sm:w-48">
            <label htmlFor={idVille} className="sr-only">{t('ville')}</label>
            <Combobox
              id={idVille}
              options={optionsDeVille}
              value={villeId === null ? null : String(villeId)}
              onChange={(option) => {
                setVilleId(option ? Number(option.value) : null);
                setPage(1);
              }}
              placeholder={t('toutesLesVilles')}
              chargement={villes.isLoading}
              aucunResultat={t('aucuneVille')}
            />
          </div>
          <div className="relative w-full sm:w-60">
            <label htmlFor={idRecherche} className="sr-only">{t('recherche')}</label>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 stroke-2 text-muted-foreground" aria-hidden="true" />
            <Input id={idRecherche} profil="recherche" placeholder={t('recherche')} className="pl-8" value={saisie} onChange={(e) => setSaisie(e.target.value)} />
            {/* Plusieurs champs dans le formulaire : sans bouton d'envoi, Entrée n'envoie rien (soumission implicite). */}
            <button type="submit" className="sr-only">{t('chercher')}</button>
          </div>
          <Select
            value={texte}
            onValueChange={(v) => {
              setTexte(v === 'none' ? 'none' : 'all');
              setPage(1);
            }}
            items={optionsDeTexte}
          >
            <SelectTrigger className="w-full sm:w-40" aria-label={t('filtreTexte.label')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {optionsDeTexte.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {resume ? (
            <p className="text-detail text-muted-foreground sm:ml-auto" data-testid="resume-quartiers">
              {nomDeVille
                ? t('resumeVille', { count: resume.neighborhoods, ville: nomDeVille, sansTexte: resume.without_text })
                : t('resume', { count: resume.neighborhoods, sansTexte: resume.without_text })}
            </p>
          ) : null}
        </form>

        <div className={cn(choisi !== null && 'xl:flex xl:items-start xl:gap-5')}>
          <div className="min-w-0 flex-1 space-y-3">
            <EtatDeLecture
              chargement={liste.isPending}
              erreur={liste.error}
              donnee={liste.data}
              onRetry={() => void liste.refetch()}
              quoi="liste"
              lignesDeSquelette={8}
              classeDeLigne="h-10"
              vide={lignes.length === 0}
              etatVide={
                <EmptyState
                  icon={<MapPinned className="size-6" strokeWidth={1.75} aria-hidden="true" />}
                  title={t('videTitre')}
                  description={t('videDetail')}
                />
              }
            >
              <TableDesQuartiers lignes={lignes} choisi={choisi} etroite={choisi !== null} ouvrir={setChoisi} />
            </EtatDeLecture>
            {meta && meta.last_page > 1 ? <Pagination page={meta.current_page} lastPage={meta.last_page} onChange={setPage} /> : null}
          </div>
          {choisi !== null ? <FicheDuQuartier key={choisi} id={choisi} fermer={() => setChoisi(null)} /> : null}
        </div>
      </div>
    </PageDesReferentiels>
  );
}

function TableDesQuartiers({
  lignes,
  choisi,
  etroite,
  ouvrir,
}: {
  readonly lignes: readonly QuartierDuReferentiel[];
  readonly choisi: number | null;
  readonly etroite: boolean;
  readonly ouvrir: (id: number) => void;
}) {
  const t = useTranslations('superAdmin.referentiels.quartiers');
  const tTexte = useTranslations('superAdmin.referentiels.quartiers.texte');
  const tLangues = useTranslations('superAdmin.textesDeLieu.locales');
  return (
    <>
      {/* Téléphone : une carte par quartier, lisible (maquette, écran téléphone « Quartiers »). */}
      <ul className="space-y-2.5 md:hidden" data-component="cartes-quartiers">
        {lignes.map((q) => (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => ouvrir(q.id)}
              aria-label={t('ouvrir', { name: q.name })}
              className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] font-semibold">{q.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
                  {t('annonces', { count: q.addresses_count })}
                  <StatusBadge tone={TON_PHOTO[q.photo]} label={t(`photo.telephone.${q.photo}`)} />
                  <StatusBadge tone={TON_TEXTE[q.text.fr]} label={tTexte('telephone', { etat: q.text.fr })} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block" data-component="table-quartiers">
        <table className="min-w-full text-ui">
          <caption className="sr-only">{t('caption')}</caption>
          <thead className="border-b border-border text-left text-detail text-muted-foreground">
            <tr>
              <th scope="col" className="h-10 px-4 font-medium">{t('colonnes.quartier')}</th>
              <th scope="col" className={cn('h-10 px-4 font-medium', etroite && 'xl:hidden')}>{t('colonnes.ville')}</th>
              <th scope="col" className="h-10 px-4 text-right font-medium">{t('colonnes.annonces')}</th>
              <th scope="col" className="h-10 px-4 font-medium">{t('colonnes.photo')}</th>
              <th scope="col" className="h-10 px-4 font-medium">{t('colonnes.texte')}</th>
              <th scope="col" className="h-10 w-10 px-2"><span className="sr-only">{t('colonnes.ouvrir')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lignes.map((q) => {
              const actif = q.id === choisi;
              return (
                <tr
                  key={q.id}
                  data-testid={`quartier-${q.id}`}
                  aria-selected={actif || undefined}
                  onClick={() => ouvrir(q.id)}
                  className={cn('relative cursor-pointer hover:bg-muted/40', actif && 'bg-primary/[0.07]')}
                >
                  <td className={cn('h-10 px-4', actif ? 'font-semibold' : 'font-medium')}>
                    {actif ? <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" aria-hidden="true" /> : null}
                    <button
                      type="button"
                      className="rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
                      aria-label={t('ouvrir', { name: q.name })}
                      onClick={(e) => {
                        e.stopPropagation();
                        ouvrir(q.id);
                      }}
                    >
                      {q.name}
                    </button>
                  </td>
                  <td className={cn('h-10 whitespace-nowrap px-4 text-encre-douce', etroite && 'xl:hidden')}>{q.city.name}</td>
                  <td className="h-10 px-4 text-right tabular-nums">{q.addresses_count}</td>
                  <td className="h-10 whitespace-nowrap px-4">
                    <StatusBadge tone={TON_PHOTO[q.photo]} label={t(`photo.${q.photo}`)} data-testid={`photo-${q.id}`} />
                  </td>
                  <td className="h-10 whitespace-nowrap px-4" title={tTexte('etat', { langue: tLangues('en'), etat: q.text.en })}>
                    <StatusBadge tone={TON_TEXTE[q.text.fr]} label={tTexte('etat', { langue: tLangues('fr'), etat: q.text.fr })} data-testid={`texte-${q.id}`} />
                  </td>
                  <td className="h-10 px-2 text-right text-muted-foreground">
                    <ChevronRight className="ml-auto size-4" aria-hidden="true" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** La fiche d'un quartier (décision 4a) : à côté de la table dès `xl`, en panneau superposé au-dessous. */
function FicheDuQuartier({ id, fermer }: { readonly id: number; readonly fermer: () => void }) {
  const t = useTranslations('superAdmin.referentiels.quartiers');
  const fiche = useQuery({ queryKey: referentielsKeys.fiche(id), queryFn: () => lireLaFiche(id) });
  const q = fiche.data;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-foreground/25 xl:hidden" aria-hidden="true" onClick={fermer} />
      <aside
        aria-label={q ? t('fiche.aria', { name: q.name }) : t('fiche.chargement')}
        data-component="fiche-quartier"
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex w-full max-w-[35rem] flex-col border-l border-border bg-card shadow-[-24px_0_48px_-32px_color-mix(in_oklab,var(--shadow-color)_45%,transparent)]',
          'xl:sticky xl:top-4 xl:z-auto xl:max-h-[calc(100dvh-2rem)] xl:w-[28rem] xl:flex-none xl:rounded-xl xl:border xl:shadow-none',
        )}
      >
        <div className="flex h-14 flex-none items-center gap-2 border-b border-border pl-5 pr-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{q?.name ?? ' '}</p>
            {q ? <p className="truncate text-xs text-muted-foreground">{t('fiche.sousTitre', { ville: q.city.name, count: q.properties_count })}</p> : null}
          </div>
          <Button type="button" variant="ghost" size="icon" className="size-11 md:size-9" onClick={fermer}>
            <XIcon className="size-5" aria-hidden="true" />
            <span className="sr-only">{t('fiche.fermer')}</span>
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <EtatDeLecture chargement={fiche.isPending} erreur={fiche.error} donnee={fiche.data} onRetry={() => void fiche.refetch()} lignesDeSquelette={4} classeDeLigne="h-20">
            {q ? (
              <>
                <PhotoDeTete id={q.id} nom={q.name} ville={q.city.name} photo={q.photo} />
                <TextesDuLieu type="neighborhood" id={q.id} nom={q.name} titre={t('fiche.texte')} etats={q.text} />
                <section aria-label={t('fiche.dernieres')}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('fiche.dernieres')}</h3>
                  {q.latest_properties.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('fiche.aucuneAnnonce')}</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                      {q.latest_properties.map((a) => {
                        const lien = lienDeLaSource({ property_id: a.id, title: a.title, reference: a.reference, agency: a.agency });
                        const libelle = a.agency ? t('fiche.annonce', { title: a.title ?? a.reference ?? '', agence: a.agency.name }) : (a.title ?? a.reference ?? '');
                        return (
                          <li key={a.id} className="flex h-9 items-center px-3">
                            {lien ? (
                              <Link href={lien} className="truncate hover:underline">{libelle}</Link>
                            ) : (
                              <span className="truncate">{libelle}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </>
            ) : null}
          </EtatDeLecture>
        </div>
        {q ? (
          <div className="flex flex-none items-center gap-2 border-t border-border px-5 py-3">
            <a
              href={q.public_path}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              data-testid="page-publique"
            >
              {t('fiche.pagePublique')}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
              <span className="sr-only">{t('fiche.nouvelOnglet')}</span>
            </a>
          </div>
        ) : null}
      </aside>
    </>
  );
}
