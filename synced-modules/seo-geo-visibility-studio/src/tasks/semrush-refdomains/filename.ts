import { buildDeliverableFilename } from '../shared/filename';

export function buildRefDomainsFilename(propertyName: string): string {
  return buildDeliverableFilename(propertyName, 'Referring Domains', 'xlsx');
}
