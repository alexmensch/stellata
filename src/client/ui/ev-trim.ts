/** The user's EV trim, frozen while chart mode is on: chart is non-photometric. */
import type { Stellata } from '../stellata';
import type { FilterState } from '../filters/filter-state';

export function evTrimFrozen(filter: Pick<FilterState, 'chart'>): boolean {
  return filter.chart;
}

export function trimEv(stellata: Stellata, ev: number): void {
  if (evTrimFrozen(stellata.filters.getFilter())) return;
  stellata.exposure.setEv(ev);
}
