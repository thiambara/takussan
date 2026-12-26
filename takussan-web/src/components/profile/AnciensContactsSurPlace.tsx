'use client';

import { useTranslations } from 'next-intl';

import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { formaterTelephone } from '@/lib/phone';

/** Une ligne de `GET /api/me/former-phone-contacts` (TCK-3328). */
interface AncienContact {
  readonly id: number;
  readonly label: string | null;
  readonly phone: string;
  readonly property: { readonly id: number; readonly title: string };
}

type Reponse = { readonly data: readonly AncienContact[] };

const CHEMIN = '/api/me/former-phone-contacts';
const CLE = ['me', 'former-phone-contacts'] as const;

/**
 * TCK-3328 (P278.06) — après un changement de numéro, les contacts sur place que la personne a saisis elle-même et qui
 * portent encore l'ancien. Rien n'est réécrit sans elle : elle remplace, une fois le nouveau numéro vérifié, ou garde.
 * (Ceux d'une annonce publiée par le radar suivent d'eux-mêmes, côté API.)
 */
export function AnciensContactsSurPlace() {
  const t = useTranslations('profile.contact.formerPhone');
  const { user } = useAuth();
  // Le numéro et sa vérification sont dans la clé : enregistrer un nouveau numéro, plus haut sur la page, relit la liste.
  const lecture = useApiQuery<Reponse>([...CLE, user?.phone ?? null, user?.phone_verified_at ?? null], CHEMIN, { enabled: !!user });
  // Le succès se dit quand la liste relue est vide : les deux gestes resteraient sinon offerts sur des contacts déjà traités.
  const options = { attendreLaRelecture: true, invalidate: [[...CLE], ['property']] };
  const remplacer = useApiMutation<Reponse>({ path: `${CHEMIN}/replace`, method: 'POST' }, options);
  const garder = useApiMutation<Reponse>({ path: CHEMIN, method: 'DELETE' }, options);

  const contacts = lecture.data?.data ?? [];
  if (contacts.length === 0) {
    return remplacer.isSuccess ? (
      <p role="status" className="mt-5 text-xs text-success">
        {t('replaced')}
      </p>
    ) : (
      <EchecDeLecture lectures={[lecture]} className="mt-5" />
    );
  }

  const nouveau = user?.phone && user.phone_verified_at ? user.phone : null;
  const enCours = remplacer.isPending || garder.isPending;

  return (
    <section
      aria-labelledby="anciens-contacts-titre"
      data-testid="anciens-contacts-sur-place"
      className="mt-5 space-y-3 rounded-lg border border-warning/30 bg-warning/10 p-3"
    >
      <h3 id="anciens-contacts-titre" className="text-sm font-medium text-foreground">
        {t('title', { n: new Set(contacts.map((c) => c.property.id)).size })}
      </h3>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {contacts.map((c) => (
          <li key={c.id}>
            {[c.property.title, c.label, formaterTelephone(c.phone)].filter(Boolean).join(' · ')}
          </li>
        ))}
      </ul>
      {nouveau ? null : <p className="text-xs text-foreground">{t('waiting')}</p>}
      <div className="flex flex-wrap gap-2">
        {nouveau ? (
          <Button type="button" size="sm" onClick={() => remplacer.mutate()} disabled={enCours}>
            {t('replace', { phone: formaterTelephone(nouveau) })}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={() => garder.mutate()} disabled={enCours}>
          {t('keep')}
        </Button>
      </div>
      {remplacer.isError || garder.isError ? (
        <p role="alert" className="text-xs text-destructive">
          {t('failed')}
        </p>
      ) : null}
    </section>
  );
}
