@extends('pdf.layouts.base')

@php
    // TCK-594 (ADR-0039 §3) — le relevé de gérance d'un bailleur. Les libellés viennent de
    // `money_out.statement.*` ; les mentions légales de l'agence s'impriment quand elles existent.
    $currency = $statement['currency'] ?? 'XOF';
    // P268.01 — la devise de l'agence, puis les autres : « 200 000 F CFA + 1 000,00 € » ; un montant nul se
    // tait, sauf à n'avoir que lui (`CurrencyDirective::renderAll`, la règle de l'écran).
    $money = fn (array $cell, string $key): string => \App\Support\Blade\CurrencyDirective::renderAll($cell, $key, $currency);
    $totals = $statement['totals'] + array_intersect_key($statement, ['other_currencies' => true]);
    $legal = array_filter([
        __('money_out.legal.ninea') => $agency?->ninea,
        __('money_out.legal.rccm') => $agency?->rccm,
    ], static fn ($value): bool => is_string($value) && trim($value) !== '');
@endphp

@php
    // TCK-836 (P26.06) — les dates du relevé en jour/mois/année, plus en ISO brut. Le reversement
    // est daté en UTC, comme l'était sa sous-chaîne ISO.
    $frDate = static fn (string $value): string => \Illuminate\Support\Carbon::parse($value)->utc()->format('d/m/Y');
@endphp

