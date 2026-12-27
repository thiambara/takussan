<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Exceptions\ApiError;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\LeaseSignature;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Notifications\Channels\SmsChannel;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Auth\OtpPreview;
use App\Services\Model\LeaseService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Property\BailleurDuBien;
use App\Support\VersionLue;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * TCK-596 §4B (ADR-0042) — la signature d'un bail.
 *
 *  · {@see Request()}   fige le contrat (PDF rendu une fois, privé, haché) et passe le bail
 *                       `pending_signature` ;
 *  · {@see sendCode()}  envoie à un signataire le code qui vaut signature de CETTE empreinte ;
 *  · {@see sign()}      vérifie le code, enregistre la preuve, et active le bail à la seconde
 *                       signature, dans la même transaction, une seule fois ;
 *  · {@see signOnPaper()} la voie hors plateforme : contrat numérisé, preuve `paper` par partie.
 *
 * ⚠ La policy ne suffit pas : `Gate::before` accorde tout au super-admin. Le signataire est donc
 * revérifié ici ({@see assertSigner()}), sans voie propre au super-admin.
 */
class LeaseSignatureService
{
    /** La longueur de `lease_signatures.otp_destination` (migration `2026_10_08_020100`). */
    public const DESTINATION_MAX_LENGTH = 120;

    public function __construct(
        private readonly DocumentPdfService $pdf,
        private readonly LeaseSignatureOtpService $otp,
        private readonly NotificationService $notifications,
        private readonly LeaseService $leases,
        private readonly AvisAuxPartiesDuBail $avis,
    ) {}

    /** @param  array<string, mixed>  $reprise  ce qu'un bail déjà commencé déclare réglé ({@see RepriseDuBail::poser()}) */
    public function request(Lease $lease, User $by, array $reprise = []): Lease
    {
        // VERIF-596 passe 4 (M-R) — le rendu part d'une lecture de la base, pas du modèle de
        // l'appelant : c'est elle que la ligne verrouillée doit encore valoir au moment de figer.
        $lease = Lease::query()->findOrFail($lease->getKey());
        abort_code_unless(GestesDuBail::signatureDemandable($lease), 422, 'lease_signature.not_requestable');
        // TCK-3255 — avant le rendu, qui imprime le bien ; rejugé sous le verrou du bien plus bas.
        abort_code_unless(GestesDuBail::bienEnPlace($lease), 422, 'lease_signature.property_deleted');
        self::refuserUnBienFerme($lease);
        abort_code_if(GestesDuBail::termePasse($lease), 422, 'lease_signature.term_over');

        $lease->loadMissing(['property.address', 'tenant.user', 'landlord', 'agency', 'guarantors']);
        // ADR-0042 §5 — la v1 exige un compte au locataire ; sinon, la voie papier.
        abort_code_if($lease->tenant?->user_id === null, 422, 'lease_signature.tenant_without_account');
        // TCK-2719 (décision du porteur du 2026-11-11) — un contrat signé ne se régénère jamais : il ne
        // se fige pas tant que la fiche du locataire n'a ni prénom ni nom (un compte ouvert par e-mail
        // ou par téléphone naît sans, TCK-2605). L'agent complète la fiche, puis relance.
        abort_code_if(
            // `Str::trim`, pas `trim` : une espace insécable n'est pas un nom non plus.
            Str::trim(($lease->tenant?->first_name ?? '').' '.($lease->tenant?->last_name ?? '')) === '',
            422,
            'lease_signature.tenant_without_name'
        );

        CoherenceDuContrat::exiger($lease);

        // VERIF-596 passe 2 (N1) — les termes exécutés hors colonne sont figés AVANT le rendu : le
        // PDF imprime exactement ce que le bail enregistre, et exécutera.
        // Sur une copie : le modèle de l'appelant ne garde pas d'attributs sales.
        $terms = $this->executionTerms($lease);
        $printed = (clone $lease)->forceFill($terms);

        $bytes = $this->renderContract($lease, $printed);
        $sha = hash('sha256', $bytes);

        $fresh = DB::transaction(function () use ($lease, $bytes, $sha, $terms, $by, $reprise): Lease {
            // TCK-2734 (décision 7) — le bien avant le bail : l'envoi écrit aussi les candidatures du bien.
            $locked = LeaseService::verrouillerLeBienPuisLeBail($lease);
            abort_code_unless(GestesDuBail::signatureDemandable($locked), 422, 'lease_signature.not_requestable');
            abort_code_unless(GestesDuBail::bienEnPlace($locked), 422, 'lease_signature.property_deleted');
            self::refuserUnBienFerme($locked);
            // VERIF-596 passe 4 (M-R, ADR-0042 §1) — le PDF est rendu HORS verrou (en production, un
            // aller-retour réseau) : une écriture validée pendant le rendu (`PATCH` d'un terme, garant)
            // ferait figer un contrat qui n'imprime plus ce que le bail exécute. Sous le verrou, la
            // ligne doit encore être celle qui a été rendue ; sinon rien n'est figé, le client relance.
            abort_code_unless($this->rendersAs($lease, $locked), 409, 'lease_signature.terms_changed');

            RepriseDuBail::poser($locked, $reprise, $by);
            $locked->forceFill($terms + [
                'status' => LeaseStatus::PendingSignature,
                'contract_sha256' => $sha,
                'signature_requested_at' => now(),
                // P351.07 (ADR-0049) — l'envoi ferme la saisie de la commission : qui l'a faite le dit.
                'activated_by_landlord' => BailleurDuBien::faceALAgence($by, $locked),
            ])->save();

            // TCK-2734 (décision 7 du porteur, 2026-11-12) — l'envoi en signature clôt les candidatures
            // du bien ; le brouillon n'en fermait aucune. Après les refus (422, 409 `terms_changed`).
            $this->leases->cloreLesCandidaturesDuBien($locked, $by);

            // TCK-3268 (P272.06) — le fichier en dernier (M-F), comme la voie papier : l'ajout efface du
            // disque le contrat d'un envoi précédent, et une erreur ensuite ne le rendait pas.
            $locked->addMediaFromString($bytes)
                ->usingFileName(sprintf('bail-%s.pdf', $locked->reference_number ?? $locked->id))
                ->toMediaCollection('signed_contract');

            return $locked->refresh();
        });

        // P355.06 — qui avait signé de sa main une version précédente l'apprend : le contrat a changé, sa signature ne
        // compte plus. Le bailleur pour qui le personnel avait signé garde l'avis ordinaire.
        $avaientSigne = LeaseSignature::query()->where('lease_id', $fresh->id)->where('method', LeaseSignature::METHOD_OTP)
            ->where('document_sha256', '!=', $sha)->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
        foreach ($this->parties($fresh) as $user) {
            $this->notify($user, in_array((int) $user->id, $avaientSigne, true)
                ? NotificationCode::LeaseSignatureRequestedAgain
                : NotificationCode::LeaseSignatureRequested, $fresh);
        }

        return $fresh;
    }

