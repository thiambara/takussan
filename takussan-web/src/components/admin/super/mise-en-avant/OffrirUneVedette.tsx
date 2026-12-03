'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { House } from 'lucide-react';

import { RecapitulatifDuGeste } from '@/components/admin/super/briques';
import { fetchBoostProducts, offerBoost, searchProperties, type BienTrouve } from '@/components/boost/admin/api';
import { fetchPortefeuilleDeCredits } from '@/lib/queries/super-admin-credits';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

/** Le seuil du texte libre de `GET /api/admin/search` (`FREE_TEXT_MIN`) : en dessous, l'API refuse. */
const SEUIL = 3;
const MOTIF_MIN = 5;

/**
 * TCK-3048 (AC2) — « Offrir une Vedette » : le bien se CHERCHE par son titre ou sa référence (`search?type=property`)
 * et se choisit dans les résultats — jamais un numéro tapé de mémoire ; sa carte (titre, agence, ville) se lit avant
 * l'envoi, le bouton dit la durée et le bien, et le `POST` porte l'identifiant DU RÉSULTAT choisi. Durées : les
 * offres Vedette en vente du catalogue. Motif obligatoire, second facteur (récapitulatif, TCK-3070).
 */
export function OffrirUneVedette({ ouvert, surChangementOuvert }: { readonly ouvert: boolean; readonly surChangementOuvert: (o: boolean) => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.offrir');
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<BienTrouve | null>(null);
  const [produit, setProduit] = useState<number | null>(null);
  const [motif, setMotif] = useState('');

  // La recherche part après une courte pause de frappe.
  useEffect(() => {
    if (saisie.trim() === recherche) return undefined;
    const minuteur = window.setTimeout(() => setRecherche(saisie.trim()), 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie, recherche]);

  const produits = useQuery({ queryKey: ['super-admin', 'boost-products'], queryFn: fetchBoostProducts, enabled: ouvert });
  const durees = (produits.data?.data ?? []).filter((p) => p.kind === 'featured' && p.is_active);
  const duree = durees.find((p) => p.id === produit) ?? null;
  const resultats = useQuery({
    queryKey: ['super-admin', 'boosts', 'biens', recherche],
    queryFn: () => searchProperties(recherche),
    enabled: ouvert && choisi === null && recherche.length >= SEUIL,
  });
  const portefeuille = useQuery({
    queryKey: ['super-admin', 'credit-wallets', choisi?.agency?.id],
    queryFn: () => fetchPortefeuilleDeCredits(choisi?.agency?.id ?? 0),
    enabled: ouvert && choisi?.agency != null,
  });

  const reinitialiser = () => {
    setSaisie('');
    setRecherche('');
    setChoisi(null);
    setProduit(null);
    setMotif('');
  };
  const changerOuvert = (o: boolean) => {
    if (!o) reinitialiser();
    surChangementOuvert(o);
  };

  const trouves = resultats.data?.data ?? [];
  const pret = choisi !== null && duree !== null && motif.trim().length >= MOTIF_MIN;

  const choix = (
    <div className="space-y-4" data-testid="offrir-vedette">
      <div className="space-y-1.5">
        <label htmlFor="offrir-bien" className="block text-[0.8125rem] font-medium">
          {t('bien')}
        </label>
        {choisi ? (
          <CarteDuBien bien={choisi} choisi surChanger={() => setChoisi(null)} />
        ) : (
          <>
            <Input
              id="offrir-bien"
              profil="recherche"
              placeholder={t('bienExemple')}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              data-testid="offrir-recherche"
            />
            {recherche.length >= SEUIL && resultats.data ? (
              <p className="text-[0.75rem] text-muted-foreground" data-testid="offrir-compte">
                {t('correspondent', { count: trouves.length })}
              </p>
            ) : (
              <p className="text-[0.75rem] text-muted-foreground">{t('bienAide')}</p>
            )}
            {trouves.length > 0 ? (
              <ul className="space-y-2" aria-label={t('resultats')}>
                {trouves.map((b) => (
                  <li key={b.id}>
                    <CarteDuBien bien={b} surChoisir={() => setChoisi(b)} />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('duree')}</legend>
        <div className="flex flex-wrap gap-2">
          {durees.map((p) => (
            <label
              key={p.id}
              className={cn(
                'inline-flex h-controle cursor-pointer items-center gap-2 rounded-lg border px-3 text-[0.8125rem] font-medium has-focus-visible:ring-3 has-focus-visible:ring-ring',
                produit === p.id ? 'border-primary bg-primary/[0.05]' : 'border-border',
              )}
            >
              <input type="radio" name="offrir-duree" className="size-4 accent-primary" checked={produit === p.id} onChange={() => setProduit(p.id)} />
              {t('jours', { count: p.duration_days })}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1.5">
        <span className="text-[0.8125rem] font-medium">{t('motif')}</span>
        <Textarea profil="texte-long" rows={2} placeholder={t('motifExemple')} value={motif} onChange={(e) => setMotif(e.target.value)} data-testid="offrir-motif" />
        <span className="block text-[0.75rem] text-muted-foreground">{t('motifAide')}</span>
      </label>
    </div>
  );

  const solde = portefeuille.data?.data.balance;
  const effet = choisi ? (
    <p>
      {duree ? t('effet', { bien: choisi.label, count: duree.duration_days }) : t('effetSansDuree', { bien: choisi.label })}{' '}
      {choisi.agency && solde !== undefined ? t('solde', { agence: choisi.agency.name, count: solde, credits: fmt.nombre(solde) }) : null}
    </p>
  ) : (
    <p>{t('effetSansBien')}</p>
  );

  return (
    <RecapitulatifDuGeste
      ouvert={ouvert}
      surChangementOuvert={changerOuvert}
      titre={t('titre')}
      sousTitre={t('offerte')}
      choix={choix}
      effet={effet}
      largeur={600}
      ton="primary"
      libelleConfirmer={choisi && duree ? t('confirmer', { count: duree.duration_days, bien: choisi.label }) : t('confirmerSansBien')}
      libelleRenoncer={t('renoncer')}
      confirmerInactif={!pret}
      repliDErreur={t('echec')}
      surConfirmer={() => offerBoost(choisi?.id ?? 0, { product_id: duree?.id ?? 0, reason: motif.trim() })}
      surSucces={async () => {
        reinitialiser();
        await queryClient.invalidateQueries({ queryKey: ['super-admin', 'boosts'] });
      }}
    />
  );
}

function CarteDuBien({ bien, choisi = false, surChoisir, surChanger }: { readonly bien: BienTrouve; readonly choisi?: boolean; readonly surChoisir?: () => void; readonly surChanger?: () => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.offrir');
  const details = [bien.agency?.name, bien.city, bien.sublabel ? t('reference', { reference: bien.sublabel }) : null].filter(Boolean).join(' · ');
  const contenu = (
    <>
      <span className="inline-flex size-12 flex-none items-center justify-center rounded-md bg-secondary text-primary-deep">
        <House className="size-5" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.875rem] font-semibold">{bien.label}</span>
        <span className="block truncate text-[0.75rem] text-muted-foreground">{details}</span>
      </span>
    </>
  );
  if (surChoisir) {
    return (
      <button
        type="button"
        onClick={surChoisir}
        data-testid={`offrir-resultat-${bien.id}`}
        className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring"
      >
        {contenu}
      </button>
    );
  }
  return (
    <div className={cn('flex items-center gap-3 rounded-lg border p-3', choisi ? 'border-primary bg-primary/[0.05]' : 'border-border')} data-testid="offrir-carte">
      {contenu}
      {surChanger ? (
        <button type="button" onClick={surChanger} className="rounded-sm text-[0.75rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
          {t('changer')}
        </button>
      ) : null}
    </div>
  );
}
