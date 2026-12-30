'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { BoutonTelechargement } from '@/components/documents/BoutonTelechargement';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useVersionLue, versionChangee } from '@/hooks/useVersionLue';
import { formatDate } from '@/lib/format';
import {
  useActivateLease,
  useRequestLeaseSignature,
  useSendLeaseSignatureCode,
  useSignLease,
  type LeaseSignatureCodeSent,
} from '@/lib/queries/leases';
import type { Locale } from '@/i18n/config';
import type { Lease, LeaseSignature, LeaseSignatureRole } from '@/types/lease';
import { CodeDePreproduction } from '@/components/auth/CodeDePreproduction';
import { DeclarationDeReprise, useDeclarationDeReprise } from './reprise/DeclarationDeReprise';
import { saisieDuBail } from './reprise/question';
import { VisitesDuBienDuBail } from './VisitesDuBienDuBail';
import { codeApercu } from '@/lib/otp-preview';

const ROLES: readonly LeaseSignatureRole[] = ['tenant', 'landlord'];

interface LeaseSignaturePanelProps {
  readonly lease: Lease;
  /** TCK-3536 — le bail vient d'être activé d'ici : la fiche propose de passer le bien « Loué ». */
  readonly onActive?: () => void;
}

/**
 * TCK-596 §4B (ADR-0042) — la signature d'un bail, sur le détail.
 *
 * Le gestionnaire fige le contrat (« Demander la signature ») ; chaque partie lit CE contrat, reçoit
 * un code et le saisit ; la seconde signature active le bail. La voie papier (contrat numérisé)
 * reste au gestionnaire. Qui signe quoi, l'API en juge (`can_sign_as`, `can_request_signature`) :
 * l'écran n'ouvre que ce qu'elle laisse faire, et affiche ses refus tels qu'elle les dit.
 */