    /**
     * @return array{channel: string, destination: string}
     */
    public function sendCode(Lease $lease, User $user, string $role, ?string $versionLue = null): array
    {
        $this->assertSigner($lease, $user, $role);
        $this->assertAwaiting($lease, $role);
        // P367.04 — le code atteste le contrat figé : il ne part pas pour un contrat refait depuis la lecture.
        VersionLue::exiger($versionLue, $lease->contract_sha256);

        abort_code_if($this->otp->isLocked($lease, $user, $role), 423, 'lease_signature.code_locked');

        $sms = is_string($user->phone) && $user->phone !== '' && $user->phone_verified_at !== null;
        // P193.06 (TCK-2055) — ni numéro vérifié ni e-mail : aucun canal n'a de destination. Refusé
        // avant d'émettre le code et de consommer la fenêtre de renvoi ; la réponse annonçait sinon
        // un envoi par e-mail (`•••@`) qui n'avait pas lieu.
        abort_code_if(! $sms && (! is_string($user->email) || $user->email === ''), 422, 'lease_signature.no_destination');
        abort_code_unless($this->otp->canResend($lease, $user, $role), 429, 'lease_signature.resend_too_soon');
        // TCK-3636 (P308.02) — la dernière signature active : ce qui l'empêcherait se dit avant l'envoi, sans SMS ni délai posé.
        if ($this->autrePartieASigne($lease, $role)) {
            $this->leases->jugerLActivation($lease);
        }
        if ($sms) {
            self::refuserAuDelaDeLaBorneSms($user, 'lease_signature.sms_limit_reached');
        }

        $channel = $sms ? LeaseSignatureCodeNotification::CHANNEL_SMS : LeaseSignatureCodeNotification::CHANNEL_MAIL;
        $destination = $sms ? self::maskPhone((string) $user->phone) : self::maskEmail((string) $user->email);

        $code = $this->otp->issue($lease, $user, $role, $channel, $destination);
        if ($sms) {
            // TCK-620 (ADR-0060) — hors production et drapeau allumé, le code SMS revient aussi
            // dans la réponse. Celui d'un e-mail, jamais.
            app(OtpPreview::class)->record($code);
        }
        $notification = new LeaseSignatureCodeNotification(
            $code,
            (string) ($lease->reference_number ?? $lease->id),
            (int) (LeaseSignatureOtpService::CODE_TTL_SECONDS / 60),
            $channel,
            $this->otp->resendKey($lease, $user, $role),
        );
        // TCK-1337 (P123.06) — la fenêtre de renvoi ne compte qu'après un envoi réussi.
        try {
            $user->notify($notification);
        } catch (Throwable $e) {
            $this->otp->releaseResend($lease, $user, $role);

            throw $e;
        }
        // TCK-799 (P11.05) — un code qui n'est pas parti ne se dit pas envoyé.
        if ($notification->smsLeft() === false) {
            $this->otp->releaseResend($lease, $user, $role);
            self::refuserAuDelaDeLaBorneSms($user, 'lease_signature.sms_limit_reached');
            abort_code(503, 'lease_signature.sms_not_sent');
        }

        return ['channel' => $channel, 'destination' => $destination];
    }

