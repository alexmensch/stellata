# Releasing

Stellata uses [Semantic Versioning](https://semver.org/). Each tagged
release is its own changelog — the GitHub release page is populated
from a `## Release notes` section in the merging PR's body. There is
no separate `CHANGELOG.md`.

Releases are cut automatically by `.github/workflows/deploy.yml`. No
file in the tree states a version: each PR declares a **release level**
by label, and a push to `main` derives each landed commit's version from
the release before it plus its PR's level, then builds, checks and
deploys at HEAD and cuts a `v<version>` tag and a GitHub release for
**each** releasing commit since the last release pushed. A PR that
declares a level therefore releases on merge. The work below is mostly
about getting the level *and the release notes section* right on the PR.

## Release notes per PR

The PR template (`.github/pull_request_template.md`) carries a
`## Release notes` block. Fill it with user-facing prose for the
version this PR ships — sub-headings for *Summary*, *New features*,
*Bugfixes*, and *Changes* (drop ones that don't apply).

<a id="what-the-notes-describe"></a>**The notes describe the difference between `main` before the merge and
`main` after it** — what a user of the previous release would notice.
Never a change made and then refined inside the PR: a bug introduced and
fixed on the branch is not a bugfix, and an iteration on a feature that
never shipped is not a change. A feature new in this release is one *New
features* entry in its final form, however many rounds it took.

The `release-notes-guard` workflow
(`.github/workflows/release-notes-guard.yml`) fails any PR whose
body lacks a non-empty `## Release notes` section (HTML comments are
stripped before the check, so the empty template doesn't pass).
PRs that take `skip-version-bump`
([the live-app consumer test](#the-live-app-consumer-test)) are exempt —
they don't ship a release.

When the deploy workflow runs, it parses each releasing commit's
squash subject for the merged PR number, fetches that body via `gh pr
view --json body`, extracts the `## Release notes` section, and passes
it to `gh release create`. If the section can't be found (non-squash
merge, body fetch fails) it falls back to GitHub's `--generate-notes`.

Notes are per PR, not per deploy: a run whose range holds several
releasing PRs produces one release page for each, each with its own
author's prose.

## Version policy

Every PR carries exactly one release level label:

- **`release:major`** — incompatible changes to the URL state format, the
  binary catalogue layout, the Worker route, or anything else that
  breaks bookmarks / saved links.
- **`release:minor`** — new user-visible features (rendering modes,
  overlays, data sources), backward-compatible.
- **`release:patch`** — bug fixes, copy tweaks, and updates to a
  dependency whose code runs in the browser, even with no user-visible
  behaviour change.
- **`skip-version-bump`** — no release
  ([the live-app consumer test](#the-live-app-consumer-test)).

The version is derived when the PR lands, never written by hand: the
release before it on `main`, bumped by its level (`7.1.15` + minor →
`7.2.0`). Two PRs each declaring patch ship `7.1.16` and `7.1.17`, in the
order they land. A build's version is the newest
release tag reachable from its commit (`releaseAt()`,
`scripts/util/release-version.ts`), so a branch builds as the release it
stands on. Cutting a release is just merging — the deploy workflow
derives the version and handles tag, GitHub release, and Cloudflare
deploy. A push of only `skip-version-bump` PRs doesn't redeploy. Detail:
[Derived versions](scripts/release/README.md#derived-versions).

The `version-guard` workflow (`.github/workflows/version-guard.yml`)
runs on every PR and fails unless exactly one
level label is on.

### The live-app consumer test

At commit time, ask: **does merging this PR change anything the
deployed site serves by the next push to main?** Yes → a release level,
except for [a build or development tool update](#dependency-updates) no
visitor could notice. No → `skip-version-bump`. No covers docs, CI,
`.beads`, repo config, and build scripts whose output to the site is
unchanged — data-pipeline output unused by the current
`build-catalog.ts` / `catalog-loader.ts`, refresh-script work producing
a TSV the build doesn't yet read, partial multi-stage rewrites
mid-stream.

"Patch" is not the floor for a code change: pipeline, build-script or
tooling work whose output is **not yet wired into the live deployed
app** skips. The release rides the PR that wires new code into its live
consumer, not the PR that adds it in isolation.

<a id="dependency-updates"></a>**A dependency update is judged by where the
package's code runs**, not by its section of `package.json`:

| Update | Example | Level |
| --- | --- | --- |
| Its code runs in the browser | three.js patch | `release:patch` or higher |
| Build or development tool, nothing a visitor could notice changes | Vite or vitest patch | `skip-version-bump`, even if the served files differ in bytes |
| Build or development tool, a visitor could notice the change | Vite update that breaks or fixes a page | the level that change deserves |

A build tool's own helper code in the bundle, such as Vite's module
preloader, is build output: the tool stays a build tool.

Attach the label at creation (`gh pr create --label release:minor`, or
`gh pr edit <N> --add-label skip-version-bump`). Under
`skip-version-bump`, `release-notes-guard` skips the `## Release notes`
check, so the section may stay empty.

When the wiring lands (a later stage wires earlier-stage output into
the build → new binary version), **that** PR declares the level the
cumulative user-visible change deserves.

Multi-bead PRs that mix internal pipeline work with one user-visible
change: the user-visible change drives the level. Pipeline PR that ALSO
touches a renderer knob → a level. Pipeline PR that only touches scripts
/ data files unused by the deployed bundle → skip.

## Perf pin

The cost of a render change is a merge-time fact, not an audit finding.
The pin is a committed summary of the headless perf runner's whole-frame
readings — `scripts/perf/pins/<adapter-slug>.json`, one file per GPU, the
current pin only. Every PR that touches a render path answers for its cost
in a `## Perf` section; what that answer has to be worth is the tier below.
Design record: stellata-8cg.49.11; tooling: stellata-8cg.49.12.

**Three tiers, chosen by what the diff can reach** (approved 2026-09-10,
stellata-8cg.49.21). Two different questions were being answered by one
instrument. *What does the frame cost now?* is the pin, and only a cold
sweep answers it. *Did this diff move the frame?* is a direction, and
answering it with the sweep is what made a camera-gesture fix cost half an
hour: three independent cold runs in one week re-read the same known
catalogue step, accepted the same three rows against the same bead, and
left the pin unchanged — 25 minutes and one human arm each, for no
information.

- **Tier 0 — the diff reaches no per-frame code.** No run. The section
  carries the reachability argument in prose instead of a table: which
  functions the diff touches, and that none is reachable from the frame loop (`src/client/scene/frame-loop/`),
  a pass, or a per-frame buffer write. A camera-gesture change whose
  handlers run on a keypress is the canonical instance. The guard already
  accepts this — it requires a non-empty section and an `accepted:` line
  per `✗`, and a section with no row to mark writes none — so a table is
  not what the gate asks for, an answer is. Keep the character out of the
  prose, though: it marks wherever it appears ([What the section carries](#what-the-section-carries)).
- **Tier 1 — per-frame code touched, no change to draw counts or pass
  structure.** `--mode dwell --scenario mw120,sol --backend webgpu
  --frames 960 --against-pin scripts/perf/pins/<slug>.json`. Two contexts, ~35 s on the M6, one
  arm, read against the committed pin: the pin run opens with exactly
  those two contexts in that order ([Run position](scripts/perf/pins/README.md#run-position)), so its rows for them
  were taken at the positions Tier 1 takes them at. Direction against a
  band is what this tier claims, and two vantages claim it twice:
  mw120|webgpu carries a sound GPU stream, and sol|webgpu is the second
  witness — the one a first load actually shows. **Take both at the frame
  count the pin's own rows were taken at**, today 960: two rows at
  different dwell lengths do not compare, and at the default 240 the
  mw120 median has not converged — eight archived rows span 0.725 ms
  against a 0.25 ms band. 960 does not settle it either, so **neither
  witness's `✗` stands on one run** ([What a mark means](#what-a-mark-means)).
  Not the dearest gated row: that is mw50|webgpu, which sits 4th in
  the canon order, so a two-context run would measure it at a position the
  pin does not hold for it and the row would refuse
  ([Run position](scripts/perf/pins/README.md#run-position)). A witness that refuses is not a witness. Paste the
  table; the three pin rows the run did not visit print as `not measured`
  and fail nothing. A `✗` exits 1 and owes an `accepted:` line exactly as it
  does at Tier 2, and the pin is left where it was.
- **Tier 2 — passes, buffers, draw counts, the catalogue, or the
  instrument itself.** The full cold sweep, and it re-takes the pin:
  `--mode dwell --scenario all --cooldown-ms 120000
  --frames 960 --pin`, ~9.5 min on the M6. Every row the pin records is this tier's
  to re-take. **`--frames` is not optional and its value is whatever the
  outgoing pin's rows were taken at** — today 960, and every pin row carries
  its own `frames` so the outgoing pin answers the question itself. Omit it
  and the runner dwells at its default 240, which is a different statistic
  rather than a noisier one; `--against-pin` and `--baseline` both refuse the
  mismatch ([The refusals](scripts/perf/diff/README.md#the-refusals)), so it costs a run
  rather than corrupting the next PR's verdict.
  A sweep refused for one row — a first-context settle, a dwell that
  trended — is not re-armed: `pnpm run perf:pin` writes the pin offline
  from the saved run files of one commit, taking each row from the run
  that held it steady, with the same `--accept` gate
  ([From saved runs](scripts/perf/pins/README.md#from-saved-runs)).

**A re-take may be taken on main instead, in a PR of its own, where the
drift above the outgoing pin would swamp the diff being judged.** A pin at
an unlanded branch tip charges every later PR for main's own render-path
work between the two bases, which `--against-pin` prints but cannot
subtract; past a few hundred changed lines no mark is attributable to the
PR reading it. Taking the pin at a commit where `commit == mainCommit`
puts that drift at zero, and the Tier 2 PR then reads `--against-pin` this
pin rather than writing one — with the run archived and the override
stated in its `## Perf` section. The gain is bought with an arm on a tree
nobody is shipping, so it is worth it only when the drift is already large;
the normal case stays the branch take the paragraph on Tier 1 describes.

**"The instrument" in Tier 2 means what it records or how it samples**, not
every file under `scripts/perf/`.

**The test is whether the committed rows stop describing the same
measurement — not which function the diff lands in.** A change to the
sampling knobs, the clock a row is taken on, or the meaning of a recorded
field re-takes the pin, because every pinned number now answers a different
question. A change to how a comparison is *judged or presented* — a band
floor, a refusal, which recorded statistic a row is gated on, a metric
column, a table's layout — leaves every recorded number where it was, so the
pin stays comparable and no run is owed. Function names are illustration of
the first kind, never triggers in their own right: a refusal edited inside
`pinFromRuns` or `compareToPin` is Tier 0, because a refusal moves no number.

**A schema bump is the case that divides on this and not on the suffix.**
Purely **additive** — a field derived from samples the run file already
holds, every existing field byte-identical — is Tier 0, and the offline
re-derivation is what proves it: `pnpm run perf:pin` rewrites the pin from
the saved run and the two files are compared field by field. A bump that
changes what an **existing** field means is Tier 2, and no offline rewrite
can stand in for the arm. Say which, and show the comparison, in the
`## Perf` section.

**"Buffers" in Tier 2 means GPU-resident state a frame reads or writes** — a
new or resized resident allocation, a new binding on a per-frame stage, a
changed per-frame write pattern. **Not `bufferMpx`**, the drawing-buffer size
a run is taken at, which is the sense the refusal list below uses. The two
senses collide on one word and the tiers settle it: they are chosen by what
the **diff** can reach, and a diff cannot reach `bufferMpx` — that is a
runner flag. So a diff that adds a per-star table, binds one more storage
buffer in a hot stage, or changes how often a buffer is written is Tier 2,
however small the source change looks. A one-off upload that no frame
re-reads is not: nothing the pin records moves with it.

Adding a per-star `u32` and reading it in the per-frame extinction kernel is
the worked example (stellata-8cg.57.5, PR #575), which read as Tier 1 until
this paragraph existed.

**Tier 1 needs no run index and no filename convention.** Its baseline is
the committed pin — one file, the same one every Tier 2 PR re-takes — so
there is no "recent run" to find. The pin is normally taken on a branch,
so its tree is not main's by construction: `--against-pin` re-asks the
ancestry at comparison time, and where the tip never landed it prints
main's own `git diff --shortstat` between the two bases, because a mark is
only the PR's if nothing else moved the frame in between
([What the commit fields hold](scripts/perf/pins/provenance/README.md#what-the-commit-fields-hold)). A run that
cannot be compared is refused rather than trusted: a differing adapter,
buffer, method, mode or record count, and a row taken at another position
in its run (below). A committed index was declined for being a
second thing to keep current; the naming convention lives in
`.perf-runs/README.md` beside the runs it governs.

**Run position.** Where a context sits in its run moves its frame time on
unchanged code: mw120|webgpu read 21.950 ms as 8th of 10 behind 120 s
cool-downs and 21.464 as 1st of 2 cold — 0.486 ms, twice the floor — while
two runs of the same shape agreed to 0.019 ms, and each run's own state
guard read steady throughout. A cool-down does not reset it: sol at 2nd of
10 behind 120 s idle matched sol at 2nd of 2 with none to 2e-6 ms. So
every row records its position, both gates refuse a row whose position
differs, and the canon order puts the Tier 1 vantages first — `all`
expands mw120, sol, earth, mw50, lg — so the pin run and the Tier 1 run
share their first two contexts. Reordering either constant re-takes the
pin (stellata-8cg.49.27).

**Tier 1 reads the same metric the pin gates on** — throughput on a
GPU-paced pin ([CPU and GPU, apart](scripts/perf/dwell/README.md#cpu-and-gpu-apart)),
the GPU-stream p50 on an rAF-paced one. Its
two vantages are exactly the ones an rAF-paced wall-clock row cannot resolve — sol's
wall p50 sits at two refresh intervals and mw120's at one — so a row
marked on wall would compare two quantised medians and refuse or fabricate
by turns ([Reading the table](scripts/perf/diff/README.md#reading-the-table)).

**And the same floor**, one implementation in
`scripts/perf/floors/floors.ts` that both gates apply. Tier 1 may not gate
tighter than the Tier 2 it feeds, or it marks moves Tier 2 calls
unresolved — which is what an unfloored band did, two sigma of the
medians' own scatter being about 0.02 ms at 240 frames on a steady
vantage. The floor covers sampling; the position refusal above covers
the run-condition difference that exceeds it.

A frame row is floored at `max(0.25 ms, 1 % of the baseline)`. A compute row
is judged on **its vantage's own** statistic and takes its vantage's own
floor as its whole band — the p10 at mw120 and mw50, the median at sol,
earth and lg; 0.05 ms everywhere but sol's 0.10 — because neither one
statistic nor one constant fits the stream across the five
([The compute floor](scripts/perf/floors/README.md#the-compute-floor),
[The compute row](scripts/perf/pins/README.md#the-compute-row)). A `|cpu` row
takes its vantage's own floor too, uncapped and under the two-sigma term
([The CPU floor](scripts/perf/floors/README.md#the-cpu-floor)).

**What is pinned.** `--mode dwell` at the five canon vantages in canon
order (mw120, sol, earth, mw50, lg — [Run position](scripts/perf/pins/README.md#run-position): a permutation pins
rows no later run reaches, and `--pin` refuses one), 1280×800 at dpr 2
(4.096 Mpx), `--frames 960`, `raf-delta`,
exposure pinned. Every row records the wall p50 / p90, the catalogue record
count it priced, and, on WebGPU, the GPU stream and the compute stream
beside it — each with the p10, p50 and p90 the `metric`, `floor` and
`spread` columns read, plus, at a vantage drawing two pass classes, the two
classes separately. The commit pair is on
the run, not the row. The per-pass differential is attribution, run when a row
moves or when the PR touches a pass directly; it explains a mark and never
fails one.

**Three rows per context mark: the frame, the compute passes and, GPU-paced,
the main thread — nothing else does.** On a GPU-paced pin the frame row is
throughput, the GPU's time per frame at a held clock
([CPU and GPU, apart](scripts/perf/dwell/README.md#cpu-and-gpu-apart)); on an
rAF-paced one it is the GPU stream, whose middle half spans 0.03–0.36 ms at a
canon row. Either way it is the render passes alone: three pools compute
timestamps separately, so a WebGPU context prints a second row,
`<scenario>|webgpu|compute`, banded on its own vantage's floor (above), the
same ceiling, and accepted under its own key
([The compute row](scripts/perf/pins/README.md#the-compute-row)). A GPU-paced context
prints a third, `<scenario>|webgpu|cpu`, also accepted under its own key. None
are summed, and each marks whatever the others say.

**Which statistic of each stream is the `metric` column's job**, and it is
not the same at every row. A GPU-paced frame row reads `throughput-mean`
and its main-thread row `cpu-p50`. An rAF-paced frame row reads `gpu-p50`, except where the
vantage draws two pass classes — `earth` alone — where it reads the plain
class, `gpu-plain-p50`. A compute row reads `compute-p10` or `compute-p50`,
by vantage. Both exceptions exist for one reason: a stream holding two populations has a median that
follows their share rather than the work, so it marks on unchanged code when
a run happens to land the other side of the halfway point. Both classes and
both ends are still recorded, and the `spread` column (`p90 − p10`) prints
how far apart they moved — never marked, because a pass deliberately spread
across frames and a coincidence of timing move it alike. Wall time is quantised to the display's refresh
interval, so every canon row's wall p50 reads 16.7–17.5 ms with a
middle-half spread of a whole interval, and its median turns on whether
50.1 % or 49.9 % of the frames made the deadline: wall is recorded, never
marked. A row carrying no GPU stream is recorded and not gated — an adapter that
grants the timestamp feature and then refuses the query set resolves no
believable durations. Every canon row on the pinned adapter gates. A
vantage that does not
reproduce cold-to-cold is recorded and not gated on the same footing —
lg on an rAF-paced pin, and none on the GPU-paced M6 pin; the paragraph on the
floor below says why.
It keeps its GPU reading, so unlike a row with no such clock it still
meets the ceiling.

**Taken cold, always.** Apple-silicon GPUs enter a sustained-load power
state after roughly 2–2.5 min of continuous frames, and rows either side
of that transition never compare (stellata-0it.38). A pin run is one
launch with an idle cool-down between contexts, and every context carries
a state-guard verdict — a dwell whose quarter medians *span* more than
1 ms is refused by name. The span, not a rise through them: the power step
is a step, so it lands flat and then flat higher.

**The state guard reads the clock the band gates**, which is the GPU
stream wherever the row has one and wall only where it does not. Wall is
recorded and never marked here for the same reason it is not marked as a
p50: at a vantage whose frame exceeds one refresh interval the deltas
alternate between one and two, so the quarter medians swing by a whole
interval however idle the machine is. mw50 split 240 deltas 120/120 and
117/123 on two cold runs whose GPU quarters spanned 0.017 ms — a coin
flip, and since any refused row refuses the whole pin, that one vantage
blocked the pin for *every* render-path PR at random until
stellata-8cg.49.20 moved the verdict onto the gating clock.

Two runs compare only on the same adapter slug, buffer, record count,
method and state — and, where the vantage draws both a readback frame and a
plain one, only at the same exposure readback duty cycle, which is what the
GPU stream's median follows there (`scripts/perf/dwell/README.md`).

**The pin records two identities and refuses across both.** A frame time
is a property of the GPU that drew it, the buffer it drew into *and the
scene it drew*, and it is only attributable to a diff if nothing else
moved in between:

- **The catalogue record count**, off the binary's own header. A
  membership change lives in `scripts/` and `public/`, so no *path* rule
  reaches it, yet it moves how many instanced quads every star pass draws
  — the most direct frame-cost change the repo can make. A pin taken at
  329,657 records went on being compared against after membership reached
  384,115, and the next render-path PR read the whole +0.4–0.6 ms step as
  its own regression (stellata-3bsf.8.7, stellata-8cg.53). So a
  comparison more than 1 % apart is refused, not marked, and **a
  membership change re-takes the pin in the PR that ships it** exactly as
  a render-path change does — enforced, not merely asked for:
  `perf-section-guard` reads the count either side of the diff and
  requires the section on the same 1 % ([The `## Perf` section](#the-perf-section)). The
  refusal is the backstop under it, not the mechanism: catching a
  membership change on the *next* PR means charging a pin re-take to
  whoever did not cause it.
- **A main-reachable commit.** The pin records HEAD *and* its merge base
  with `origin/main`, because a pin is taken on a branch and squash-merge
  lands that tree under a hash the tip never had. `--against-pin` re-asks
  the ancestry and prints main's own `src/client` drift since the pin's
  base above the table. It reports rather than refuses — taking a pin on
  a branch is normal — but read that line before reading a mark: one pin
  sat at an unlanded tip and charged four consecutive PRs, one with no
  per-frame code at all, for ~1,600 insertions of main's own render-path
  work (stellata-8cg.49.24).

<a id="what-a-mark-means"></a>**What a mark means.** A row is `✗` when the statistic its `metric` column
names moves past its band — the pair's two-sigma standard error floored, on a
frame row; the vantage's own constant alone, on a compute row; the two-sigma
term floored at the vantage's own constant plus half a clock step, on a `|cpu`
row ([The CPU floor](scripts/perf/floors/README.md#the-cpu-floor)) — or when it
crosses the
ceiling — 33.4 ms at any canon vantage, two 60 Hz intervals of hardware
time — whatever the band says and whether or not the vantage is gated. mw50's throughput mean at 13.308 is the
nearest row today, 20.09 ms under. `✓` is cheaper, `~` is not resolved — not "no
change". The `floor` column beside `delta` — how far the 10th-percentile
frame moved — never marks; it says whether a `✗` lifted every frame or
only the slow half ([Reading](scripts/perf/pins/README.md#reading---against-pin) `--against-pin`).

**A FRAME row's `✗` does not stand until a second cold run of the same tree
reproduces it.** Re-arm the identical command — same scenarios, backend,
positions, frame count — and quote both runs in the `## Perf` section. Two
marks is a regression. One mark and one `~` is the instrument, and
`perf-section-guard` still reads the printed `✗`, so the row still owes its
`accepted:` line — with the second run's path as the reason. The
frame band sits under its own repeat scatter and no amount of flooring
fixes that: across every same-tree repeat pair on disk, 4 of 9 at mw120,
6 of 11 at sol and 3 of 5 at earth land further apart than the 0.25 ms
band, reaching 1.272 ms at mw120 — 7 % of the frame, so a floor covering it
would end the gate rather than tighten it. A second run is the only thing
that separates the two, and nothing inside a single run does: `iqrMs`, the
resolved-sample count and the state guard each read the wandered runs as
sound (stellata-8cg.74). A **compute** row needs no such re-run: every
vantage's floor covers the measured scatter of the statistic it gates on
([The compute floor](scripts/perf/floors/README.md#the-compute-floor)). A ceiling crossing
needs none either, being a collapse rather than a move.

**The floor is measured, and lg is the reason it is not one number.** Two
cold pins taken on identical code — 2026-09-05 and 2026-09-06, `--mode
dwell --scenario all --cooldown-ms 120000`, with no
render-path file changed between them — put sol, earth, mw50 and mw120
inside 0.18 % of each other, the largest absolute move being 0.030 ms. The
floor sits about 8× that.

lg does not reproduce: 11.891 → 13.360 ms, 12.35 %, across the same pair.
It is not a shift between two levels — lg's GPU duration wanders as much
*inside* one dwell as it does between runs (within-dwell quarter span
median 0.626 ms and up to 1.775, against ~0.02 at the other four; spread
across runs 1.608 ms, the same size), so a 120-sample median there lands
anywhere in that band and no cool-down or longer dwell narrows it. So on
an rAF-paced pin lg is recorded and never marked by the band —
[Ungated vantages](scripts/perf/pins/README.md#ungated-vantages) carries the evidence and
stellata-8cg.49.18 closed on it. A single floor wide enough to cover lg would have to be ~12 %, which
would hide a 3.9 ms regression at mw50 — the gate would be a formality.
**GPU-paced, lg holds still**
([Ungated vantages](scripts/perf/pins/README.md#ungated-vantages)), so a GPU-paced pin gates
lg like the other four.

**What ungating lg costs on an rAF-paced pin, and what still watches it.**
lg is the only canon vantage that sees the Local Group, so there a render
change under `src/client/local-group/` is priced by no pin row of its own:
it reads five `~` and a `·`, and `perf-section-guard` demands an
`accepted:` line only for a `✗`. The ceiling is what remains — it applies to
lg like any other row carrying a GPU reading, so a frame that doubles there
is still `✗`. That is a backstop, not a gate: it catches a collapse and
nothing smaller. So against an rAF-paced pin, price a `local-group/` diff
with a per-pass differential at lg. A GPU-paced pin's lg row prices it.

<a id="the-perf-section"></a>**The `## Perf` section.** Required in the PR body when the diff touches
anything under `src/client/` — `.ts` and `.wgsl` alike — outside
`*.md`, `*.test.ts`, and the folders that neither draw nor decide what is
drawn: `calibration/`, `debug/`, `focus-card/`, `format/`, `hover/`,
`kinds/`, `loaders/`, `modals/`, `overlays/`, `poi/`,
`system-membership/`, `typeahead/`, `ui/`. **Naming what is exempt rather
than what is covered is the invariant**: a list of render folders exempts
by omission, so a layer folder added later escapes the gate until somebody
notices. `overlays/` is exempt because its per-frame work is SVG on the
CPU, which the gating clock does not see; `debug/` because the instrument
is not the frame.

Required equally when the diff **moves catalogue membership by more than
1 %**, whatever it touches — `recordCount` in
`scripts/catalog/build-catalog-expected.json`, base against head, which is
the membership term's own committed record and cannot move without a
deliberate `UPDATE_SNAPSHOTS` refresh. A membership change lands in
`scripts/` and `public/`, so no path rule above reaches it, yet it moves
how many instanced quads every star pass draws. Under 1 % the trigger
stands down, because 1 % is ~3,900 records against a measured 0.39–0.59 ms
for 54,458 — pro rata ~0.03–0.04 ms, an order of magnitude under the
smallest delta a row can be marked for. That bound is
`RECORD_COUNT_TOLERANCE`, shared with the refusal, and the two have to
agree: a change under the trigger ships with no fresh pin, so a stricter
refusal would leave that pin refusing every row of the next render-path PR.

<a id="what-the-section-carries"></a>**What the section carries is the tier's answer**, and the section names
which tier it is claiming. Tier 2: the `--against-pin` table, the pin
commit it was read against, the adapter slug, the state-guard line per
context, and one `accepted: <row> <reason> (<bead-id>)` line per `✗`.
Tier 1: the `--against-pin` table over its two rows and the pin commit it
was read against. Tier 0: the reachability argument, no table. Either tier
that marked a frame row carries its confirming run's table too
([What a mark means](#what-a-mark-means)).

The `perf-section-guard` workflow fails the PR when the section is
missing, empty, has a `✗` without an `accepted:` line, or claims Tier 1 or
2 with no `--against-pin` table row in it — CI has no GPU, so it checks the
section the way `release-notes-guard` does — and the `stellata-pr-review`
skill refuses a render-path diff without it. The claim is the first
`Tier N` the section names, and a table row is a line opening with a
verdict mark and a `<scenario>|<backend>` key, so "needs a run before
merge" under Tier 2 fails. Whether the claimed tier is the right one is
for the reviewer, who is the one who can dispute it; the guard cannot read
a reachability argument and does not try. There is no skip label: a
change that costs nothing says why, or shows a table of `~`.

**The character is the mark, wherever it sits on the line.** The guard
takes every row key a marked line names — `<scenario>|<backend>`, an
optional `|compute`, emphasis and punctuation stripped — and demands an
`accepted:` line for each, so reporting one inline (`all ~ except
**lg|webgpu|compute +0.44 ✗** (compaction, not refill)`) is as binding as a
pasted table row. A marked line naming no key fails on its own text: there
is no row an `accepted:` line could answer it with.

So **a bare `✗` inside the section is reserved for rows you are
accepting.** To name the character in prose, put it alone in an inline
code span: the guard drops a code span holding only the glyph, so "no
`✗` rows" written that way passes. Written bare, it fails, and for the
right reason — the guard cannot tell that sentence from a regression
reported in words. A code span that also names a row (`` `lg|webgpu +0.4 ✗` ``)
still marks it. This bites hardest at Tier 0, whose section is prose only.

**How the pin advances.** A Tier 2 PR commits its re-taken pin in the same
PR, so the pin always describes what the release deploys. A `✗` is
fixed in the PR or accepted with a bead; an accepted `✗` becomes the new
pinned value, and the ceiling is the only thing stopping accepted marks
from ratcheting the frame upward one PR at a time. Two Tier 2 PRs in
flight re-take one file: whichever lands second conflicts on it and
re-takes after syncing — another armed run, so
check for an open Tier 2 PR before arming. A three bump or the cutover re-pins every row under its
own bead. Tiers 0 and 1 leave the pin where they found it, which is the
point of them: the pin advances when the answer would change.

**Who runs it.** The agent, human-armed: one arm per run, the machine idle
throughout — about 9.5 min for a Tier 2 pin's five dwell contexts at a
120 s cool-down (eight of it the cool-downs), ~35 s for Tier 1's two, on the M6
([Launch the runner detached](scripts/perf/arming/README.md#launch-the-runner-detached-always)).

## Citation and archiving

Zenodo (CERN) archives every GitHub release through its GitHub integration
and mints a DOI for it — third-party, timestamped provenance that a
published record can only supersede, never edit or delete. Two kinds of
DOI come out of it:

- **Concept DOI** — `10.5281/zenodo.22392528`. Version-independent,
  always resolves to the newest release. This is the one to quote:
  README badge, README [Licence](README.md#licence), `src/site/llms.txt`, `CITATION.cff`.
- **Version DOI** — one per release, cites that exact snapshot.
  v3.44.2, the first archived release, is `10.5281/zenodo.22392529`.

`CITATION.cff` at the repo root is the metadata Zenodo reads for each
record, and what GitHub's *Cite this repository* sidebar renders. Validate
edits with `cffconvert --validate -i CITATION.cff`.

What each record archives is the git tree at the tag — source. The
catalogue and rendered artifacts under `public/` are built from it, and the
LFS-tracked inputs under `data/` arrive as pointer stubs. That is the same
line README [Licence](README.md#licence) draws between this repository's AGPL-3.0-only code
and the third-party data licences.

**Invariant: GitHub's *Settings → Archives → Include Git LFS objects in
archives* stays off.** With it on, GitHub resolves all 1.1 GB of `data/`
into the source archive — v3.44.1 weighs 12 MB with it off, 656 MB with it
on — and every download of that archive, Zenodo's fetch included, bills the
account's Git LFS bandwidth quota. It also redistributes the third-party
`data/` inputs inside a record whose stated licence covers this
repository's code, erasing the line the paragraph above draws. Off, storage
is a non-issue at either end: Zenodo allows unlimited records under 50 GB
each, and ~2 releases a day of a 12 MB archive is under 1 GB a month.

**Record metadata stays editable; record files do not.** A published
record's title, abstract, authors and keywords can be edited at any time
without affecting its DOI; changing its files needs Zenodo support. A
stale abstract is therefore fixed in `CITATION.cff` — each release's record
is built from that file as it stood at the tag — and earlier records are
left as the snapshots they are, since the concept DOI resolves to the
newest. Adding a `.zenodo.json` makes Zenodo ignore `CITATION.cff`
entirely.

**A record's description is `CITATION.cff`'s abstract**, and its notes
field the file's `message`. Zenodo builds both from that file and ignores
the GitHub release body, so a release's `## Release notes` prose
([Release notes per PR](#release-notes-per-pr)) stays on its GitHub release page; the record
points there through the git tree at the tag it lists as a related
identifier.

`alexmensch/stellata` is connected in Zenodo's GitHub integration, so
every GitHub release is archived and gets a version DOI with no further
action. Archiving starts at v3.44.2, the release that minted both DOIs.

## Catalogue refresh policy

External catalogues (Gaia DR3 cross-walks + 5p astrometry +
NSS + Apsis, [Bailer-Jones 2021](/data/papers/index.md#bailerjones2021) DR3,
Hipparcos-2 [van Leeuwen 2007](/data/papers/index.md#vanleeuwen2007), SIMBAD pulls)
are refreshed by manual `pnpm run refresh:*` invocations, **not** by
`pnpm run build` or the deploy workflow; AT-HYG is a dropped-in file with no
refresh script. The build reads the committed
files under `data/<source>/` and never hits the network — see
[Frozen external data](data/README.md#frozen-external-data) for the rationale.

**Cadence.** Refresh is event-driven, not scheduled. The trigger is an
upstream catalogue release:

- **Gaia DR transition** (DR3 → DR4 expected late 2026) — the largest
  refresh. Follow [Refreshing data when DR4 / new AT-HYG lands](scripts/refresh/README.md#refreshing-data-when-dr4--new-at-hyg-lands),
  the one statement of which `refresh:*` and `build:*` targets run and in
  what order. Tier-A `known-stars.tsv` rows may need
  per-row source_id updates against the DR3↔DR4 cross-walk.
- **AT-HYG point release** — drop the new
  `data/athyg/athyg_3X_classic_ids.csv` in, re-point its filename pin
  (`ATHYG_CLASSIC_IDS` in `scripts/catalog/spine/athyg-classic-ids-source.ts`,
  which `build:binaries` reads through too) and re-run
  `pnpm run build:binaries`, its one build consumer
  ([Consumed by](data/athyg/README.md#consumed-by) lists every reader).
  `build:catalog` reads neither it nor the frozen spine.
- **Bailer-Jones republication** — re-run `pnpm run refresh:bailer-jones`
  against the republished ESA table (`BAILER_JONES_TABLE.from` in
  `scripts/refresh/magnitude/deep-population-tables-pure.ts`),
  then rebuild. Runs independently of any other refresh; the override still
  fires only on records the parallax cascade placed by `gaia_dr3_inversion`
  ([Consumed by](data/bailer-jones/README.md#consumed-by)).
- **SIMBAD / Hipparcos-2** — refresh on demand; both are rolling
  catalogues and a sample-time anchor is fine for the validation tier.

The full refresh recipe + ordering constraints + post-refresh
validation steps are in [Refreshing data when DR4 / new AT-HYG lands](scripts/refresh/README.md#refreshing-data-when-dr4--new-at-hyg-lands).

**Release level on catalogue refresh.** A catalogue refresh PR that
changes the user-visible scene (e.g. star count, per-star distance
distribution, new variable-star matches) declares a release level
per [Version policy](#version-policy) above — minor when the change is significant
(new layer / new ingest source / numerical drift visible at default
magnitude preset), patch when the refresh is mechanical and the diff
against `public/catalog.bin` is within the noise floor. Pure pipeline
internals that don't change the live binary (refresh that lands
data but doesn't wire it into `build-catalog.ts`) attach
`skip-version-bump`.

## Merge gating

Merge gating for `main` lives in a repo **ruleset**, not in classic
branch protection. `gh api repos/alexmensch/stellata/branches/main/protection`
404s; the ruleset is at
`gh api repos/alexmensch/stellata/rulesets/15843287`.

**The gotcha:** a required status-check *context* in the ruleset matches
a GitHub Actions job's display `name:`, not its job id. Renaming a job's
`name:` orphans the old required context, which then sits at "Expected /
Waiting for status to be reported" forever and blocks **all** merges,
even with every check green. A workflow-only fix can't self-merge — the
fix PR hits the same block.

- Renaming a required job's `name:` means updating the ruleset's
  required contexts in the same change. Fix the ruleset with `gh api
  --method PUT repos/alexmensch/stellata/rulesets/15843287 --input
  <payload>`, sending `name` / `target` / `enforcement` /
  `bypass_actors` / `conditions` / `rules`. Providing `rules` REPLACES
  the whole array, so preserve every existing rule type.
- To diagnose a stuck merge, compare the ruleset's required contexts
  against the reported CheckRun names: `gh pr view N --json
  statusCheckRollup`. The required set is the display names of the
  `test.yml` jobs that run on pull requests, plus `version-guard`, `release-notes-guard` and
  `perf-section-guard` — enumerate it live rather than trusting a
  written-down list.
- **Labels and body are read live, from the PR.** `version-guard` and
  `release-notes-guard` ask for the PR's current labels when they run
  (`.github/actions/release-level`); under `skip-version-bump`,
  `release-notes-guard` passes with its check step skipped. They never
  read a label from the triggering event: `gh pr create --label` attaches
  it after the `opened` event fires, so that event's payload has no label,
  and a re-run replays the same payload. The body guards read the PR body
  live for the same reason, so a re-run judges the body as it is now. The
  live read relies on runner startup (seconds) outlasting the label attach
  (about one second after `opened`): a run that queried inside that gap
  would fail, and a push or label toggle re-runs it.

### Landing

Approved PRs land one at a time: synced with main, checks green, then
squash-merged (`gh pr merge <N> --squash`). The `(#N)` subject suffix is how
the deploy finds each commit's PR. GitHub's merge queue is unavailable: it
is offered only on organization-owned repositories, and
`alexmensch/stellata` is user-owned.

**A GitHub stack lands through `gh stack merge <stack> --squash`**, never
`gh pr merge` (refused on a stack member) and with no auto-merge. How it
pushes is observed on stacks landed before versions were derived; that a
deploy run tags, builds and publishes several releasing commits in one
range follows from [What the deploy workflow does](#what-the-deploy-workflow-does)
(every planned tag is made before the build, which reads the newest) and
is first exercised by stack #768's landing:

- **One squash commit per member**, bottom first, each subject
  `<PR title> (#N)` (the repo's squash title is `PR_TITLE`), signed by
  GitHub, all within a few seconds.
- **One push, so one deploy run**, at the top member's commit: a single
  `deploy` and a single push-triggered `test` run per landing. The plan
  walks the whole range from the last release, so each releasing member
  gets its own version, tag and release page in stack order, and
  `skip-version-bump` members ship none; pinned in
  `scripts/release/release-plan-pure.test.ts`.
- **The guards judge a stacked PR whose base is a stack branch.** Their
  `pull_request: branches: [main]` filter resolves against the stack's
  trunk, so `version-guard` and `release-notes-guard` run on every member.
  They run only on an event that fires while the PR is in the stack: a PR
  opened with `--base <parent>` and linked afterwards has none on its
  first head, and reads `BLOCKED` until its next push or a label toggle.
  Before `gh stack merge`, read each member's head for both guard check
  runs (`gh api repos/alexmensch/stellata/commits/<head>/check-runs`); a
  member without them needs a push first.

**Ruleset settings** (ruleset 15843287; branch rules are the owner's to
change, by `gh api --method PUT` as above, preserving every rule):

- `required_status_checks.strict_required_status_checks_policy: true`: a
  PR is tested on the newest main before it merges.
- `pull_request.allowed_merge_methods: [squash]`: the `(#N)` subject
  suffix the deploy reads exists only on squash commits.
- `required_signatures`: GitHub signs the squash commits it makes.
- The labels `release:major`, `release:minor` and `release:patch` exist
  beside `skip-version-bump` (`gh label create release:minor`, …).

## What the deploy workflow does

On every push to `main`, `deploy.yml`:

1. Plans the releases since the last one pushed
   (`scripts/release/cut-releases.ts plan`): walks from the commit the
   newest release tag reachable from HEAD was cut at, and derives each
   commit's version from the release before it and its PR's level label
   ([Derived versions](scripts/release/README.md#derived-versions)). The
   plan is handed to steps 2 and 4 as it was printed. No release in the
   range → exits silently. A commit whose PR declares no
   level, or two, fails the plan: fix the label and re-run the job. A
   commit with no PR at all needs a hand-made tag instead
   ([Derived versions](scripts/release/README.md#derived-versions)).
2. Checks out with LFS, sets up Node and Python from `.nvmrc` /
   `.python-version`, runs `pnpm install --frozen-lockfile`, makes the
   planned release tags locally (`cut-releases.ts tag`), then `pnpm run
   build` (binaries + catalog + binaries-runtime + clouds + local-group +
   dust-sync + client), whose version is the newest of those tags.
3. Deploys to Cloudflare once, at HEAD, in three steps: `wrangler
   versions upload` (no traffic), the pre-traffic check against that
   version's preview URL, then `wrangler versions deploy` and `wrangler
   triggers deploy`. A failed check stops the job with the previous
   version still live. The upload has a preview URL only while previews
   are enabled on the Worker, which `wrangler triggers deploy` sets from
   `wrangler.toml`'s `preview_urls = true`; if they are off, the job fails
   at the upload and a local `pnpm exec wrangler triggers deploy` turns
   them on. If `triggers deploy` fails, the new version is already live
   but untagged: re-run the job (it re-uploads, re-checks and re-deploys)
   or cut the tag by [Manual release](#manual-release-fallback). Detail:
   [The pre-traffic check](scripts/release/README.md#the-pre-traffic-check).
4. In its own job, after the deploy job succeeds, runs `cut-releases.ts
   publish`, which creates each planned release, and with it its
   `v<version>` tag, from that commit's own PR body. Falls back to
   `--generate-notes` where the section is missing, and skips any version
   already released. It runs on a GitHub App token minted in that job,
   never `GITHUB_TOKEN`; the job checks out only `scripts/release` and
   `scripts/util` and installs nothing
   ([The publish token](scripts/release/README.md#the-publish-token)).

Step 4 is what makes a range of several releasing commits correct (a
cancelled or failed run leaves its commits to the next): one deploy at
HEAD, and one tag and release page per releasing commit, so no
intermediate version's notes are dropped. See `scripts/release/README.md`.

Required repository secrets:

- `CLOUDFLARE_API_TOKEN` — token scoped to: Account → Workers
  Scripts:Edit; Zone → Workers Routes:Edit + DNS:Edit (on the
  `stellata.xyz` zone, so wrangler can manage the proxied apex
  record from `wrangler.toml`'s `custom_domain = true`).
- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account hosting the
  Worker.
- `RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY` — the client ID and
  a private key of the GitHub App that step 4 publishes as. The App is
  installed on this repository with repository permissions Contents:
  Read and write, Workflows: Read and write, Pull requests: Read-only.

## After a release

- Verify `https://stellata.xyz` serves the new version (visible in the
  homepage footer, and at the bottom-right of the About modal at `/app`).

## Manual release (fallback)

If the workflow needs to be bypassed (e.g. infrastructure outage), run
the same three steps by hand, on an up-to-date `main` with tags fetched:

```sh
node scripts/release/cut-releases.ts plan --out plan.json     # touches nothing
node scripts/release/cut-releases.ts tag --plan plan.json     # local tags, so the build reads the new version
pnpm run deploy
node scripts/release/cut-releases.ts publish --plan plan.json
```

`plan` walks from the commit of the newest release tag reachable from
`--head` (default `HEAD`); `tag` and `publish` act on the plan it wrote,
because once `tag` has run the newest reachable release is one it made. A commit already tagged keeps its version and an already-released
version is skipped, so re-running after a partial failure is safe.
