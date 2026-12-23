'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCheck, ChevronLeft, ChevronRight, CircleCheckBig, EyeOff, UserRound } from 'lucide-react';

import { Geste, useAutorisation } from '@/components/admin/super/briques';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { lienOuvert } from '@/components/admin/super/agences/fiche/OngletsDeLaFiche';
import { Button, buttonVariants } from '@/components/ui/button';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type { FilSignale } from '@/lib/queries/conversation-reports';
import { cn } from '@/lib/utils';

import { libelleDAge } from '../libelles';
import { Pastille } from '../pieces';
import {
  antecedentsParPersonne,
  libelleDeLIssue,
  libelleDuMotif,
  libelleDuRole,
  libelleDuType,
  minutesDepuis,
  motifDuFil,
  personneVisee,
  sujetDuFil,
  tonDuMotif,
} from './libelles';

/**
 * TCK-3059 — **l'encadré permanent** : la console ne lit pas les messages (ADR-0142 § 5, ADR-0114 § 2 amendé). Il est
 * dans CHAQUE dossier, et au-dessus de la liste au téléphone et quand elle est vide.
 */
export function EncadreDuContenu({ compact = false }: { readonly compact?: boolean }) {
  const t = useTranslations('superAdmin.moderation.conversations');
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-lg border border-accent/25 bg-accent/[0.06] px-3 text-accent',
        compact ? 'py-2 text-detail' : 'py-2.5 text-[0.8125rem]',
      )}
      data-testid="conversations-encadre"
    >
      <EyeOff className="mt-0.5 size-4 flex-none stroke-2" aria-hidden="true" />
      <span className="leading-snug text-encre-douce">{t('encadre')}</span>
    </p>
  );
}

interface DossierDuFilProps {
  readonly fil: FilSignale;
  /** L'instant de la lecture (`dataUpdatedAt`) : les âges se comptent depuis lui, jamais depuis le rendu. */
  readonly lueA: number;
  readonly position: { readonly n: number; readonly total: number };
  readonly onPrecedent?: () => void;
  readonly onSuivant?: () => void;
  readonly onFermer: () => void;
  readonly onMarquer: () => void;
  /** Au téléphone, la barre de la coque porte « ← » et « Fil signalé » ; ce lien vers la liste est le repli de la flèche. */
  readonly repliDuTelephone?: string;
}

/**
 * TCK-3059 (décision 2 ajustée, ADR-0142 § 5) — **le dossier d'un fil signalé**, 480 px au bureau, plein écran au
 * téléphone : le motif et le nombre de signalements, l'issue s'il est traité, l'encadré « le contenu n'est pas
 * consultable », les signalants (motif, commentaire ou « Sans commentaire. », âge), qui est dans le fil (rôle, fiche),
 * le fil, l'agence, le bien, « Déjà signalé » — puis « Marquer traité… ».
 *
 * Tout lien vers une autre page de la console n'est rendu que si cette page est ouverte au niveau (inventaire).
 * Rien ici ne lit une route de messagerie : le dossier rend ce que sert `admin/conversation-reports`, et rien d'autre.
 */
