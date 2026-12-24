'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AvantApres, RecapitulatifDuGeste, usePeutAgir } from '@/components/admin/super/briques';
import { nomDeLaPersonne } from '@/components/admin/super/utilisateurs/personne';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { codeMetierDe } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import type { PlatformLevel } from '@/lib/platform-abilities';
import { changePlatformOperatorLevel, type SuperAdminEntry } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

/** Du moins au plus étendu. */
const NIVEAUX: readonly PlatformLevel[] = ['viewer', 'support', 'super_admin'];

/** Les refus de `…/level` que le dialogue dit lui-même (code métier sans le préfixe `platform.`). */
const REFUS_TRADUITS = new Set(['last_super_admin', 'operator_level_unchanged', 'operator_self_level', 'operator_not_found']);

/** Le motif exigé par l'API (`ChangePlatformOperatorLevelRequest` : 5 à 500 caractères). */
const MOTIF_MIN = 5;
const MOTIF_MAX = 500;

/**
 * TCK-3088 (décision 5a ; TCK-3081, ADR-0047 amendé) — **changer le niveau d'un opérateur**, comme un geste à part
 * entière : le niveau d'aujourd'hui et le coopteur se lisent AVANT tout appel, le nouveau niveau se choisit (l'actuel
 * marqué et non choisissable), son effet se lit en une phrase, le motif va au journal, puis le second facteur
 * (`RecapitulatifDuGeste`, TCK-3070). UN seul appel à `…/level` : ni retrait, ni nouvelle invitation.
 *
 * Les refus que l'API code (`platform.last_super_admin`…) se lisent traduits DANS le dialogue, qui reste ouvert —
 * jamais le `message` de l'API.
 */
export function ChangerLeNiveau({
  operateur,
  onClose,
  onChange,
}: {
  readonly operateur: SuperAdminEntry;
  readonly onClose: () => void;
  readonly onChange: () => void;
}) {
  const t = useTranslations('superAdmin.operateurs.niveau');
  const tOperateurs = useTranslations('superAdmin.operateurs');
  const tNiveaux = useTranslations('superAdmin.operatorLevels');
  const fmt = useFormatteurs();
  const toast = useToast();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const idMotif = useId();
  const [choisi, setChoisi] = useState<PlatformLevel | null>(null);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);

  if (!peut || operateur.is_self) return null;

  const nom = nomDeLaPersonne(operateur);
  const actuel = operateur.level;
  const libelle = (n: PlatformLevel) => tNiveaux(`${n}.label`);
  const motifOk = motif.trim().length >= MOTIF_MIN;

  const sousTitre =
    actuel && operateur.granted_by?.name
      ? t('aujourdhui', { niveau: libelle(actuel), coopteur: operateur.granted_by.name, date: fmt.jourMois(operateur.granted_at) })
      : actuel
        ? t('aujourdhuiSansCoopteur', { niveau: libelle(actuel) })
        : null;

  const choix = (
    <fieldset>
      <legend className="mb-1.5 text-ui font-medium">{t('nouveau')}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('nouveau')}>
        {NIVEAUX.map((n) => {
          const estActuel = n === actuel;
          const estChoisi = n === choisi;
          return (
            <label
              key={n}
              className={cn(
                'inline-flex h-controle items-center gap-2 rounded-lg border px-3 text-ui',
                estChoisi ? 'border-primary bg-primary/[0.05] font-medium' : 'border-border',
                estActuel ? 'cursor-not-allowed text-muted-foreground' : 'cursor-pointer',
              )}
            >
              <input
                type="radio"
                name={`niveau-${operateur.id}`}
                value={n}
                checked={estChoisi}
                disabled={estActuel}
                onChange={() => {
                  setChoisi(n);
                  setRefus(null);
                }}
                className="accent-primary"
              />
              {estActuel ? t('actuel', { niveau: libelle(n) }) : libelle(n)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  const effet = (
    <>
      {actuel ? <AvantApres libelle={t('libelle')} avant={libelle(actuel)} apres={choisi ? libelle(choisi) : '—'} effet={t('quand')} /> : null}
      <p className="text-ui text-muted-foreground">{choisi ? t('aucunRetrait') : t('choisir')}</p>
    </>
  );

  const avertissement = choisi ? (
    <>
      {t(`effet.${choisi}`)}
      {actuel === 'super_admin' ? ` ${t('consultation')}` : null}
      {/* TCK-3455 (P293.08) — la baisse de niveau qui laisse l'appelant seul super-admin. */}
      {operateur.leaves_you_sole_super_admin
        ? ` ${tOperateurs('seulSuperAdmin', { count: operateur.leaves_you_sole_super_admin.payouts_to_approve })}`
        : null}
    </>
  ) : undefined;

  const apres = (
    <div className="space-y-1.5">
      <label htmlFor={idMotif} className="block text-ui font-medium">
        {t('motif')}
      </label>
      <Textarea
        id={idMotif}
        profil="texte-long"
        placeholder={t('motifPlaceholder')}
        value={motif}
        maxLength={MOTIF_MAX}
        rows={3}
        onChange={(e) => setMotif(e.target.value)}
        aria-describedby={`${idMotif}-aide`}
        data-testid="motif-du-niveau"
      />
      <p id={`${idMotif}-aide`} className="text-detail text-muted-foreground">
        {t('motifAide')}
      </p>
      {refus ? (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="refus-du-niveau">
          {t(`erreurs.${refus}`)}
        </p>
      ) : null}
    </div>
  );

  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => {
        if (!o) onClose();
      }}
      titre={t('titre', { nom })}
      sousTitre={sousTitre}
      choix={choix}
      effet={effet}
      avertissement={avertissement}
      apres={apres}
      libelleConfirmer={choisi ? t('verbe', { niveau: libelle(choisi) }) : t('verbeSansChoix')}
      ton="primary"
      confirmerInactif={choisi === null || !motifOk}
      surConfirmer={() => {
        setRefus(null);
        return changePlatformOperatorLevel(operateur.id, choisi as PlatformLevel, motif.trim());
      }}
      surSucces={() => {
        toast.add({ title: t('succes', { nom, niveau: libelle(choisi as PlatformLevel) }), type: 'success' });
        onChange();
      }}
      surErreur={(erreur) => {
        const code = codeMetierDe(erreur)?.replace(/^platform\./, '');
        if (code && REFUS_TRADUITS.has(code)) {
          setRefus(code);
          return true;
        }
        return false;
      }}
    />
  );
}
