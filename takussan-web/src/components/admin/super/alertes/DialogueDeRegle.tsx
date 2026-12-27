'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, CircleCheckBig, Info, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type KeyboardEvent } from 'react';

import { usePeutAgir } from '@/components/admin/super/briques';
import { VersionChangeeAilleurs } from '@/components/forms/VersionChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import type { ApiError } from '@/lib/api';
import { FAMILLES_D_ALERTE, clesDesAlertes, type FamilleDAlerte, type RegleDAlerte } from '@/lib/queries/alertes';
import { createAlertRule, patchAlertRule, testAlertRule } from '@/lib/queries/super-admin';
import { memeValeurLue } from '@/lib/saisie-relue';
import { cn } from '@/lib/utils';

import { useLibelleCanal, useLibelleEvenement, useLibelleFamille, usePhraseEvenement } from './libelles';

/** Les canaux qu'accepte `AlertRuleRequest` (`channels.*`). TCK-600 : choisis, jamais saisis. */
export const CANAUX = ['email', 'slack', 'discord'] as const;
type Canal = (typeof CANAUX)[number];

/** TCK-292 — valeurs d'EXEMPLE techniques, pas du texte à traduire. */
const EXEMPLE_EMAIL = 'ops@example.com';
const EXEMPLE_WEBHOOK: Record<'slack' | 'discord', string> = {
  slack: 'https://hooks.slack.com/services/…',
  discord: 'https://discord.com/api/webhooks/…',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Le canal d'une URL de webhook, par son hôte — la règle de `SendAdminAlert::channelForUrl()` : Slack
 * (`*.slack.com`), Discord (`discord.com`, `discordapp.com`). `null` : un autre hôte.
 */
export function canalDuWebhook(url: string): 'slack' | 'discord' | null {
  let hote: string;
  try {
    hote = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (hote === 'slack.com' || hote.endsWith('.slack.com')) return 'slack';
  if (['discord.com', 'discordapp.com'].some((h) => hote === h || hote.endsWith(`.${h}`))) return 'discord';
  return null;
}

/** Les webhooks d'une règle rangés par canal ; le reste (2e URL d'un canal, autre hôte) est GARDÉ tel quel à l'envoi. */
function rangerLesWebhooks(webhooks: readonly string[]) {
  const parCanal: Record<'slack' | 'discord', string> = { slack: '', discord: '' };
  const autres: string[] = [];
  for (const url of webhooks) {
    const canal = canalDuWebhook(url);
    if (canal && parCanal[canal] === '') parCanal[canal] = url;
    else autres.push(url);
  }
  return { parCanal, autres };
}

/** Ce que le dialogue règle, champ par champ : `recipients` y est en trois, pour qu'une adresse ajoutée ailleurs survive à un webhook saisi ici. */
interface Reglage {
  readonly evenement: string;
  readonly canaux: Canal[];
  readonly emails: string[];
  readonly webhooks: Record<'slack' | 'discord', string>;
  /** Les URL que l'écran n'affiche pas : jamais saisies ici, toujours celles de la dernière lecture. */
  readonly autres: string[];
}

function reglageDe(regle: RegleDAlerte | null, evenementParDefaut: string): Reglage {
  const { parCanal, autres } = rangerLesWebhooks(regle?.recipients.webhooks ?? []);
  return {
    evenement: regle?.event ?? evenementParDefaut,
    canaux: regle?.channels.filter((c): c is Canal => (CANAUX as readonly string[]).includes(c)) ?? ['email'],
    emails: regle?.recipients.emails ?? [],
    webhooks: parCanal,
    autres,
  };
}

/** L'ordre des canaux et des adresses ne dit rien : deux listes dans un autre ordre sont la même. */
const memeListe = (a: readonly string[], b: readonly string[]) => memeValeurLue([...a].sort(), [...b].sort());
const memeChamp = (_: string, a: Reglage[keyof Reglage], b: Reglage[keyof Reglage]) =>
  Array.isArray(a) && Array.isArray(b) ? memeListe(a, b) : memeValeurLue(a, b);

/** Un webhook en clair, sans son secret : son hôte et sa fin. */
function webhookAbrege(url: string): string {
  try {
    return `${new URL(url).hostname}/…${url.slice(-4)}`;
  } catch {
    return url;
  }
}

function Jeton({ adresse, valide, onRetirer, libelleRetirer }: { readonly adresse: string; readonly valide: boolean; readonly onRetirer: () => void; readonly libelleRetirer: string }) {
  return (
    <span
      data-testid="jeton-email"
      data-valide={valide ? 'oui' : 'non'}
      className={cn('inline-flex h-7 items-center gap-1 rounded-md pl-2 text-sm', valide ? 'bg-muted' : 'bg-destructive/10 text-destructive')}
    >
      {valide ? <Check className="size-3 text-success" strokeWidth={3} aria-hidden="true" /> : <CircleAlert className="size-3" aria-hidden="true" />}
      {adresse}
      <button type="button" onClick={onRetirer} aria-label={libelleRetirer} className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring">
        <X className="size-3" aria-hidden="true" />
      </button>
    </span>
  );
}

interface DialogueDeRegleProps {
  /** `null` : « Nouvelle règle ». Sinon la ligne VIVANTE : la liste se relit à l'ouverture. */
  readonly regle: RegleDAlerte | null;
  readonly catalogue: readonly string[];
  readonly familles: Readonly<Record<string, FamilleDAlerte>> | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * TCK-3039 — « Nouvelle règle » / « Modifier la règle » : l'événement dans une liste groupée par famille, avec sa
 * phrase ; un bloc par canal coché (adresses e-mail en jetons validés un à un ; l'adresse du webhook Slack ; celle du
 * webhook Discord) ; « Envoyer un test à ces destinataires » sur une règle enregistrée.
 *
 * Ce qu'il ne perd pas (TCK-600, TCK-1242, TCK-2216) : catalogue fermé de l'API, « Enregistrer » désactivé sans canal
 * (et sur un champ en erreur), erreur de l'API sous le formulaire, création active, modification SANS `is_active`.
 * `recipients` garde sa forme `{emails, webhooks}` : les URL Slack et Discord vont dans `webhooks`, avec celles que
 * l'écran n'affiche pas (une seconde URL d'un canal, un autre hôte), renvoyées telles quelles.
 *
 * P330.04 (ADR-0153) — un champ non touché suit la relecture ; un champ touché que quelqu'un a changé entre-temps se dit
 * (`VersionChangeeAilleurs`) ; la modification n'envoie que ce qui change.
 */
export function DialogueDeRegle({ regle, catalogue, familles, open, onOpenChange }: DialogueDeRegleProps) {
  const t = useTranslations('superAdmin.alerts');
  const tCommon = useTranslations('common');
  const libelle = useLibelleEvenement();
  const phrase = usePhraseEvenement();
  const famille = useLibelleFamille();
  const canal = useLibelleCanal();
  const messageErreur = useMessageErreurApi();
  const client = useQueryClient();
  const peutEcrire = usePeutAgir('super_admin');

  const saisieRelue = useSaisieRelue<Reglage>(reglageDe(regle, catalogue[0] ?? ''), memeChamp);
  const { evenement, canaux, emails, webhooks, autres } = saisieRelue.valeurs;
  const [saisie, setSaisie] = useState('');
  const [active, setActive] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const emailsInvalides = canaux.includes('email') && emails.some((e) => !EMAIL.test(e));
  const webhookInvalide = (c: 'slack' | 'discord') => canaux.includes(c) && webhooks[c].trim() !== '' && canalDuWebhook(webhooks[c].trim()) !== c;
  // TCK-3448 — un événement sorti du catalogue : l'API refuserait l'envoi tant qu'un événement vivant n'est pas choisi.
  const evenementRetire = regle !== null && !regle.event_known && evenement === regle.event;
  const bloque = evenementRetire || canaux.length === 0 || emailsInvalides || webhookInvalide('slack') || webhookInvalide('discord');

  const enregistrer = useMutation({
    mutationFn: () => {
      const adresses = canaux.includes('email') ? [...emails, ...(saisie.trim() ? [saisie.trim()] : [])] : [];
      const urls = (['slack', 'discord'] as const).filter((c) => canaux.includes(c) && webhooks[c].trim() !== '').map((c) => webhooks[c].trim());
      const recipients = { emails: adresses, webhooks: [...urls, ...autres] };
      // TCK-1242 (P114.02) — `is_active` en création seulement : renvoyé en modification, il réactivait une règle
      // désactivée. L'interrupteur de la table est le seul à le changer.
      if (!regle) return createAlertRule({ event: evenement, channels: canaux, recipients, is_active: active });
      const { modifies } = saisieRelue;
      const destinatairesTouches =
        (modifies.size > 0 || saisie.trim() !== '') &&
        !(memeListe(recipients.emails, regle.recipients.emails ?? []) && memeListe(recipients.webhooks, regle.recipients.webhooks ?? []));
      const changes = {
        ...(modifies.has('evenement') ? { event: evenement } : {}),
        ...(modifies.has('canaux') ? { channels: canaux } : {}),
        ...(destinatairesTouches ? { recipients } : {}),
      };
      return Object.keys(changes).length === 0 ? Promise.resolve(null) : patchAlertRule(regle.id, changes);
    },
    onSuccess: () => {
      setErreur(null);
      void client.invalidateQueries({ queryKey: clesDesAlertes.regles });
      onOpenChange(false);
    },
    onError: (e: ApiError) => setErreur(messageErreur(e)),
  });

  const versionEnregistree = regle
    ? [libelle(regle.event), regle.channels.map((c) => canal(c)).join(', '), ...(regle.recipients.emails ?? []), ...(regle.recipients.webhooks ?? []).map(webhookAbrege)].join(' · ')
    : '';

  const tester = useMutation({ mutationFn: () => testAlertRule(regle?.id ?? 0) });
  const partis = emails.filter((e) => regle?.departed_emails?.includes(e));
  const destinatairesEnregistres = (regle?.recipients.emails?.length ?? 0) - (regle?.departed_emails?.length ?? 0) + (regle?.recipients.webhooks?.length ?? 0);

  const ajouterSaisie = () => {
    const brut = saisie.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (brut.length === 0) return;
    saisieRelue.saisir('emails', [...emails, ...brut.filter((a) => !emails.includes(a))]);
    setSaisie('');
  };
  const surTouche = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === ' ') {
      e.preventDefault();
      ajouterSaisie();
    } else if (e.key === 'Backspace' && saisie === '' && emails.length > 0) {
      saisieRelue.saisir('emails', emails.slice(0, -1));
    }
  };

  const groupes = FAMILLES_D_ALERTE.map((f) => ({ famille: f, cles: catalogue.filter((c) => (familles?.[c] ?? 'securite') === f) })).filter((g) => g.cles.length > 0);
  const explication = evenement ? phrase(evenement) : null;

  if (!peutEcrire) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[35rem]" data-testid="dialogue-de-regle">
        <DialogHeader>
          <DialogTitle>{regle ? t('editRule') : t('newRule')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="alerte-evenement">{t('dialog.event')}</Label>
            {/* TCK-600 — l'événement se choisit dans le catalogue de l'API : la saisie libre était refusée en 422. */}
            <Select
              value={evenement}
              onValueChange={(v) => {
                if (v !== null) saisieRelue.saisir('evenement', v);
              }}
              items={catalogue.map((cle) => ({ value: cle, label: libelle(cle) }))}
            >
              <SelectTrigger id="alerte-evenement" className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {groupes.map((g) => (
                  <SelectGroup key={g.famille}>
                    <SelectLabel>{famille(g.famille)}</SelectLabel>
                    {g.cles.map((cle) => (
                      <SelectItem key={cle} value={cle}>
                        {libelle(cle)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            {evenementRetire ? <p className="text-xs font-medium text-warning">{t('rules.eventRemoved')}</p> : null}
            {explication ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground" data-testid="phrase-evenement">
                <Info className="mt-px size-3.5 flex-none" aria-hidden="true" />
                {explication}
              </p>
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('dialog.channels')}</legend>
            <div className="flex flex-wrap gap-2">
              {CANAUX.map((c) => {
                const coche = canaux.includes(c);
                return (
                  <label
                    key={c}
                    className={cn('inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium', coche ? 'border-primary bg-primary/5' : 'border-border')}
                  >
                    <Switch
                      checked={coche}
                      onCheckedChange={(v) => saisieRelue.saisir('canaux', v ? [...canaux, c] : canaux.filter((x) => x !== c))}
                    />
                    {canal(c)}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {canaux.length > 0 ? (
            <div className="space-y-4 rounded-lg bg-muted/50 p-4">
              {canaux.includes('email') ? (
                <div className="space-y-1.5">
                  <Label htmlFor="alerte-emails">{t('dialog.emails')}</Label>
                  <div className={cn('flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-card px-2 py-1.5', emailsInvalides ? 'border-destructive' : 'border-border')}>
                    {emails.map((adresse) => (
                      <Jeton
                        key={adresse}
                        adresse={adresse}
                        valide={EMAIL.test(adresse)}
                        libelleRetirer={t('dialog.removeEmail', { adresse })}
                        onRetirer={() => saisieRelue.saisir('emails', emails.filter((x) => x !== adresse))}
                      />
                    ))}
                    <Input
                      profil="courriel"
                      id="alerte-emails"
                      autoComplete="off"
                      value={saisie}
                      onChange={(e) => setSaisie(e.target.value)}
                      onKeyDown={surTouche}
                      onBlur={ajouterSaisie}
                      placeholder={emails.length === 0 ? EXEMPLE_EMAIL : t('dialog.addEmail')}
                      aria-invalid={emailsInvalides || undefined}
                      aria-describedby="alerte-emails-aide"
                      className="-my-1.5 w-auto min-w-40 flex-1 rounded-none border-0 bg-transparent px-1 text-sm focus-visible:ring-0 aria-invalid:ring-0"
                    />
                  </div>
                  <p id="alerte-emails-aide" className={cn('text-xs', emailsInvalides ? 'text-destructive' : 'text-muted-foreground')}>
                    {emailsInvalides ? t('dialog.invalidEmail') : t('dialog.emailsHelp')}
                  </p>
                  {partis.length > 0 ? (
                    <p className="text-xs font-medium text-warning">{t('dialog.departed', { adresses: partis.join(', '), n: partis.length })}</p>
                  ) : null}
                </div>
              ) : null}
              {(['slack', 'discord'] as const)
                .filter((c) => canaux.includes(c))
                .map((c) => (
                  <div key={c} className="space-y-1.5">
                    <Label htmlFor={`alerte-webhook-${c}`}>{t(`dialog.webhook.${c}`)}</Label>
                    <Input
                      profil="url"
                      enterKeyHint="done"
                      id={`alerte-webhook-${c}`}
                      value={webhooks[c]}
                      onChange={(e) => saisieRelue.saisir('webhooks', { ...webhooks, [c]: e.target.value })}
                      placeholder={EXEMPLE_WEBHOOK[c]}
                      aria-invalid={webhookInvalide(c) || undefined}
                      aria-describedby={webhookInvalide(c) ? `alerte-webhook-${c}-erreur` : undefined}
                      className="bg-card"
                    />
                    {webhookInvalide(c) ? (
                      <p id={`alerte-webhook-${c}-erreur`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                        <CircleAlert className="size-3.5" aria-hidden="true" />
                        {t(`dialog.webhookHost.${c}`)}
                      </p>
                    ) : null}
                  </div>
                ))}
            </div>
          ) : null}

          {regle ? null : (
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} />
              {t('dialog.active')}
            </label>
          )}
        </div>

        {regle && saisieRelue.changees.size > 0 ? (
          <VersionChangeeAilleurs
            version={versionEnregistree}
            champId="alerte-evenement"
            onRepartir={() => {
              saisieRelue.annuler();
              setSaisie('');
            }}
          />
        ) : null}
        {tester.isSuccess ? (
          <p className="flex items-center gap-2 rounded-lg bg-success/12 px-3 py-2 text-sm text-success" role="status">
            <CircleCheckBig className="size-4" aria-hidden="true" />
            {t('dialog.testSent', { count: destinatairesEnregistres })}
          </p>
        ) : null}
        {tester.isError ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            <CircleAlert className="size-4" aria-hidden="true" />
            {t('dialog.testRefused', { raison: messageErreur(tester.error) })}
          </p>
        ) : null}
        {erreur ? (
          <p role="alert" className="text-sm text-destructive">
            {erreur}
          </p>
        ) : null}

        <DialogFooter className="items-center sm:justify-between">
          {regle?.event_known ? (
            <Button type="button" variant="link" className="px-0" disabled={tester.isPending} onClick={() => tester.mutate()}>
              {t('dialog.sendTest')}
            </Button>
          ) : (
            <span />
          )}
          <span className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="button" onClick={() => enregistrer.mutate()} disabled={enregistrer.isPending || bloque}>
              {tCommon('actions.save')}
            </Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
