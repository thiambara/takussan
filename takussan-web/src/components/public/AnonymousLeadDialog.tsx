'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
// Le fichier, pas le barrel : `@/components/forms` charge react-hook-form (zod-hors-des-pages-publiques).
import { FormGlobalError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { MentionDeConfidentialite } from '@/components/public/MentionDeConfidentialite';
import { arrivee } from '@/lib/attribution';
import { profil } from '@/lib/clavier';
import { lireCoordonnees, retenirCoordonnees } from '@/lib/coordonnees-retenues';
import type { AnonymousLeadPayload } from '@/types/contact-lead';
import { useCleIdempotence } from '@/hooks/useCleIdempotence';

export type { AnonymousLeadPayload };

export interface AnonymousLeadResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly code?: string;
}

interface AnonymousLeadDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** À qui la piste est destinée — bien, agent… Le dialogue ne le sait pas et n'a pas à le savoir. */
  /**
   * TCK-1410 (ADR-0072) — `cleIdempotence` est engendrée par le dialogue, gardée tant que l'envoi
   * échoue et renouvelée sur succès : l'action la transmet telle quelle à l'API.
   */
  readonly onSubmit: (payload: AnonymousLeadPayload, cleIdempotence: string) => Promise<AnonymousLeadResult>;
  /** Préfixe des `id` de champ : deux instances montées ensemble produiraient des `id` dupliqués. */
  readonly idPrefix?: string;
  readonly title?: string;
  readonly description?: string;
  /**
   * TCK-573 — le corps du toast de succès. Le défaut dit « l'agent vous recontactera » : juste
   * pour un bien, faux sur la fiche d'un PROPRIÉTAIRE, qui doit nommer son destinataire.
   */
  readonly successBody?: string;
  /**
   * TCK-500 — le message déjà rédigé que le visiteur trouve dans le champ, et qu'il peut
   * modifier ou effacer. C'est une VALEUR, pas le `placeholder` : sans elle, le champ est vide
   * et le formulaire refuse l'envoi tant que rien n'est saisi.
   */
  readonly defaultMessage?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEPHONE_RE = /^\+\d{8,15}$/;

/**
 * Formulaire de contact ANONYME — le seul du site public, désormais partagé.
 *
 * Il vivait en dur dans `PropertyContactMessageDialog`. TCK-441 en a eu besoin une seconde fois
 * pour la fiche d'agent : le recopier aurait posé deux formulaires que rien n'oblige à rester
 * d'accord — et c'est exactement le motif que TCK-439 relève ailleurs dans la navbar.
 *
 * ⚠️ **Aucune authentification, et ce n'est pas un oubli.** Le régime du contact public de ce
 * dépôt est anonyme depuis TCK-161 ; la barrière est le `throttle` côté API et le pot de miel
 * ci-dessous, jamais un compte à créer.
 */
