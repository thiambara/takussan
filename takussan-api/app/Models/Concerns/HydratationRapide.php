<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Model;

/**
 * TCK-4104 — la même construction qu'Eloquent, faite une fois par CLASSE au lieu d'une fois par LIGNE.
 *
 * `Model::newFromBuilder()` appelle `new static` pour chaque ligne lue : initialiseurs de traits, réflexion sur les
 * attributs PHP de la classe, fusion des casts. Rien de cela ne dépend de la ligne. Et `getCasts()` refusionne les casts à
 * chaque lecture d'un attribut. Sur une liste de quelques centaines de lignes, c'était le premier poste de temps PHP.
 *
 *  - {@see self::newInstance()} clone un prototype vierge de la classe, jamais rendu à l'appelant. Il est jeté dès que les
 *    modèles sont redémarrés (`Model::clearBootedModels()`), donc entre deux applications d'une suite de tests ;
 *  - {@see self::getCasts()} garde la fusion tant que les casts de l'instance n'ont pas changé.
 *
 * ⚠ Un trait dont l'initialiseur poserait un OBJET dans une propriété le partagerait entre les lignes (le clone est
 * superficiel). `HydratationRapideTest` compare chaque modèle du dépôt à ce que `new static` rend.
 *
 * @mixin Model
 */
trait HydratationRapide
{
    /** @var array<class-string, static> */
    private static array $prototypes = [];

    /** @var array<class-string, array{0: array<string, mixed>, 1: string, 2: string, 3: array<string, mixed>}> */
    private static array $castsFusionnes = [];

    public function newInstance($attributes = [], $exists = false)
    {
        $class = static::class;
        if (! isset(static::$booted[$class], self::$prototypes[$class])) {
            $prototype = new static;
            $prototype->setTable($prototype->getTable());
            self::$prototypes[$class] = $prototype;
        }

        $model = clone self::$prototypes[$class];
        $model->exists = $exists;
        $model->setConnection($this->getConnectionName());
        if ($this->table !== null && $this->table !== $model->table) {
            $model->setTable($this->table);
        }
        if ($this->casts === $model->casts) {
            // Le même tableau en mémoire : la comparaison de la ligne suivante est immédiate.
            $this->casts = $model->casts;
        } else {
            $model->mergeCasts($this->casts);
        }
        if ($attributes !== []) {
            $model->fill((array) $attributes);
        }

        return $model;
    }

    /** @return array<string, mixed> */
    public function getCasts()
    {
        if (! $this->getIncrementing()) {
            return $this->casts;
        }

        $connus = self::$castsFusionnes[static::class] ?? null;
        if ($connus !== null && $connus[0] === $this->casts && $connus[1] === $this->primaryKey && $connus[2] === $this->keyType) {
            $this->casts = $connus[0];

            return $connus[3];
        }

        $casts = parent::getCasts();
        self::$castsFusionnes[static::class] = [$this->casts, $this->primaryKey, $this->keyType, $casts];

        return $casts;
    }
}
