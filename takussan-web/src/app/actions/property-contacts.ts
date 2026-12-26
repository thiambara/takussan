'use server';

import { getTranslations } from 'next-intl/server';

import { apiRequest, refusDAction, type RefusDAction } from '@/lib/api';
import { cheminApi } from '@/lib/chemin-api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getToken } from '@/lib/session';
import type { ContactSurPlace } from '@/components/contact/ContactsSurPlace';
import type { ContactEnregistre, DifferenceDesContacts } from '@/components/contact/suivi-des-contacts';
import { versEditeur, type LigneDeContact } from '@/components/contact/contacts-du-bien';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

type Resultat = { ok: true; data: ContactEnregistre[] } | ({ ok: false } & RefusDAction);

/**
 * TCK-1777 (P95.04) — rend la liste que l'API a écrite (libellés rognés, `null` rendu vide), à la forme de l'éditeur :
 * c'est elle, et non ce qui est parti, que le cache doit garder.
 */
async function ecrireLesContacts(propertyId: number, body: Record<string, unknown>, espace: EspaceDeLOnglet): Promise<Resultat> {
  const token = await getToken();
  if (!token) return { ok: false, message: (await getTranslations('errors'))('missingToken') };
  try {
    const res = await apiRequest<{ data?: LigneDeContact[] }>(cheminApi`/api/properties/${propertyId}/contacts`, {
      method: 'PUT',
      token,
      activeProfileId: await espaceDEcriture(espace),
      body,
    });
    return { ok: true, data: versEditeur(res?.data) };
  } catch (err) {
    journaliserErreurInattendue('property-contacts', err);
    const repli = (await getTranslations('property.form.publishContact'))('failed');
    return { ok: false, ...refusDAction(err, await getTranslations(), repli) };
  }
}

/** TCK-633 (lot C) — pose les contacts sur place d'un bien que l'assistant vient de créer : il n'a pas d'autre lecteur. */
export async function replacePropertyContactsAction(
  propertyId: number,
  contacts: readonly ContactSurPlace[],
  espace: EspaceDeLOnglet,
): Promise<Resultat> {
  return ecrireLesContacts(propertyId, {
    contacts: contacts.map((c) => ({ label: c.label.trim() || null, phone: c.phone, has_whatsapp: c.has_whatsapp })),
  }, espace);
}

/** P330.03 — les contacts sur place d'une annonce existante : ceux touchés, ajoutés ou retirés, et rien d'autre. */
export async function changePropertyContactsAction(
  propertyId: number,
  { touches, retires }: DifferenceDesContacts,
  espace: EspaceDeLOnglet,
): Promise<Resultat> {
  return ecrireLesContacts(propertyId, {
    touched_contacts: touches.map((c) => ({ ...c, ...(c.label === undefined ? {} : { label: c.label.trim() || null }) })),
    removed_contact_ids: retires,
  }, espace);
}
