'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Geste } from '@/components/admin/super/briques/Geste';
import { RecapitulatifDuGeste } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { claimRadarAdvertiser, fetchRadarClaimReminder, radarKeys, sendRadarClaimReminder } from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import type { RadarClaimReminderChannel, RadarClaimReminderPreview, RadarClaimReminderSummary } from '@/types/radar';
import { useLibelleCodePublication, useMessageEchecAnnonceur } from './useMessageEchecAnnonceur';

const T = 'superAdmin.pages.radar.advertiser.claimReminder';

/**
 * TCK-3063 (ADR-0143) — où en sont les relances de réclamation d'un accord : « Réclamation relancée le … · prochaine
 * possible le … », ou « épuisées ». Les dates viennent de l'API (`RadarClaimReminders::summary()`), jamais d'un délai
 * écrit ici. Rien avant la première relance.
 */
export function PhraseDesRelances({ resume, className }: { readonly resume: RadarClaimReminderSummary | null | undefined; readonly className?: string }) {
  const t = useTranslations(T);
  const fmt = useFormatteurs();
  if (!resume || resume.sent === 0) return null;
  const texte = resume.sent >= resume.max
    ? t('exhausted')
    : resume.next_possible_at
      ? t('sent', { date: fmt.date(resume.last_sent_at), next: fmt.date(resume.next_possible_at) })
      : t('sentNoNext', { date: fmt.date(resume.last_sent_at) });
  return <p className={cn('text-detail text-muted-foreground', className)} data-testid="radar-relance-reclamation-phrase">{texte}</p>;
}

interface RelanceReclamationProps {
  readonly advertiserId: number;
  readonly nom: string | null;
  /**
   * `fiche` : la prise en charge est celle de la fiche (`mienne`), le bouton se ferme sans elle. `ligne` : depuis la file,
   * le geste prend l'annonceur en charge avant d'ouvrir (l'envoi l'exige, 409 sinon).
   */
  readonly depuis: 'fiche' | 'ligne';
  readonly mienne?: boolean;
  readonly desactive?: boolean;
  readonly className?: string;
  readonly variant?: 'default' | 'outline';
  readonly size?: 'default' | 'sm';
  readonly testId?: string;
}

/**
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : le texte fixe `reclamation.v1`, que l'API compose, renvoie le lien
 * du message d'accord avec son échéance. Le récapitulatif montre le texte mot pour mot, « Ouvrir WhatsApp » (lien `wa.me`
 * de l'API), puis « J'ai envoyé » ; par l'API seulement quand le gabarit est approuvé (`api_channel_available`). Ce qui
 * bloque (STOP, lien expiré, réponse non tranchée, limite, écart) se lit avant tout geste. `platform.radar.operate` :
 * absent sans le geste.
 */
export function RelanceReclamation(props: RelanceReclamationProps) {
  return (
    <Geste geste="platform.radar.operate">
      <RelanceReclamationAutorisee {...props} />
    </Geste>
  );
}

function RelanceReclamationAutorisee({ advertiserId, nom, depuis, mienne = false, desactive = false, className, variant = 'default', size = 'default', testId }: RelanceReclamationProps) {
  const t = useTranslations(T);
  const messageEchec = useMessageEchecAnnonceur();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<unknown>(null);

  const prise = useMutation({
    mutationFn: () => claimRadarAdvertiser(advertiserId),
    onSuccess: () => { setOuvert(true); void queryClient.invalidateQueries({ queryKey: radarKeys.advertiserLists() }); },
    onError: (e) => setErreur(e),
  });

  const ouvrir = () => {
    setErreur(null);
    if (depuis === 'ligne') prise.mutate();
    else setOuvert(true);
  };
  const ferme = desactive || (depuis === 'fiche' && !mienne) || prise.isPending;

  return (
    <>
      {/* TCK-3063 (AC5) — au téléphone, la fiche pose le geste dans sa barre basse : pleine largeur, comme « Poser l'issue ». */}
      <span className={cn('inline-flex flex-col items-stretch gap-1', depuis === 'fiche' && 'max-md:flex')}>
        <Button type="button" variant={variant} size={size} className={className} disabled={ferme} onClick={ouvrir} data-testid={testId ?? 'radar-relancer-reclamation'}>
          {t('action')}
          {nom ? <span className="sr-only">{` — ${nom}`}</span> : null}
        </Button>
        {depuis === 'fiche' && !mienne ? <span className="text-detail text-muted-foreground">{t('claimFirst')}</span> : null}
        {erreur && !ouvert ? <span role="alert" className="text-detail text-destructive">{messageEchec(erreur)}</span> : null}
      </span>
      {ouvert ? (
        <DialogueDeRelance advertiserId={advertiserId} nom={nom} surFermer={() => setOuvert(false)} />
      ) : null}
    </>
  );
}

