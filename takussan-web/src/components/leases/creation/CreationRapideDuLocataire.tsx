'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { UserPlus } from 'lucide-react';

import { createCustomerAction, type CustomerDuplicateMatch } from '@/app/actions/dashboard-customers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { useCleIdempotence } from '@/hooks/useCleIdempotence';
import { useEcriture } from '@/hooks/useEcriture';
import type { CustomerListItem } from '@/types/customer';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { customerFormSchema } from '@/lib/schemas/customer';
import { traduireMessageValidation } from '@/lib/schemas/messages';

/** Ce que la création rapide rend au formulaire du bail : assez pour le nommer et juger la signature. */
export type LocataireRetenu = Pick<CustomerListItem, 'id' | 'first_name' | 'last_name'> & Partial<Pick<CustomerListItem, 'phone' | 'email'>> & {
  /** Le compte du locataire : `null` sans compte (la signature en ligne lui est fermée). */
  readonly user_id?: number | null;
};

/** Les champs de la fiche complète que ce bloc ne demande pas, à leur valeur de création. */
const SANS_LE_RESTE = { occupation: '', pipeline_stage: 'lead', status: 'active', id_type: '', id_number: '' } as const;

/**
 * TCK-2643 (étape « Locataire ») — créer le locataire SANS quitter le bail : prénom, nom, et un
 * téléphone ou un e-mail, par l'action de création de client existante (`POST /api/customers`).
 *
 * Décision 8 de la session : au personnel seul (l'appelant ne monte ce bloc que pour lui) ; prénom
 * ET nom, l'API les exige. TCK-3890 — la saisie passe par le schéma de la fiche complète : sans contact, le
 * locataire ne pourrait être ni invité ni prévenu. Une fiche au même téléphone (409 `customer.duplicate`) est PROPOSÉE —
 * « Choisir » la retient pour le bail — avant « Créer quand même ».
 *
 * Écrit dans le `<form>` du bail : ses champs ne portent pas de `name` et ses boutons sont
 * `type="button"` — rien n'en part avec le bail, et rien ne l'envoie.
 */