export function AnonymousLeadDialog({
  open,
  onOpenChange,
  onSubmit,
  idPrefix = 'lead',
  title,
  description,
  successBody,
  defaultMessage,
}: AnonymousLeadDialogProps) {
  const t = useTranslations('publicContact');
  const tContact = useTranslations('propertyContact.lead');
  const toast = useToast();
  // TCK-590 — nom et téléphone retenus sur cet appareil au contact précédent.
  const [name, setName] = useState(() => lireCoordonnees().name);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState(() => lireCoordonnees().phone);
  // Initialiseur paresseux : le brouillon est posé au montage et JAMAIS réimposé ensuite,
  // sans quoi il écraserait ce que le visiteur vient d'écrire.
  const [message, setMessage] = useState(defaultMessage ?? '');
  const [company, setCompany] = useState(''); // honeypot
  const [submitting, setSubmitting] = useState(false);
  // TCK-1410 (ADR-0072) — renvoyée après une réponse perdue, la demande ne s'écrit qu'une fois.
  const idempotence = useCleIdempotence();
  const [errors, setErrors] = useState<
    Partial<Record<'name' | 'email' | 'phone' | 'contact' | 'message', string>>
  >({});
  // TCK-3260 (ADR-0133 § 14) — le refus de l'envoi se dit ICI, au-dessus du bouton : un toast passait sous le clavier.
  const [refus, setRefus] = useState<string | null>(null);
  const refRefus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Envoyé par la touche du clavier depuis un champ, le bouton peut être hors de vue : la raison y est ramenée.
    if (refus !== null) refRefus.current?.scrollIntoView?.({ block: 'nearest' });
  }, [refus]);

  function changer(suivant: boolean): void {
    if (!suivant) setRefus(null);
    onOpenChange(suivant);
  }

  function validate(): boolean {
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('validation.nameRequired');
    const courriel = email.trim();
    if (!courriel && !phone) next.contact = tContact('contactRequired');
    if (courriel && !EMAIL_RE.test(courriel)) next.email = t('validation.emailRequired');
    if (phone && !TELEPHONE_RE.test(phone)) next.phone = tContact('phoneInvalid');
    const trimmed = message.trim();
    if (trimmed.length < 5) next.message = t('validation.messageMin');
    else if (trimmed.length > 2000) next.message = t('validation.messageMax');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setRefus(null);
    if (!validate()) return;
    setSubmitting(true);
    const res = await onSubmit(
      {
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone || undefined,
        message: message.trim(),
        company: company || undefined,
        ...arrivee(),
      },
      idempotence.cle(),
    );
    idempotence.apres(res);
    setSubmitting(false);
    if (res.ok) {
      retenirCoordonnees({ name: name.trim(), phone });
      toast.add({
        title: t('successTitle'),
        description: successBody ?? t('successBody'),
        type: 'success',
      });
      changer(false);
      setEmail('');
      setMessage(defaultMessage ?? '');
    } else {
      setRefus(res.message || t('errorBody'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={changer}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title ?? t('title')}</DialogTitle>
          <DialogDescription>{description ?? t('description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div>
            <label
              className="mb-1 block text-xs font-semibold text-foreground"
              htmlFor={`${idPrefix}-name`}
            >
              {t('name')}
            </label>
            <Input
              profil="nom"
              id={`${idPrefix}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              placeholder={tContact('namePlaceholder')}
              required
            />
            {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-semibold text-foreground"
              htmlFor={`${idPrefix}-email`}
            >
              {t('email')}
            </label>
            <Input
              profil="courriel"
              id={`${idPrefix}-email`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder={tContact('emailPlaceholder')}
            />
            {errors.email && <p className="mt-1 text-xs text-destructive">{errors.email}</p>}
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-semibold text-foreground"
              htmlFor={`${idPrefix}-phone`}
            >
              {tContact('phone')}
            </label>
            <PhoneInput
              id={`${idPrefix}-phone`}
              value={phone}
              onValueChange={setPhone}
              autoComplete="tel"
            />
            {errors.phone && <p className="mt-1 text-xs text-destructive">{errors.phone}</p>}
            {errors.contact && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {errors.contact}
              </p>
            )}
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-semibold text-foreground"
              htmlFor={`${idPrefix}-message`}
            >
              {t('message')}
            </label>
            <Textarea
              profil="texte-long"
              id={`${idPrefix}-message`}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('messagePlaceholder')}
              required
              // TCK-1491 — la borne de l'API (`ContactLeadPublicRequest`, max:2000).
              maxLength={2000}
            />
            {errors.message && <p className="mt-1 text-xs text-destructive">{errors.message}</p>}
          </div>
          {/* Pot de miel — hors écran et `aria-hidden`, jamais `display:none` : un robot évite ce
              que le CSS cache complètement. */}
          <div
            aria-hidden="true"
            className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden"
          >
            <label htmlFor={`${idPrefix}-company`}>Company</label>
            <input
              {...profil('mots')}
              id={`${idPrefix}-company`}
              tabIndex={-1}
              autoComplete="off"
              placeholder={t('companyPlaceholder')}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
          </div>
          <MentionDeConfidentialite />
          <div ref={refRefus} className="empty:hidden">
            <FormGlobalError className="mb-0">
              {refus !== null ? (
                <>
                  <p className="font-semibold">{t('errorTitle')}</p>
                  <p>{refus}</p>
                </>
              ) : null}
            </FormGlobalError>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => changer(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? t('submitting') : t('submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