function DialogueDeRelance({ advertiserId, nom, surFermer }: { readonly advertiserId: number; readonly nom: string | null; readonly surFermer: () => void }) {
  const t = useTranslations(T);
  const fmt = useFormatteurs();
  const libelle = useLibelleCodePublication();
  const messageEchec = useMessageEchecAnnonceur();
  const queryClient = useQueryClient();
  const [canal, setCanal] = useState<RadarClaimReminderChannel>('manual');
  const [erreur, setErreur] = useState<unknown>(null);

  const apercu = useQuery({
    queryKey: radarKeys.claimReminder(advertiserId),
    queryFn: () => fetchRadarClaimReminder(advertiserId),
    staleTime: 0,
  });
  const donnees: RadarClaimReminderPreview | undefined = apercu.data?.data;
  const pret = donnees !== undefined && donnees.text !== null && donnees.blocking.length === 0;
  const parApi = canal === 'api' && donnees?.api_channel_available === true;

  const effet = (
    <div className="space-y-3 text-sm" data-testid="radar-relance-reclamation-apercu">
      <p>{donnees?.claim_expires_at ? t('effect', { date: fmt.date(donnees.claim_expires_at) }) : t('effectNoDate')}</p>
      {apercu.isPending ? <p className="text-muted-foreground">{t('loading')}</p> : null}
      {apercu.isError ? <p role="alert" className="text-destructive">{`${t('loadError')} ${messageEchec(apercu.error)}`}</p> : null}
      {donnees ? <PhraseDesRelances resume={donnees.reminders} /> : null}
      {donnees && donnees.blocking.length > 0 ? (
        <div className="space-y-1 rounded-lg bg-muted px-3 py-2" data-testid="radar-relance-reclamation-blocage">
          <p className="font-medium">{t('blocking')}</p>
          <ul className="list-inside list-disc">
            {donnees.blocking.map((code) => <li key={code}>{libelle(code)}</li>)}
          </ul>
        </div>
      ) : null}
      {pret ? (
        <>
          <div>
            <p className="mb-1 text-detail font-medium text-muted-foreground">{t('text')}</p>
            <pre className="max-h-64 overflow-auto rounded-md bg-muted px-3 py-2 font-sans text-sm break-words whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="radar-relance-reclamation-texte">
              {donnees.text}
            </pre>
          </div>
          {donnees.api_channel_available ? (
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-detail font-medium text-muted-foreground">{t('channel')}</legend>
              {(['manual', 'api'] as const).map((code) => (
                <label key={code} className="flex cursor-pointer items-center gap-2">
                  <input type="radio" name={`canal-relance-${advertiserId}`} value={code} checked={canal === code} onChange={() => setCanal(code)} className="accent-primary" />
                  {t(`channels.${code}`)}
                </label>
              ))}
            </fieldset>
          ) : null}
          {!parApi && donnees.wa_me ? (
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={donnees.wa_me}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                data-testid="radar-relance-reclamation-whatsapp"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                {t('whatsapp')}
              </a>
              <span className="text-detail text-muted-foreground">{t('whatsappHint')}</span>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );

  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => { if (!o) surFermer(); }}
      titre={t('title', { name: nom || t('unnamed') })}
      effet={effet}
      libelleConfirmer={parApi ? t('sendApi') : t('markSent')}
      ton="primary"
      confirmerInactif={!pret}
      surConfirmer={() => { setErreur(null); return sendRadarClaimReminder(advertiserId, parApi ? 'api' : 'manual'); }}
      // La fiche, la file et le tableau de bord relisent : la relance compte, l'aperçu change.
      surSucces={() => queryClient.invalidateQueries({ queryKey: radarKeys.all })}
      surErreur={(e) => {
        setErreur(e);
        // Un refus dit que l'aperçu n'est plus juste (STOP, réponse, autre relance arrivés depuis) : il se relit.
        if (e instanceof ApiError && [409, 410, 422].includes(e.status)) void apercu.refetch();
        return true;
      }}
      apres={erreur ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-relance-reclamation-erreur">
          {messageEchec(erreur)}
        </p>
      ) : null}
    />
  );
}