export function CreationRapideDuLocataire({
  onCree,
  onChoisi,
}: {
  readonly onCree: (locataire: LocataireRetenu) => void;
  /** Une fiche existante proposée au doublon : son identifiant et son nom. */
  readonly onChoisi: (id: number, nom: string | null) => void;
}) {
  const t = useTranslations('lease.form.creationRapide');
  const tDoublon = useTranslations('lease.form.creationRapide.doublon');
  // Le libellé du garant, déjà servi à cette section : `crm` ne l'est pas (TCK-337).
  const tContact = useTranslations('lease.guarantor');
  const tRacine = useTranslations();
  const id = useId();
  const ecrire = useEcriture('client');
  // TCK-4097 (ADR-0072) — la même fiche renvoyée après une réponse perdue ne se crée pas deux fois.
  const idempotence = useCleIdempotence();
  const [ouvert, setOuvert] = useState(false);
  const [prenom, setPrenom] = useState('');
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [erreurs, setErreurs] = useState<{ prenom?: string; nom?: string; telephone?: string; email?: string; global?: string }>({});
  const [doublons, setDoublons] = useState<CustomerDuplicateMatch[] | null>(null);
  const [enCours, setEnCours] = useState(false);

  if (!ouvert) {
    return (
      <Button type="button" variant="outline" className="gap-2" onClick={() => setOuvert(true)}>
        <UserPlus className="size-4" aria-hidden="true" />
        {t('ouvrir')}
      </Button>
    );
  }

  const creer = async (malgreLeDoublon: boolean) => {
    const verdict = customerFormSchema.safeParse({ ...SANS_LE_RESTE, first_name: prenom, last_name: nom, phone: telephone, email });
    const refus = (champ: string) =>
      traduireMessageValidation(verdict.error?.issues.find((i) => i.path[0] === champ)?.message, tRacine);
    setErreurs({
      prenom: prenom.trim() === '' ? t('prenomRequis') : refus('first_name'),
      nom: nom.trim() === '' ? t('nomRequis') : refus('last_name'),
      telephone: refus('phone'),
      email: refus('email'),
    });
    if (!verdict.success) return;

    setEnCours(true);
    const resultat = await ecrire(() => createCustomerAction({
      first_name: prenom.trim(),
      last_name: nom.trim(),
      phone: telephone.trim() || null,
      email: email.trim().toLowerCase() || null,
      ...(malgreLeDoublon ? { allow_duplicate: true } : {}),
    }, espaceDeLOnglet(), idempotence.cle()), { relirePage: false });
    idempotence.apres(resultat);
    setEnCours(false);

    if (resultat.ok && resultat.data) {
      const c = resultat.data;
      onCree({ id: c.id, first_name: c.first_name, last_name: c.last_name, phone: c.phone, email: c.email, user_id: c.user_id ?? null });
      setOuvert(false);
      return;
    }
    if (!resultat.ok && resultat.duplicates) {
      setDoublons(resultat.duplicates);
      return;
    }
    setErreurs({ global: resultat.ok ? t('echec') : resultat.message });
  };

  return (
    <fieldset className="space-y-3 rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-semibold">{t('titre')}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-prenom`} className="mb-1.5 block text-sm font-medium">
            {t('prenom')}
          </label>
          <Input
            id={`${id}-prenom`}
            profil="nom"
            placeholder={t('prenomExemple')}
            value={prenom}
            onChange={(e) => setPrenom(e.target.value)}
            autoComplete="off"
            aria-invalid={erreurs.prenom ? true : undefined}
            aria-describedby={erreurs.prenom ? `${id}-prenom-erreur` : undefined}
          />
          {erreurs.prenom ? (
            <p id={`${id}-prenom-erreur`} role="alert" className="mt-1 text-xs text-destructive">
              {erreurs.prenom}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${id}-nom`} className="mb-1.5 block text-sm font-medium">
            {t('nom')}
          </label>
          <Input
            id={`${id}-nom`}
            profil="nom"
            placeholder={t('nomExemple')}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            autoComplete="off"
            aria-invalid={erreurs.nom ? true : undefined}
            aria-describedby={erreurs.nom ? `${id}-nom-erreur` : undefined}
          />
          {erreurs.nom ? (
            <p id={`${id}-nom-erreur`} role="alert" className="mt-1 text-xs text-destructive">
              {erreurs.nom}
            </p>
          ) : null}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-telephone`} className="mb-1.5 block text-sm font-medium">
            {t('telephone')}
          </label>
          <PhoneInput
            id={`${id}-telephone`}
            value={telephone}
            onValueChange={setTelephone}
            autoComplete="off"
            aria-invalid={erreurs.telephone ? true : undefined}
            aria-describedby={erreurs.telephone ? `${id}-telephone-erreur` : undefined}
          />
          {erreurs.telephone ? (
            <p id={`${id}-telephone-erreur`} role="alert" className="mt-1 text-xs text-destructive">
              {erreurs.telephone}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${id}-email`} className="mb-1.5 block text-sm font-medium">
            {tContact('email')}
          </label>
          <Input
            id={`${id}-email`}
            profil="courriel"
            placeholder={tContact('emailExemple')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            aria-invalid={erreurs.email ? true : undefined}
            aria-describedby={erreurs.email ? `${id}-email-erreur` : undefined}
          />
          {erreurs.email ? (
            <p id={`${id}-email-erreur`} role="alert" className="mt-1 text-xs text-destructive">
              {erreurs.email}
            </p>
          ) : null}
        </div>
      </div>

      {doublons ? (
        <div role="status" className="space-y-2 rounded-lg border border-border bg-muted/50 p-3 text-sm">
          <p className="font-medium text-foreground">{tDoublon('titre')}</p>
          <ul className="space-y-1.5">
            {doublons.map((d, i) => (
              <li key={d.id ?? `masquee-${i}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {d.name ?? tDoublon('masquee')}
                  {' · '}
                  {d.matched_on === 'phone' ? tDoublon('memeTelephone') : tDoublon('memeEmail')}
                </span>
                {d.id !== null ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => onChoisi(d.id as number, d.name)}>
                    {t('choisir')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {erreurs.global ? (
        <p role="alert" className="text-sm text-destructive">
          {erreurs.global}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setOuvert(false)} disabled={enCours}>
          {t('annuler')}
        </Button>
        <Button type="button" onClick={() => void creer(doublons !== null)} disabled={enCours}>
          {doublons ? tDoublon('creerQuandMeme') : t('creer')}
        </Button>
      </div>
    </fieldset>
  );
}