    public function sign(Lease $lease, User $user, string $role, string $code, Request $request, ?string $versionLue = null): Lease
    {
        $this->assertSigner($lease, $user, $role);

        [$fresh, $activated] = DB::transaction(function () use ($lease, $user, $role, $code, $request, $versionLue): array {
            // ADR-0148 (TCK-3479) — le bien avant le bail : la seconde signature active, et l'activation se juge sous son verrou.
            $locked = LeaseService::verrouillerLeBienPuisLeBail($lease);
            $this->assertAwaiting($locked, $role);
            VersionLue::exiger($versionLue, $locked->contract_sha256);
            abort_code_if($this->otp->isLocked($locked, $user, $role), 423, 'lease_signature.code_locked');

            // TCK-3636 (P308.02, ADR-0042) — jugé avant d'essayer le code, que le ROLLBACK ne rendrait pas ; rejugé à l'activation.
            $complete = $this->autrePartieASigne($locked, $role);
            if ($complete) {
                $this->leases->jugerLActivation($locked);
            }

            $proof = $this->otp->attempt($locked, $user, $role, $code);
            // Le faux qui pose le verrou le dit tout de suite.
            abort_code_if($proof === null && $this->otp->isLocked($locked, $user, $role), 423, 'lease_signature.code_locked');
            abort_code_if($proof === null, 422, 'lease_signature.invalid_code');

            LeaseSignature::query()->create([
                'lease_id' => $locked->id,
                'role' => $role,
                'method' => LeaseSignature::METHOD_OTP,
                'user_id' => $user->id,
                'on_behalf_of_user_id' => $role === LeaseSignature::ROLE_LANDLORD ? LandlordSignatory::onBehalfOf($user, $locked) : null,
                'document_sha256' => $locked->contract_sha256,
                'signed_at' => now(),
                'ip_address' => $request->ip(),
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 512),
                'otp_channel' => $proof['channel'],
                'otp_destination' => $proof['destination'],
            ]);

            // ADR-0042 §8 — sous le verrou de la ligne, le statut vient d'être relu : une seule
            // activation, quel que soit l'ordre ou la concurrence des deux signatures.
            return [$complete ? $this->leases->completeActivation($locked) : $locked->refresh(), $complete];
        });

        if ($activated) {
            foreach ($this->parties($fresh) as $party) {
                $this->notify($party, NotificationCode::LeaseSignatureCompleted, $fresh);
            }
        } else {
            // Toute partie sauf le signataire — le bailleur compris quand le personnel a signé pour
            // son compte : il apprend qu'on l'a engagé.
            foreach ($this->parties($fresh) as $party) {
                if ($party->id !== $user->id) {
                    $this->notify($party, NotificationCode::LeaseSignedByParty, $fresh, ['signer' => $user->getFullNameAttribute()]);
                }
            }
        }

