import { Skeleton } from '@/components/ui/skeleton';

/** Les rangées en attente, à la taille des vraies (TCK-3851) : 37 px dans le tableau, la carte compacte sous `lg`. */
export function PropertyListSkeleton({ rows = 14 }: { readonly rows?: number }) {
  return (
    <>
      <div className="hidden border-t border-border lg:block">
        <div className="h-8 border-b border-border bg-muted/40" />
        <ul className="divide-y divide-border">
          {Array.from({ length: rows }).map((_, idx) => (
            <li key={idx} className="flex h-[calc(var(--spacing)*10.25)] items-center gap-3 px-4 pointer-coarse:h-controle-action">
              <Skeleton className="size-4 rounded" />
              <Skeleton className="size-8 rounded-md" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="size-avatar-28 rounded-full" />
            </li>
          ))}
        </ul>
      </div>
      {/* TCK-644 — les cartes valent jusqu'à `lg`, comme celles de la liste. */}
      <ul className="divide-y divide-border border-y border-border lg:hidden">
        {Array.from({ length: Math.min(rows, 8) }).map((_, idx) => (
          <li key={idx} className="flex gap-2.5 px-4 py-2">
            <Skeleton className="mt-1.5 size-15 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2 py-1.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-5 w-2/5" />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
