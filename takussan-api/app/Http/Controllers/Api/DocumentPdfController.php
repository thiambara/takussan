<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\LeaseContractPreviewRequest;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Documents\ArchiveDuCoffre;
use App\Services\Lecture\AgenceDuLecteur;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Pdf\PrintedIdentity;
use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Generates PDFs for business documents (TCK-077):
 *   - GET /api/leases/{lease}/receipts/{payment}/pdf
 *   - GET /api/invoices/{invoice}/pdf
 *   - GET /api/leases/{lease}/contract/pdf
 *   - POST /api/leases/contract-preview (TCK-2906 — l'aperçu, avant création)
 *
 * Each endpoint authorises the caller against a distinct policy (receipt:
 * tenant + landlord + agency staff ; invoice: destinataire + issuer + admin ;
 * lease: parties), renders the matching Blade template via
 * DocumentPdfService and streams the PDF inline.
 */
class DocumentPdfController extends Controller
{
    public function __construct(private readonly DocumentPdfService $pdf) {}

    public function receipt(Request $request, Lease $lease, LeasePayment $payment): Response
    {
        abort_unless($payment->lease_id === $lease->id, 404);
        $this->authorizeReceipt($request, $lease);
        // TCK-593 — une quittance atteste un paiement : en délivrer une pour un impayé créerait une
        // preuve contre le bailleur. Même règle que le reçu de réservation.
        abort_code_unless($payment->status === PaymentStatus::Paid, 422, 'lease_payment.receipt_unpaid');
        // TCK-594 (VERIF-594 passe 5, P5-3) — une caution rendue est l'argent de l'agence vers le
        // locataire : une « Quittance de loyer » attesterait l'inverse.
        abort_code_if($payment->payment_type === LeasePaymentType::DepositRefund, 422, 'lease_payment.receipt_not_a_payment');

        return self::streamRentReceipt($this->pdf, $lease, $payment);
    }

    /**
     * Le rendu de la quittance de TCK-593 — UN gabarit, servi aussi par le lien de paiement
     * public (TCK-602, `PublicPaymentLinkController::receipt`), qui ne crée pas le sien.
     */
    public static function streamRentReceipt(DocumentPdfService $pdf, Lease $lease, LeasePayment $payment): Response
    {
        // P130.02 (TCK-1250) — le bien supprimé (suppression douce) reste celui du bail : le gabarit
        // le lit, au lieu de rendre 500 sur `$property->id`. La policy a pu déjà charger la relation,
        // à `null` sous la portée `SoftDeletes` : `loadMissing` ne la relirait pas.
        // P130.06 (TCK-1334) — de même pour le locataire : la quittance atteste un paiement passé,
        // elle imprime la fiche qui l'a fait, même supprimée depuis.
        foreach (['property', 'tenant'] as $relation) {
            if ($lease->relationLoaded($relation) && $lease->{$relation} === null) {
                $lease->unsetRelation($relation);
            }
        }
        $lease->loadMissing([
            'property' => fn ($q) => $q->withTrashed(),
            'property.address',
            'tenant' => fn ($q) => $q->withTrashed(),
            'agency',
        ]);
        $wording = self::receiptWording($payment->payment_type, $lease->type === LeaseType::Sale);
        // P140.02 (TCK-1792) — les identités du jour du règlement, quand l'échéance les a figées.
        ['tenant' => $tenant, 'property' => $property, 'agency' => $agency] = PrintedIdentity::restore($payment->metadata, [
            'tenant' => $lease->tenant, 'property' => $lease->property, 'agency' => $lease->agency,
        ]);

        return $pdf->stream('pdf.receipts.rent', [
            'title' => $wording['title'],
            'document_label' => $wording['label'],
            'wording' => $wording,
            'lease' => $lease,
            'payment' => $payment,
            'tenant' => $tenant,
            'property' => $property,
            'agency' => $agency,
            'filename' => sprintf('quittance-%s.pdf', $payment->reference_number ?? $payment->id),
        ]);
    }

    /**
     * TCK-725 (P26.01) — un intitulé et une ligne de montant par type d'échéance : une caution, une
     * pénalité ou des charges payées sortaient en « Quittance de loyer — Loyer acquitté ». Seul le
     * loyer a une quittance ; les autres types ont un reçu qui ne dit rien du loyer.
     *
     * @return array{title: string, label: string, amount_line: string, attestation: string}
     */
    private static function receiptWording(?LeasePaymentType $type, bool $vente = false): array
    {
        $receipt = static fn (string $title, string $line, string $object): array => [
            'title' => $title,
            'label' => 'Reçu',
            'amount_line' => $line,
            'attestation' => "Ce reçu atteste du règlement {$object} au titre du bail. Il ne vaut pas quittance de loyer.",
        ];

        // TCK-4062 (ADR-0174) — l'argent d'une vente : ni caution, ni bail, ni loyer.
        if ($vente && in_array($type, [LeasePaymentType::Deposit, LeasePaymentType::SalePrice], true)) {
            $acompte = $type === LeasePaymentType::Deposit;

            return [
                'title' => $acompte ? "Reçu d'acompte" : 'Reçu de paiement du prix',
                'label' => 'Reçu',
                'amount_line' => $acompte ? 'Acompte versé' : 'Part du prix versée',
                'attestation' => 'Ce reçu atteste du versement de cette somme au titre de la vente. Il ne vaut pas acte de vente.',
            ];
        }

        return match ($type) {
            LeasePaymentType::Deposit => $receipt('Reçu de dépôt de garantie', 'Dépôt de garantie versé', 'du dépôt de garantie'),
            LeasePaymentType::Penalty => $receipt('Reçu de pénalité', 'Pénalité acquittée', 'de la pénalité'),
            LeasePaymentType::Charges => $receipt('Reçu de charges', 'Charges acquittées', 'des charges'),
            LeasePaymentType::Regularization => $receipt('Reçu de régularisation de charges', 'Régularisation acquittée', 'de la régularisation de charges'),
            default => [
                'title' => 'Quittance de loyer',
                'label' => 'Quittance',
                'amount_line' => 'Loyer acquitté',
                'attestation' => 'Cette quittance atteste du règlement du loyer pour la période indiquée.',
            ],
        };
    }

    public function invoice(Request $request, Invoice $invoice): Response
    {
        // TCK-587 — la règle de `InvoicePolicy::view`, que l'ancien helper recopiait à l'identique.
        $this->authorize('view', $invoice);

        // P130.06 (TCK-1334) — une facture atteste un fait passé : elle imprime le client qu'elle
        // désignait, même supprimé depuis (suppression douce), au lieu de « — ». La policy a pu
        // charger la relation à `null` : `loadMissing` ne la relirait pas.
        if ($invoice->relationLoaded('customer') && $invoice->customer === null) {
            $invoice->unsetRelation('customer');
        }
        $invoice->loadMissing(['customer' => fn ($q) => $q->withTrashed(), 'agency', 'creditedInvoice']);
        $label = ($invoice->kind?->value ?? 'invoice') === 'credit_note' ? 'Avoir' : 'Facture';

        return $this->pdf->stream('pdf.invoices.default', [
            'title' => $label.' '.($invoice->reference_number ?? $invoice->id),
            'document_label' => $label,
            'invoice' => $invoice,
            // P133.02 (TCK-1377) — les lignes saisies ; sans elles, le gabarit imprime la désignation.
            'lines' => $invoice->lines(),
            'customer' => $invoice->customer,
            'agency' => $invoice->agency,
            'filename' => sprintf('facture-%s.pdf', $invoice->reference_number ?? $invoice->id),
        ]);
    }

    public function leaseContract(Request $request, Lease $lease): Response
    {
        // TCK-587 — la règle de `LeasePolicy::view`, que l'ancien helper recopiait à l'identique.
        $this->authorize('view', $lease);

        return self::renderLeaseContract($this->pdf, $lease);
    }

    /**
     * TCK-2770 — le rendu du contrat, après l'autorisation : servi par {@see self::leaseContract()} et
     * repris tel quel par l'archive du coffre ({@see ArchiveDuCoffre}), qui a
     * jugé l'entrée par la même règle.
     */
    public static function renderLeaseContract(DocumentPdfService $pdf, Lease $lease): Response
    {
        // TCK-596 §4B (ADR-0042 §1) — dès qu'un contrat est figé (signature demandée, ou scan de
        // la voie papier), c'est LUI qui est servi, octet pour octet : c'est son empreinte que les
        // parties signent. Le rendu à la volée ne reste que pour un contrat NON figé (brouillon, ou
        // défigé par une modification). Et l'on FERME À L'ÉCHEC : un contrat figé introuvable, ou
        // dont les octets n'ont plus l'empreinte enregistrée, n'est jamais remplacé par un rendu.
        if ($lease->contract_sha256 !== null) {
            $bytes = $lease->frozenContractBytes();
            abort_code_if($bytes === null, 409, 'lease_signature.contract_missing');
            $frozen = $lease->getFirstMedia('signed_contract');

            return new Response($bytes, 200, [
                'Content-Type' => $frozen?->mime_type ?: 'application/pdf',
                'Content-Disposition' => sprintf('inline; filename="%s"', $frozen?->file_name ?? 'bail.pdf'),
                'Cache-Control' => 'private, max-age=0, no-cache',
            ]);
        }

        // P130.02 (TCK-1250) — le bien supprimé (suppression douce) reste celui du bail : le gabarit
        // le lit, au lieu de rendre 500 sur `$property->id`. La policy a pu déjà charger la relation,
        // à `null` sous la portée `SoftDeletes` : `loadMissing` ne la relirait pas.
        if ($lease->relationLoaded('property') && $lease->property === null) {
            $lease->unsetRelation('property');
        }
        $lease->loadMissing(['property' => fn ($q) => $q->withTrashed(), 'property.address', 'tenant', 'landlord', 'agency', 'guarantors']);

        return self::streamContract($pdf, $lease, $lease->nomDuContrat()['titre'].' '.($lease->reference_number ?? $lease->id), sprintf('bail-%s.pdf', $lease->reference_number ?? $lease->id));
    }

    /**
     * TCK-2906 — `POST /api/leases/contract-preview` : le contrat que la création écrirait, rendu depuis le
     * formulaire, sans rien écrire en base. L'autorisation (`LeasePolicy::createOn` sur le bien) précède la
     * validation, qui est celle de la création ({@see LeaseContractPreviewRequest}) ; les refus du locataire,
     * du garant et de la réservation sont ceux de {@see LeaseService::preview()}.
     */
    public function leaseContractPreview(LeaseContractPreviewRequest $request, LeaseService $leases): Response
    {
        $lease = $leases->preview($request->property(), $request->user(), $request->validated());

        return self::streamContract($this->pdf, $lease, 'Aperçu du '.lcfirst($lease->nomDuContrat()['titre']), 'apercu-du-bail.pdf');
    }

    /** Le gabarit du contrat, ses relations déjà posées (bail lu, ou bail en mémoire de l'aperçu). */
    private static function streamContract(DocumentPdfService $pdf, Lease $lease, string $title, string $filename): Response
    {
        return $pdf->stream('pdf.leases.contract', [
            'title' => $title,
            'document_label' => $lease->nomDuContrat()['etiquette'],
            'lease' => $lease,
            'tenant' => $lease->tenant,
            'landlord' => $lease->landlord,
            'landlord_company' => OwnerProfile::companyNameOf($lease->landlord_id, $lease->agency_id),
            'property' => $lease->property,
            'agency' => $lease->agency,
            'guarantors' => $lease->guarantors,
            'filename' => $filename,
        ]);
    }

    /**
     * Quittance : accessible au locataire, au bailleur au sens de `LeasePolicy::view`
     * ({@see BailleurDuBien::est()}, TCK-2809), au personnel de l'agence du bail, aux
     * collaborateurs `agent`/`manager` du bien encore personnel de l'agence.
     * La règle vit dans {@see self::mayReadReceipts()}.
     */
    protected function authorizeReceipt(Request $request, Lease $lease): void
    {
        $user = $request->user();
        abort_unless($user, 401);

        abort_unless(self::mayReadReceipts($user, $lease), 403);
    }

    /**
     * TCK-2655 (ADR-0099 §3) — LA règle de lecture des quittances d'un bail, extraite telle quelle
     * de `authorizeReceipt()` : le coffre la lit pour lister, l'endpoint pour servir.
     *
     * TCK-2809 (P1, suite de TCK-2803) — le bailleur est celui de `LeasePolicy::view` :
     * {@see BailleurDuBien::est()}, désigné par `landlord_id` ET bail sans agence ou profil
     * propriétaire (de tout statut) dans son agence. `landlord_id` recopie le créateur du bien, sur un
     * bien d'agence l'agent qui l'a saisi (TCK-1926) : lu tel quel, l'agent créateur PARTI de l'agence,
     * à qui la fiche rend 403, téléchargeait la quittance (mesuré : 200). L'agent créateur en poste la
     * lit par la branche du personnel ; le bailleur suspendu ou parti garde la sienne (ADR-0031 §2).
     */
    public static function mayReadReceipts(User $user, Lease $lease): bool
    {
        // TCK-2655 (vérification adverse) — la même disjonction, évaluée paresseusement : le coffre la
        // juge pour chaque bail du locataire, et la branche collaborateur coûte une requête.
        $isTenant = $lease->tenant && $lease->tenant->user_id === $user->id;
        if ($isTenant || BailleurDuBien::est($user, $lease->landlord_id, $lease->agency_id, $lease)) {
            return true;
        }
        // TCK-587 — le PERSONNEL de l'agence du bail (ADR-0031) : un autre bailleur de l'agence
        // téléchargeait la quittance. La branche collaborateur, propre à ce geste, reste.
        $staffAgencyId = $user->staffAgencyId();
        if ($staffAgencyId !== null && $staffAgencyId === (int) $lease->agency_id) {
            return true;
        }

        // TCK-1154 (P86.04) — le collaborateur `agent` ou `manager`, encore personnel de
        // l'agence du bail, comme `BookingStakeholders::collaborateurs`. Sans condition de rôle, un
        // `viewer` téléchargeait la quittance d'un bien que `PropertyPolicy` lui refuse.
        // TCK-3480 (P290.07) — et sous l'espace ouvert de cette agence, comme la fiche du bail.
        return AgenceDuLecteur::personnel($user, $lease->agency_id ?? $lease->property?->agency_id)
            && (bool) $lease->property?->collaborators()
                ->where('user_id', $user->id)
                ->whereIn('role', [CollaboratorRole::Agent->value, CollaboratorRole::Manager->value])
                ->exists();
    }

    /**
     * TCK-2655 — les échéances qui ont une quittance (ou un reçu) : payées, hors restitution de
     * caution. Les deux refus de {@see self::receipt()} (`receipt_unpaid`, `receipt_not_a_payment`),
     * sous forme de requête pour le coffre. Une échéance remboursée n'est plus payée (TCK-2505).
     *
     * @param  Builder<LeasePayment>  $query
     * @return Builder<LeasePayment>
     */
    public static function receiptable(Builder $query): Builder
    {
        return $query->where('status', PaymentStatus::Paid->value)
            ->where(fn (Builder $q) => $q->whereNull('payment_type')->orWhere('payment_type', '!=', LeasePaymentType::DepositRefund->value));
    }
}
