'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { GitMerge, Info, Loader2, Package, Pencil, Search, Tags, Trash2 } from 'lucide-react';

import { Geste } from '@/components/admin/super/briques';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Combobox, type OptionDeListe } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormError, FormGlobalError } from '@/components/forms/FormError';
import { traduireChampsErreurs } from '@/lib/schemas/messages';
import { cn } from '@/lib/utils';
import { cibleDeLigne, cibleVoisine, controleDeLigne, placeDeLaLigne, repliDeLaListe } from '@/lib/focus-de-ligne';
import { useAnnonce } from '@/hooks/useAnnonce';
import { useFocusDemande } from '@/hooks/useFocusDemande';
import { useTraducteurValidation } from '@/hooks/useTraducteurValidation';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { Tag } from '@/types/tag';
import {
  createConsoleTagAction,
  deleteConsoleTagAction,
  fetchConsoleTagsAction,
  updateConsoleTagAction,
} from '@/app/actions/console';
import { tagTypeValues } from '@/lib/enums/tag';
import type { TagFormValues } from '@/lib/schemas/tag';
import { ESPACE_DU_CATALOGUE } from '@/lib/libelle-equipement';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { agirSurProposition } from '@/lib/queries/super-admin-propositions';
import type { EquipementDeConsole } from '@/lib/queries/referentiels-serveur';
import { AMENITY_ICON_KEYS } from '@/app/[locale]/(public)/properties/[slug]/components/amenity-icons';

/** TCK-1725 — la valeur de l'option « Icône par défaut » : une `SelectItem` ne porte pas de chaîne vide. */
const SANS_ICONE = '__aucune__';

/** Le nom de la liste, pour le focus (P306.04) : le contrôle d'une ligne est « Renommer ». */
const LISTE_DES_ETIQUETTES = 'etiquettes';

/** Les deux genres de la liste (TCK-3056, `TagCatalogAdminController::TYPES_PAR_GENRE`). */
type Genre = 'amenity' | 'label';

function genreDe(e: Pick<EquipementDeConsole, 'type'>): Genre {
  return e.type === 'crm' || e.type === 'label' ? 'label' : 'amenity';
}

/**
 * Ce que la table montre : les équipements et étiquettes en usage. Une proposition (`pending`) vit dans l'onglet
 * « Propositions », un refus n'est plus une valeur des listes.
 */
function estListe(e: Pick<EquipementDeConsole, 'status'>): boolean {
  return e.status !== 'pending' && e.status !== 'rejected';
}

/** Une ligne écrite par `/api/tags` (forme `Tag`) posée SUR la ligne de la console : drapeaux et comptes gardés. */
function fusionnerLigne(ligne: EquipementDeConsole, ecrite: Tag | undefined): EquipementDeConsole {
  if (!ecrite) return ligne;
  return { ...ligne, name: ecrite.name, slug: ecrite.slug, icon: ecrite.icon, color: ecrite.color };
}

interface TagsManagerProps {
  readonly initialTags: EquipementDeConsole[];
}

function emptyFormValues(): TagFormValues {
  return { name: '', type: 'amenity', icon: '', color: '', description: '' };
}

/**
 * TCK-066, refait par TCK-3057 (audit 11 § 4, décision 5a) — « Équipements et tags » des Référentiels.
 *
 *  · sous-filtre **Équipements / Étiquettes des agences** : les étiquettes CRM sont à part, la vue par défaut n'en
 *    montre aucune ;
 *  · table : nom (icône), type, **Annonces** ; Renommer · Fusionner dans… · Supprimer — **chacune rendue seulement si
 *    l'API la dit possible** (`mergeable`, `deletable`, TCK-3056) et sous le geste du `super_admin` (`<Geste>`) ;
 *  · supprimer un équipement utilisé mais fusionnable ouvre « … l'utilisent : fusionnez-le plutôt » ;
 *  · recherche côté client, sur la liste ENTIÈRE (TCK-1749) ; création (libellé, type, icône, couleur) ; renommage en
 *    ligne ; suppression refusée en 409 avec son message.
 *
 * ⚠ Aucun `useMemo` / `useCallback` : le React Compiler s'en charge (ADR-0015).
 */
