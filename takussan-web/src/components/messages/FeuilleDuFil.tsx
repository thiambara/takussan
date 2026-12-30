'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bell, BellOff, Building2, ChevronRight, Flag, Inbox, MessageSquare, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { PlanifierDialog } from '@/components/visits/PlanifierUneVisite';
import { PropertyStatusBadge } from '@/components/property-dashboard/PropertyStatusBadge';
import { enumLabel } from '@/components/customer-form/options';
import { IconeWhatsApp } from '@/components/crm/IconeWhatsApp';
import { isReachable, whatsappHref } from '@/components/crm/contact';
import { useAuth } from '@/context/AuthContext';
import { usePersonnelActif } from '@/hooks/usePersonnelActif';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { pipelineStageValues } from '@/lib/enums/customer';
import { formatMontant } from '@/lib/format/currency';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { formaterTelephone } from '@/lib/phone';
import { useConversation, useConversationContext, useToggleMute } from '@/lib/queries/conversations';
import { cn } from '@/lib/utils';
import { LienVersLeBien } from './LienVersLeBien';
import { titreDeConversation } from './ConversationList';
import { useGesteDuClient } from './useGesteDuClient';
import type { GestesDuFil } from './GestesDuFil';
// TCK-2972 — les engagements du fil.
import { EngagementsDuFil } from './engagements/EngagementsDuFil';
// TCK-2973 — la fiabilité des participants.
import { FiabiliteDuFil, personnesDuFil } from './engagements/FiabiliteDuFil';
import { ParticipantsEtCanauxDuFil } from './pont/ElementsDuPont';
import { participantsDuPont } from './pont/pont';

interface FeuilleDuFilProps {
  readonly conversationId: number;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** TCK-2860 — « Ajouter un participant » et « Signaler la conversation », dont la page monte les dialogues. */
  readonly gestes?: GestesDuFil;
}

const RANGEE =
  'flex min-h-14 w-full items-center gap-3 py-2.5 text-left text-corps outline-none focus-visible:ring-3 focus-visible:ring-ring';

/**
 * TCK-2632 — « ⋯ » d'un fil direct au téléphone (maquette `app-messagerie` a/2) : une feuille du bas
 * au nom de la personne, qui porte ce que la colonne de contexte porte au bureau — le bien, la fiche
 * du client, WhatsApp — et la sourdine.
 *
 * **Elle ne montre que ce que `GET /api/conversations/{id}/context` rend** (TCK-2630) : la fiche du
 * client et son numéro n'existent que pour le personnel de l'agence du fil ; un client, un bailleur,
 * un prestataire n'y voient que le bien et la sourdine.
 *
 * « Planifier une visite » ouvre `PlanifierDialog` (TCK-590) avec le bien et la fiche du fil : seulement
 * quand le contexte rend les deux — la fiche n'est rendue qu'au personnel de l'agence du fil — et pour
 * un profil actif du personnel (`usePersonnelActif`, la garde de `PlanifierUneVisite`).
 *
 * TCK-2860 — la demande de contact liée (« Demande de contact du 9 nov. » / « Par l'annonce « … » »,
 * TCK-2858), puis, après la sourdine, « Marquer comme non lue », « Ajouter un participant » (un
 * nouveau groupe, ADR-0114) et « Signaler la conversation » en rouge (routes de TCK-2859). La maquette
 * (a/2, l. 696-699) ne dessine pas les deux premiers dans la feuille ; le ticket les veut aux deux
 * formats (Delta « les trois gestes ») : ils y sont, entre la sourdine et le signalement.
 *
 * Importée par la seule page de la messagerie, jamais par l'en-tête du fil : le widget flottant
 * importe celui-ci, et les dictionnaires du bien et du pipeline entreraient sinon dans la coque.
 */