export function DossierDuFil({ fil, lueA, position, onPrecedent, onSuivant, onFermer, onMarquer, repliDuTelephone }: DossierDuFilProps) {
  const t = useTranslations('superAdmin.moderation.conversations');
  const tAge = useTranslations('superAdmin.moderation');
  const f = useFormatteurs();
  const peut = useAutorisation();
  const telephone = useMatchesMedia('(width < 48rem)');

  const motif = motifDuFil(fil);
  const type = libelleDuType(t, fil);
  const agence = fil.conversation.agency;
  const bien = fil.conversation.property;
  const visee = personneVisee(fil);
  const age = (iso: string | null) => libelleDAge(minutesDepuis(iso, lueA), tAge, 'long');
  const lien = (href: string, texte: ReactNode, testId?: string) =>
    lienOuvert(peut, href) ? (
      <Link href={href} className="font-medium text-primary hover:underline" data-testid={testId}>
        {texte}
      </Link>
    ) : null;

  const lienDuBien = bien?.reference ? `/super-admin/properties?filter[search]=${encodeURIComponent(bien.reference)}` : null;
  const lienDeLAgence = agence ? `/super-admin/agencies/${agence.id}` : null;
  const antecedents = antecedentsParPersonne(fil.prior);

  return (
    <div className="flex h-full min-h-0 flex-col bg-card" data-testid="conversations-dossier" data-fil={fil.conversation.id}>
      {telephone && repliDuTelephone ? <DeclarerEnTete forme="detail" titre={t('filSignale')} repli={repliDuTelephone} /> : null}
      {/* Panneau superposé : retour et titre ; au téléphone, c'est la barre de la coque qui les porte. Les deux : position, précédent / suivant. */}
      <div className="flex-none border-b border-border xl:hidden">
        <div className="hidden h-14 items-center gap-2 px-2 md:flex">
          <button
            type="button"
            onClick={onFermer}
            className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted"
            aria-label={tAge('dossier.retourALaFile')}
          >
            <ChevronLeft className="size-5 stroke-2" aria-hidden="true" />
          </button>
          <p className="min-w-0 flex-1 truncate text-base font-semibold">{t('filSignale')}</p>
        </div>
        <div className="flex items-center justify-between border-t border-border/70 px-4 py-1 text-detail text-muted-foreground max-md:border-t-0 max-md:py-2">
          <button type="button" disabled={!onPrecedent} onClick={onPrecedent} className="inline-flex h-9 items-center gap-1 disabled:opacity-40 max-md:relative max-md:h-auto max-md:after:absolute max-md:after:-inset-y-2.5 max-md:after:inset-x-0">
            <ChevronLeft className="size-4 stroke-2" aria-hidden="true" />
            {tAge('dossier.precedent')}
          </button>
          <span className="tabular-nums">{tAge('dossier.position', { n: position.n, total: position.total })}</span>
          <button type="button" disabled={!onSuivant} onClick={onSuivant} className="inline-flex h-9 items-center gap-1 disabled:opacity-40 max-md:relative max-md:h-auto max-md:after:absolute max-md:after:-inset-y-2.5 max-md:after:inset-x-0">
            {tAge('dossier.suivant')}
            <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="border-b border-border px-5 pb-3 pt-3.5">
          <div className="flex flex-wrap items-center gap-2 text-detail text-muted-foreground">
            <Pastille ton={tonDuMotif(motif)}>{libelleDuMotif(t, motif)}</Pastille>
            <span>{t('signalementsSurCeFil', { n: fil.reports_count })}</span>
          </div>
          <h2 className="mt-1 font-display text-lg font-semibold leading-snug tracking-[-0.01em]">{sujetDuFil(t, fil)}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-detail text-muted-foreground">
            <span>{[type, agence?.name ?? t('sansAgence')].join(' · ')}</span>
            <span aria-hidden="true">·</span>
            <span>{t('signaleIlYA', { age: age(fil.latest_at) })}</span>
          </div>
        </div>

        <div className="space-y-4 px-5 py-4">
          {fil.handled ? (
            <div className="rounded-lg border border-success/25 bg-success/[0.06] px-3 py-2.5 text-[0.8125rem]" data-testid="conversations-traite">
              <p className="flex items-center gap-2 font-semibold text-success">
                <CircleCheckBig className="size-4 stroke-2" aria-hidden="true" />
                {t('traite', { issue: libelleDeLIssue(t, fil.handled.outcome) })}
              </p>
              <p className="mt-1 text-encre-douce">
                {t(fil.handled.note ? 'traiteParAvecPrecision' : 'traitePar', {
                  name: fil.handled.by?.name ?? t('operateurInconnu'),
                  date: f.jourMois(fil.handled.at, new Date(lueA)),
                  note: fil.handled.note ?? '',
                })}
              </p>
            </div>
          ) : null}

          <EncadreDuContenu />

          <section>
            <h3 className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              {t('commentaires', { n: fil.reports_count })}
            </h3>
            <ul className="divide-y divide-border rounded-lg border border-border" data-testid="conversations-signalements">
              {fil.reports.map((r) => (
                <li key={r.id} className="px-3 py-2 text-[0.8125rem]">
                  <p className="flex items-center gap-2">
                    <span className="font-medium">{r.reporter?.name ?? t('signalantInconnu')}</span>
                    <span className="text-muted-foreground">· {t('ilYA', { age: age(r.created_at) })}</span>
                    <span className="ml-auto">
                      <Pastille ton={tonDuMotif(r.reason)}>{libelleDuMotif(t, r.reason)}</Pastille>
                    </span>
                  </p>
                  {r.comment ? (
                    <p className="mt-1 text-encre-douce">« {r.comment} »</p>
                  ) : (
                    <p className="mt-1 text-muted-foreground">{t('sansCommentaire')}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-1.5 text-detail font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('quiEstDansLeFil')}</h3>
            <ul className="divide-y divide-border rounded-lg border border-border" data-testid="conversations-participants">
              {fil.participants.map((p) => (
                <li key={p.id} className="flex min-h-10 items-center gap-2.5 px-3 text-[0.8125rem]">
                  <UserRound className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
                  <span className="font-medium">{p.name}</span>
                  <span className="min-w-0 truncate text-muted-foreground">{libelleDuRole(t, p)}</span>
                  <span className="ml-auto flex-none text-detail">
                    {lien(`/super-admin/users/${p.id}`, <span aria-label={t('ficheDe', { name: p.name })}>{t('fiche')}</span>, `fiche-${p.id}`)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <dl className="divide-y divide-border rounded-lg border border-border px-3 text-[0.8125rem]">
            <Ligne terme={t('faits.fil')}>
              {fil.conversation.type === 'group' ? type : t('participants', { type, n: fil.conversation.participants_count })}
            </Ligne>
            <Ligne terme={t('faits.agence')}>
              {agence ? (lienDeLAgence && lien(lienDeLAgence, agence.name)) || <span className="font-medium">{agence.name}</span> : t('sansAgence')}
            </Ligne>
            {bien ? (
              <Ligne terme={t('faits.bien')}>
                {(lienDuBien && lien(lienDuBien, `${bien.title ?? bien.reference} ↗`)) || <span className="font-medium">{bien.title ?? bien.reference}</span>}
              </Ligne>
            ) : null}
            {fil.conversation.lease?.reference ? <Ligne terme={t('faits.bail')}>{fil.conversation.lease.reference}</Ligne> : null}
            <Ligne terme={t('faits.dejaSignale')}>
              {antecedents.length === 0 ? (
                t('aucunAntecedent')
              ) : (
                <ul className="space-y-1" data-testid="conversations-antecedents">
                  {antecedents.map((a) => (
                    <li key={a.name}>
                      {t(a.dernier.outcome ? 'antecedentTraite' : 'antecedentOuvert', {
                        name: a.name,
                        n: a.n,
                        date: f.jourMois(a.dernier.reported_at, new Date(lueA)),
                        issue: libelleDeLIssue(t, a.dernier.outcome),
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </Ligne>
          </dl>
        </div>
      </div>

      {fil.status === 'open' ? (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <div className="sticky bottom-0 z-10 flex-none space-y-2.5 border-t border-border bg-card px-5 pb-3 pt-3" data-testid="conversations-pied">
            <div className="flex items-center gap-2 text-[0.8125rem] max-md:hidden">
              <Pastille ton="alerte">{t('aTraiter')}</Pastille>
              <span className="flex-1 text-muted-foreground">{t('aucuneMesure')}</span>
            </div>
            <div className="flex gap-2">
              <Button type="button" className="min-w-0 flex-1 max-md:h-12" onClick={onMarquer}>
                <CheckCheck className="size-4 stroke-2" aria-hidden="true" />
                {t('marquer')}
              </Button>
              {visee && lienOuvert(peut, `/super-admin/users/${visee.id}`) ? (
                <Link href={`/super-admin/users/${visee.id}`} className={cn(buttonVariants({ variant: 'outline' }), 'min-w-0 flex-1 max-md:h-12')}>
                  <span className="truncate">{t('ficheDeLaPersonne', { name: visee.name })}</span>
                </Link>
              ) : null}
            </div>
            <p className="text-[0.6875rem] text-muted-foreground max-md:hidden">{t('passeParLeurPage')}</p>
          </div>
        </Geste>
      ) : null}
    </div>
  );
}

function Ligne({ terme, children }: { readonly terme: string; readonly children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2">
      <dt className="w-[6.5rem] flex-none text-muted-foreground">{terme}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
