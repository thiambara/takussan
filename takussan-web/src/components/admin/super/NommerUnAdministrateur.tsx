'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminAgencyTeam, postAgencyAdministrator } from '@/lib/queries/super-admin';
import { ConfirmActionDialog } from './ConfirmActionDialog';

/** Le choix qui n'est pas un membre : la personne reçoit une invitation. */
const DEHORS = 'dehors';
/** L'API pagine à 100 au plus : une agence sans administrateur en compte rarement autant. */
const MEMBRES_LUS = 100;

/**
 * TCK-3738 (P318.06 ; ADR-0048, amendement du 2026-12-25) — donner un administrateur à une agence qui n'en a plus : un
 * membre, qui change de rôle, ou une personne du dehors, invitée par e-mail. L'API juge les refus. Monté à l'ouverture : la saisie part avec lui.
 */
export function NommerUnAdministrateur({ agencyId, surFermeture }: { readonly agencyId: number; readonly surFermeture: () => void }) {
  const t = useTranslations('superAdmin.agencyDetail.nommer');
  const toast = useToast();
  const queryClient = useQueryClient();
  const ids = useId();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const [choix, setChoix] = useState<string | null>(null);
  const [personne, setPersonne] = useState({ first_name: '', last_name: '', email: '' });

  const equipe = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'team', 'nommer'],
    queryFn: () => fetchAdminAgencyTeam(agencyId, MEMBRES_LUS),
    enabled: peut,
  });
  const options = [
    ...(equipe.data?.data ?? []).map((m) => ({ value: String(m.id), label: m.full_name || m.email })),
    { value: DEHORS, label: t('dehors') },
  ];

  const mutation = useMutation({
    mutationFn: (reason: string) =>
      postAgencyAdministrator(
        agencyId,
        choix === DEHORS
          ? { reason, first_name: personne.first_name.trim(), last_name: personne.last_name.trim(), email: personne.email.trim() }
          : { reason, user_id: Number(choix) },
      ),
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agencyId] });
      toast.add({ title: t(data.outcome === 'invited' ? 'invite' : 'nomme'), type: 'success' });
      surFermeture();
    },
  });

  const complet = choix === DEHORS ? Object.values(personne).every((v) => v.trim() !== '') : choix !== null;

  if (!peut) return null;
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(o) => {
        if (!o) surFermeture();
      }}
      title={t('titre')}
      description={t('description')}
      confirmLabel={t('valider')}
      pending={mutation.isPending}
      pret={complet}
      reason={{ label: t('motif') }}
      error={mutation.error ?? equipe.error}
      onConfirm={(reason) => mutation.mutate(reason)}
      recapitulatif={
        <div className="space-y-3">
          <div className="space-y-2">
            <span id={`${ids}-qui`} className="block text-xs font-semibold text-muted-foreground">{t('qui')}</span>
            <Select value={choix} onValueChange={(v) => setChoix(v)} items={options}>
              <SelectTrigger className="w-full" aria-labelledby={`${ids}-qui`} data-testid="nommer-qui">
                <SelectValue placeholder={t('choisir')} />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {choix === DEHORS ? (
            <>
              <p className="text-ui text-muted-foreground">{t('dehorsAide')}</p>
              {(['first_name', 'last_name', 'email'] as const).map((cle) => (
                <div key={cle} className="space-y-2">
                  <label htmlFor={`${ids}-${cle}`} className="block text-xs font-semibold text-muted-foreground">{t(`champs.${cle}`)}</label>
                  <Input
                    id={`${ids}-${cle}`}
                    profil={cle === 'email' ? 'courriel' : 'nom'}
                    autoComplete="off"
                    placeholder={t(`exemples.${cle}`)}
                    value={personne[cle]}
                    onChange={(e) => setPersonne((p) => ({ ...p, [cle]: e.target.value }))}
                  />
                </div>
              ))}
            </>
          ) : null}
        </div>
      }
    />
  );
}