export function FeuilleDuFil({ conversationId, open, onOpenChange, gestes }: FeuilleDuFilProps) {
  const t = useTranslations('messaging');
  const tEtape = useTranslations('crm.pipeline.stage');
  const { user } = useAuth();
  const { data: conversationData } = useConversation(conversationId);
  const { data: contexteData } = useConversationContext(conversationId);
  const basculerSourdine = useToggleMute(conversationId);
  const f = useFormatteurs();
  const { consigner, enCours } = useGesteDuClient(contexteData?.data?.customer?.id ?? null);
  const personnel = usePersonnelActif();
  const [planifier, setPlanifier] = useState(false);
  const messageErreur = useMessageErreurApi();
  /** L'échec d'un geste de la feuille, dit en tête de la feuille (P228.06 : aucune mutation muette). */
  const [erreur, setErreur] = useState<string | null>(null);
  /** Fermer efface la phrase : rouverte, la feuille ne dit pas un échec périmé. */
  const changerOuverture = (ouverte: boolean) => {
    if (!ouverte) setErreur(null);
    onOpenChange(ouverte);
  };
  const fermer = () => changerOuverture(false);

  const conversation = conversationData?.data;
  const titre = conversation
    ? titreDeConversation(conversation, user?.id, t('conversationTitleFallback', { id: String(conversationId) }))
    : t('conversationTitleFallback', { id: String(conversationId) });
  // TCK-3385 — `null` : la conversation n'est pas lue, son état est inconnu. La bascule attend, plutôt que d'écrire l'inverse
  // d'une valeur supposée.
  const sourdine = conversation ? Boolean(conversation.participants?.find((p) => p.user_id === user?.id && !p.left_at)?.is_muted) : null;
  const bien = contexteData?.data?.property ?? null;
  const client = contexteData?.data?.customer ?? null;
  const telephone = client && isReachable(client.phone) ? client.phone : null;
  const peutPlanifier = personnel && bien !== null && client != null;
  const etape = client?.stage ? enumLabel(tEtape, pipelineStageValues, client.stage) : null;
  const demande = client?.contact_lead ?? null;
  const direct = conversation?.type === 'direct';

  return (
    <>
      <FeuilleDuBas
        open={open}
        onOpenChange={changerOuverture}
        titre={titre}
        pied={
          peutPlanifier ? (
            <Button
              type="button"
              size="xl"
              className="w-full"
              onClick={() => {
                fermer();
                setPlanifier(true);
              }}
            >
              {t('contexte.planifier')}
            </Button>
          ) : undefined
        }
      >
        {erreur ? (
          <p role="alert" data-testid="erreur-de-la-feuille" className="mt-2 text-ui text-destructive">
            {erreur}
          </p>
        ) : null}
        {bien ? (
          <LienVersLeBien
            bien={bien}
            data-testid="feuille-du-fil-bien"
            className="mt-2 flex items-center gap-3 rounded-xl border border-border bg-background p-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            <span className="relative block size-18 flex-none overflow-hidden rounded-lg bg-muted">
              {bien.cover_url ? (
                <Image src={bien.cover_url} alt="" fill sizes="72px" className="object-cover" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                  <Building2 className="size-5" aria-hidden="true" />
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              {bien.price !== null ? (
                <span className="block font-display text-lg font-semibold tabular-nums tracking-titre">
                  {formatMontant(bien.price)}
                </span>
              ) : null}
              <span className="block truncate text-sm text-muted-foreground">{bien.title}</span>
              <span className="mt-1 flex items-center gap-2">
                <PropertyStatusBadge status={bien.status} />
                {bien.reference_number ? (
                  <span className="truncate text-ui text-muted-foreground">{bien.reference_number}</span>
                ) : null}
              </span>
            </span>
          </LienVersLeBien>
        ) : null}

        {/* TCK-2973 — la fiabilité des participants, pour le seul personnel (`commitments_records`). */}
        <FiabiliteDuFil contexte={contexteData?.data} personnes={personnesDuFil(conversation)} />
        {/* TCK-2984 — qui est joint par quoi, « Joindre par WhatsApp » : au téléphone aussi ; rien sans bloc `pont`. */}
        <ParticipantsEtCanauxDuFil
          conversationId={conversationId}
          participants={participantsDuPont(contexteData?.data)}
          fiche={contexteData?.data?.pont_fiche}
        />
        {/* TCK-2972 — « Engagements de ce fil », au téléphone (la colonne de contexte le porte au bureau). */}
        <EngagementsDuFil conversationId={conversationId} />

        <div className="mt-2 divide-y divide-border/70">
          {client ? (
            <Link href={`/app/customers/${client.id}`} className={RANGEE}>
              <Users className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t('contexte.ficheDuClient')}</span>
                {client.full_name ? (
                  <span className="block truncate text-ui text-muted-foreground">
                    {etape
                      ? t('contexte.nomEtEtape', {
                          nom: client.full_name,
                          etape,
                        })
                      : client.full_name}
                  </span>
                ) : null}
              </span>
              <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
            </Link>
          ) : null}
          {demande ? (
            <Link href={`/app/leads?lead=${demande.id}`} className={RANGEE} data-testid="feuille-du-fil-demande">
              <Inbox className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {demande.created_at ? t('contexte.demandeDu', { date: f.jourMois(demande.created_at) }) : t('contexte.demandeLiee')}
                </span>
                {demande.property_title ? (
                  <span className="block truncate text-ui text-muted-foreground">
                    {t('contexte.surLAnnonce', { titre: demande.property_title })}
                  </span>
                ) : null}
              </span>
              <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
            </Link>
          ) : null}
          {telephone ? (
            <a
              href={whatsappHref(telephone, '')}
              target="_blank"
              rel="noopener noreferrer"
              // Réserve de TCK-2632 : la feuille reste ouverte le temps du geste — un second appui est
              // ignoré (ni second contact noté, ni second onglet) tant qu'il est en cours.
              aria-disabled={enCours || undefined}
              onClick={(e) => {
                // L'échec se dit DANS la feuille : elle ne se ferme donc qu'une fois le geste noté,
                // et reste ouverte sur la phrase s'il ne l'est pas (P228.06 — vérification de TCK-2632).
                if (!client) return;
                consigner(
                  e,
                  { id: client.id, channel: 'whatsapp' },
                  { onDepart: () => setErreur(null), onSuccess: () => fermer(), onError: () => setErreur(t('chat.gesteNonConsigne')) },
                );
              }}
              className={cn(RANGEE, 'aria-disabled:opacity-60')}
            >
              <IconeWhatsApp className="size-5 flex-none" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t('chat.whatsapp')}</span>
                <span className="block text-ui tabular-nums text-muted-foreground">{formaterTelephone(telephone)}</span>
              </span>
              <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
            </a>
          ) : null}
          {sourdine === null ? null : (
          <button
            type="button"
            onClick={() => {
              setErreur(null);
              basculerSourdine.mutate(
                { is_muted: !sourdine },
                { onError: (err) => setErreur(messageErreur(err, t('chat.sourdineEchouee'))) },
              );
            }}
            className={RANGEE}
          >
            {sourdine ? (
              <Bell className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
            ) : (
              <BellOff className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
            )}
            <span className="min-w-0 flex-1 font-medium">{sourdine ? t('group.info.unmute') : t('group.info.mute')}</span>
            <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
          </button>
          )}
          {gestes ? (
            <>
              <button
                type="button"
                data-testid="feuille-marquer-non-lue"
                onClick={() => {
                  setErreur(null);
                  gestes.onMarquerNonLue({
                    onSuccess: () => fermer(),
                    onError: (err) => setErreur(messageErreur(err, t('chat.nonLueEchouee'))),
                  });
                }}
                className={RANGEE}
              >
                <MessageSquare className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
                <span className="min-w-0 flex-1 font-medium">{t('chat.marquerNonLue')}</span>
              </button>
              {direct && gestes.onAjouterUnParticipant ? (
                <button
                  type="button"
                  onClick={() => {
                    fermer();
                    gestes.onAjouterUnParticipant?.();
                  }}
                  className={RANGEE}
                >
                  <UserPlus className="size-5 flex-none text-muted-foreground stroke-[1.75]" aria-hidden="true" />
                  <span className="min-w-0 flex-1 font-medium">{t('chat.ajouterUnParticipant')}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  fermer();
                  gestes.onSignaler();
                }}
                className={cn(RANGEE, 'text-destructive')}
              >
                <Flag className="size-5 flex-none stroke-[1.75]" aria-hidden="true" />
                <span className="min-w-0 flex-1 font-medium">{t('chat.signaler')}</span>
              </button>
            </>
          ) : null}
        </div>
      </FeuilleDuBas>
      {planifier && bien && client ? (
        <PlanifierDialog
          property={{
            id: bien.id,
            libelle: bien.title,
            photo: bien.cover_url,
            detail: bien.reference_number,
          }}
          customer={{
            id: client.id,
            libelle: client.full_name ?? '',
            telephone: client.phone,
            etape: client.stage,
          }}
          onClose={() => setPlanifier(false)}
        />
      ) : null}
    </>
  );
}
