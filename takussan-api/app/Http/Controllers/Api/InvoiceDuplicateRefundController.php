<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MarkInvoiceDuplicateRefundedRequest;
use App\Http\Resources\InvoiceResource;
use App\Models\Invoice;
use App\Services\Invoice\InvoiceRefundTaskService;
use App\Services\Payments\ConstatDuDoublonRembourse;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3742 (P320.02) — `POST /api/invoices/{invoice}/duplicate-refunded` : « Doublon remboursé », comme
 * {@see LeasePaymentDuplicateRefundController} pour un loyer. Second facteur exigé (`ProtectedActions`) ;
 * 409 `invoice.no_duplicate_to_refund` s'il n'y a rien à constater.
 */
class InvoiceDuplicateRefundController extends Controller
{
    public function store(MarkInvoiceDuplicateRefundedRequest $request, Invoice $invoice, InvoiceRefundTaskService $tasks): JsonResponse
    {
        $invoice = ConstatDuDoublonRembourse::inscrire($invoice, $request->user(), $request->validated()['note'] ?? null, 'invoice.no_duplicate_to_refund');
        $tasks->closeIfSettled($invoice);

        return $this->json([
            'data' => InvoiceResource::make($invoice->load(['creditNotes']))->forViewer($request->user())->resolve($request),
        ]);
    }
}
