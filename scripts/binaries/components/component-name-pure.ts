// A component's IAU-approved name, by its own HIP. See README.md#the-name.

import { buildWgsnIndex, pickNameRow, type WgsnNameRow } from '../../catalog/naming/wgsn-index-pure';
import { ownValue, type ResolvedComponent } from '../resolve/components-pure';

/** Each HIP's approved name, the naming ladder's pick where several rows share it. */
export type ApprovedNames = ReadonlyMap<number, string>;

export function approvedNamesByHip(rows: readonly WgsnNameRow[]): ApprovedNames {
  const { namesOf } = buildWgsnIndex(rows, []);
  return new Map(rows.flatMap(({ hip }) => (hip === null ? [] : [[hip, pickNameRow(namesOf({ hip, hd: null, hr: null })).name]])));
}

/** Empty for none; a HIP copied from a sibling names the sibling. */
export function componentName(c: Pick<ResolvedComponent, 'hip'>, names: ApprovedNames): string {
  const hip = ownValue(c.hip);
  return hip === null ? '' : names.get(hip) ?? '';
}