@section('content')
    <h1>{{ __($statement['annual'] ? 'money_out.statement.annual_title' : 'money_out.statement.title') }}</h1>

    <table class="kv">
        <tr><th>{{ __('money_out.statement.agency') }}</th><td>{{ $agency?->legal_name ?: $statement['agency']['name'] }}</td></tr>
        {{-- P234.06 (TCK-2315) — une société en tête, la personne en dessous (TCK-1323). --}}
        <tr><th>{{ __('money_out.statement.landlord') }}</th><td>
            @if ($statement['landlord']['company_name'] ?? null)
                {{ $statement['landlord']['company_name'] }}
                <div class="muted">{{ $statement['landlord']['name'] }}</div>
            @else
                {{ $statement['landlord']['name'] }}
            @endif
        </td></tr>
        <tr><th>{{ __('money_out.statement.period') }}</th><td>{{ $frDate($statement['period_start']) }} — {{ $frDate($statement['period_end']) }}</td></tr>
    </table>

    @if (! empty($statement['snapshot']))
        {{-- TCK-2321 (P177.05) — un mois envoyé est imprimé tel qu'il a été envoyé. --}}
        <p class="muted">{{ __('money_out.statement.sent_on', ['date' => $frDate($statement['snapshot']['sent_at'])]) }}</p>
    @endif

    <table class="data">
        <thead>
            <tr>
                <th>{{ __('money_out.statement.property') }}</th>
                <th class="right">{{ __('money_out.statement.collected') }}</th>
                <th class="right">{{ __('money_out.statement.commission') }}</th>
                <th class="right">{{ __('money_out.statement.fees') }}</th>
                <th class="right">{{ __('money_out.statement.net') }}</th>
            </tr>
        </thead>
        <tbody>
            @foreach (array_filter($statement['properties'], fn ($row) => $row['has_movements'] ?? true) as $row)
                <tr>
                    <td>#{{ $row['property_id'] }}</td>
                    <td class="right amount">{{ $money($row, 'collected') }}</td>
                    <td class="right amount">{{ $money($row, 'commission') }}</td>
                    <td class="right amount">{{ $money($row, 'fees') }}</td>
                    <td class="right amount">{{ $money($row, 'net') }}</td>
                </tr>
            @endforeach
        </tbody>
        @if (($statement['lines']['clawbacks'] ?? []) !== [])
            {{-- TCK-4010 (P346.03) — les reprises de la période, dans les colonnes du tableau : sans elles, le total ne suit pas des biens. --}}
            <tbody>
                <tr>
                    <th>{{ __('money_out.statement.clawback') }}</th>
                    <th class="right">{{ __('money_out.statement.clawback_refund') }}</th>
                    <th class="right">{{ __('money_out.statement.clawback_commission') }}</th>
                    <th></th>
                    <th class="right">{{ __('money_out.statement.clawback_net') }}</th>
                </tr>
                @foreach ($statement['lines']['clawbacks'] as $line)
                    <tr>
                        @if (isset($line['part']))
                            {{-- P351.01 (ADR-0159) — la commission d'une somme reçue par le bailleur : rien n'a été remboursé. --}}
                            <td>{{ $frDate($line['refunded_at']) }} — {{ __('money_out.statement.landlord_commission') }}</td>
                            <td></td>
                            <td class="right amount">@currency(-$line['amount'], $line['currency'] ?? $currency)</td>
                        @else
                            <td>{{ $frDate($line['refunded_at']) }}</td>
                            <td class="right amount">@currency(-$line['refund_amount'], $line['currency'] ?? $currency)</td>
                            <td class="right amount">@currency(-$line['commission'], $line['currency'] ?? $currency)</td>
                        @endif
                        <td></td>
                        <td class="right amount">@currency($line['amount'], $line['currency'] ?? $currency)</td>
                    </tr>
                @endforeach
            </tbody>
        @endif
        @if (($statement['lines']['credits'] ?? []) !== [])
            <tbody>
                @foreach ($statement['lines']['credits'] as $line)
                    <tr>
                        <td>{{ __('money_out.statement.credit') }} — {{ $line['reference_number'] ?? $frDate($line['credited_at']) }}</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td class="right amount">@currency($line['amount'], $line['currency'] ?? $currency)</td>
                    </tr>
                @endforeach
            </tbody>
        @endif
        <tfoot>
            <tr>
                <td>{{ __('money_out.statement.total') }}</td>
                <td class="right amount">{{ $money($totals, 'gross') }}</td>
                <td class="right amount">{{ $money($totals, 'commission') }}</td>
                <td class="right amount">{{ $money($totals, 'fees') }}</td>
                <td class="right amount"><strong>{{ $money($totals, 'net') }}</strong></td>
            </tr>
        </tfoot>
    </table>

    @if (($statement['lines']['received_by_landlord'] ?? []) !== [])
        {{-- P351.01 (ADR-0159, point 2) — hors du tableau et du total : l'agence ne détient pas cet argent. --}}
        <h2>{{ __('money_out.statement.received_by_landlord') }}</h2>
        <table class="data">
            <tbody>
                @foreach ($statement['lines']['received_by_landlord'] as $line)
                    <tr>
                        <td>{{ $line['reference_number'] }}</td>
                        <td>{{ $line['paid_at'] ? $frDate($line['paid_at']) : '—' }}</td>
                        <td class="right amount">@currency($line['amount'], $line['currency'] ?? $currency)</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @foreach ($statement['lines']['lease_invoices'] ?? [] as $line)
        {{-- P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution, déjà comptées dans leur bien. --}}
        <p>{{ __('money_out.statement.'.$line['payment_type'], ['reference' => $line['lease_reference'] ?? '#'.$line['lease_id']]) }} : @currency($line['amount'], $line['currency'] ?? $currency)</p>
    @endforeach

    @if ($statement['payouts'] !== [])
        <h2>{{ __('money_out.statement.payouts') }}</h2>
        <table class="data">
            <thead>
                <tr>
                    <th>{{ __('money_out.statement.reference') }}</th>
                    <th>{{ __('money_out.statement.date') }}</th>
                    <th class="right">{{ __('money_out.statement.paid_out') }}</th>
                </tr>
            </thead>
            <tbody>
                @foreach ($statement['payouts'] as $payout)
                    <tr>
                        <td>{{ $payout['reference_number'] }}@if ($payout['transaction_id']) ({{ $payout['transaction_id'] }})@endif</td>
                        <td>{{ $payout['processed_at'] ? $frDate($payout['processed_at']) : '—' }}</td>
                        <td class="right amount">@currency($payout['net_amount'], $payout['currency'] ?? $currency)</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    {{-- P177.03 (TCK-2041) — le versé est celui des reversements versés dans la période (`processed_at`). --}}
    <p><strong>{{ __($statement['annual'] ? 'money_out.statement.paid_this_year' : 'money_out.statement.paid_this_month') }}</strong> : {{ $money($totals, 'paid_out') }}</p>

    @if (($statement['unpaid']['count'] ?? 0) > 0)
        {{-- P177.06 (TCK-1785) — les impayés sont jugés au jour du rendu : le relevé le dit. --}}
        <p>{{ __('money_out.statement.unpaid') }}@if (! empty($statement['unpaid']['as_of'])) {{ __('money_out.statement.unpaid_as_of', ['date' => \Illuminate\Support\Carbon::parse($statement['unpaid']['as_of'])->format('d/m/Y')]) }}@endif : {{ $statement['unpaid']['count'] }} — {{ $money($statement['unpaid'], 'amount') }}</p>
    @endif

    @if (($statement['late_fees_outstanding']['count'] ?? 0) > 0)
        {{-- P206.03 (ADR-0057, amendement du 2026-10-24) — à part de l'impayé, qui ne les compte pas. --}}
        <p>{{ __('money_out.statement.late_fees_outstanding') }} : {{ $statement['late_fees_outstanding']['count'] }} — {{ $money($statement['late_fees_outstanding'], 'amount') }}</p>
    @endif

    @if (! empty($statement['rectification']))
        {{-- TCK-2321 (P177.05) — ce qui a été écrit depuis l'envoi : l'écart des totaux, puis les lignes. --}}
        <h2>{{ __('money_out.statement.rectification', ['date' => $frDate($statement['rectification']['as_of'])]) }}</h2>
        <p>{{ __('money_out.statement.rectification_intro') }}</p>
        @php($deltas = array_filter([['currency' => $currency] + $statement['rectification']['delta'], ...($statement['rectification']['delta_other_currencies'] ?? [])], fn (array $delta): bool => count($delta) > 1))
        @if ($deltas !== [])
            <table class="data">
                <tbody>
                    @foreach ($deltas as $delta)
                        @foreach (array_diff_key($delta, ['currency' => true]) as $key => $gap)
                            <tr>
                                <td>{{ \Illuminate\Support\Facades\Lang::has('money_out.statement.'.$key) ? __('money_out.statement.'.$key) : $key }}</td>
                                <td class="right amount">{{ $gap > 0 ? '+' : '' }}@currency($gap, $delta['currency'])</td>
                            </tr>
                        @endforeach
                    @endforeach
                </tbody>
            </table>
        @endif
        <table class="data">
            <thead>
                <tr>
                    <th>{{ __('money_out.statement.rectification_line') }}</th>
                    <th>{{ __('money_out.statement.date') }}</th>
                    <th></th>
                    <th class="right">{{ __('money_out.statement.rectification_delta') }}</th>
                </tr>
            </thead>
            <tbody>
                @foreach (['added', 'removed'] as $side)
                    @foreach ($statement['rectification']['lines'][$side] as $lines)
                        @foreach ($lines as $line)
                            @php($date = $line['paid_at'] ?? $line['refunded_at'] ?? $line['credited_at'] ?? null)
                            <tr>
                                <td>{{ $line['reference_number'] ?? ('#'.($line['id'] ?? '')) }}</td>
                                <td>{{ $date ? $frDate($date) : '—' }}</td>
                                <td>{{ __('money_out.statement.rectification_'.$side) }}</td>
                                <td class="right amount">@currency($line['amount'] ?? 0, $line['currency'] ?? $currency)</td>
                            </tr>
                        @endforeach
                    @endforeach
                @endforeach
            </tbody>
        </table>
    @endif

    @if ($legal !== [])
        <p class="muted legal-mentions">
            @foreach ($legal as $label => $value)
                {{ $label }} : {{ $value }}@if (! $loop->last) — @endif
            @endforeach
        </p>
    @endif
@endsection