export function LeaseSignaturePanel({ lease, onActive }: LeaseSignaturePanelProps) {
  const t = useTranslations('lease.signature');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const [error, setError] = useState<string | null>(null);

  const requestSignature = useRequestLeaseSignature(lease.id);
  const activateOnPaper = useActivateLease(lease.id);
  // TCK-3756 (ADR-0152) — un bail déjà commencé dit ce qui était réglé, avant l'un ou l'autre geste.
  const question = lease.settlement_question ?? null;
  const reprise = useDeclarationDeReprise(question, saisieDuBail(lease));

  // P367.04 — le contrat que la personne a pu ouvrir en arrivant ; refait par un autre depuis, il se relit avant de signer.
  const lue = useVersionLue(lease.contract_sha256, true);

  if (lease.status !== 'draft' && lease.status !== 'pending_signature') return null;

  const frozen = lease.status === 'pending_signature' && Boolean(lease.contract_sha256);
  const current = (lease.signatures ?? []).filter((s) => s.current);
  const signatureOf = (role: LeaseSignatureRole): LeaseSignature | undefined =>
    current.find((s) => s.role === role);
  const canManage = lease.can_request_signature === true;
  const canPaper = lease.can_activate_on_paper === true;
  const canSignAs = lease.can_sign_as ?? [];
  const onError = (e: unknown) => setError(messageErreur(e, t('genericError')));

  async function handleRequest() {
    setError(null);
    const declaration = reprise.lire();
    if (!declaration) return;
    try {
      await requestSignature.mutateAsync(declaration.rent_settled_until !== undefined ? declaration : undefined);
      lue.relire();
      toast.add({ title: t('requestedToast'), type: 'success' });
    } catch (e) {
      onError(e);
    }
  }

  return (
    <section
      className="rounded-xl border border-border bg-card p-5"
      aria-labelledby="lease-signature-title"
      data-testid="lease-signature-panel"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="lease-signature-title" className="font-display text-base font-semibold text-foreground">
            {t('title')}
          </h2>
          <p className="max-w-prose text-pretty text-sm text-muted-foreground">
            {frozen ? t('frozenDescription') : t(lease.conclusion_refusal ? 'bienFerme' : 'notFrozenDescription')}
          </p>
        </div>
        {frozen && (
          // TCK-593 — un document protégé ne s'ouvre pas par un lien nu : le jeton n'y voyage pas.
          <BoutonTelechargement
            chemin={`/api/leases/${lease.id}/contract/pdf`}
            nomFichier={`bail-${lease.reference_number ?? lease.id}-a-signer.pdf`}
          >
            {t('readContract')}
          </BoutonTelechargement>
        )}
      </header>

      {frozen && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {ROLES.map((role) => {
            const signature = signatureOf(role);
            return (
              <li key={role} className="rounded-lg border border-border p-4" data-testid={`lease-signature-${role}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">{t(`roles.${role}`)}</span>
                  <Badge variant={signature ? 'default' : 'secondary'}>
                    {signature ? t('signed') : t('awaiting')}
                  </Badge>
                </div>
                {signature && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {/* TCK-2134 (P220.02) — le mandat se lit à sa présence, non à la vérité du
                        nom : `''` (compte sans nom) effaçait le « pour le compte de ». */}
                    {signature.on_behalf_of_name != null
                      ? t('signedOnBehalf', {
                          signer: signature.signer_name || '—',
                          landlord: signature.on_behalf_of_name || '—',
                          date: signature.signed_at ? formatDate(signature.signed_at, locale) : '—',
                        })
                      : t('signedBy', {
                          signer: signature.signer_name || '—',
                          date: signature.signed_at ? formatDate(signature.signed_at, locale) : '—',
                        })}
                  </p>
                )}
                {!signature && canSignAs.includes(role) && (
                  <SignWithCode
                    leaseId={lease.id}
                    role={role}
                    version={lue.version}
                    onError={(e) => {
                      if (versionChangee(e)) lue.relire();
                      onError(e);
                    }}
                    clearError={() => setError(null)} onActive={onActive} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {(canManage || canPaper) && (
        <div className="mt-4 space-y-3 empty:hidden">
          <VisitesDuBienDuBail propertyId={lease.property_id} leaseId={lease.id} />
          <DeclarationDeReprise question={question} form={reprise.form} currency={lease.currency} />
        </div>
      )}

      {(canManage || canPaper) && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4">
          {canManage && (
            <Button type="button" onClick={handleRequest} disabled={requestSignature.isPending}>
              {frozen ? t('requestAgain') : t('request')}
            </Button>
          )}
          {canPaper && (
            <PaperActivation
              pending={activateOnPaper.isPending}
              onSubmit={async (file) => {
                setError(null);
                const declaration = reprise.lire();
                if (!declaration) return;
                try {
                  await activateOnPaper.mutateAsync({ contract: file, ...declaration });
                  toast.add({ title: t('activatedToast'), type: 'success' });
                  onActive?.();
                } catch (e) {
                  onError(e);
                }
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

interface SignWithCodeProps {
  readonly leaseId: number;
  readonly role: LeaseSignatureRole;
  /** L'empreinte du contrat lu. */
  readonly version: string | undefined;
  readonly onError: (e: unknown) => void;
  readonly clearError: () => void;
  readonly onActive?: () => void;
}

/** Recevoir son code, puis le saisir. Six chiffres, rien d'autre. */
function SignWithCode({ leaseId, role, version, onError, clearError, onActive }: SignWithCodeProps) {
  const t = useTranslations('lease.signature');
  const toast = useToast();
  const sendCode = useSendLeaseSignatureCode(leaseId);
  const sign = useSignLease(leaseId);
  const [sent, setSent] = useState<LeaseSignatureCodeSent | null>(null);
  const [code, setCode] = useState('');
  const [apercu, setApercu] = useState<string | null>(null);
  const inputId = `lease-signature-code-${role}`;
  const valid = /^\d{6}$/.test(code);

  async function handleSend() {
    clearError();
    try {
      const res = await sendCode.mutateAsync({ role, expected_version: version });
      setSent(res.data);
      // TCK-620 (ADR-0060) — un code parti par SMS revient hors production ; celui d'un e-mail jamais.
      setApercu(codeApercu(res));
    } catch (e) {
      onError(e);
    }
  }

  async function handleSign(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    clearError();
    try {
      const res = await sign.mutateAsync({ role, code, expected_version: version });
      setCode('');
      toast.add({
        title: res.data.status === 'active' ? t('activatedToast') : t('signedToast'),
        type: 'success',
      });
      if (res.data.status === 'active') onActive?.();
    } catch (e) {
      onError(e);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <Button type="button" variant="outline" size="sm" onClick={handleSend} disabled={sendCode.isPending}>
        {sent ? t('resendCode') : t('sendCode')}
      </Button>
      {sent && (
        <form onSubmit={handleSign} className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {t(sent.channel === 'sms' ? 'codeSentSms' : 'codeSentMail', { destination: sent.destination })}
          </p>
          <Label htmlFor={inputId}>{t('codeLabel')}</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              profil="code"
              placeholder={t('codePlaceholder')}
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-32 tabular-nums tracking-widest"
            />
            <Button type="submit" size="sm" disabled={!valid || sign.isPending}>
              {t('sign')}
            </Button>
          </div>
          <CodeDePreproduction code={apercu} onUtiliser={setCode} />
          <p className="text-xs text-muted-foreground">{t('consent')}</p>
        </form>
      )}
    </div>
  );
}

interface PaperActivationProps {
  readonly pending: boolean;
  readonly onSubmit: (file: File) => Promise<void>;
}

/** TCK-2150 (P222.06) — `max:10240` (Ko) d'`ActivateLeaseRequest`. Le contrat part tel quel. */
const PAPER_MAX_MB = 10;
const PAPER_MAX_BYTES = PAPER_MAX_MB * 1024 * 1024;

/** La voie hors plateforme : le contrat signé sur papier, numérisé, fait foi (ADR-0042 §6). */
function PaperActivation({ pending, onSubmit }: PaperActivationProps) {
  const t = useTranslations('lease.signature');
  const [file, setFile] = useState<File | null>(null);
  const [tooLarge, setTooLarge] = useState<string | null>(null);

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (file) void onSubmit(file);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="lease-paper-contract">{t('paperLabel')}</Label>
        <Input
          id="lease-paper-contract"
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          onChange={(e) => {
            const chosen = e.target.files?.[0] ?? null;
            // Refusé au choix plutôt qu'en 422 après l'envoi (TCK-2150).
            if (chosen && chosen.size > PAPER_MAX_BYTES) {
              setTooLarge(chosen.name);
              setFile(null);
              e.target.value = '';
              return;
            }
            setTooLarge(null);
            setFile(chosen);
          }}
        />
        {tooLarge && (
          <p role="alert" className="text-xs text-destructive">
            {t('paperTooLarge', { max: PAPER_MAX_MB, files: tooLarge })}
          </p>
        )}
      </div>
      <Button type="submit" variant="outline" disabled={!file || pending}>
        {t('paperSubmit')}
      </Button>
    </form>
  );
}
