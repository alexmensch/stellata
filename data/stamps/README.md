# Manual-step records

One JSON file per pull and bake — every `refresh:*` and `fetch:*` pull and
every bake — named for its step (`:` written `-`). Each
is the committed record of that step's last run: the hash of every repo
file it read (a code file by its identity, so a comment-only edit to a
bake's code leaves it fresh: `scripts/util/code-identity.ts`) and every file
it wrote, for a pull the hash of its query,
the services that answered (those behind rows it [kept from its last
run](/scripts/refresh/pull/README.md#asking-only-for-new-ids) included) and the
upstream release, and for a bake that
describes itself the hash of its projection of the file it reads
(`requestFrom`). The design is
[Freshness](/scripts/pipeline/README.md#freshness--one-mechanism); the one
writer is `scripts/pipeline/record-step.ts`, which every pull's and bake's
`package.json` target runs ([Recording a manual
step](/scripts/pipeline/README.md#recording-a-manual-step--recordts)).

They are committed, unlike `build/stamps/`, because frozen data needs a
committed record of what produced it: these files are how a build knows a
pull or bake is stale, and the stop message names the command to re-run. One
bake a local build reruns itself
([Step kinds](/scripts/pipeline/README.md#step-kinds)).

An owable pull's record may also carry `owed`, written by `--owe`: a request
accepted without answers while its service is down, and the bead that owes the
re-pull ([An owed re-pull](/scripts/pipeline/README.md#an-owed-re-pull)).

**Never edit one by hand.** Re-run the step through its target, which
rewrites the record; hand edits are what the record exists to catch. Three
exceptions. One is a change to how an input or a query is hashed: that
commit re-keys the affected hashes in every record, starting from a base
where every manual step reads fresh, so no record turns fresh that was
stale. CI's stale-manual-step stop catches a record the re-key missed.

Another is a pull split in two, its output's rows divided between them
with no query sent: the new pull records through its target from a
checkpoint seeded with its share of the rows, and the old one, its output
unchanged, takes the request hash and `requestFrom` its `--describe` now
prints. The old one holds rows its query no longer asks for until its next
real run; the split's README measures what that run will move.

The last is an input the pull no longer reads, its import cut by the same
commit: its line may be removed when the query, request and output hashes
are all unchanged, with the owner's approval each time.

A pull ported to the TypeScript runtime is no exception: it records through
its target too, from a checkpoint seeded with its committed rows, so no query
is sent and its `answeredBy` is empty until its first live run.

## Bootstrap

The first records were written without re-running anything: each adopted
the committed outputs as they stood, the request files and data each pull
reads, and the query its `--describe` printed. A bake's first record holds
its hand list of inputs (its code and the data files it reads); its next run
replaces that with the set the recorder sees. `answeredBy` is empty in every
bootstrapped record, since no run was observed.
