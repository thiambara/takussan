'use client';

import { useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { MessageCircleOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { useConversation } from '@/lib/queries/conversations';
import { conversationContextQueryKey, conversationDetailQueryKey } from '@/lib/queries/conversations-cles';
import { useBoiteEnDirect } from '@/lib/queries/conversations-list';

/**
 * P252.06 (TCK-3108) — le lecteur a-t-il perdu l'accès au fil ? C'est le 403 du DÉTAIL qui le dit : React Query
 * garde la dernière réponse à côté de l'erreur, et le fil restait à l'écran, saisie comprise.
 *
 * L'accès perdu est retenu ici, et non lu sur la seule erreur : vider le cache l'efface aussi. Il est rendu quand
 * le détail se relit sans refus (la personne est réinvitée). Au moment où il se perd, tout ce que le cache garde
 * du fil est retiré — l'appelant démonte alors le fil, plus rien ne relit ces requêtes. Le détail, que la page
 * observe aussi, est remis à zéro et relu : ses colonnes se vident avec lui.
 */
export function useAccesPerdu(conversationId: number): boolean {
  const { data, error } = useConversation(conversationId);
  const queryClient = useContext(QueryClientContext);
  const [perdu, setPerdu] = useState<number | null>(null);
  const refuse = error?.status === 403;
  if (refuse && perdu !== conversationId) setPerdu(conversationId);
  if (!refuse && data !== undefined && perdu === conversationId) setPerdu(null);
  const accesPerdu = refuse || (perdu === conversationId && data === undefined);

  useEffect(() => {
    if (!accesPerdu || !queryClient) return;
    queryClient.removeQueries({ queryKey: ['conversations', conversationId] });
    queryClient.removeQueries({ queryKey: conversationContextQueryKey(conversationId) });
    queryClient.removeQueries({ queryKey: ['copilote', 'etat', conversationId] });
    void queryClient.resetQueries({ queryKey: conversationDetailQueryKey(conversationId) });
  }, [accesPerdu, conversationId, queryClient]);

  return accesPerdu;
}

/** L'état qui remplace le fil. Il relit le détail quand la boîte de la personne change : une réinvitation le rouvre. */
export function AccesPerdu({ conversationId, onQuitter }: { readonly conversationId: number; readonly onQuitter?: () => void }) {
  const t = useTranslations('messaging');
  useBoiteEnDirect(conversationDetailQueryKey(conversationId), true);

  return (
    <div role="alert" className="flex h-full flex-1 items-center justify-center bg-background">
      <EmptyState
        variant="nue"
        icon={<MessageCircleOff className="size-6" strokeWidth={1.5} aria-hidden="true" />}
        title={t('chat.accesPerdu')}
        action={
          onQuitter ? (
            <Button type="button" variant="outline" onClick={onQuitter}>
              {t('widget.chatBack')}
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}
