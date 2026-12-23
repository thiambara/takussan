'use client';

import { useTranslations } from 'next-intl';

import { AiModelsPanel } from './AiModelsPanel';
import { AiProvidersPanel } from './AiProvidersPanel';

/**
 * TCK-3078 — l'onglet « Fournisseurs et modèles » : les fournisseurs (Clé · Modèles · Rôles servis · « Tester la
 * connexion »), puis les modèles et leurs tarifs (« Corriger », « Retirer… », « Ajouter un modèle »).
 */
export function OngletDesFournisseurs() {
  const t = useTranslations('superAdmin.ia.fournisseurs');
  return (
    <div className="space-y-8 max-md:pt-5" data-testid="onglet-fournisseurs">
      <AiProvidersPanel />
      <p className="text-detail text-muted-foreground">{t('aide')}</p>
      <AiModelsPanel />
    </div>
  );
}
