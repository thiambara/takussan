<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MarkInvoicePaidRequest;
use App\Http\Requests\Api\ReopenInvoiceRequest;
use App\Http\Requests\Api\SendInvoiceRequest;
use App\Http\Requests\Api\StoreInvoiceRequest;
use App\Http\Resources\InvoiceResource;
use App\Models\Customer;
use App\Models\Invoice;
use App\Services\Lecture\FacturesLisibles;
use App\Services\Model\InvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InvoiceController extends Controller
{
    public function __construct(protected InvoiceService $invoices) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        // TCK-3006 (ADR-0138) — la règle de lecture de la fiche, en SQL : `FacturesLisibles`.
        $base = FacturesLisibles::restreindre(Invoice::query()->with('customer'), $user);

        $paginator = Invoice::buildQuery($base, $request)
            ->defaultSort('-created_at')
            ->paginate();

        return $this->paginated($paginator, InvoiceResource::collection($paginator)->toArray($request));
    }

    public function store(StoreInvoiceRequest $request): JsonResponse
    {
        $data = $request->validated();

        // TCK-3703 (P309.06) — un client inconnu reçoit le 403 d'un client illisible (`InvoiceService::create`).
        $customer = Customer::query()->find($data['customer_id']);
        abort_if($customer === null, 403);
        $invoice = $this->invoices->create($request->user(), $customer, $data);

        return $this->json(['data' => $this->presenter($request, $invoice)], 201);
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('view', $invoice);

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    public function send(SendInvoiceRequest $request, Invoice $invoice): JsonResponse
    {
        // TCK-587 — une ability par geste, chacune adossée à sa capacité (`InvoicePolicy`).
        $this->authorize('send', $invoice);
        $invoice = $this->invoices->send($invoice, $request->validated('due_date'));

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    public function markPaid(MarkInvoicePaidRequest $request, Invoice $invoice): JsonResponse
    {
        $invoice = $this->invoices->markPaid($invoice, $request->validatedAvecInstants(), $request->user());

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    /** P349.05 (ADR-0158, point 6) — une facture notée payée par erreur redevient due, sous son numéro. */
    public function reopen(ReopenInvoiceRequest $request, Invoice $invoice): JsonResponse
    {
        $invoice = $this->invoices->reopen($invoice, $request->user(), $request->validated('reason'));

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    public function cancel(Request $request, Invoice $invoice): JsonResponse
    {
        // TCK-587 — une ability par geste, chacune adossée à sa capacité (`InvoicePolicy`).
        $this->authorize('cancel', $invoice);
        $invoice = $this->invoices->cancel($invoice, $request->user());

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    /** TCK-3748 (P320.04) — l'avoir d'une facture payée puis entièrement remboursée. */
    public function credit(Request $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('cancel', $invoice);
        $invoice = $this->invoices->credit($invoice, $request->user());

        return $this->json(['data' => $this->presenter($request, $invoice)]);
    }

    /**
     * ADR-0071 (TCK-1511, P95.03) — le seul chemin de présentation d'une facture : le `show` et
     * les écritures (`store`, `send`, `markPaid`, `cancel`) rendent la même forme. Chaque auteur
     * d'une écriture est lecteur du `show` (`InvoicePolicy` : émetteur, personnel de l'agence,
     * super-admin). Aucun montant n'est calculé ici : l'avoir est lu tel que `cancel` l'a écrit.
     *
     * @return array<string, mixed>
     */
    private function presenter(Request $request, Invoice $invoice): array
    {
        // TCK-594 (ADR-0039 §7) — l'avoir se lit sur la facture qu'il annule.
        // TCK-3011 (ADR-0139) — et ses gestes pour ce lecteur : la fiche se met à jour sans relecture.
        return InvoiceResource::make($invoice->load(['creditNotes']))->forViewer($request->user())->resolve($request);
    }
}
