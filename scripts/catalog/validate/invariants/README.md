# Catalogue invariants

Whole-catalogue rules the shipped artifacts must satisfy. Each catalogue
rule is checked over every record by one test that names every violating row
and pins their count; the build rules guard the build that produces them. A
catalogue bug found by eye on one star is one row of a rule's count, and a
fix is judged by that count across the catalogue, not by the one star.

The hooj stage epics group work by the pipeline stage that does it; these
rules group it by what is broken, so a recurring cause shows as one count
instead of several beads in several stages' vocabularies.

## Files in this area

```
scripts/catalog/validate/invariants/
  README.md          This design: the rules, their counts, where each test
                     lives, how a bug is filed against one.
  violations-pure.ts The shared module: Violation, pairKey, the file's one
    (+ test)         text form (formatViolations, parseViolations) and
                     diffViolations, matching rows on key, subject and
                     reason.
  violations-file.ts A rule's committed file: committedViolations, and
                     writeViolations under UPDATE_SNAPSHOTS=1.
  separation-pure.ts Rule 4's rows over its inputs (separationViolations).
    (+ test)
  separation-inputs.ts
                     Rule 4's inputs read off the built artifacts.
  separation.test.ts Rule 4 against public/ and build/: diff and pin.
  separation.tsv     Rule 4's violations file.
```

