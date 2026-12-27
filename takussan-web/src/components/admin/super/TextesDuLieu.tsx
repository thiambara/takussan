'use client';

import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { Geste } from '@/components/admin/super/briques'; // TCK-3057
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { codeMetierDe } from '@/lib/api';
import { attendreLaRelecture } from '@/lib/attendre-la-relecture';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { lireMarkdownRestreint, type Enligne } from '@/lib/places/markdown-restreint';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console'; // TCK-3057
import {
  CORPS_MAX,
  INTRO_MAX,
  LANGUES_DE_TEXTE,
  SIGNATURE_MAX,
  depublierTexte,
  enregistrerTexte,
  lireTexte,
  publierTexte,
  redigerBrouillon,
  textesDeLieuKeys,
  type LangueDeTexte,
  type SaisieDeTexte,
  type TexteDuLieuLu,
  type TypeDeLieu,
} from '@/lib/queries/super-admin-textes-de-lieu';

/** Les codes `place_text.*` de TCK-3027, traduits ici. */
const CODES_DE_TEXTE: Record<string, string> = {
  'place_text.already_published': 'alreadyPublished',
  'place_text.changed': 'changed',
  'place_text.not_published': 'notPublished',
  'place_text.not_found': 'notFound',
  'place_text.place_not_eligible': 'notEligible',
  'place_text.draft_invalid': 'draftInvalid',
  'place_text.draft_refused': 'draftRefused',
  'place_text.draft_unavailable': 'draftUnavailable',
};

interface TextesDuLieuProps {
  readonly type: TypeDeLieu;
  readonly id: number;
  readonly nom: string;
  // TCK-3057 — dans la fiche de quartier : « Texte de la page », et l'état de chaque langue sur son onglet.
  readonly titre?: string;
  readonly etats?: Readonly<Partial<Record<LangueDeTexte, 'none' | 'draft' | 'published'>>>;
}

/**
 * TCK-3027 (ADR-0141 § 5) — les textes d'un lieu, à côté de sa photo : un onglet par langue écrite (FR, EN — pas
 * de wolof, en pause), un éditeur simple avec aperçu, « Rédiger un brouillon » par l'IA, l'état (brouillon ou
 * publié, par qui, quand), et « Publier », qui fait signer l'appelant comme relecteur.
 *
 * Un brouillon n'est jamais servi au public. Enregistrer ou faire rédiger un texte PUBLIÉ le repasse en brouillon
 * (l'API le fait, l'écran le dit). « Publier » est indisponible tant que l'éditeur porte des changements non
 * enregistrés : on ne signe que le texte enregistré, celui qui sera servi.
 */
