'use client';

import { useEffect, useImperativeHandle, useRef, useState, useTransition, type Ref } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { changePropertyContactsAction } from '@/app/actions/property-contacts';
import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useAvertissementDepart } from '@/hooks/useAvertissementDepart';
import { useEcriture } from '@/hooks/useEcriture';
import { espaceDeLOnglet, type EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { ApiError, messageErreurApi } from '@/lib/api';

import { ContactsSurPlace } from './ContactsSurPlace';
import { CONTACTS_DU_BIEN_QUERY_KEY, lireContactsDuBien } from './contacts-du-bien';
import { apresLeGeste, BROUILLON_VIDE, changesAilleurs, contactsAffiches, difference, reprendre, type ContactEnregistre, type DifferenceDesContacts } from './suivi-des-contacts';

type Retour = { ok: boolean; message: string };

/** Ce que l'enregistrement du bien demande à ce bloc (P331.04). */
export interface ContactsAEnregistrer {
  /** Envoie les contacts modifiés, s'il y en a ; `false` : refusés, la saisie reste à l'écran. */
  readonly enregistrer: (espace: EspaceDeLOnglet) => Promise<boolean>;
}

interface ContactsSurPlaceDuBienProps {
  readonly propertyId: number;
  readonly ref?: Ref<ContactsAEnregistrer>;
}

/**
 * TCK-633 (lot C, vérification adverse) — les contacts sur place d'une annonce EXISTANTE.
 *
 * L'assistant ne les pose qu'à la création ; ici, on lit ceux du bien (`GET …/contacts`), on en
 * ajoute, on les corrige ou on les retire avec le même éditeur ({@link ContactsSurPlace}, trois au
 * plus). Rien ne part avant le clic « Enregistrer » : une saisie en cours ne réécrit pas l'annonce à
 * chaque frappe.
 *
 * P331.04 — « Enregistrer les modifications » du bien les envoie aussi, par {@link ContactsAEnregistrer} : la page partait
 * vers la liste sur un message de succès, et le contact saisi était perdu.
 *
 * P330.03 — seuls les contacts touchés, ajoutés ou retirés partent (`suivi-des-contacts`) : la liste
 * entière remettait en ligne un numéro changé entre-temps.
 */
export function ContactsSurPlaceDuBien({ propertyId, ref }: ContactsSurPlaceDuBienProps) {
  const t = useTranslations('property.contacts');
  const tRacine = useTranslations();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const ecrire = useEcriture('bien');
  const queryKey = CONTACTS_DU_BIEN_QUERY_KEY.list(propertyId);
  const [brouillon, setBrouillon] = useState(BROUILLON_VIDE);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [enCours, demarrer] = useTransition();

  const query = useQuery<ContactEnregistre[], ApiError>({
    queryKey,
    queryFn: () => lireContactsDuBien(token ?? '', propertyId),
    enabled: !!token,
    retry: false,
  });
  const lus = query.data;
  const aEnvoyer = lus === undefined ? null : difference(lus, brouillon);
  useAvertissementDepart(aEnvoyer !== null);

  const envoyer = async (difference: DifferenceDesContacts, espace: EspaceDeLOnglet, relirePage: boolean): Promise<boolean> => {
    const r = await ecrire(() => changePropertyContactsAction(propertyId, difference, espace), { ids: [propertyId], relirePage }).catch((erreur: unknown) => ({
      ok: false as const,
      message: messageErreurApi(erreur, tRacine, tRacine('property.form.publishContact.failed')),
    }));
    if (!r.ok) {
      setRetour({ ok: false, message: r.message });
      // Le refus peut venir du contact qu'un autre vient d'ajouter (trois au plus) : le montrer.
      void queryClient.invalidateQueries({ queryKey });
      return false;
    }
    // TCK-1777 (P95.04) — la liste que l'API a écrite, pas le brouillon envoyé.
    queryClient.setQueryData(queryKey, r.data);
    setBrouillon(BROUILLON_VIDE);
    setRetour({ ok: true, message: t('saved') });
    return true;
  };

  // Un seul envoi à la fois : les deux boutons pressés coup sur coup ajouteraient deux fois le même contact. Réussi, il
  // compte encore jusqu'au rendu qui vide le brouillon : d'ici là, le contact envoyé a l'air de rester à envoyer.
  const envoi = useRef<{ readonly promesse: Promise<boolean>; reussi: boolean } | null>(null);
  useEffect(() => {
    if (envoi.current?.reussi) envoi.current = null;
  });
  const enregistrer = (espace: EspaceDeLOnglet, relirePage: boolean): Promise<boolean> => {
    if (envoi.current) return envoi.current.promesse;
    if (!aEnvoyer) return Promise.resolve(true);
    setRetour(null);
    const promesse = envoyer(aEnvoyer, espace, relirePage).then((reussi) => {
      if (reussi && envoi.current) envoi.current.reussi = true;
      else envoi.current = null;
      return reussi;
    });
    envoi.current = { promesse, reussi: false };
    demarrer(async () => void (await promesse));
    return promesse;
  };
  // Le formulaire du bien relit la page lui-même, une fois parti ou resté (ADR-0150).
  useImperativeHandle(ref, () => ({ enregistrer: (espace) => enregistrer(espace, false) }));

  // Un refus de lecture (le bien n'est pas de ceux que l'appelant modifie) ne s'affiche pas : la
  // page elle-même l'aurait déjà refusé. Toute AUTRE erreur (500, coupure) se dit, avec une
  // reprise : se taire laissait croire que l'annonce n'avait aucun contact sur place.
  if (query.isError) {
    const statut = query.error instanceof ApiError ? query.error.status : null;
    if (statut === 403 || statut === 404) return null;
    return (
      <section className="mt-6 flex flex-wrap items-center gap-3" data-testid="contacts-du-bien-erreur">
        <p role="alert" className="text-sm text-destructive">
          {t('loadFailed')}
        </p>
        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
          {query.isFetching ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t('retry')}
        </Button>
      </section>
    );
  }
  if (lus === undefined) return <Skeleton className="h-24 w-full" data-testid="contacts-du-bien-chargement" />;

  return (
    <section className="mt-6 space-y-3" data-testid="contacts-du-bien">
      {/* P378.07 (TCK-4078) — le brouillon se vide au succès : ce qui part ne se change plus. */}
      <fieldset disabled={enCours} className="contents">
        <ContactsSurPlace
          valeur={contactsAffiches(lus, brouillon)}
          onChange={(v) => {
            setRetour(null);
            setBrouillon(apresLeGeste(lus, brouillon, v));
          }}
          sousLeChamp={(contact, champ, champId) => {
            const valeur = changesAilleurs(lus, brouillon, contact)[champ];
            const { id } = contact;
            return valeur === undefined || id === undefined ? null : (
              <ValeurChangeeAilleurs valeur={valeur} champId={champId} onReprendre={() => setBrouillon(reprendre(lus, brouillon, id, champ))} />
            );
          }}
        />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={() => void enregistrer(espaceDeLOnglet(), true)} disabled={enCours || aEnvoyer === null}>
          {enCours ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t('save')}
        </Button>
        {retour ? (
          <p role={retour.ok ? 'status' : 'alert'} className={'text-xs ' + (retour.ok ? 'text-success' : 'text-destructive')}>
            {retour.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
