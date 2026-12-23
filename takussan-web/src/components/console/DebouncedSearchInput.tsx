'use client';

import { useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Input } from '@/components/ui/input';
import { useDebouncedCallback } from '@/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';

/** ~300 ms : la valeur du ticket, partagée avec `AgencyCombobox` (TCK-363, AC3). */
export const CONSOLE_SEARCH_DEBOUNCE_MS = 300;

interface DebouncedSearchInputProps {
  /** La valeur COMMITÉE — celle qui part au serveur (état d'URL ou état de page). */
  readonly value: string;
  /** Appelé au plus une fois par fenêtre de temporisation, jamais par frappe. */
  readonly onCommit: (next: string) => void;
  readonly placeholder: string;
  readonly 'aria-label': string;
  /** `true` quand une requête dérivée de cette recherche est en vol. */
  readonly busy?: boolean;
  /**
   * La fenêtre de temporisation, en millisecondes — {@link CONSOLE_SEARCH_DEBOUNCE_MS} par défaut.
   *
   * ⚠ **Aucun écran ne la passe, et aucun ne doit la passer** : le délai que l'utilisateur subit
   * avant que sa recherche parte est un arbitrage de PRODUIT, pas un réglage d'appelant. Cette
   * porte existe pour que le TEST puisse choisir le moment où la fenêtre échoit au lieu de
   * l'espérer d'une horloge réelle qu'il ne contrôle pas (TCK-451). Le compte des appelants qui
   * la passent se prend à la source — `grep -rn 'debounceMs=' src` — et il doit rendre les seuls
   * fichiers de test.
   */
  readonly debounceMs?: number;
  readonly className?: string;
  readonly id?: string;
}

/**
 * Le champ de recherche de la console — saisie immédiate, requête temporisée (TCK-363).
 *
 * ## Pourquoi un composant et pas trois `useDebouncedValue`
 *
 * Les écrans filtrés qui portent une recherche ne rangent pas leur état au même endroit : les uns
 * en état de page, les autres dans l'URL. Ce qu'ils partagent n'est pas l'état, c'est la RÈGLE —
 * la valeur affichée est immédiate, le commit est différé, et l'attente se voit. Recopier la
 * règle, c'est accepter qu'elle diverge : `/properties` avait déjà, seul, une soumission par
 * `<form>` qui n'envoyait rien avant la touche Entrée — donc un comportement de plus pour la
 * même barre.
 *
 * ⚠ Ils étaient trois quand TCK-363 a écrit ce fichier (`/users`, `/agencies`, `/properties`) ;
 * TCK-376 en a ajouté deux (`AuditTrail`, `PropertyModerationWorkspace`). Le compte se prend à la
 * source — `grep -rl DebouncedSearchInput src` — jamais dans cette phrase.
 *
 * ## L'indicateur n'est pas une décoration (AC4)
 *
 * `busy` seul ne suffit pas : pendant la fenêtre de temporisation, **aucune requête n'est en
 * vol**. Un indicateur branché sur le seul état de la requête laisserait l'interface muette
 * exactement pendant le délai qu'on vient d'introduire. D'où la comparaison brouillon/valeur.
 *
 * ## Le brouillon n'est PAS comparé à une valeur transformée (TCK-363, D1/D2)
 *
 * Le commit est TRIMÉ — c'est `' Dakar '` qui ne doit pas partir au serveur, pas la frappe qui
 * doit être corrigée sous les doigts. Conséquence : après un espace tapé, le brouillon vaut
 * `'Dakar '` et la valeur commitée `'Dakar'`. Comparer les deux CRÛMENT conclut à une divergence,
 * et toute resynchronisation du brouillon sur la valeur externe RÉÉCRIT alors le champ sans son
 * espace : `« Dakar » + « Immo »` se saisissait `« DakarImmo »` (mesuré). Le même écart figeait
 * l'indicateur d'attente sur une saisie faite d'espaces seuls — `role="status"` permanent pour
 * une requête qui ne partira jamais.
 *
 * La règle tient en une phrase : **on ne compare jamais le brouillon à la valeur qu'on a
 * transformée avant de l'envoyer.** Des deux côtés de la comparaison, la même normalisation.
 *
 * ## `debounceMs` : une porte pour le test, pas un réglage pour l'écran (TCK-451)
 *
 * Le test ne peut pas contrôler l'horloge — `vi.useFakeTimers()` plus `userEvent` fait sortir sa
 * suite en « timed out » sur 8 tests sur 11 (mesuré). Il ne lui restait donc qu'à PARIER que la
 * fenêtre de 300 ms n'échoirait pas pendant la frappe : un pari dont la marge est l'intervalle
 * inter-frappe, mesuré à 2,9-4,6 ms au repos le 2026-08-29, mais qui est une grandeur de QUEUE —
 * un seul décrochage d'ordonnancement au-dessus de 300 ms, où qu'il tombe, retourne le pari.
 * Avec `debounceMs`, le test choisit une fenêtre plus longue que son propre plafond et fait
 * échoir la temporisation par le seul moyen qu'a l'utilisateur : `blur`.
 */
