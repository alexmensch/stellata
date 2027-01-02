# Reason codes — closed, append-only, generated

Every lineage row's `code` comes from one list: each stage declares its
codes, and `data/lineage/reason-codes.tsv` is generated from those
declarations. The row contract the codes sit in is [../README.md](../README.md#row-contract).

## Files in this area

```
scripts/catalog/lineage/reason-codes/
  reason-codes-pure.ts           stageCodes: a stage's codes, the live ones
                                 a line can carry typed apart (`liveCode`
                                 looks one up as a count-block key), with
                                 their effect, role, status and dates;
                                 outcomeCode, refusalCode and
                                 admissionCode, the declaration shapes;
                                 retired, a retired code's status and day;
                                 taggedCodes, one code per tag of a closed
                                 set, underscores as dashes (kebab), over
                                 codeEntries, codes built from a list with
                                 each declaration's own type kept;
                                 StageCounts, a stage's count block type;
                                 codeCount, a count block read by live
                                 branch (LiveBranchOf), as each stage's log
                                 summary reads it; withParams, a code's
                                 param declarations, and CodeParams, the
                                 param type a branch's rows carry, derived
                                 from them (#declared-params).
  code-params-pure.ts (+ test)   textParam, decimalParam, enumParam and
                                 optional, the param declarations;
                                 paramPerName, one of them under each of
                                 several names, and textParams and
                                 optionalTexts, it for text;
                                 ParamValues, the type one derives;
                                 declaredParams, the check and order
                                 stageRow applies.
  reason-code-list-pure.ts       reasonCodeList, the generated list;
                                 appendOnlyViolations; undeclaredNewCodes.
  reason-codes-tsv.ts            REASON_CODES, the list's codec;
                                 parseListedCodes, an older copy read by
                                 its own header; listedCodesAtMergeBase,
                                 the copy main last shipped.
  reason-codes-outputs.ts        REASON_CODES_OUTPUTS, the generator's
                                 output declaration.
  generate-reason-codes.ts       `pnpm run lineage:codes`, over
                                 ../lineage-stages.ts.
  reason-codes.test.ts           The list equals its generation, is
                                 append-only against the merge-base, and
                                 every code new since it declares params;
                                 CONVERTED, the stages whose live codes
                                 all declare them.
```

## Declared params

A code declares its `params` at runtime beside its description
(`withParams(outcomeCode(…), { absmag: decimalParam(4), clamp:
optional(enumParam(RADIUS_CLAMPS)) })`): each param's name, its type — free
`text`, never empty, a `decimal` written to a fixed number of places, or an
`enum` over a value list — and whether it is optional. **A param with no value
is left out, never written `''`**, so the build store holds it as NULL
([Physical layout](/src/catalogue-interface/format/README.md#physical-layout)). A param name is lowercase
snake_case, which `withParams` checks. That declaration is the one owner:

- **The TypeScript type derives from it.** `CodeParams<typeof CODES, B>` is
  the object a branch's rows carry, an enum param typed as its value union,
  an optional one as an optional key; a stage writes no param type by hand.
  `stageRow` takes that type for its params in a stage whose every live code
  declares them (`DeclaresAllParams`), and any params in another;
  `rowParamsAs` reads a row back under it.
- **`stageRow` enforces it.** A row of a code that declares params is
  refused for an undeclared, missing or ill-typed param, naming its code and
  key, and its params are written in declaration order, so one payload has
  one text by construction.
- **The build store's lineage tables are to be generated from it**
  ([One owner per fact](/src/catalogue-interface/architecture/README.md#one-owner-per-fact)).

A code with no params declares `{}`. A code without `withParams` declares
nothing, and `stageRow` writes its params as given. A retired code needs none,
since no build writes it. Stages are converted one by one: `CONVERTED` in
`reason-codes.test.ts` names those done, and holds each one's rows typed by its
declarations. A code a line can
carry that the merge-base list does not hold must declare its params, even
in an unconverted stage: `reason-codes.test.ts` fails it
(`undeclaredNewCodes`). Admission codes are exempt.

## The rules

- One code per outcome-producing branch: two records with one code were
  decided for the same reason by the same code path. Per-instance detail goes
  in `params`, never the code.
- Each stage declares its codes in its own module as `stage.rule-branch`
  (`stageCodes`), and `../lineage-stages.ts` lists every stage. The committed
  code list, `data/lineage/reason-codes.tsv`, is generated from those
  declarations by `pnpm run lineage:codes` and checked by CI
  (`reason-codes.test.ts`), never hand-edited.
- A Python stage, with no compiler to force the mapping, declares its codes
  in a small data file beside it that the generator also reads, and a
  Python test checks that every outcome value it can emit maps to a row.
- An entry carries the code, its stage, its declared effect (removal and
  re-bind codes: retire, park or merge; `none` for every other code), its
  role — `outcome`, or `refused` for an alternative the stage weighed and
  rejected (`refusalCode`, whose effect is always `none`) — a
  one-line description, `added` — the day the author added the code — and
  its status — `live`, `retired` or `historical`, declared beside the code as
  a closed union, a retired one with the day it was retired
  (`retired('2026-12-28')`). Historical codes carry legacy causes and are
  never mapped onto live ones.
- **Dates are declared, never read off the clock or git.** The author writes
  both beside the code, so the list is a function of the declarations alone.
  Codes built from a set of tags take one date per tag, as a `Record` over
  the set (`taggedCodes`' third argument), so a tag the set gains does not
  compile until it states its own. A set computed at run time, whose type
  spells more than it holds, goes through `exactDates`, which throws on
  import for a tag with no date or a date with no tag. The commit behind a code:

  ```bash
  git log -S$'<code>\t' -- data/lineage/reason-codes.tsv
  ```

  That finds the addition; the tab keeps out longer codes that start the
  same. A retirement edits the row in place, so `-G$'^<code>\t'` finds it,
  among every other commit that changed the row.
- An **admission code** (`admissionCode`) names why an object entered the
  registry — a `mint` or `reinstate` event's code, a minted row's `route` —
  and is never a row's own code: `stageLineageLine` refuses a row carrying
  one, and it is no key of the stage's count block. Listed in the `outcome`
  role. Allocation's `allocation.mint.*` codes are admission codes.
- Codes are added and marked retired, never edited or reused. A behaviour
  change — the rule now picks different records — mints a new code; a fix
  that leaves the picked set unchanged keeps its code. CI diffs the
  generated list against its merge-base copy and fails if any code there is
  missing, renamed, or has a changed stage, effect, role, description or
  date, or a status moving any way but live to retired. The copy is
  read by its own header (`parseListedCodes`), so the dates are compared from
  the first copy that carries them.
- No placeholder codes. A stage gets its real codes before any change
  orphans a SID through it; an `*.unrecorded` code would be written into
  append-only `events.tsv` for good.
