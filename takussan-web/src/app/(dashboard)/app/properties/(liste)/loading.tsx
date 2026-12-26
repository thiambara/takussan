import { RESERVE_SOUS_LANCEUR } from '@/components/chat-widget/reserve';
import { PropertyListSkeleton } from '@/components/property-dashboard/PropertyListSkeleton';
import { PagePleineLargeur } from '@/components/layout/PagePleineLargeur';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * TCK-3851 — le squelette suit la page de la Gestion, le mode par défaut : le titre et le sélecteur sur une rangée,
 * puis au bureau UNE carte (la bande, la barre, les rangées) et au téléphone la barre, les pastilles, les cartes.
 */
export default function Loading() {
  return (
    <PagePleineLargeur className={cn('space-y-2 pt-2 max-md:pb-6 md:space-y-3 md:pt-0 lg:space-y-3.5', RESERVE_SOUS_LANCEUR)}>
      <div className="flex items-center gap-5 px-4 md:px-0">
        <Skeleton className="h-7 w-20 max-md:hidden" />
        <Skeleton className="h-11 max-md:flex-1 md:w-[calc(var(--spacing)*55)] lg:-my-1" />
        <Skeleton className="ml-auto h-9 w-36 max-md:hidden" />
      </div>
      <div className="lg:rounded-xl lg:border lg:border-border lg:bg-card">
        <div className="hidden gap-4 border-b border-border px-4 py-2 lg:flex">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-11 flex-1" />
          ))}
        </div>
        <div className="flex gap-2 px-4 md:px-0 md:py-1 lg:px-4 lg:py-2">
          <Skeleton className="h-11 w-28 shrink-0 max-lg:order-last lg:h-9 lg:w-24" />
          <Skeleton className="h-11 min-w-0 flex-1 lg:h-9 lg:max-w-[calc(var(--spacing)*94.44)]" />
          <Skeleton className="hidden h-9 w-[calc(var(--spacing)*50)] lg:block" />
        </div>
        <div className="flex gap-2 overflow-hidden px-4 py-2.5 md:px-0 lg:hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-full" />
          ))}
        </div>
        <PropertyListSkeleton />
      </div>
    </PagePleineLargeur>
  );
}
