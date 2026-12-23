'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { usePeutAgir } from '@/components/admin/super/briques';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { decalerJour } from '@/lib/jour-de-l-api';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import { createPrivacyRequest, privacyRequestKeys, type CompteTrouve } from '@/lib/queries/privacy-requests';
import { cn } from '@/lib/utils';
import {
  PRIVACY_REQUEST_CHANNELS,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequest,
  type PrivacyRequestChannel,
  type PrivacyRequestType,
} from '@/types/privacy-request';

import { RechercheDeCompte } from './droits/RechercheDeCompte';
import { nomDeLaPersonne } from './utilisateurs/personne';
import { Champ, aujourdhui, decritPar, erreurDe } from './PrivacyRequestChamps';

/** Une demande saisie à la main arrive hors de l'application : « Depuis l'application » n'est pas un canal à choisir. */
const CANAUX_SAISIS = PRIVACY_REQUEST_CHANNELS.filter((c) => c !== 'in_app');

interface CreatePrivacyRequestFormProps {
  readonly onDone: () => void;
  /** `meta.deadline_days` du registre : le délai légal, lu à l'API, jamais recopié ici. */
  readonly deadlineDays: number | null;
}

/**
 * Saisir une demande de droits reçue (TCK-601 G).
 *
 * TCK-1198 (P104.03) — dans son propre fichier, chargé par `next/dynamic` à l'ouverture de son
 * dialogue : c'est le seul `DatePicker` de `/super-admin/privacy-requests`, et il faisait entrer
 * react-day-picker et date-fns (31,9 Kio gzip, mesure de l'explorateur) dans le JS initial de
 * l'écran. Garde : `src/app/__tests__/graphe-client-de-la-console.test.ts`.
 *
 * TCK-3089 — le compte concerné se CHERCHE (nom, téléphone, e-mail), jamais par identifiant numérique ; le bouton
 * annonce l'échéance : la date de réception plus `meta.deadline_days` (aucun délai écrit dans le front). Geste du
 * `super_admin` (`POST admin/privacy-requests`).
 */