export function TextesDuLieu({ type, id, nom, titre, etats }: TextesDuLieuProps) {
  const t = useTranslations('superAdmin.textesDeLieu');
  const tEtat = useTranslations('superAdmin.referentiels.quartiers.texte'); // TCK-3057

  const [langue, setLangue] = useState<LangueDeTexte>('fr');
  // P369.01 — chaque langue s'enregistre à part : une langue ouverte reste montée, sa saisie est là au retour.
  const [ouvertes, setOuvertes] = useState<readonly LangueDeTexte[]>(['fr']);

  return (
    <section aria-label={titre ?? t('title', { name: nom })} className={titre ? 'space-y-3' : 'space-y-3 rounded-lg border border-border p-3'}>
      <div>
        <h3 className={titre ? 'text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground' : 'text-sm font-medium text-foreground'}>
          {titre ?? t('title', { name: nom })}
        </h3>
        {titre ? null : <p className="text-xs text-muted-foreground">{t('description')}</p>}
      </div>
      <Tabs
        value={langue}
        onValueChange={(l: LangueDeTexte) => {
          setLangue(l);
          setOuvertes((o) => (o.includes(l) ? o : [...o, l]));
        }}
      >
        <TabsList>
          {LANGUES_DE_TEXTE.map((l) => (
            <TabsTrigger key={l} value={l}>
              {etats?.[l] ? tEtat('etat', { langue: t(`locales.${l}`), etat: etats[l] }) : t(`locales.${l}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {LANGUES_DE_TEXTE.map((l) => (
          <TabsContent key={l} value={l} className="pt-3" keepMounted={ouvertes.includes(l)}>
            <TexteDUneLangue type={type} id={id} locale={l} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function TexteDUneLangue({ type, id, locale }: { readonly type: TypeDeLieu; readonly id: number; readonly locale: LangueDeTexte }) {
  const t = useTranslations('superAdmin.textesDeLieu');
  const lu = useQuery({ queryKey: textesDeLieuKeys.texte(type, id, locale), queryFn: () => lireTexte(type, id, locale) });
  const [issue, setIssue] = useState<Issue | null>(null);

  if (lu.isLoading) return <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>;
  if (erreurRemplaceLEcran(lu) || !lu.data) return <p role="alert" className="text-sm text-destructive">{t('error')}</p>;

  return <Editeur type={type} id={id} locale={locale} lu={lu.data} issue={issue} setIssue={setIssue} />;
}

/** Les trois champs de l'éditeur, tels que l'API les rend. */
function texteEnregistre({ text }: TexteDuLieuLu): SaisieDeTexte {
  return { intro: text?.intro ?? '', body: text?.body ?? '', author_name: text?.author_name ?? '' };
}

const memeTexte = (a: SaisieDeTexte, b: SaisieDeTexte) => a.intro === b.intro && a.body === b.body && a.author_name === b.author_name;

/** Le texte a changé depuis la lecture : l'API n'a rien écrit. */
const texteChange = (erreur: unknown) => codeMetierDe(erreur) === 'place_text.changed';

type GesteDeTexte = 'save' | 'draft' | 'publish' | 'unpublish';

interface Issue {
  readonly ok: boolean;
  readonly texte: string;
}

function Editeur({
  type,
  id,
  locale,
  lu,
  issue,
  setIssue,
}: {
  readonly type: TypeDeLieu;
  readonly id: number;
  readonly locale: LangueDeTexte;
  readonly lu: TexteDuLieuLu;
  readonly issue: Issue | null;
  readonly setIssue: (issue: Issue | null) => void;
}) {
  const t = useTranslations('superAdmin.textesDeLieu');
  const format = useFormatter();
  const messageErreurApi = useMessageErreurApi({
    tables: [{ t: useTranslations('superAdmin.textesDeLieu.errors'), codes: CODES_DE_TEXTE }],
    validation: true,
  });
  const tRelecture = useTranslations('common.relecture');
  const queryClient = useQueryClient();
  const idIntro = useId();
  const idCorps = useId();
  const idSignature = useId();

  const texte = lu.text;
  const depart = texteEnregistre(lu);
  const [saisie, setSaisie] = useState<SaisieDeTexte>(depart);
  // P330.06 — le texte d'où la saisie est partie. Une relecture du même texte (« Dépublier » n'écrit que l'état de
  // publication) ne touche à rien ; un AUTRE texte se suit si rien n'est saisi, et sinon se dit, sans rien remplacer.
  const [base, setBase] = useState<SaisieDeTexte>(depart);
  const [refuse, setRefuse] = useState(false);
  const repartir = (de: SaisieDeTexte) => {
    setSaisie(de);
    setBase(de);
    setRefuse(false);
  };
  if (!memeTexte(base, depart) && (memeTexte(saisie, base) || memeTexte(saisie, depart))) repartir(depart);
  const [apercu, setApercu] = useState(false);
  const [confirmation, setConfirmation] = useState<'publish' | 'draft' | null>(null);

  const modifie = !memeTexte(saisie, depart);
  const conflit = modifie && (refuse || !memeTexte(base, depart));
  const complet = saisie.intro.trim() !== '' && saisie.body.trim() !== '' && saisie.author_name.trim() !== '';
  const publie = texte?.status === 'published';

  const geste = useMutation({
    mutationFn: (g: GesteDeTexte) => {
      switch (g) {
        case 'save':
          return enregistrerTexte(type, id, locale, saisie, texte?.updated_at ?? null);
        case 'draft':
          return redigerBrouillon(type, id, locale, texte?.updated_at ?? null);
        case 'publish':
          return publierTexte(type, id, locale, texte?.updated_at ?? '');
        case 'unpublish':
          return depublierTexte(type, id, locale);
      }
    },
    onMutate: () => setIssue(null),
    onSuccess: (donnees, g) => {
      setConfirmation(null);
      setIssue({ ok: true, texte: t(`done.${g}`) });
      if (g === 'save' || g === 'draft') repartir(texteEnregistre(donnees));
      queryClient.setQueryData(textesDeLieuKeys.texte(type, id, locale), donnees);
    },
    onError: async (erreur, g) => {
      if ((g !== 'save' && g !== 'draft') || !texteChange(erreur)) {
        setIssue({ ok: false, texte: messageErreurApi(erreur, t('errors.generic')) });
        return;
      }
      // P330.06 — on relit la version enregistrée : l'écran la montre, et le geste suivant la nomme.
      await attendreLaRelecture(queryClient, textesDeLieuKeys.texte(type, id, locale));
      if (g === 'save') {
        setRefuse(true);
        return;
      }
      setConfirmation(null);
      setIssue({ ok: false, texte: t('conflict.draft') });
    },
  });
  const occupe = geste.isPending;

  const champ = (cle: keyof SaisieDeTexte) => (e: { readonly currentTarget: { readonly value: string } }) => {
    const valeur = e.currentTarget.value;
    setSaisie((s) => ({ ...s, [cle]: valeur }));
  };

  return (
    <div className="space-y-3">
      <EtatDuTexte lu={lu} format={format} />

      <div className="space-y-1">
        <label htmlFor={idSignature} className="text-xs font-medium text-muted-foreground">{t('fields.author')}</label>
        <Input id={idSignature} profil="nom" placeholder={t('placeholders.author')} value={saisie.author_name} maxLength={SIGNATURE_MAX} disabled={occupe} onChange={champ('author_name')} />
      </div>
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={idIntro} className="text-xs font-medium text-muted-foreground">{t('fields.intro')}</label>
          <span className="text-xs tabular-nums text-muted-foreground">{t('counter', { count: saisie.intro.length, max: INTRO_MAX })}</span>
        </div>
        <Textarea id={idIntro} profil="texte-long" placeholder={t('placeholders.intro')} value={saisie.intro} maxLength={INTRO_MAX} disabled={occupe} onChange={champ('intro')} />
      </div>
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={idCorps} className="text-xs font-medium text-muted-foreground">{t('fields.body')}</label>
          <Button type="button" size="sm" variant="ghost" aria-pressed={apercu} onClick={() => setApercu((a) => !a)}>
            {apercu ? t('edit') : t('preview')}
          </Button>
        </div>
        {apercu ? (
          <Apercu intro={saisie.intro} corps={saisie.body} />
        ) : (
          <>
            <Textarea id={idCorps} profil="texte-long" placeholder={t('placeholders.body')} className="min-h-48 font-mono text-sm" value={saisie.body} maxLength={CORPS_MAX} disabled={occupe} onChange={champ('body')} />
            <p className="text-xs text-muted-foreground">{t('bodyHint')}</p>
          </>
        )}
      </div>

      {conflit ? (
        <div role="alert" className="space-y-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p>{t('conflict.save')}</p>
          <Apercu intro={lu.text?.intro ?? ''} corps={lu.text?.body ?? ''} signature={lu.text?.author_name} libelle={t('conflict.saved')} />
          <Geste geste={GESTE_SUPER_ADMIN}>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={occupe} onClick={() => repartir(depart)}>{tRelecture('repartir')}</Button>
              <Button type="button" size="sm" disabled={occupe || !complet} onClick={() => geste.mutate('save')}>{t('conflict.mine')}</Button>
            </div>
          </Geste>
        </div>
      ) : null}

      {publie && modifie ? <p className="text-sm text-muted-foreground">{t('editPublishedWarning')}</p> : null}

      {/* TCK-3057 — les écritures du texte, sous le geste de leurs routes (`admin-places.php`, super-admin seul). */}
      <Geste geste={GESTE_SUPER_ADMIN}>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={occupe || !modifie || !complet || conflit} onClick={() => geste.mutate('save')}>
          {t('save')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={occupe}
          onClick={() => (texte ? setConfirmation('draft') : geste.mutate('draft'))}
        >
          {occupe && geste.variables === 'draft' ? t('drafting') : t('draft')}
        </Button>
        {texte && !publie ? (
          <Button type="button" size="sm" variant="outline" disabled={occupe || modifie} onClick={() => setConfirmation('publish')}>
            {t('publish')}
          </Button>
        ) : null}
        {publie ? (
          <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={occupe} onClick={() => geste.mutate('unpublish')}>
            {t('unpublish')}
          </Button>
        ) : null}
      </div>
      </Geste>
      {texte && !publie && modifie ? <p className="text-xs text-muted-foreground">{t('saveBeforePublish')}</p> : null}

      {confirmation === 'publish' ? (
        <Confirmation titre={t('publishConfirmTitle')} texte={t('publishConfirm')} action={t('publishConfirmAction')} occupe={occupe}
          onConfirmer={() => geste.mutate('publish')} onAnnuler={() => setConfirmation(null)} annuler={t('cancel')} />
      ) : null}
      {confirmation === 'draft' ? (
        <Confirmation titre={t('draftConfirmTitle')} texte={publie ? t('draftConfirmPublished') : t('draftConfirm')} action={t('draftConfirmAction')} occupe={occupe}
          onConfirmer={() => geste.mutate('draft')} onAnnuler={() => setConfirmation(null)} annuler={t('cancel')} />
      ) : null}

      {issue ? (
        <p role={issue.ok ? 'status' : 'alert'} className={issue.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
          {issue.texte}
        </p>
      ) : null}
    </div>
  );
}

function EtatDuTexte({ lu, format }: { readonly lu: TexteDuLieuLu; readonly format: ReturnType<typeof useFormatter> }) {
  const t = useTranslations('superAdmin.textesDeLieu');
  const texte = lu.text;
  if (!texte) return <p className="text-sm text-muted-foreground">{t('status.none')}</p>;

  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' }) : '');
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Badge variant={texte.status === 'published' ? 'default' : 'secondary'}>{t(`status.${texte.status}`)}</Badge>
      <span className="text-muted-foreground">
        {texte.status === 'published'
          ? t('status.publishedBy', { name: texte.reviewed_by?.name ?? t('status.unknownReviewer'), date: date(texte.published_at) })
          : t('status.draftHint', { date: date(texte.updated_at) })}
      </span>
    </div>
  );
}

function Confirmation(props: {
  readonly titre: string;
  readonly texte: string;
  readonly action: string;
  readonly annuler: string;
  readonly occupe: boolean;
  readonly onConfirmer: () => void;
  readonly onAnnuler: () => void;
}) {
  return (
    <div role="group" aria-label={props.titre} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
      <p className="text-sm text-foreground">{props.texte}</p>
      <Button type="button" size="sm" disabled={props.occupe} onClick={props.onConfirmer}>{props.action}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={props.onAnnuler}>{props.annuler}</Button>
    </div>
  );
}

function rendreEnligne(contenu: Enligne[]): ReactNode[] {
  return contenu.map((n, i) => {
    if (n.type === 'gras') return <strong key={i}>{n.texte}</strong>;
    if (n.type === 'lien') return <span key={i} className="text-primary underline underline-offset-2">{n.texte}</span>;
    return <span key={i}>{n.texte}</span>;
  });
}

/** L'aperçu du texte tel que la page du lieu le lira : chapeau, puis le Markdown restreint, jamais du HTML injecté. */
function Apercu({ intro, corps, signature, libelle }: { readonly intro: string; readonly corps: string; readonly signature?: string; readonly libelle?: string }) {
  const t = useTranslations('superAdmin.textesDeLieu');
  const blocs = lireMarkdownRestreint(corps);
  return (
    <div role="group" aria-label={libelle ?? t('previewLabel')} className="space-y-3 rounded-lg border border-border bg-background p-4 text-sm text-foreground">
      {libelle ? <p className="text-xs font-medium text-muted-foreground">{signature ? `${libelle} · ${signature}` : libelle}</p> : null}
      {intro.trim() !== '' ? <p className="text-base text-muted-foreground">{intro}</p> : null}
      {blocs.map((b, i) => {
        if (b.type === 'titre') {
          return b.niveau === 2
            ? <h2 key={i} className="font-heading text-lg font-semibold">{rendreEnligne(b.contenu)}</h2>
            : <h3 key={i} className="font-heading text-base font-semibold">{rendreEnligne(b.contenu)}</h3>;
        }
        if (b.type === 'liste') {
          const Liste = b.ordonnee ? 'ol' : 'ul';
          return (
            <Liste key={i} className={b.ordonnee ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5'}>
              {b.items.map((item, j) => <li key={j}>{rendreEnligne(item)}</li>)}
            </Liste>
          );
        }
        return <p key={i}>{rendreEnligne(b.contenu)}</p>;
      })}
    </div>
  );
}
