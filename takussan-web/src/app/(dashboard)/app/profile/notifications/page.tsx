import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NotificationPreferencesMatrix } from '@/components/profile/NotificationPreferencesMatrix';
import { SectionDuProfil } from '@/components/profile/sommaire/SectionDuProfil';
import { faitsDuSommaire } from '@/lib/profil/faits-du-sommaire';
import { personasDuCompte } from '@/lib/profil/persona-du-profil';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.notificationPrefs');
  return { title: t('metaTitle') };
}

/**
 * TCK-2636 — les préférences de notification, par événement. TCK-2635 — une section du profil : son
 * titre au bureau à droite du sommaire, au téléphone l'en-tête de détail et sa flèche unique.
 *
 * TCK-2864 — l'écran ne montre que les événements que le compte reçoit (catalogue de l'API) : ceux de
 * la persona de la coque et, depuis TCK-3875, ceux de ses rôles dérivés (locataire, client). Le super-admin a la persona de son profil actif (TCK-3091, ADR-0144 § 4), `client` sans profil
 * d'agence, comme tout compte.
 */
export default async function ProfileNotificationsPage() {
  const personas = personasDuCompte(await faitsDuSommaire());
  return (
    <SectionDuProfil section="notifications">
      <NotificationPreferencesMatrix personas={personas} />
    </SectionDuProfil>
  );
}