export function CreatePrivacyRequestForm({ onDone, deadlineDays }: CreatePrivacyRequestFormProps) {
  const t = useTranslations('superAdmin.privacyRequests');
  const tCommon = useTranslations('common');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);

  const [type, setType] = useState<PrivacyRequestType>('access');
  const [channel, setChannel] = useState<PrivacyRequestChannel>('email');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [compte, setCompte] = useState<CompteTrouve | null>(null);
  const [receivedAt, setReceivedAt] = useState(aujourdhui());

  const mutation = useMutation<PrivacyRequest, ApiError>({
    mutationFn: () => avecGardeDoubleFacteur(() => createPrivacyRequest({
      type,
      channel,
      requester_name: name.trim(),
      ...(contact.trim() ? { requester_contact: contact.trim() } : {}),
      ...(compte ? { user_id: compte.id } : {}),
      ...(receivedAt ? { received_at: receivedAt } : {}),
    }), garde),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: privacyRequestKeys.all }),
        queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE }),
      ]);
      toast.add({ title: t('create.success'), type: 'success' });
      onDone();
    },
  });
  const erreur = mutation.error;

  const channelOptions = CANAUX_SAISIS.map((v) => ({ value: v, label: t(`channel.${v}`) }));
  const echeance = deadlineDays !== null && receivedAt ? decalerJour(receivedAt, deadlineDays) : null;

  function choisirCompte(c: CompteTrouve | null) {
    setCompte(c);
    // Le nom et le contact du compte choisi, s'ils ne sont pas encore saisis.
    if (c && name.trim() === '') setName(nomDeLaPersonne(c));
    if (c && contact.trim() === '') setContact(c.email ?? c.phone ?? '');
  }

  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !peut) return;
    mutation.mutate();
  }

  return (
    <DialogContent className="max-h-[min(90dvh,var(--spacing-hauteur-max-dialogue))] overflow-y-auto sm:max-w-[37.5rem]">
      <form onSubmit={soumettre} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('create.title')}</DialogTitle>
          <DialogDescription className="text-pretty">{t('create.description')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <span id="pr-type-label" className="text-[0.8125rem] font-medium">{t('fields.type')}</span>
          {/* Fidélité TCK-3089 — le `Radio` de la maquette : un cadre de 36 px bordé, le rond peint, le libellé ; coché,
              bord primaire et fond primaire à 6 %. Le radio de la partie connectée (flèches, arrêt de tabulation unique). */}
          <RadioGroup
            aria-labelledby="pr-type-label"
            value={type}
            onValueChange={(v) => setType(v as PrivacyRequestType)}
            className="flex flex-wrap gap-2"
          >
            {PRIVACY_REQUEST_TYPES.map((v) => (
              <label
                key={v}
                className={cn(
                  'inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-ui font-medium',
                  'has-data-checked:border-primary has-data-checked:bg-primary/[0.06]',
                )}
              >
                <Radio value={v} className="size-4" />
                {t(`type.${v}`)}
              </label>
            ))}
          </RadioGroup>
          {erreurDe(erreur, 'type') ? <p className="text-detail text-destructive">{erreurDe(erreur, 'type')}</p> : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <span id="pr-channel-label" className="text-ui font-medium">{t('fields.channel')}</span>
            <Select value={channel} onValueChange={(v) => v && setChannel(v as PrivacyRequestChannel)} items={channelOptions}>
              <SelectTrigger className="w-full" aria-labelledby="pr-channel-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {channelOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {erreurDe(erreur, 'channel') ? <p className="text-detail text-destructive">{erreurDe(erreur, 'channel')}</p> : null}
          </div>
          <div className="grid gap-1">
            <span className="text-ui font-medium">{t('fields.receivedAt')}</span>
            <DatePicker
              value={receivedAt}
              max={aujourdhui()}
              onValueChange={setReceivedAt}
              aria-label={t('fields.receivedAt')}
              buttonClassName="h-10 w-full"
            />
            {erreurDe(erreur, 'received_at') ? <p className="text-detail text-destructive">{erreurDe(erreur, 'received_at')}</p> : null}
          </div>
        </div>

        <Champ id="pr-compte" label={t('compte.libelle')} hint={t('compte.aide')} error={erreurDe(erreur, 'user_id')}>
          <RechercheDeCompte
            id="pr-compte"
            choisi={compte}
            onChoisir={choisirCompte}
            describedBy={decritPar('pr-compte', true, erreurDe(erreur, 'user_id'))}
            invalide={!!erreurDe(erreur, 'user_id')}
          />
        </Champ>

        <div className="grid gap-3 sm:grid-cols-2">
          <Champ id="pr-name" label={t('fields.requesterName')} error={erreurDe(erreur, 'requester_name')}>
            <Input
              profil="nom"
              placeholder={t('placeholders.requesterName')}
              id="pr-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={255}
              aria-invalid={!!erreurDe(erreur, 'requester_name')}
              aria-describedby={decritPar('pr-name', false, erreurDe(erreur, 'requester_name'))}
            />
          </Champ>
          <Champ id="pr-contact" label={t('fields.requesterContact')} error={erreurDe(erreur, 'requester_contact')}>
            <Input
              profil="identifiant"
              placeholder={t('placeholders.requesterContact')}
              id="pr-contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              maxLength={255}
              aria-invalid={!!erreurDe(erreur, 'requester_contact')}
              aria-describedby={decritPar('pr-contact', false, erreurDe(erreur, 'requester_contact'))}
            />
          </Champ>
        </div>

        {erreur && !erreur.validationErrors ? (
          <p role="alert" className="text-sm text-destructive">{messageErreur(erreur, t('create.error'))}</p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onDone}>{tCommon('actions.cancel')}</Button>
          <Button type="submit" disabled={mutation.isPending || name.trim() === '' || !peut} data-testid="enregistrer-la-demande">
            {mutation.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
            {echeance ? t('create.submitAvecEcheance', { date: fmt.date(echeance, { day: 'numeric', month: 'short' }) }) : t('create.submit')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