export function TagsManager({ initialTags }: TagsManagerProps) {
  const t = useTranslations('superAdmin.referentiels.equipements');
  const tCommon = useTranslations('common.actions');
  // À la RACINE du dictionnaire : les clés des schémas sont des chemins absolus (`validation.tag.…`).
  const tValidation = useTraducteurValidation();
  const [tags, setTags] = useState<EquipementDeConsole[]>(initialTags);
  const [genre, setGenre] = useState<Genre>('amenity');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [fusion, setFusion] = useState<EquipementDeConsole | null>(null);
  const [suppressionGardee, setSuppressionGardee] = useState<EquipementDeConsole | null>(null);
  const [isPending, startTransition] = useTransition();
  const demanderLeFocus = useFocusDemande(isPending);
  const { zone: zoneDAnnonce, annoncer } = useAnnonce();

  const enListe = tags.filter(estListe);
  const comptes = {
    amenity: enListe.filter((e) => genreDe(e) === 'amenity').length,
    label: enListe.filter((e) => genreDe(e) === 'label').length,
  };
  const q = searchQuery.trim().toLowerCase();
  // CLO-11 — les plus portés d'abord (maquette `console-referentiels`) ; à égalité, l'ordre de l'API (le nom).
  const filteredTags = enListe
    .filter((e) => genreDe(e) === genre && (q === '' || e.name.toLowerCase().includes(q)))
    .sort((a, b) => (genre === 'amenity' ? b.properties_count - a.properties_count : (b.clients_count ?? 0) - (a.clients_count ?? 0)));

  /** Relit la liste entière : une fusion change le compte de l'équipement qui reste, une création ses drapeaux. */
  const relire = async () => {
    const result = await fetchConsoleTagsAction().catch(() => ({ ok: false as const, data: null }));
    if (result.ok && result.data) setTags(result.data.data);
  };

  const beginEdit = (tag: EquipementDeConsole) => {
    setEditingId(tag.id);
    setEditingName(tag.name);
    setRowError(null);
  };

  /** P306.05 — le champ se ferme : le focus revient à « Renommer », ou à un élément stable si la recherche écarte la ligne. */
  const cancelEdit = (tag: EquipementDeConsole) => {
    demanderLeFocus(
      () => controleDeLigne(LISTE_DES_ETIQUETTES, String(tag.id)) ?? cibleVoisine({ liste: LISTE_DES_ETIQUETTES, voisines: [] }),
      document.activeElement,
    );
    setEditingId(null);
    setEditingName('');
    setRowError(null);
  };

  const commitEdit = (tag: EquipementDeConsole) => {
    const trimmed = editingName.trim();
    if (trimmed === '' || trimmed === tag.name) {
      cancelEdit(tag);
      return;
    }
    startTransition(async () => {
      const result = await updateConsoleTagAction(tag.id, { name: trimmed });
      if (!result.ok) {
        setRowError({ id: tag.id, message: result.message });
        return;
      }
      setTags((prev) => prev.map((e) => (e.id === tag.id ? fusionnerLigne(e, result.data) : e)));
      cancelEdit(tag);
    });
  };

  const supprimer = (tag: EquipementDeConsole) => {
    const place = placeDeLaLigne(LISTE_DES_ETIQUETTES, tag.id);
    startTransition(async () => {
      const result = await deleteConsoleTagAction(tag.id);
      if (!result.ok) {
        setRowError({ id: tag.id, message: result.status === 409 ? t('deleteConflict') : result.message });
        return;
      }
      setTags((prev) => prev.filter((item) => item.id !== tag.id));
      annoncer(t('annonceSupprimee'));
      demanderLeFocus(() => cibleVoisine(place), place.depuis);
    });
  };

  /** « Supprimer » : direct quand rien ne le porte ; sinon, un équipement fusionnable propose la fusion. */
  const demanderSuppression = (tag: EquipementDeConsole) => {
    setRowError(null);
    if (tag.deletable) supprimer(tag);
    else setSuppressionGardee(tag);
  };

  const handleCreate = async (values: TagFormValues) => {
    setGlobalError(null);
    // TCK-1196 (P104.02) — le schéma (donc zod) se charge à l'envoi du dialogue de création, fermé au chargement.
    const { normaliseTagForm, tagFormSchema } = await import('@/lib/schemas/tag');
    const parsed = tagFormSchema.safeParse(values);
    if (!parsed.success) {
      return {
        ok: false as const,
        errors: traduireChampsErreurs(parsed.error.flatten().fieldErrors as Record<string, string[]>, tValidation),
      };
    }
    const result = await createConsoleTagAction(normaliseTagForm(parsed.data));
    if (!result.ok) {
      setGlobalError(result.message);
      return { ok: false as const, errors: result.errors ?? {} };
    }
    void relire();
    return { ok: true as const };
  };

  const ciblesDeFusion = (source: EquipementDeConsole) =>
    enListe.filter((e) => e.id !== source.id && genreDe(e) === 'amenity' && e.status === 'approved');

  return (
    <div className="space-y-3">
      {zoneDAnnonce}
      {globalError ? (
        <FormGlobalError>
          <span className="flex items-center justify-between gap-4">
            <span>{globalError}</span>
            <Button type="button" onClick={() => setGlobalError(null)} variant="ghost" size="xs">
              {tCommon('close')}
            </Button>
          </span>
        </FormGlobalError>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2" role="tablist" aria-label={t('sousFiltre')}>
          {(['amenity', 'label'] as const).map((g) => {
            const actif = genre === g;
            return (
              <Button
                key={g}
                {...(actif ? repliDeLaListe(LISTE_DES_ETIQUETTES) : null)}
                role="tab"
                aria-selected={actif}
                type="button"
                onClick={() => setGenre(g)}
                variant="outline"
                // CLO-11 — le sous-filtre actif est plein, d'encre (maquette `console-referentiels`).
                // L'encre se pose sur les enfants, pas sur le conteneur (garde check-heritage-encre : un couple
                // bg/text retourné sur un conteneur laisse ses descendants lire la palette de départ).
                className={cn('h-[1.875rem] gap-1.5 rounded-full px-3 text-ui', actif && 'border-foreground bg-foreground hover:bg-foreground/90')}
              >
                <span className={cn(actif && 'text-background')}>{t(`genres.${g}`)}</span>
                <span className={cn('tabular-nums opacity-70', actif && 'text-background')}>{comptes[g]}</span>
              </Button>
            );
          })}
        </div>
        <div className="relative w-full sm:ml-3 sm:w-[15rem]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 stroke-2 text-muted-foreground" aria-hidden="true" />
          <Input
            profil="recherche"
            aria-label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8"
          />
        </div>
        {genre === 'amenity' ? (
          <Geste geste={GESTE_SUPER_ADMIN}>
            <Button type="button" className="sm:ml-auto" onClick={() => setCreateOpen(true)}>
              <span>{t('new')}</span>
            </Button>
          </Geste>
        ) : null}
      </div>

      {genre === 'label' ? (
        <p className="flex items-start gap-1.5 text-[0.75rem] text-muted-foreground">
          <Info className="mt-px size-3.5 flex-none stroke-2" aria-hidden="true" />
          {t('etiquettesAide')}
        </p>
      ) : null}

      {/* CLO-11 — au téléphone, la même table se lit en cartes (maquette `console-referentiels`, `CarteTel`) : nom, compte,
          gestes ; l'en-tête et les colonnes « Type », « Annonces » et « Icône » se taisent. */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent" data-component="table-equipements">
        <table className="min-w-full text-ui max-md:block">
          <caption className="sr-only">{t(`genres.${genre}`)}</caption>
          <thead className="border-b border-border text-left text-[0.75rem] text-muted-foreground max-md:sr-only">
            <tr>
              <th scope="col" className="h-[2.5rem] px-4 font-medium">{t(genre === 'amenity' ? 'columns.amenity' : 'columns.label')}</th>
              {genre === 'amenity' ? (
                <>
                  <th scope="col" className="h-[2.5rem] w-[6.875rem] px-4 font-medium">{t('columns.type')}</th>
                  <th scope="col" className="h-[2.5rem] w-[5.625rem] px-4 text-right font-medium">{t('columns.properties')}</th>
                  <th scope="col" className="h-[2.5rem] w-[5.625rem] px-4 font-medium">{t('columns.icon')}</th>
                </>
              ) : (
                <th scope="col" className="h-[2.5rem] px-4 text-right font-medium">{t('columns.clients')}</th>
              )}
              <th scope="col" className="h-[2.5rem] px-4"><span className="sr-only">{t('columns.actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-md:block max-md:space-y-2.5 max-md:divide-y-0">
            {filteredTags.length === 0 ? (
              <tr className="max-md:block">
                <td colSpan={5} className="p-0 max-md:block max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card">
                  <EmptyState
                    className="border-0"
                    icon={<Tags className="size-8" aria-hidden="true" />}
                    title={t('empty_title')}
                    description={t('empty_description')}
                  />
                </td>
              </tr>
            ) : (
              filteredTags.map((tag) => {
                const isEditing = editingId === tag.id;
                return (
                  <tr
                    key={tag.id}
                    className="h-[2.5rem] max-md:flex max-md:min-h-[4rem] max-md:items-center max-md:gap-3 max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card max-md:px-4 max-md:py-2.5"
                    data-testid={`equipement-${tag.id}`}
                  >
                    <td className="min-w-40 px-4 py-1 font-medium text-foreground max-md:block max-md:min-w-0 max-md:flex-1 max-md:p-0">
                      {isEditing ? (
                        <Input
                          profil="mots"
                          enterKeyHint="done"
                          autoFocus
                          placeholder={t('form.namePlaceholder')}
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          readOnly={isPending}
                          onKeyDown={(e) => {
                            if (isPending) return;
                            if (e.key === 'Enter') commitEdit(tag);
                            if (e.key === 'Escape') cancelEdit(tag);
                          }}
                          aria-label={t('actions.renameField', { name: tag.name })}
                        />
                      ) : (
                        <>
                          <span className="flex items-center gap-2 max-md:block max-md:truncate max-md:text-[0.9375rem] max-md:font-semibold">
                            {genre === 'amenity' ? <Package className="size-4 flex-none text-muted-foreground max-md:hidden" strokeWidth={1.75} aria-hidden="true" /> : null}
                            {tag.name}
                          </span>
                          <span className="mt-0.5 block text-ui font-normal text-muted-foreground md:hidden" aria-hidden="true">
                            {genre === 'amenity' ? t('compteAnnonces', { count: tag.properties_count }) : t('compteClients', { count: tag.clients_count ?? 0 })}
                          </span>
                        </>
                      )}
                      {rowError?.id === tag.id ? <FormError>{rowError.message}</FormError> : null}
                    </td>
                    {genre === 'amenity' ? (
                      <>
                        <td className="whitespace-nowrap px-4 py-1 text-encre-douce max-md:hidden">{t(`types.${tag.type}`)}</td>
                        <td className="whitespace-nowrap px-4 py-1 text-right tabular-nums max-md:hidden">{tag.properties_count}</td>
                        <td className="whitespace-nowrap px-4 py-1 text-muted-foreground max-md:hidden">{tag.icon ?? '—'}</td>
                      </>
                    ) : (
                      <td className="whitespace-nowrap px-4 py-1 text-right tabular-nums max-md:hidden">{tag.clients_count ?? 0}</td>
                    )}
                    <td className="px-4 py-1 text-right max-md:block max-md:flex-none max-md:p-0">
                      <Geste geste={GESTE_SUPER_ADMIN}>
                        {isEditing ? (
                          <div className="flex justify-end gap-2">
                            <Button type="button" size="sm" onClick={() => commitEdit(tag)} enAttente={isPending}>
                              {tCommon('save')}
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => cancelEdit(tag)} enAttente={isPending}>
                              {tCommon('cancel')}
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-1 whitespace-nowrap">
                            <Button {...cibleDeLigne(LISTE_DES_ETIQUETTES, tag.id)} type="button" variant="ghost" size="sm" className="text-[0.75rem]" aria-label={t('actions.rename', { name: tag.name })} onClick={() => beginEdit(tag)} disabled={isPending}>
                              <Pencil className="stroke-2" aria-hidden="true" />
                              <span className="max-md:sr-only">{t('actions.renameShort')}</span>
                            </Button>
                            {tag.mergeable ? (
                              <Button type="button" variant="ghost" size="sm" className="text-[0.75rem]" aria-label={t('actions.merge', { name: tag.name })} onClick={() => setFusion(tag)} disabled={isPending}>
                                <GitMerge className="stroke-2" aria-hidden="true" />
                                <span className="max-md:sr-only">{t('actions.mergeShort')}</span>
                              </Button>
                            ) : null}
                            {tag.deletable || tag.mergeable ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-[0.75rem] text-destructive"
                                aria-label={t('actions.delete', { name: tag.name })}
                                onClick={() => demanderSuppression(tag)}
                                enAttente={isPending}
                              >
                                <Trash2 className="stroke-2" aria-hidden="true" />
                                {genre === 'label' ? <span className="max-md:sr-only">{t('actions.deleteShort')}</span> : null}
                              </Button>
                            ) : null}
                          </div>
                        )}
                      </Geste>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <CreateTagDialog open={isCreateOpen} onOpenChange={setCreateOpen} onSubmit={handleCreate} />

      {fusion ? (
        <DialogueDeFusion
          source={fusion}
          cibles={ciblesDeFusion(fusion)}
          onClose={() => setFusion(null)}
          onMerged={async () => {
            setTags((prev) => prev.filter((e) => e.id !== fusion.id));
            setFusion(null);
            void relire();
          }}
        />
      ) : null}

      <Dialog open={suppressionGardee !== null} onOpenChange={(o) => (o ? null : setSuppressionGardee(null))}>
        <DialogContent className="sm:max-w-[30rem]" data-component="dialogue-supprimer">
          <DialogHeader>
            <DialogTitle>{t('supprimer.titre', { name: suppressionGardee?.name ?? '' })}</DialogTitle>
            <DialogDescription render={<div />}>
              <span className="flex gap-2.5 rounded-lg bg-warning/[0.08] p-3 text-sm leading-snug text-foreground">
                <Info className="mt-0.5 size-4 flex-none text-warning" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">{t('supprimer.utilise', { count: suppressionGardee?.properties_count ?? 0 })}</strong>{' '}
                  {t('supprimer.detail')}
                </span>
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setSuppressionGardee(null)}>
              {tCommon('cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                const tag = suppressionGardee;
                setSuppressionGardee(null);
                if (tag) setFusion(tag);
              }}
            >
              <GitMerge className="stroke-2" aria-hidden="true" />
              {t('actions.mergeShort')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ─────────────────────────────────────── Fusion ─────────────────────────────────────── */

function DialogueDeFusion({
  source,
  cibles,
  onClose,
  onMerged,
}: {
  readonly source: EquipementDeConsole;
  readonly cibles: readonly EquipementDeConsole[];
  readonly onClose: () => void;
  readonly onMerged: () => Promise<void>;
}) {
  const t = useTranslations('superAdmin.referentiels.equipements');
  const tCommon = useTranslations('common.actions');
  const messageErreur = useMessageErreurApi();
  const [cible, setCible] = useState<OptionDeListe | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const options: OptionDeListe[] = cibles.map((c) => ({
    value: String(c.id),
    label: t('fusion.option', { name: c.name, count: c.properties_count }),
  }));
  const choisie = cible ? cibles.find((c) => String(c.id) === cible.value) ?? null : null;

  const fusionner = async () => {
    if (!choisie || envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await agirSurProposition('tags', source.id, { type: 'merge', intoId: choisie.id });
      await onMerged();
    } catch (e) {
      setErreur(messageErreur(e, t('fusion.echec')));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => (o || envoi ? null : onClose())}>
      <DialogContent className="sm:max-w-[30rem]" data-component="dialogue-fusion">
        <DialogHeader>
          <DialogTitle>{t('fusion.titre', { name: source.name })}</DialogTitle>
          <DialogDescription className="sr-only">{t('fusion.description')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`fusion-${source.id}`} className="block text-sm font-medium">{t('fusion.cible')}</label>
            <Combobox
              id={`fusion-${source.id}`}
              options={options}
              value={cible?.value ?? null}
              onChange={setCible}
              aucunResultat={t('fusion.aucuneCible')}
            />
          </div>
          {choisie ? (
            <p className="rounded-lg bg-muted/60 p-3 text-sm leading-snug" data-testid="effet-fusion">
              {t.rich('fusion.effet', {
                count: source.properties_count,
                source: source.name,
                cible: choisie.name,
                total: source.properties_count + choisie.properties_count,
                b: (morceau) => <strong className="font-semibold">{morceau}</strong>,
              })}
            </p>
          ) : null}
          {erreur ? <FormError>{erreur}</FormError> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={envoi}>
            {tCommon('cancel')}
          </Button>
          <Button type="button" onClick={() => void fusionner()} disabled={!choisie || envoi} aria-busy={envoi || undefined}>
            {envoi ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {t('fusion.confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────────────────── Création ─────────────────────────────────────── */

interface CreateTagDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSubmit: (values: TagFormValues) => Promise<{ ok: true } | { ok: false; errors: Record<string, string[]> }>;
}

function CreateTagDialog({ open, onOpenChange, onSubmit }: CreateTagDialogProps) {
  const t = useTranslations('superAdmin.referentiels.equipements');
  const tCommon = useTranslations('common.actions');
  // TCK-633 (ADR-0062 §7) — les types qu'on peut CRÉER : `feature` n'en est plus un.
  const typeOptions: { value: TagFormValues['type']; label: string }[] = tagTypeValues.map((v) => ({ value: v, label: t(`types.${v}`) }));
  // TCK-1725 — chaque clé d'icône est une clé du catalogue : elle se nomme par l'équipement, dans la langue de l'écran.
  const tCatalogue = useTranslations(ESPACE_DU_CATALOGUE);
  const iconOptions: { value: string; label: string }[] = [
    { value: SANS_ICONE, label: t('form.iconNone') },
    ...AMENITY_ICON_KEYS.map((key) => ({ value: key, label: tCatalogue.has(key) ? tCatalogue(key) : key })),
  ];
  const [values, setValues] = useState<TagFormValues>(emptyFormValues());
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [isSubmitting, setSubmitting] = useState(false);

  const handleChange = (field: keyof TagFormValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await onSubmit(values);
    setSubmitting(false);
    if (result.ok) {
      setValues(emptyFormValues());
      setErrors({});
      onOpenChange(false);
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setValues(emptyFormValues());
          setErrors({});
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('new')}</DialogTitle>
          <DialogDescription>{t('create.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="tag-name" className="mb-1.5 block text-sm font-medium">
              {t('form.name')} <span className="text-destructive">*</span>
            </label>
            <Input id="tag-name" profil="mots" value={values.name} onChange={handleChange('name')} placeholder={t('form.namePlaceholder')} required />
            <FormError>{errors.name?.[0]}</FormError>
          </div>
          <div>
            <label htmlFor="tag-type" className="mb-1.5 block text-sm font-medium">
              {t('form.type')} <span className="text-destructive">*</span>
            </label>
            <Select
              value={values.type}
              onValueChange={(value) => setValues((current) => ({ ...current, type: (value ?? 'amenity') as TagFormValues['type'] }))}
              items={typeOptions}
            >
              <SelectTrigger id="tag-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormError>{errors.type?.[0]}</FormError>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="tag-icon" className="mb-1.5 block text-sm font-medium">
                {t('form.icon')}
              </label>
              {/* TCK-1725 (P159.02) — une liste fermée des icônes que la fiche publique sait rendre. « Icône par
                  défaut » laisse l'icône suivre le nom de l'équipement. */}
              <Select
                value={values.icon === '' ? SANS_ICONE : values.icon}
                onValueChange={(value) => setValues((current) => ({ ...current, icon: !value || value === SANS_ICONE ? '' : value }))}
                items={iconOptions}
              >
                <SelectTrigger id="tag-icon" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {iconOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormError>{errors.icon?.[0]}</FormError>
            </div>
            <div>
              <label htmlFor="tag-color" className="mb-1.5 block text-sm font-medium">
                {t('form.color')}
              </label>
              <Input id="tag-color" profil="mots" value={values.color} onChange={handleChange('color')} placeholder="#2563eb" />
              <FormError>{errors.color?.[0]}</FormError>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              {tCommon('cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  <span>{t('create.submitting')}</span>
                </>
              ) : (
                <span>{t('create.submit')}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
