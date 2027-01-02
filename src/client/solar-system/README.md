# Solar-system layer

When a focusable star carries a planet system, Stellata renders the
planets as lit spheroid meshes (with a reflected-glare billboard) at
their heliocentric positions, faint orbit rings on the host's orbital
plane, and (Sol only) the heliopause boundary as a translucent
asymmetric shell. Sol is the only populated host so far; the framework
is deliberately generic so the future exoplanet epic (`stellata-bk5`)
can plug in without changing the renderer.

This folder owns the **system contract** — what a planet system is,
which bodies exist, their SIDs, the reflected-light magnitude model
every renderer shares, and the local-depth activation decision.
Rendering, ephemerides, and the clock live in the subfolders.

## Subfolders

- `planets/` — the body field (per-body state the glare packs from) and
  the close-range spheroid mesh LOD, rotation elements, inter-body
  shadows, ring systems (annulus + the ring share of appMag), per-body
  labels. Their graphs are `../webgpu/solar-system/`.
- `atmosphere/` — first-principles single-scattering airlight for Venus,
  Earth, Mars, and Titan; the integrator and its CPU mirror.
- `materials/` — which surfaces the family asks for, and the neutral
  contract they arrive through. The layers keep their CPU logic and take
  a material through that contract, so the shader side moves alone.
- `time/` — simulation time `t`, the `VirtualClock` behind
  `Stellata.getT()`, the UT readout, and the transport scrubber widget.
