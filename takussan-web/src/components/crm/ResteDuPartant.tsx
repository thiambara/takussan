'use client';

import { useTranslations } from 'next-intl';

import { Checkbox } from '@/components/ui/checkbox';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import type { MemberTraces, OpenInvitationsChoice } from '@/types/agent-crm';

/** Ce que l'administrateur décide de ce que le partant laisse ouvert ; vide, rien n'y est touché. */
export interface ChoixDuReste {
  readonly open_invitations?: OpenInvitationsChoice;
  readonly revoke_share_links?: boolean;
}

/** Le partant laisse-t-il quelque chose d'ouvert vers l'extérieur ? */
export function resteOuvert(traces: MemberTraces | undefined): boolean {
  return (traces?.open_invitations ?? 0) > 0 || (traces?.open_share_links ?? 0) > 0;
}

/**
 * P275.06 (TCK-3339) — ce que le partant laisse d'ouvert, à part de son portefeuille : ses invitations
 * d'équipe. Rien n'est exigé pour retirer : sans choix, elles restent bloquées, et l'agence peut encore les
 * reprendre par « Relancer ». Un geste que l'API refuserait n'est pas offert.
 *
 * P275.07 (TCK-3341) — et ses liens de partage, qui restent ouverts si la case n'est pas cochée.
 */
export function ResteDuPartant({
  traces,
  name,
  choix,
  onChange,
  disabled,
}: {
  readonly traces: MemberTraces;
  readonly name: string;
  readonly choix: ChoixDuReste;
  readonly onChange: (choix: ChoixDuReste) => void;
  readonly disabled: boolean;
}) {
  const t = useTranslations('agentCrm.handover.traces');
  const options: readonly ('none' | OpenInvitationsChoice)[] = [
    'none',
    ...(traces.can_take_over_invitations ? (['take_over'] as const) : []),
    ...(traces.can_revoke_invitations ? (['revoke'] as const) : []),
  ];

  return (
    <div className="space-y-3 border-t border-border pt-4 text-sm" data-testid="handover-traces">
      {traces.open_invitations > 0 ? (
        <div className="space-y-2">
          <p id="handover-invitations" className="font-medium">
            {t('invitations', { count: traces.open_invitations, name })}
          </p>
          {options.length > 1 ? (
            <RadioGroup
              aria-labelledby="handover-invitations"
              value={choix.open_invitations ?? 'none'}
              disabled={disabled}
              onValueChange={(valeur) =>
                onChange({
                  ...choix,
                  open_invitations: valeur === 'take_over' || valeur === 'revoke' ? valeur : undefined,
                })
              }
            >
              {options.map((option) => (
                <label key={option} className="flex items-start gap-2">
                  <Radio value={option} />
                  <span>{t(`invitationsChoice.${option}`)}</span>
                </label>
              ))}
            </RadioGroup>
          ) : (
            <p className="text-muted-foreground">{t('invitationsChoice.none')}</p>
          )}
        </div>
      ) : null}
      {traces.open_share_links > 0 ? (
        <div className="space-y-2">
          <p className="font-medium">{t('shareLinks', { count: traces.open_share_links, name })}</p>
          <label className="flex items-start gap-2">
            <Checkbox
              checked={choix.revoke_share_links === true}
              disabled={disabled}
              onCheckedChange={(coche) => onChange({ ...choix, revoke_share_links: coche === true ? true : undefined })}
            />
            <span>{t('revokeShareLinks')}</span>
          </label>
        </div>
      ) : null}
    </div>
  );
}
