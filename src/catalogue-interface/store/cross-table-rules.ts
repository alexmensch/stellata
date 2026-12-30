// The published schema's rules that span tables, which no constraint in the file can hold. See README.md.

import type { DatabaseSync } from 'node:sqlite';

import { KINDS } from '../schema/kinds';

interface Rule { readonly broken: string; readonly rowsSql: string }

const RULES: readonly Rule[] = [
  ...KINDS.flatMap((kind) => [
    {
      broken: `shipped ${kind} with no ${kind} row`,
      rowsSql: `SELECT sid AS id FROM objects WHERE state = 'shipped' AND kind = '${kind}' AND sid NOT IN (SELECT sid FROM "${kind}")`,
    },
    {
      broken: `${kind} row whose object is no shipped ${kind}`,
      rowsSql: `SELECT d.sid AS id FROM "${kind}" d JOIN objects o ON o.sid = d.sid WHERE o.state <> 'shipped' OR o.kind <> '${kind}'`,
    },
  ]),
  {
    broken: 'orbit on a relation that is no pair',
    rowsSql: "SELECT o.relation_id AS id FROM pair_orbit o JOIN relations r ON r.relation_id = o.relation_id WHERE r.kind <> 'pair'",
  },
  {
    broken: 'pair whose parent is itself or no pair',
    rowsSql: `SELECT r.relation_id AS id FROM relations r JOIN relations p ON p.relation_id = r.parent_relation_id
      WHERE p.kind <> 'pair' OR p.relation_id = r.relation_id`,
  },
  {
    broken: 'relation of an object to itself',
    rowsSql: 'SELECT relation_id AS id FROM relations WHERE a_sid = b_sid',
  },
  {
    broken: 'shared velocity blended over a relation that is no pair',
    rowsSql: "SELECT v.sid AS id FROM star_shared_velocity v JOIN relations r ON r.relation_id = v.pair_relation_id WHERE r.kind <> 'pair'",
  },
];

const NAMED = 5;

/** One line per broken rule, naming the first few rows; empty for a sound store. A writer checks this before it records the content hash. */
export function crossTableViolations(db: DatabaseSync): string[] {
  return RULES.flatMap(({ broken, rowsSql }) => {
    const ids = db.prepare(`${rowsSql} ORDER BY id`).all().map((row) => row.id);
    if (ids.length === 0) return [];
    return [`${ids.length} × ${broken}: ${ids.slice(0, NAMED).join(', ')}${ids.length > NAMED ? ', …' : ''}`];
  });
}