- `ephemerides/` — planet + moon position resolvers (frozen JPL Horizons
  element tables across 1900–2100, the [Standish 1992](/data/papers/index.md#standish1992) series outside them),
  orbit-descriptor breadcrumbs, the orbit-ring layer, and the frozen
  Horizons truth corpora.
- `heliopause/` — Sol's heliopause boundary shell.
- `probes/` — the five Sun-escape deep-space probes: trajectory sampler,
  fixed-size markers, traversed trails, labels, and the `probe` focus
  kind's geometry. Sol-anchored and ICRS throughout — deliberately not
  funnelled through the planets' ecliptic-local pipeline or their
  reflected-light magnitude model.

## Files in this area

```
src/client/solar-system/
  planet-system.ts                Planet / PlanetSystem contract.
                                  hasPlanets + getPlanetSystem; SOL_PLANETS
                                  table (eight majors + Pluto) + SOL_MOONS
                                  table (18 major moons) + the SOL_BODIES
                                  concatenation. Also carries the
                                  PlanetAtmosphere rows (atmosphere/README.md;
                                  per-body optical-depth sources in
                                  docs/science-solar-system.md).
  sol-object-sids.ts              SOL_OBJECT_SIDS — hand-written key →
                                  frozen Stellata ID pins (Sun + planets +
                                  moons + probes). See README.md#sol-system-sid-pins.
  planet-system-membership.ts     Planet-system implementation of the
                                  kind-generic system-membership contract
                                  (../system-membership/README.md), one
                                  hierarchy level per target: host →
                                  planets, planet → its moons, over
                                  PlanetBodyField.isCollapsedOntoParent
                                  verdicts. Covers exoplanet hosts as
                                  soon as bk5 attaches them.
  phase-function.ts (+ test)      Lambertian + empirical phase
                                  functions + phaseRatioToLambert
                                  (mesh phase scalar). Pure helpers.
  local-cluster.ts                SolarSystemCluster — per-frame local-
                                  depth-pass membership + bracket
                                  spheres; owns the "system is locally
                                  active" decision. See
                                  ../local-depth/README.md.
  local-cluster-pure.ts (+ test)  Activation predicate + orbit-ring
                                  extent radius, pure. Vitest-pinned.
  solar-system-wiring.ts (+ test) SolarSystemWiring — the shell's
                                  `solarSystem` namespace. Owns the orbit
                                  rings and the cluster, feeds the rings each
                                  'planetSystem' change, and builds the
                                  orbit-ring, planet-mesh and cluster
                                  registry entries plus `planetRate`.
  first-load.ts (+ test)          Canonical no-URL first-load view: Earth
                                  from 8.8 million km, orbit-locked.
```

## Data model

`planet-system.ts` defines the contract every host's planet system
satisfies:

- `Planet` — name, equatorial radius (km; the mean for a body with no
  `flattening`), semi-major axis (AU),
  eccentricity, type (`rocky` / `gas_giant` / `ice_giant` / `icy`),
  representative RGB colour — **linear**, and the eight
  index-calibrated moons take theirs from the same measured target their
  texture is calibrated to, at their own unchanged luminance
  ([Colour fidelity](/data/textures/README.md#colour-fidelity--index-anchored-calibration); pinned by
  `tests/integration/texture-colours.test.ts`). Every other row is still
  hand-picked. Optional `parentName` marks a body that
  orbits a planet rather than the host star (a moon); optional
  `gravParamGM` (km³/s²) is carried by moon parents so a moon's period
  derives from its parent's mass, not the host star's.
- `PlanetSystem` — host star catalog index, `planets` array,
  optional `positionsAt(t, out)` resolver writing 3 doubles per planet
  in the host's local orbital-plane frame, optional
  `orbitGeometryAt(t)` (live per-body ring geometry) for the
  orbit-ring renderer, and `orbitGeometryOfAt(bodyIdx, t)` — the same
  geometry for **one** body. **Those two come as a pair off one per-body
  builder, never one without the other.** A caller wanting a single
  body's orbit plane (`orbitPlaneNormalOf`, feeding the attitude
  indicator's ORB frame every rendered frame) must take the per-body
  form: the array evaluates every body in the system, which for Sol is
  the lunar theory plus 17 Kepler solves, to answer about one. Both
  fields are optional, so a host offering only the array silently loses
  ORB rather than failing.

Sync probe: `hasPlanets(solIndex, idx)` — currently hardwires "planets ⇔ Sol".
Async resolver: `getPlanetSystem(solIndex, idx)` returns the system or
`null`. The Promise wrapper is intentional so `bk5` can lazily fetch
per-host JSON shards without changing the call sites.

`SOL_PLANETS` is the eight major planets + Pluto with constants
sourced from NASA Planetary Fact Sheets (radii) and JPL DE440 (mean
elements at J2000). Pluto's radius is [Nimmo 2017](/data/papers/index.md#nimmo2017)'s, from New Horizons
images; its colour and albedo are from New Horizons reconnaissance.
See [Solar system](/docs/science-solar-system.md#solar-system) for the citation rationale.

### Bodies: planets and moons are one array

`SOL_MOONS` is the 18 major moons as `Planet` entries: Earth's Moon;
the four Galileans; seven Saturnian moons; five Uranian moons; and
Triton. Physical props (`MOON_PHYSICAL`) live next to `SOL_PLANETS`;
orbital `a`/`e` are read from `MOON_ELEMENTS`
(`ephemerides/moon-ephemeris.ts`) by name so they have a single source
of truth. Scope + citations in [Moons](/docs/science-solar-system.md#moons).

Those `a`/`e` fields stay display-only for every moon, and for Earth's
Moon the whole element row is: it is positioned by a truncated ELP
series rather than a Kepler solve, and its orbit ring comes from the
osculating ellipse through that series' state. Every body's ring
geometry additionally carries the body's own eccentric anomaly, so the
polyline starts a vertex on it — [The polyline starts a vertex on the body](ephemerides/README.md#the-polyline-starts-a-vertex-on-the-body).
[Moon ephemeris](ephemerides/README.md#moon-ephemeris)
carries the why — a fixed ellipse cannot place an
eclipse.

`SOL_MOONS` is **not** part of `SOL_PLANETS`; the two concatenate into
`SOL_BODIES` (the nine planets then the 18 moons), which is what
`getPlanetSystem` returns as `planets`. The body field, mesh layer, and
every interaction contract iterate that one array, so a moon inherits
Target / focus / click / POI / hover / search as an ordinary body — no
moon-specific path. `solPositionsAt` writes positions in `SOL_BODIES`
order (planets first). Every moon carries IAU rotation elements
(`MOON_ROTATION_BY_NAME` in `planets/rotation/rotation-elements-pure.ts`) —
tidally locked, so each `Ẇ` equals the orbital mean motion (test-pinned
against `MOON_ELEMENTS`) and the same face keeps toward the parent.

## Sol-system SID pins

`sol-object-sids.ts` maps each Sol-system object that carries no catalog
record or artifact of its own — `sun`, `mercury` … `pluto`, the 18 moons
`moon`, `io` … `triton`, and the five probes `pioneer10` …
`newhorizons` — to its frozen Stellata ID ([§ 7](/docs/sid.md#7-storage--sid-in-every-artifact)). This
hand-written table is their runtime SID source, feeding two resolver
domains: `planet` (moons reuse the `planet` kind — a moon is a
planet-domain object under the resolver) and `probe` (`kind=probe` in
the ledger, keyed on the mission roster id). The values are frozen
ledger sids minted from `data/sid/sol-objects.tsv`;
`/tests/integration/sol-object-sids.test.ts` imports the ledger and asserts each entry
matches (tests import, never redefine), covers exactly the mint list,
pins a sid for every `SOL_BODIES` runtime body and every
`PROBE_MISSIONS` entry, and asserts the probe rows carry ledger kind
`probe` rather than `planet`. `sol:sun` rides the Sol **catalog** record
via a same-as edge, so that record's in-record sid and
`SOL_OBJECT_SIDS.sun` are the same integer by construction.

## Reflected-light magnitude model

`/src/astro-core/perceptual-magnitude.ts` (the per-body apparent-magnitude
model, shared with the build pipeline) + `phase-function.ts` are the CPU side of the
shared reflected-light model; `webgpu/solar-system/planet-glare-tsl.ts`
carries the GPU mirror. Both must stay in step — the pure helpers are vitest-pinned
and the full-Moon calibration (−12.7) anchors the underlying flux.

### Apparent-magnitude formula

For a planet of geometric albedo `p` and disc radius `R`, with
the viewer at distance `d_vp` from the planet and the host at `d_hp`
from the planet:

```
m_host_at_planet = M_host + 5·log10(d_hp / 10pc)
m_planet         = m_host_at_planet
                 − 2.5·log10( p · (R/d_vp)² · φ(α) )
```

**`R` is `planets/spheroid-pure.ts:discRadiusKm`, never `radiusKm`**: the
radius of the circle with the area of the spheroid's projected disc seen from
the viewer's latitude β above the body's equator,
`R_eq·(sin²β + (1 − f)²·cos²β)^¼`, with β taken against the pole the mesh is
posed on. Equator-on that is `R_eq·√(1 − f)`, the radius
[Mallama 2017](/data/papers/index.md#mallama2017) Eq. 4 defines `p` against (Saturn's
"average disk radius … 57,240 km including oblateness"). The paper states it
for Saturn only; its Table 3 reference V and Table 6's solar V through Eq. 4
with this radius reproduce Table 7's V albedos for all eight planets to three
decimals, where the equatorial radius misses Jupiter by 0.035 and Saturn by
0.049. Pole-on it is the full `R_eq`. The resolved mesh needs no such term:
it draws the true spheroid, whose projected area is this disc from every
latitude, so the glare→mesh hand-off holds its flux from any vantage. A fixed
equator-on radius would leave a pole-on viewer a step of
`2.5·log10(1/(1 − f))` mag at the hand-off — Saturn 0.11, Jupiter 0.07.

The radius is camera-dependent, so it rides the glare's per-frame data
(`iDyn.z`, [The glare packs](../webgpu/solar-system/README.md#the-glare-packs)),
written by `PlanetBodyField` for every body of an in-range host each frame;
the glare's on-screen size reads `R_eq`, the radius the mesh's presence band
reads.

The viewer→host distance cancels out of the physical formula and must
not appear in either the shader or the CPU mirror: observe mode parks
the camera exactly at the host, so any `d_vh` term evaluates `log(0)`
there and kills every planet of the focused host (the
planets-invisible-in-observe regression).

`α = ∠(viewer–planet–host)` is the phase angle and `φ(α)` is
the per-body phase factor — a published empirical polynomial
`10^(−ΔV(α)/2.5)` inside each body's fitted α range, anchor-
scaled Lambertian past it (Lambert(α) × poly(αmax)/Lambert(αmax) so
brightness stays continuous and each planet's empirical character
extends past αmax instead of snapping to a uniform Lambertian
sphere), pure Lambertian `(sin α + (π − α)·cos α)/π` for bodies
without published curves. Every curve is the body's **globe** anchored on
its α=0 geometric albedo, so `c0 = 0` throughout — a ring system's share
rides its own joint α/ring-tilt law
([Ring photometry](planets/rings/README.md#ring-photometry--the-unresolved-magnitude)), never `c0`. [Mallama 2017](/data/papers/index.md#mallama2017) gives
polynomials for Mercury, Venus, Mars and Jupiter and a table for Earth;
Saturn's globe is [Mallama 2018](/data/papers/index.md#mallamahilton2018) Eq. 12. Earth's Moon takes the
classic lunar phase law in the same polynomial form (`MOON_PHASE`, the
only moon with a curve measured across the phases a camera can occupy).
Uranus, Neptune, Pluto,
every other moon and every exoplanet take the Lambertian fallback —
[Planet phase functions](/docs/science-solar-system.md#planet-phase-functions) says why for
each. Verified Jupiter values (under Lambert):
−2.7 from Earth at opposition, +5.2 from ~150 AU outside the
heliopause, +21 from α Cen at 1.34 pc.

### Per-host distance cull

Closed-form bound on the visibility distance for the brightest
planet of an attached host:

```
d_cull = 10 pc · √(p · (R/a)²) · 10^((uCullMag − M_host) / 5)
```

where `(R/a)` for the brightest body (proxy for "roundtrip flux")
makes the formula geometry-independent, folded with each body's
brightest attainable phase, ring-tilt boost and pole-on disc — MAXIMA, or a Saturn
parked near a ring-plane crossing would be culled at a distance it
becomes visible from once the rings open.
`PlanetBodyField.setCullMag` recomputes the cache on every instrument
change; the bound is static in the EV trim and in adaptation, so it
never moves per frame.

**The maximum is taken over every body, and for Sol that is a moon.**
`a` is each body's own `semiMajorAxisAu`, which for a moon is its orbit
about its PARENT rather than its distance from the host — so `R/a` is not
a roundtrip-flux proxy for a moon at all. Io takes the bound at ~0.48 pc
(98 956 AU), 52× what Jupiter alone would give (~1900 AU at the unaided
eye's cull bound of 10.56); Saturn ranks 21st, so its ring-tilt boost
never reaches the bound. Still conservative — nothing is culled that
should draw, and any non-Sol focus (nearest star 1.3 pc) does still
collapse Sol's bodies past it — but on a much thinner margin than the
Jupiter figure suggests. `stellata-2f6.62`.

## Local activation

`local-cluster.ts` (`SolarSystemCluster`) owns the per-frame "this
system is locally active" decision and the bracket spheres that define
the local depth pass's near/far range. While active, the planet
layers collapse their main-pass instances and render through the
mirror draw inside the bracketed pass, where the mesh writes depth —
see `../local-depth/README.md` and [Planet mesh LOD](planets/README.md#planet-mesh-lod).
The probe marker field and trail layer follow the same flip
([Which pass draws them](probes/README.md#which-pass-draws-them)); everything a body could
occlude has to be inside the pass, because the pass clears depth.
The hand-off parks only in chart mode (flat main-pass ink discs — a
collapsed slot whose mirror never repaints is a body that draws nowhere
at all); the pass itself renders on both boots.

While active the cluster also publishes each body as a label occluder
(`../occlusion/README.md`) — the same walk, one extra push, skipping
the observe-anchor body, which is shader-hidden and so hides nothing.
The host star is NOT pushed here: it mirrors through the star cluster,
which publishes every member disc it owns.

**It publishes the shape the body is DRAWN at, not a stand-in for it.**
Above the mesh crossfade band that is the flattened spheroid — the polar
ratio from `planets/spheroid-pure.ts:polarRadiusRatio` and the pole from
`PlanetMeshLayer.drawnPoleInto`, which reports the orientation the mesh
is actually drawn with and refuses for a body whose mesh is down. Below
the band only the round glare billboard draws, so a sphere is published
and that is correct rather than a fallback. A mask that stayed round
through the mesh regime over-reaches the drawn limb by the body's whole
flattening toward the poles; at Saturn's 0.098 that is a band tens of
pixels deep at the planet-focus zoom floor, blanking labels in open sky.

The activation predicate and the orbit-ring extent radius are pure and
vitest-pinned in `local-cluster-pure.ts`; `RING_EXTENT_MARGIN` is also
read by `../binaries/orbit-paths/binary-orbit-path-layer.ts`.

## Wiring

`SolarSystemWiring` builds its three registry entries; `stellata.ts` registers
them, because each one's place in the frame is a claim about other layers that
only registration order can state: the rings after the body field (a moon ring
centres on its parent's live position), the planet mesh below every camera
write ([Camera writes, then camera reads](../scene/README.md#camera-writes-then-camera-reads)), the cluster
after both. All three, and the moving-focal ride (`FocalRides`), declare
`planetRate` — the bodies are what each one draws a view of.

The `'planetSystem'` event is the wiring's one input for the focused system:
it builds the rings, and the rings entry's per-frame update reads the system
back off `OrbitRingsLayer.planetSystem()` rather than asking focus a second
time.

## First-load default and `minDistance` relaxation

When the URL carries no view state, `first-load.ts` applies a
canonical `FIRST_LOAD_VIEW`: **Earth focused from 8.82 million km**,
127° of orbital longitude round from the Sun and 15.7° above the orbital
plane, looking back past Earth towards the inner Milky Way (Lupus), with the
HUD on, the full declutter level, and no constellation highlight.

**ORB is armed with the orbit lock engaged, and the pose is written in ORB**
([An orbit-relative pose](../util/url-state/orbit-pose/README.md#an-orbit-relative-pose)). That is what makes
it the same view on every date: a pose fixed against the stars puts the Sun
inside a 50° field from late October to mid-December and backlights Earth,
where one held against Earth's orbit keeps the Sun 52° off the view axis and
Earth 21% lit all year, and a clock scrub carries the camera round with it.
The components were read off the chosen share link against Earth's orbit at
2026-09-30T10:13Z; `first-load.test.ts` pins that converting them back at that
instant lands on the link.

The view is applied via `applyDecodedView` from `url-state.ts` — the same
pipeline used for `?v=` URL restores — which keeps the "first interaction is
the first URL write" contract intact: `startUrlSync` seeds its frame-tracking
baseline from the live camera state on registration, and the lock's ride is
no camera move on the wire, so the URL stays empty until the user actually
moves the camera or changes a setting. The Settings panel starts collapsed on
a first visit ([Per-group collapse](../ui/README.md#per-group-collapse-in-the-settings-panel)).

The Stellata constructor calls `setFocus(catalog.solIndex)` to
recentre the local frame on Sol but does not park the camera —
both bootstrap paths (`applyFirstLoadView` for the bare URL, and
`applyFromUrl` for `?v=` URLs) own the cam pose end-to-end and
run before first paint in `main.ts`.

Other arrival flows (warp, observe-exit, search-select) use
`minDistForStar` — only the bare-URL bootstrap reads
`first-load.ts`.

When focused on Sol, `controls.minDistance` drops to
`minOrbitDistForStar(Sol) ≈ 0.011 AU` so the user can fly into the
inner solar system and resolve individual planets. This is safe
specifically because Sol sits at the world origin — the float32
jitter that bites at small distances *from non-origin focal stars*
doesn't apply when the focal frame is also the world frame. Other
focal stars retain the global `0.005 pc` (~1031 AU) floor.

Focusing a planet body (`{kind:'planet'}` Targets — click, search,
URL) recentres the floating origin onto the planet itself and drops
the floor to `minOrbitDistForPlanet` (the same 90 %-fill angular
solve, ~2.4 body radii); arrival parks at `parkDistForPlanet` (a
30 %-fill solve). The camera follows the orbiting body via the
moving-focal ride — see [Hard kinds](../camera/focus/README.md#hard-kinds--star-planet-probe).
A focused planet is a full observe anchor: entering observe parks the
camera on the body and hides it via `uHideIdx`
(`../camera/observe/README.md`).

Focusing a probe (`{kind:'probe'}` Targets) is the third hard kind and
takes the same shape, with fixed park / floor distances in place of the
angular solves and the same ride carrying the camera along the whole
trajectory under scrub — [Focus](probes/README.md#focus).

`camera.near` is at `1e-12 pc` — well below `minOrbitDistForStar` and
below the tightest planet/moon floor (`minOrbitDistForPlanet` for a
small moon like Mimas ≈ 1.5e-11 pc) — so very-close planet and moon
inspection isn't culled. The strict-less-than `camera.near < minDistance`
invariant holds; the earlier `1e-10 pc` value clipped every sub-Pluto
moon at its park distance.

## Gotchas

- **Per-focus minDistance override.** When focus switches *away*
  from Sol, the floor must snap back to `0.005 pc` *before* the new
  focus's recenter pulls the camera in. `setFocus` is the right hook
  and already handles this; any new focus path must as well.
- **Planet-system attach is async.** `getPlanetSystem` is a Promise
  even for Sol (which currently resolves synchronously). Don't assume the
  system is attached the same frame `setFocus` fires:
  `getFocusedPlanetSystem()` is `pending` until it lands, and every
  reader draws nothing until it is `ready`.
- **Orbital plane rule for new hosts.** Any new planet-bearing host
  must declare its plane via the orientation quaternion. The default
  for non-Sol hosts is the galactic plane — don't accidentally
  default to the ecliptic. See [Orbital plane convention](ephemerides/README.md#orbital-plane-convention).
- **Variable-star pulsation is on `t`.** Pulsation phase reads the model
  clock (`uPulsationClock`, from `getT()`) at real catalogue periods — no separate
  cosmetic clock. New render code that needs the pulsation phase reads
  `pulsationPhase`, never wall-clock
  ([pulsation/](../star-pipeline/pulsation/README.md#running-on-the-model-clock)).
