'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { usePeutAgir } from '@/components/admin/super/briques';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type { PlatformLevel } from '@/lib/platform-abilities';
import { inviteSuperAdmin } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

/** Du moins au plus étendu : l'ordre de lecture est l'ordre des privilèges. */
const NIVEAUX: readonly PlatformLevel[] = ['viewer', 'support', 'super_admin'];

export interface InviterUnOperateurProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onInvited?: () => void;
}

/**
 * TCK-3088 (ex-`InviteSuperAdminModal`, TCK-264 / TCK-600) — **inviter un opérateur** : e-mail, prénom, nom, et le
 * niveau en trois choix avec leur aide, **« Lecture » par défaut** (donner plus se choisit, ADR-0047). L'invitation
 * exige la preuve du second facteur (TCK-1203) ; le lien vaut `InvitationService::DEFAULT_TTL_DAYS` jours, puis le
 * coopté configure sa double authentification (le reste est piloté par l'API). Route sans geste déclaré : `super_admin`.
 */
export function InviterUnOperateur({ open, onOpenChange, onInvited }: InviterUnOperateurProps) {
  const t = useTranslations('superAdmin.operateurs.invitation');
  const tNiveaux = useTranslations('superAdmin.operatorLevels');
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const [email, setEmail] = useState('');
  const [prenom, setPrenom] = useState('');
  const [nom, setNom] = useState('');
  const [niveau, setNiveau] = useState<PlatformLevel>('viewer');
  const [erreur, setErreur] = useState<string | null>(null);

  const envoi = useMutation({
    mutationFn: () => avecGardeDoubleFacteur(() => inviteSuperAdmin({ email, first_name: prenom, last_name: nom, level: niveau }), garde),
    onSuccess: () => {
      toast.add({ title: t('toastTitre'), description: t('toastTexte', { email }), type: 'success' });
      setEmail('');
      setPrenom('');
      setNom('');
      setNiveau('viewer');
      setErreur(null);
      onInvited?.();
    },
    onError: (e) => setErreur(messageErreur(e, t('echec'))),
  });

  if (!peut) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>{t('texte')}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            setErreur(null);
            envoi.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1">
            <Label htmlFor="operateur-invite-email">{t('email')}</Label>
            <Input
              profil="courriel"
              id="operateur-invite-email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('emailPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="operateur-invite-prenom">{t('prenom')}</Label>
              <Input profil="nom" id="operateur-invite-prenom" required autoComplete="given-name" placeholder={t('prenomPlaceholder')} value={prenom} onChange={(e) => setPrenom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="operateur-invite-nom">{t('nom')}</Label>
              <Input profil="nom" id="operateur-invite-nom" required autoComplete="family-name" placeholder={t('nomPlaceholder')} value={nom} onChange={(e) => setNom(e.target.value)} />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-ui font-medium text-foreground">{t('niveau')}</legend>
            {NIVEAUX.map((n) => (
              <label
                key={n}
                className={cn('flex cursor-pointer gap-3 rounded-lg border px-3.5 py-2.5', niveau === n ? 'border-primary bg-primary/[0.05]' : 'border-border')}
              >
                <input type="radio" name="operateur-invite-niveau" value={n} checked={niveau === n} onChange={() => setNiveau(n)} className="mt-0.5 accent-primary" />
                <span className="min-w-0 flex-1 text-ui font-semibold">
                  {tNiveaux(`${n}.label`)}
                  {n === 'viewer' ? <span className="ml-2 text-detail font-normal text-muted-foreground">{t('parDefaut')}</span> : null}
                  <span className="mt-0.5 block text-detail font-normal leading-snug text-muted-foreground">{tNiveaux(`${n}.hint`)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {erreur ? <ErrorState message={erreur} /> : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('annuler')}
            </Button>
            <Button type="submit" className="md:px-3" disabled={envoi.isPending}>
              {envoi.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : null}
              {envoi.isPending ? t('envoi') : t('envoyer')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