        return $fresh;
    }

    /**
     * ADR-0042 §6 — la voie hors plateforme : le contrat signé sur papier, numérisé, fait foi. Une
     * preuve `paper` par partie, avec l'auteur de l'enregistrement. Accepte `draft` et
     * `pending_signature` (fin de l'impasse du renouvellement).
     *
     * @param  array<string, mixed>  $reprise  ce qu'un bail déjà commencé déclare réglé ({@see RepriseDuBail::poser()})
     */
    public function signOnPaper(Lease $lease, UploadedFile $contract, User $by, array $reprise = []): Lease
    {
        // VERIF-596 M1 — revérifié ici comme pour la voie par code : la preuve `paper` du bailleur
        // n'est enregistrée que par qui peut signer pour lui (super-admin exclu, `Gate::before`).
        abort_unless(LandlordSignatory::allows($by, $lease), 403);

        $sha = hash_file('sha256', $contract->getRealPath());

        $actif = DB::transaction(function () use ($lease, $contract, $sha, $by, $reprise): Lease {
            // TCK-2734 (décision 7) — le bien avant le bail, comme l'envoi en signature.
            $locked = LeaseService::verrouillerLeBienPuisLeBail($lease);
            abort_code_unless(
                in_array($locked->status, [LeaseStatus::Draft, LeaseStatus::PendingSignature], true),
                422,
                'lease.not_activatable'
            );
            abort_code_unless(GestesDuBail::signableSurPapier($locked), 422, 'lease_signature.property_deleted');
            CoherenceDuContrat::exiger($locked);

            // TCK-2734 (décision 7 du porteur, 2026-11-12) — la voie papier accepte un brouillon, qui
            // n'est jamais passé par l'envoi en signature : elle clôt les candidatures au même moment
            // logique (le bail part). Un bail déjà envoyé n'a plus rien d'ouvert d'avant l'envoi.
            $this->leases->cloreLesCandidaturesDuBien($locked, $by);

            RepriseDuBail::poser($locked, $reprise, $by);
            $locked->forceFill($this->executionTerms($locked) + ['contract_sha256' => $sha, 'activated_by_landlord' => BailleurDuBien::faceALAgence($by, $locked)])->save();

            foreach (LeaseSignature::ROLES as $role) {
                LeaseSignature::query()->firstOrCreate(
                    ['lease_id' => $locked->id, 'role' => $role, 'document_sha256' => $sha],
                    ['method' => LeaseSignature::METHOD_PAPER, 'recorded_by_id' => $by->id, 'signed_at' => now()],
                );
            }

            $activated = $this->leases->completeActivation($locked);

            // VERIF-596 passe 6 (M-F) — le fichier s'écrit APRÈS l'activation, dernière étape qui
            // peut refuser (409 d'un renouvellement) : la transaction annule la ligne `media`, jamais
            // le fichier déjà copié sur le disque.
            $activated->addMedia($contract)->toMediaCollection('signed_contract');

            return $activated;
        });
        DB::afterCommit(fn () => rescue(fn () => $this->annoncerLActivation($actif, $by)));

        return $actif;
    }

    /** P355.05 — le bailleur apprend l'activation par le contrat papier ; la signature en ligne a son propre avis. */
    private function annoncerLActivation(Lease $lease, User $par): void
    {
        $this->avis->auBailleur($lease, NotificationCode::LeaseActivatedLandlord, [
            'start_date' => $lease->start_date?->toDateString(),
            'end_date' => $lease->type === LeaseType::Sale ? null : $lease->end_date?->toDateString(),
            'rent' => $lease->type === LeaseType::Sale ? null : NotificationRenderer::money($lease->monthly_rent, $lease->currency),
        ], $par);
    }

    /**
     * P140.01 (TCK-1788, ADR-0042 §1) — un renouvellement qui naît `active` sans signature fige son
     * contrat comme la voie papier ({@see signOnPaper()}) : empreinte, et le PDF rendu rangé dans
     * `signed_contract`. Sans cela, son contrat était rendu à la volée à chaque téléchargement : une
     * révision de loyer réimprimait le loyer révisé. L'appelant ne fige qu'un enfant dont les termes
     * d'exécution sont déjà posés ; ceux d'un enfant de parent antérieur restent nuls (ADR-0042 §1).
     *
     * L'appelant tient la transaction du renouvellement ; le fichier s'écrit en dernier (M-F).
     */
    public function freezeRenewal(Lease $child): void
    {
        $child->loadMissing(['property.address', 'tenant.user', 'landlord', 'agency', 'guarantors']);
        $terms = $this->executionTerms($child);
        $bytes = $this->renderContract($child, (clone $child)->forceFill($terms));

        $child->forceFill($terms + ['contract_sha256' => hash('sha256', $bytes)])->save();
        $child->addMediaFromString($bytes)
            ->usingFileName(sprintf('bail-%s.pdf', $child->reference_number ?? $child->id))
            ->toMediaCollection('signed_contract');
    }

    /** Le contrat de `$lease`, imprimant les termes de `$printed` (une copie aux termes figés). */
    private function renderContract(Lease $lease, Lease $printed): string
    {
        return $this->pdf->render('pdf.leases.contract', [
            'title' => $printed->nomDuContrat()['titre'].' '.($lease->reference_number ?? $lease->id),
            'document_label' => $printed->nomDuContrat()['etiquette'],
            'lease' => $printed,
            'tenant' => $lease->tenant,
            'landlord' => $lease->landlord,
            // P234.06 (TCK-2315) — la raison sociale du jour du gel, figée avec les octets.
            'landlord_company' => OwnerProfile::companyNameOf($lease->landlord_id, $lease->agency_id),
            'property' => $lease->property,
            'agency' => $lease->agency,
            'guarantors' => $lease->guarantors,
        ]);
    }

    /** Le signataire, revérifié ici — super-admin compris (`Gate::before`). */
    public function assertSigner(Lease $lease, User $user, string $role): void
    {
        $allowed = match ($role) {
            LeaseSignature::ROLE_TENANT => ($tenantUserId = $lease->tenant()->value('user_id')) !== null && (int) $tenantUserId === (int) $user->id,
            LeaseSignature::ROLE_LANDLORD => LandlordSignatory::allows($user, $lease),
            default => false,
        };

        abort_unless($allowed, 403);
    }

    /** Les rôles pour lesquels `$user` peut signer ce bail, pour l'écran. @return list<string> */
    public static function rolesFor(User $user, Lease $lease): array
    {
        if (! GestesDuBail::bienEnPlace($lease)) {
            return [];
        }
        $roles = [];
        if ($lease->tenant?->user_id !== null && (int) $lease->tenant->user_id === (int) $user->id) {
            $roles[] = LeaseSignature::ROLE_TENANT;
        }
        if (LandlordSignatory::allows($user, $lease)) {
            $roles[] = LeaseSignature::ROLE_LANDLORD;
        }

        return $roles;
    }

    /**
     * VERIF-596 passe 2 (N1, ADR-0042 §1) — l'indemnité de départ anticipé et le plafond de révision
     * que le contrat imprime, figés sur le bail : la valeur négociée sur le bail si elle existe,
     * sinon le réglage de l'agence du bail, à défaut le global (TCK-600, verif-600 H1), AU MOMENT où
     * le contrat est figé. `late_fees.cap_percent` ne l'est
     * pas : il ne peut que baisser la pénalité imprimée.
     *
     * @return array{early_termination_penalty_months: int, rent_review_max_pct: float}
     */
    private function executionTerms(Lease $lease): array
    {
        return [
            'early_termination_penalty_months' => app(EarlyTerminationService::class)->penaltyMonthsFor($lease),
            'rent_review_max_pct' => app(RentReviewService::class)->maxPctFor($lease),
        ];
    }

    /**
     * VERIF-596 passe 4 (M-R) — la ligne verrouillée imprime-t-elle encore le contrat rendu ? Les
     * termes imprimés (dont les deux termes d'exécution : `$terms` en dérive, une valeur changée
     * pendant le rendu n'est donc jamais écrasée en silence), les parties et les garants. Valeurs
     * BRUTES lues en base des deux côtés : l'égalité ne dépend d'aucun cast.
     */
    private function rendersAs(Lease $rendered, Lease $locked): bool
    {
        $columns = [...Lease::CONTRACT_PRINTED_TERMS, 'property_id', 'landlord_id', 'tenant_id', 'agency_id'];
        foreach ($columns as $column) {
            if ($rendered->getRawOriginal($column) !== $locked->getRawOriginal($column)) {
                return false;
            }
        }

        return $rendered->guarantors->pluck('id')->sort()->values()->all()
            === $locked->guarantors()->pluck('guarantors.id')->sort()->values()->all();
    }

    /** TCK-3783 (P327.09) — un brouillon sur un bien archivé, ou une location sur un bien vendu ({@see GestesDuBail::refusDeConclure()}). */
    private static function refuserUnBienFerme(Lease $lease): void
    {
        abort_code_if(GestesDuBail::refusDeConclure($lease) !== null, 422, GestesDuBail::BIEN_FERME);
    }

    private function assertAwaiting(Lease $lease, string $role): void
    {
        // TCK-3011 (D4) — les règles d'`abilities.sign` (`GestesDuBail`), relues ici (sous verrou pour `sign`).
        abort_code_unless(GestesDuBail::signatureAttendue($lease), 409, 'lease_signature.not_requested');
        abort_code_unless(GestesDuBail::bienEnPlace($lease), 422, 'lease_signature.property_deleted');
        abort_code_if(GestesDuBail::termePasse($lease), 422, 'lease_signature.term_over');
        // ADR-0042 §1 — on ne signe pas une empreinte sans document : le contrat figé doit exister et
        // avoir encore cette empreinte (fermé à l'échec, comme le téléchargement).
        abort_code_if($lease->frozenContractBytes() === null, 409, 'lease_signature.contract_missing');
        abort_code_if(in_array($role, GestesDuBail::rolesSignes($lease), true), 409, 'lease_signature.already_signed');
    }

    /** L'autre rôle a signé l'empreinte courante : la signature de `$role` activera le bail. */
    private function autrePartieASigne(Lease $lease, string $role): bool
    {
        return array_diff(GestesDuBail::rolesSignes($lease), [$role]) !== [];
    }

    /** Les parties qui ont un compte : l'utilisateur du locataire, et le bailleur. @return list<User> */
    private function parties(Lease $lease): array
    {
        $lease->loadMissing(['tenant.user', 'landlord']);

        return collect([$lease->tenant?->user, $lease->landlord])
            ->filter()
            ->unique('id')
            ->values()
            ->all();
    }

    /** @param  array<string, string>  $extra */
    private function notify(User $user, NotificationCode $code, Lease $lease, array $extra = []): void
    {
        $lease->loadMissing('property');
        $this->notifications->send($user, $code, [
            'reference' => (string) ($lease->reference_number ?? $lease->id),
            'property' => (string) ($lease->property?->title ?? ''),
        ] + $extra, NotificationTarget::of('lease', $lease->id));
    }

    /**
     * TCK-3638 (P308.05, ADR-0042, amendement du 2026-12-25) — la borne horaire des SMS critiques du compte, dite avec son
     * délai réel : avant d'émettre un code, et après un envoi que la borne a arrêté entre-temps. Lu aussi par l'état des
     * lieux signé sur place, et par lien d'action, où `$destinataire` est le numéro du lien (P339.07, TCK-4013).
     */
    public static function refuserAuDelaDeLaBorneSms(User|string $destinataire, string $refus): void
    {
        $seconds = app(SmsChannel::class)->secondsBeforeCriticalSms($destinataire);
        if ($seconds > 0) {
            throw (new ApiError(429, $refus, ['minutes' => (int) ceil($seconds / 60)], ['Retry-After' => (string) $seconds]))
                ->with(['retry_after' => $seconds]);
        }
    }

    public static function maskPhone(string $phone): string
    {
        $digits = preg_replace('/\D/', '', $phone) ?? '';

        return strlen($digits) <= 2 ? '••' : str_repeat('•', max(strlen($digits) - 2, 0)).substr($digits, -2);
    }

    /**
     * TCK-1263 (P91.06) — bornée à `lease_signatures.otp_destination` (`varchar(120)`) dès
     * l'envoi : la preuve enregistre la destination que le signataire a lue, et un domaine de plus
     * de 115 caractères ne fait plus échouer la signature en 22001.
     */
    public static function maskEmail(string $email): string
    {
        [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');

        return mb_substr(mb_substr($local, 0, 1).'•••@'.$domain, 0, self::DESTINATION_MAX_LENGTH);
    }
}
