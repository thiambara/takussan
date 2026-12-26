import type { QueryKey } from '@tanstack/react-query';

import { PIPELINE_QUERY_KEY } from '@/hooks/pipelineKeys';
import { AGENT_CRM_QUERY_KEY } from '@/lib/queries/agent-crm';
import { FIL_QUERY_KEY } from '@/lib/queries/customer-timeline';

/**
 * TCK-3900 (P332.09) — LA règle de relecture d'un geste sur une tâche (créer, cocher, reporter, modifier,
 * supprimer), d'où qu'il parte : « Tâches » et « Ma journée », l'agenda, puis la fiche du client — ses tâches, son
 * activité, son fil. Chaque écran en écrivait une partie, et la fiche restait périmée d'un geste fait ailleurs.
 *
 * `customerId` : le client de la tâche ; `null`, elle n'en a pas (un bien) ; absent, l'appelant ne le connaît pas
 * et toutes les fiches périment (seule celle qui est affichée se relit).
 */
export function relecturesDUneTache(customerId?: number | null): QueryKey[] {
  const partout: QueryKey[] = [['agent-crm', 'tasks'], ['calendar']];
  if (customerId === null) return partout;
  // TCK-4040 — la visite dont la tâche est la suite dit si sa relance est encore ouverte.
  partout.push(['visits', 'detail']);
  if (customerId === undefined) {
    return [...partout, ['crm-pipeline', 'customer'], ['agent-crm', 'customer'], FIL_QUERY_KEY.tousLesClients()];
  }
  return [...partout, PIPELINE_QUERY_KEY.customerTasks(customerId), AGENT_CRM_QUERY_KEY.activity(customerId), FIL_QUERY_KEY.tout(customerId)];
}