export function DebouncedSearchInput({
  value,
  onCommit,
  placeholder,
  'aria-label': ariaLabel,
  busy = false,
  className,
  id,
  debounceMs = CONSOLE_SEARCH_DEBOUNCE_MS,
}: DebouncedSearchInputProps) {
  const t = useTranslations('console.search');
  const commit = useDebouncedCallback((next: string) => onCommit(next), debounceMs);

  // `useStateSyncedWith(value)` — ajustement d'état pendant le rendu, sans `useEffect` — avec la
  // seule différence qui compte ici : la valeur externe ne REMPLACE le brouillon que si elle dit
  // autre chose que lui, aux espaces de bord près (cf. le bloc « le brouillon n'est PAS comparé à
  // une valeur transformée » ci-dessus). Un `?search=` remis à zéro, une navigation arrière ou un
  // clic sur « réinitialiser » vident bien le champ ; l'espace qu'on vient de taper, non.
  const [brouillon, setBrouillon] = useState(value);
  const [valeurSuivie, setValeurSuivie] = useState(value);
  if (!Object.is(value, valeurSuivie)) {
    setValeurSuivie(value);
    if (value !== brouillon.trim()) setBrouillon(value);
  }

  const enAttente = brouillon.trim() !== value || busy;
  const champ = useRef<HTMLInputElement>(null);

  // TCK-2688 — « Effacer la recherche » : vide le brouillon, part TOUT DE SUITE (sans attendre la
  // fenêtre de temporisation, qu'on annule pour qu'une frappe en attente ne relance pas l'ancienne
  // recherche), et rend le focus au champ.
  const effacer = () => {
    commit.cancel();
    setBrouillon('');
    if (value !== '') onCommit('');
    champ.current?.focus();
  };

  return (
    <div className={cn('relative', className)}>
      {/* TCK-2688 — sous la portée `/app`, la recherche de la maquette : icône au jeton de 18 px
          (`size-icone`, fixe ; son trait suit la portée, 1,75 puis 1,5 dès `md`), texte à 12 px +
          18 px + 8 px du bord (`px-3 gap-2`), bouton « effacer » à droite. Le contour reste
          `border-input` et la hauteur suit l'échelle (`h-controle` : 44 / 36), ADR-0106 § 2.
          Passe des briques (2026-12-04) — sous la console, au bureau, la `Recherche` de ses maquettes (32 px :
          la hauteur reste celle de la primitive, `h-controle`, 32,4 au bureau), `rounded-md`, bord `border`, 13 px, loupe de 15 px au trait 1,75 à 10 px du bord, texte à 9 + 15 + 7,2 px. */}
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground portee-app:size-icone bureau-console:left-[calc(var(--spacing)*2.5+1px)] bureau-console:size-[0.9375rem] bureau-console:stroke-[1.75]"
      />
      <Input
        ref={champ}
        id={id}
        profil="recherche"
        aria-label={ariaLabel}
        value={brouillon}
        onChange={(event) => {
          setBrouillon(event.target.value);
          commit.call(event.target.value.trim());
        }}
        // Le `blur` déclenche MAINTENANT ce qui attendait : sans lui, quitter le champ puis
        // cliquer « réinitialiser » ferait repartir la recherche après la remise à zéro.
        onBlur={() => commit.flush()}
        placeholder={placeholder}
        className="pl-9 pr-9 portee-app:pl-[calc(var(--spacing)*5+var(--spacing-icone))] portee-app:[&::-webkit-search-cancel-button]:appearance-none bureau-console:rounded-md bureau-console:border-border bureau-console:pl-[calc(var(--spacing)*4.5+0.9375rem)] bureau-console:text-ui bureau-console:leading-normal"
      />
      {enAttente ? (
        <span
          data-testid="console-search-pending"
          role="status"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        >
          <Loader2 aria-hidden className="size-4 animate-spin" />
          <span className="sr-only">{t('pending')}</span>
        </span>
      ) : brouillon !== '' ? (
        // Hors portée, rien ne change (le champ natif garde sa croix) : le bouton n'y est pas rendu
        // visible. 16 px dessinés, 44 px d'appui au pouce par le pseudo-élément.
        <button
          type="button"
          onClick={effacer}
          aria-label={t('clear')}
          data-testid="console-search-clear"
          className="absolute right-3 top-1/2 hidden size-4 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors after:absolute after:-inset-3.5 after:content-[''] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring portee-app:inline-flex"
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export type { DebouncedSearchInputProps };
