<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Services\Admin\ScheduledTaskInspector;
use Illuminate\Http\JsonResponse;

class SchedulerController extends Controller
{
    public function __construct(private readonly ScheduledTaskInspector $inspector) {}

    public function __invoke(): JsonResponse
    {
        // TCK-3071 — `data` (événements planifiés joints aux passages) et `meta` (comptes par état, âge de l'instantané).
        return $this->json($this->inspector->all());
    }
}
