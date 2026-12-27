import { useState, type ComponentType } from 'react';

/**
 * TCK-4055 (P356.08) — LA façon de rendre un dialogue neuf à chaque ouverture.
 *
 * `useState` et `useForm` ne lisent leurs valeurs de départ qu'au MONTAGE. Un dialogue monté fermé, ou gardé monté
 * pour son animation (`useDejaOuvert`), propose donc les valeurs d'avant : l'ancien loyer, le total au lieu du
 * reste dû, la phrase « SUPPRIMER » de la ligne précédente. Le vider à la fermeture ne suffit pas : on y recopie ce
 * qu'on savait en fermant, pas ce qui est vrai en rouvrant.
 *
 * ```tsx
 * export const MonDialogue = neufAChaqueOuverture(MonDialogueOuvert);
 * ```
 *
 * L'état vit dans une session refaite à chaque ouverture (`key`) ; la fermeture garde la sienne, le temps de son
 * animation. Le contenu n'a donc rien à remettre à zéro.
 *
 * ⚠ Une session neuve ne sait rien d'un envoi parti de la précédente : le dialogue refuse de se fermer tant que son
 * envoi est en cours (P287.09), sinon le rouvrir permettrait d'envoyer deux fois.
 *
 * Gardé par `__tests__/neuf-a-chaque-ouverture.test.tsx`, qui joue les dialogues cités : un dialogue neuf s'y ajoute.
 */
export function neufAChaqueOuverture<P extends { readonly open: boolean }>(Contenu: ComponentType<P>): ComponentType<P> {
  return function NeufAChaqueOuverture(props: P) {
    const { open } = props;
    const [session, setSession] = useState(0);
    const [ouvertAvant, setOuvertAvant] = useState(open);
    // Ajusté PENDANT le rendu, pas dans un effet : l'état d'avant ne doit jamais être peint, fût-ce une image.
    if (open !== ouvertAvant) {
      setOuvertAvant(open);
      if (open) setSession((s) => s + 1);
    }
    return <Contenu key={session} {...props} />;
  };
}
