# Lineage — the committed reason-code list

Pipeline-derived, never hand-edited: `pnpm run lineage:codes` generates it
from every lineage stage's code declarations
([Reason codes](/scripts/catalog/lineage/reason-codes/README.md)).
The lineage rows themselves are build artifacts under `build/lineage/`; this
folder holds only the list every row's `code` must be on.

```
reason-codes.tsv   Regular git. One row per code: code, stage, effect
                   (retire · park · merge · none), role (outcome ·
                   refused), status (live · retired ·
                   historical), retired_in, first_version — the release
                   current when the code reached main, so 7.1.6 reads
                   "added after 7.1.6 shipped" — and the one-line description
                   public SID pages show.
```

Two suites in `scripts/catalog/lineage/reason-codes/reason-codes.test.ts` hold it: it
equals what the declarations generate, and against its merge-base copy no
code is removed, renamed, or has its stage, effect, role, description or
first version changed; a status moves only live → retired.