Each catalogue rule's test lands here with its test bead
([The rules](#the-rules)); the shared shape is
[How a rule is counted](#how-a-rule-is-counted). Build rules' tests sit
beside the pipeline they constrain.

## Two kinds of rule

- **Catalogue rules (1–6)** are about records. Each counts violating records,
  or pairs of records, in the built artifacts, and pins that count.
- **Build rules (7–8)** are about the build, not any one record. Each is
  checked by its own test beside the pipeline it constrains, with no
  per-record count.

## How a rule is counted

Every catalogue rule has one **violations file**,
`scripts/catalog/validate/invariants/<rule>.tsv`, committed: one row per
violating record or pair, keyed on the record's SID (or the pair's two SIDs,
in byte order), with a subject naming the stated fact it was measured against
where one record or pair answers to several (empty otherwise), the reason code
and the measured values that make it a violation. Rules share one pure module
for the file's text form and its diff (`violations-pure.ts`); each rule adds a
module reading its inputs off the built artifacts, a rows function over them
and a test. The files are written by the tests' update mode
(`UPDATE_SNAPSHOTS=1 pnpm vitest run <test>`, through `writeViolations`), never
by a pipeline step: a step
with committed outputs would be gated a second time by the pipeline's
committed-output check
([`--verify-committed`](../../../pipeline/README.md)), so the test stays
the one gate.

The rule's test recomputes the rows from `public/` and:

1. fails on any row the committed file does not carry, naming it — a new
   violation never lands silently;
2. fails on any committed row no longer produced, naming it — a fixed
   violation is struck from the file in the change that fixes it;
3. pins the file's row count with `toBe(N)`. A change that removes one
   violation and adds another moves no count but fails on step 1.

A fix only ever strikes rows. A row is added only by a change that:

- widens what the rule can see — a deeper pull, new WDS rows, a check
  extended to a case it missed. A widened sweep finding more is new coverage,
  not a regression; or
- moves stars onto better measurements, so a pair crosses its allowance or is
  newly drawn.

Either way its PR says how many rows it adds and why.

The file is the review surface: a diff to it names every row a change fixed
or broke. A count says a number moved; the file says which rows moved it,
which is the reason [Invariants](../../lineage/invariants/README.md) gives
for never pinning a count alone.

**One count per rule.** A pinned non-zero count elsewhere that measures the
same violation retires into the rule's file when its test lands (each rule
says which). A zero-pin tripwire on one stage's cause — a lineage invariant
that fails the build the moment that cause appears — stays: it names the
stage, and the rule's file names the record.

**Keyed on SID, never on record index.** Records sort by apparent V, so any
membership change re-sorts the array
([Record order](../../../../src/catalog-format/record/README.md#record-order)).

**A system** is one WDS root as `multiples.tsv` groups it. The star-groupings
design (`stellata-jwh4.1`) re-scopes this; the counts that read it (rules 2,
4, 5, 6) are re-pinned deliberately when it lands.

## The rules

Counts named below are the partial measures that exist today, from
`build-catalog-expected.json` and the test constants named. Each rule's own
count is pinned by its follow-up bead at the build its test first runs on.

### 1. No physical star is drawn twice

One Gaia source, one record; one star's light, one drawn point.

- **One violation:** a pair of drawn records that are one star where no
  shared identifier reveals it: a record bound to no source whose position
  and brightness are a source another record already draws (the unnamed
  magnitude-term row left behind when a named record binds the wrong star of
  a pair). Two records bound to one Gaia source share an identifier, so rule 3
  counts them; this rule's check leaves out every pair that shares a binding,
  and a test in the shared module holds that no pair is a row of both.
- **Reads:** `catalog.bin`, the membership manifest (each record's binding).
- **Folds in:** none retires. `naming-duplicates.tsv` is a label finding, so it
  belongs to rule 3. The overlap gate
  ([Overlap gate](../../overlap/README.md#overlap-gate),
  <!-- count:build-catalog/overlap.inside -->3<!-- /count --> named pairs)
  stays as the overlap stage's tripwire. It counts stars drawn inside one
  another, which is a different fact: any of its pairs that is one star twice
  is also a row here. `validate:record-parity`'s "a SID two records carry"
  stays an identity check.
- **Test bead:** `stellata-hooj.62.2`.
- **Mechanism beads:** none filed.

### 2. Light is conserved

A system's components sum to the light measured for it, none is brighter than
the blend it was split from, and no light is counted twice.

- **One violation:** a system whose components' summed flux differs from the
  blended measurement by more than its error, either way — a shortfall is
  light lost unless the missing component ships as a record carrying no
  light — or a component brighter than its blend, or a blend's light drawn on
  a record whose components are drawn as well.
- **Reads:** `catalog.bin` (V per record), `multiples.tsv` (the blend each
  component was split from), the manifest.
- **Folds in:** promotion's zero-pin on `brightness.anchor-collocated` stays
  as a tripwire. No non-zero count exists today. The error allowance is set
  from the measured distribution when the test lands, never picked.
- **Test bead:** `stellata-hooj.62.3`.
- **Mechanism beads:** `stellata-hooj.44.4` (no component ships a value
  measured for its blend).

### 3. Each identifier names one component, or is marked a blend

Each HD, HR, HIP and Gaia number names exactly one component. Where the
issuing catalogue measured an unresolved blend, the number names the system
instead: it ships on the primary, marked as the system's, and no curated
listing moves it to a secondary.

- **One violation:** an identifier carried by more than one record and not
  marked as the system's, or an identifier on a record that the order of
  witnesses places on another record
  ([§ 9](/docs/catalog-driver.md#9-settling-a-disputed-fact-and-testing-a-rule-before-building-it)).
  Where the order's measured ranks are silent and the curated listings
  disagree, nothing decides which star carries the number: the record ships
  as it is and is a row of rule 3's file with the reason code `undecided`, counted in
  its pin and told apart from violations by that code, until a measurement
  settles it.
- **Reads:** `catalog.bin` with its search index (HD and HR resolve there),
  `multiples.tsv` (per-component HIP and HD), the manifest.
- **Folds in:** retires the HD, HR and HIP rows of `naming-duplicates.tsv`.
  Two zero-pins stay: `KNOWN_HIP_ROUNDTRIP_VIOLATIONS` (no promoted companion's
  HIP resolves to another record) and the corpus-wide "no two corpus records
  share a HIP" check. `HELD_MOVES`
  (`scripts/catalog/simbad/simbad-tyc-hd-parse.test.ts`) stays as the
  close-pair HD rule's own list: it names the moves a curated row holds back,
  not violations. The binding audit's `arbitration_skipped_no_reference`
  stays a tally of conflicts it left unsettled
  ([Binding audit](/scripts/binaries/resolve/binding-audit/README.md)); each
  leaves one Gaia source on two components, so each is also a row here.
- **Needs first:** a blend mark on the record format (`stellata-hooj.62.11`).
  Until it exists, every shared number counts.
- **Test bead:** `stellata-hooj.62.4`.
- **Mechanism beads:** `stellata-hooj.46.4` (close pairs whose cross-index
  gives the sibling's HD/HR), `stellata-hooj.17.11.10` (one calibrated
  probabilistic cross-match replaces the component, identity and position
  witnesses).

### 4. Each component sits within its stated separation of its own anchor

- **One violation:** a component record whose drawn offset from the anchor of
  its own pair (not another component of the system) disagrees with the
  pair's stated separation — R(epoch) from the orbit where one is drawn,
  else the WDS separation at its epoch — by more than the allowance. The
  offset is 3D, since the camera can sit anywhere: a pair split in depth is a
  violation even when its projected separation is right. A WDS separation is
  measured on the sky, and the true separation is larger by a factor the
  orientation hides, so the WDS half bounds depth by the pair's combined
  distance error rather than by the separation.
- **Allowances** (owner A1–F1, `stellata-hooj.62.6`). Neither measured
  distribution has a gap, so each allowance is the resolution of what is
  compared, and the float32 resolution of two stored positions (one ulp per
  axis at the larger coordinate, `offsetResolutionPc`) is in every one:
  - **Orbit pairs**, every `binaries.bin` relation `keplerRelationParams`
    passes: the baked offset against R at `sep_pa_epoch_jd`, float32 only.
    A collocated bake counts, whatever its tier (`orbit.collocated`); any other Tier-2 pair, whose
    direction is a convention, is judged on its distance from the primary
    alone (`orbit.distance`). R itself is then held to the pair's WDS measure
    (`orbit.wds`), wherever the companion is drawn: a Tier-1 orbit whose offset
    on the sky at the WDS epoch lies further from the printed ρ and θ than half
    a printed step of each (`WDS_SUMM_RHO_STEP_ARCSEC`,
    `WDS_SUMM_THETA_STEP_DEG`). A companion placed by its orbit agrees with that
    orbit by construction, so this check is the one that can fault the orbit.
  - **WDS pairs**, every other pair `build/catalog-pair-ends.json` draws
    both ends of, positions moved by their own velocities to the WDS epoch.
    On the sky (`wds.sky`): half the summary's printed ρ step
    (`WDS_SUMM_RHO_STEP_ARCSEC`, `/scripts/wds/`). In depth, measured as the
    two members' distance difference: d·(sec θ − 1) for the drawn sky angle
    θ (`placementSpreadPc`), the spread between placing a companion on the
    sphere and on the tangent plane at the primary's distance, plus: a secondary
    with its own parallax gets `RADIAL_SEPARATION_SIGMA` times the pair's
    combined own-parallax distance error (`wds.depth`), read from
    `build/own-distance-errors.tsv`, which `build:catalog` writes for every
    record ([A record's own parallax](../../distance/parallax/README.md#a-records-own-parallax));
    a primary with none contributes nothing; a secondary
    with none has no measured depth and gets float32 only
    (`wds.depth-unmeasured`). A pair-end record the file lacks throws.
- **Reads:** `catalog.bin` positions and velocities, `binaries.bin`
  relations and elements, `build/catalog-pair-ends.json`, `multiples.tsv`
  separations, position angles and epochs, `build/own-distance-errors.tsv`.
- **Folds in:** nothing retires. The overlap gate's named pairs
  ([Overlap gate](../../overlap/README.md#overlap-gate)) stay as the overlap
  stage's tripwire: two stars drawn inside each other may each still sit at
  their stated separation from their own anchor.
- **Test:** `separation.test.ts`, which also holds a few named pairs drawn at
  their stated separation (`HELD_PAIRS`).
- **What the rows are.** Promotion [places a companion](../../companions/placement/README.md#position)
  by its own fit, else off its pair's primary by the orbit or the WDS
  separation. An `orbit.offset` row is an orbit that disagrees with the
  secondary's position fit, in depth where the fit has none, or with the WDS
  separation that [outranked it](../../companions/placement/README.md#an-orbit-against-a-wds-separation);
  a `wds.sky` row is a WDS separation the two positions do not reproduce; and an
  `orbit.wds` row is an orbit WDS contradicts: attached to the wrong pair,
  turned by 180°, or finer than WDS prints.
- **Mechanism beads:** `stellata-hooj.44.5` (every baked component position
  comes from its own witness relative to its own anchor).

### 5. One system shares one distance and one velocity

Within errors, every member of a system sits at one distance and moves with
one space velocity, plus orbital motion.

- **One violation:** a member whose distance differs from its system's by more
  than the combined error, or whose proper motion or radial velocity differs
  by more than the errors plus the orbital speed its separation allows.
- **Reads:** `catalog.bin` (positions, proper motions, radial velocities),
  `multiples.tsv` (membership).
- **Folds in:** coherence draws each pair's records at the distance their
  `multiples.tsv` rows state
  ([System distance coherence](../../multiplicity/README.md#system-distance-coherence)),
  so the first candidates this count measures are the parallaxes the placement
  leaves out (`system-placement.left-out`).
- **Test bead:** `stellata-hooj.62.7`.
- **Mechanism beads:** `stellata-hooj.47.3` (one fit-trust verdict per
  source).

### 6. A hierarchy is physically possible

Physically possible means dynamically stable, not merely non-crossing.

- **One violation:** a pair whose stars' radii sum to more than its periastron
  distance, or a pair carrying more than one drawn orbit, or a hierarchical
  triple whose outer periastron falls inside the stability limit of
  [Mardling 2001](/data/papers/index.md#mardling2001) (eq. 90, with its
  inclination factor), below which one body escapes. Contact binaries sit
  near the radius limit and shipped radii derive from absolute magnitude, so
  the allowance on radii is set from the measured distribution when the test
  lands, never picked.
- **Reads:** `binaries.bin` (relations, elements), `catalog.bin` (radii).
- **Folds in:** nothing measures it today.
- **Test bead:** `stellata-hooj.62.8`.
- **Mechanism beads:** none filed.

### 7. Output does not depend on input row order (build rule)

Reversing the row order of any build input, within whatever order the input
leaves undefined, leaves every output byte-identical.

- **Test:** beside each pipeline's own build test, one reversal per input
  file. The binaries NSS reversal in `scripts/binaries/build-binaries.test.ts`
  is the shape and the only one today.
- **Count:** computed, never listed by hand: each step's input files as the
  pipeline derives them ([Step table](../../../pipeline/step-table/README.md),
  `scripts/util/sources/declared-inputs.ts`), less those a reversal test
  covers, shrinking to none. A reversal test names its input by the input's
  own source constant, passed to one shared reversal helper, so coverage is
  the set of constants the helper was called with — never a list of names.
- **Test bead:** `stellata-hooj.62.9`.
- **Mechanism beads:** `stellata-hooj.43.6` (every binaries input survives a
  file-reversal test). The catalogue's inputs have none filed.

### 8. Every pull requests what its consumers read (build rule)

A data pull's request covers every row a consuming stage looks up, so no
stage meets a missing row it then treats as "not measured".

- **Test:** a zero-pin lineage invariant in each consuming stage
  ([Invariants](../../lineage/invariants/README.md)), as membership's
  `binding.unweighed-no-pulled-row`, classic-IDs' `unweighed-no-pulled-row`
  and placement's `distance.bailer-jones-absent` already are.
- **Count:** computed, never listed by hand: the pull → reading-step edges
  the step table derives, less those a zero-pin lineage invariant covers,
  shrinking to none. Each such invariant declares, beside itself, the source
  constant of the pull it guards; coverage is read from those declarations.
- **Test bead:** `stellata-hooj.62.10`.
- **Mechanism beads:** none filed.

## Filing a bug against a rule

A catalogue bug found by eye is checked against the rules before it is filed.

- **It is a row in a rule's file:** file it under its stage epic as the
  `stellata-hooj` epic's description says, `related` to the rule's test bead,
  and `caused-by` the mechanism that drives the count down once one is
  identified (the `code-craft` skill's Bug classes). Its fix strikes the row.
- **It breaks a rule but is not a row:** the rule's check misses it. Fix the
  check first, then the bug arrives as a row.
- **It breaks no adopted rule:** file it as usual. A third instance of one
  shape is the case for a new rule, which is added here.
