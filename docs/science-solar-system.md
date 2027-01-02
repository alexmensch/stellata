# Solar system

Spans `src/client/solar-system/`.

When a host star with planets is focused, Stellata renders the eight
planets, Pluto, faint orbit rings, and the heliopause boundary in the
local frame around the host. Sol is the only populated host so far; the
machinery is generic so future exoplanet-host work can plug in
without changing the renderer.

<a id="planet-positions"></a>**Planet positions.** Two sources, picked by epoch, both resolved into
non-singular equinoctial elements and solved through one Kepler solve
(`src/client/solar-system/ephemerides/README.md`).

*Across 1900–2100:* frozen **JPL Horizons osculating-element tables**,
one uniform-cadence file per planet in `data/ephemerides/` (~1.5 MB,
lazily loaded, no bundle cost). A position reconstructed from the
interpolated elements sits **within 1e-5 AU (1,500 km) of Horizons**,
measured at epochs off the sample grid; the fetch pipeline re-reads its
own output and fails rather than ship a table that misses its claim
([Cadence](/scripts/ephemerides/README.md#cadence)). Elements rather than
positions because the Kepler solve already carries the orbital motion,
so the table only has to resolve the slow perturbation on top — some
fifty times more compact at equal accuracy — and because the orbit-ring
layer consumes elements natively, which is what keeps a ring on its body.

*Outside it, to the 3000 BC – 3000 AD clamp:* the **JPL [Standish 1992](/data/papers/index.md#standish1992)
Keplerian-elements approximation**
(https://ssd.jpl.nasa.gov/planets/approx_pos.html) with the Table 2b
quadratic + periodic correction to the mean anomaly for Jupiter through
Pluto, working directly from the
published Table 2a/2b values — no external library, no network fetch.
Its accuracy is **not** sub-arcminute: [Standish 1992](/data/papers/index.md#standish1992)'s published budget
reaches λ 1000″ / ρ 4.0e6 km at Saturn and λ 2000″ / ρ 8.0e6 km at
Uranus, and measured against DE441 the giants sit at 0.05–0.14 AU. The
tables exist because that error is not invisible — under a Voyager 2
flythrough the camera rides inside the true 0.0007 AU Uranus approach
while the series puts the planet 0.05 AU away.

The table's weight ramps over one Julian year at each window edge rather
than switching, so scrubbing across 1900 or 2100 under planet focus does
not pop the outer planets by 0.05 AU.

Both sources evaluate against **TDB**, not the UT clock `t` runs in
([Timescales](/src/client/solar-system/time/README.md#timescales)); ΔT between
them (69 s today) is 2.2e-5 AU at Mercury.

The full position chain (elements → ecliptic→ICRS rotation) is pinned
against external sky truth: geocentric RA/Dec for all nine bodies plus
the Sun at three fixed epochs, plus heliocentric ecliptic state vectors
at five in-window epochs and one near each clamp bound, all fetched once
from the JPL Horizons API (DE441) and frozen in `data/horizons/`. The
RA/Dec corpus (`sky-truth.test.ts`) holds every body within **4e-4°**
— measured worst case 1.17″ at Pluto — with light-time retardation and
Earth's own centre rather than the Earth/Moon barycentre, and includes
solstice/equinox declination checks that would fail by ~47° on any
mirror-image error in the ecliptic→ICRS rotation. The vector corpus
(`vector-truth.test.ts`) pins the tables against their own tolerance
in-window, the [Standish 1992](/data/papers/index.md#standish1992) fallback against its published budget at the
clamp bounds, and the continuity of the seam between them.

VSOP87 was the originally-planned model and offers sub-arcsecond
accuracy ±4000 years from J2000. It stays rejected as a *runtime*
dependency — ~500 KB of coefficients plus a new solver, for accuracy a
frozen table gets more cheaply, and its own Pluto is valid 1885–2099
only. **Decision (closes the deep-time question):** the model clock
clamps to the [Standish 1992](/data/papers/index.md#standish1992) validity window (3000 BC – 3000 AD;
`T_CLAMP_MIN_S`/`T_CLAMP_MAX_S` in
`src/client/solar-system/time/time.ts`) — the same window at which
linear star propagation and the static background layers stop being
honest ([Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t)).
No scrubbable epoch can leave it.

**Planet physical data.** Equatorial radii from NASA Planetary Fact
Sheets (https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Semi-major
axes and eccentricities from JPL DE440 mean elements at J2000. Pluto's
mean radius, 1188 km, is [Nimmo 2017](/data/papers/index.md#nimmo2017)'s 1188.3 ± 1.6 km from New
Horizons images, rounded; its tan-pink colour is from New Horizons MVIC
imagery. Representative single-colour RGB
values per planet are observation-derived.

<a id="naked-eye-colour-calibration--reference-white-is-the-solar"></a>**Naked-eye colour calibration — reference white is the solar
spectrum.** The renderer's white point is sunlight, not D65: a body
reflecting the solar spectrum neutrally renders R = G = B. This is
the physically meaningful choice for a scene whose sole illuminant is
Sol — the eye white-balances to the ambient illuminant, and the star
pipeline's [Ballesteros 2012](/data/papers/index.md#ballesteros2012) B−V mapping already places the Sun near
neutral. On top of that white point, each shipped surface map is
calibrated at build time so its sphere-weighted mean chromaticity
equals the body's **measured disc-integrated colour**: the adopted
B−V and V−Rc indices of [Mallama 2017](/data/papers/index.md#mallama2017)
(Table 3), expressed as flux ratios relative to the Sun's own
indices (B−V 0.653, V−Rc 0.352 — [Ramírez 2012](/data/papers/index.md#ramirez2012) solar twins)
and mapped onto the sRGB channels as B→blue, V→green, Rc→red (the
band/primary mismatch is second-order against the instrument-era
spread this removes). Per-map linear-RGB gains are normalised so the
largest is 1 — a map is only darkened, never clipped — and the renderer
divides each map's own mean luminance back out, so only chromaticity
reaches the screen. This replaces hand-tuned
per-map tint/desaturation judgement with measured targets, and the
corrections it makes are the known biases of the source imagery: the
Viking Mars mosaic's blue boost, the 1989 Voyager Neptune's
over-deep azure ([Irwin 2024](/data/papers/index.md#irwin2024)), Venus's near-neutral white.
Machinery in `scripts/textures/texture_calibration.py`; per-body
numbers in the committed `data/textures/calibration.json`, pinned by
`scripts/textures/texture-calibration.test.ts`.

**Atmosphere shells.** Venus, Earth, Mars and Titan render a
scattering shell at their true visible atmosphere heights (90, 100,
60 and 300 km — Kármán-scale for Earth, haze tops for Venus, dust
haze for Mars, the detached haze layers for Titan), never
exaggerated. Two terms: a day-side limb glow from the analytic
optical path through the shell, and a Henyey-Greenstein forward-
scatter ring that appears as the phase angle approaches 180° — the
back-lit halo Cassini photographed at Titan and telescopes see at
Venus's inferior conjunction. Gas giants carry no shell: no detached
haze exists distinct from their cloud decks at render scale.
Implementation in `src/client/solar-system/atmosphere/README.md`.

<a id="atmosphere-optical-depths--per-body-sources"></a>**Atmosphere optical depths — per-body sources.** The `PlanetAtmosphere`
rows in `src/client/solar-system/planet-system.ts` carry each body's
TRUE vertical optical depths at the shader's (650, 550, 450) nm
channels, sourced rather than read off a slider:

- **Earth** — τ_R = [0.049, 0.097, 0.221]: sea-level Rayleigh optical depth,
  [Bodhaine 1999](/data/papers/index.md#bodhaine1999) eq. 30.
  τ_Mie = 0.05, for the clean maritime background aerosol, which
  [Smirnov 2002](/data/papers/index.md#smirnov2002) measure at 500 nm as
  a mode of 0.06 and a mean of 0.07; nothing records why 0.05, an open
  decision (`stellata-uadc.69.16`).
- **Venus** — τ_R = Earth's scaled by the CO₂ column above the τ=1 cloud tops
  (~74 km, [Ignatiev 2009](/data/papers/index.md#ignatiev2009)) at
  P ≈ 40 hPa — the pressure Ignatiev quote from Pioneer Venus for the polar
  cloud top at 68 km (28 mbar at 70 km for the equatorial level), applied
  at 74 km for no recorded reason (open: `stellata-uadc.69.9`) — × the
  CO₂/air Rayleigh cross-section ratio ≈ 2.45 (at 532 nm
  [Sneep 2005](/data/papers/index.md#sneep2005) measure CO₂ at 2.43×
  N₂, and air scatters within a few percent of N₂): 0.070× Earth. The
  clouds below are the *texture*; only the column above it belongs to the
  overlay. τ_Mie = 0.12 for the 70–90 km upper haze, whose local extinction
  profiles and particle sizes
  [Wilquet 2009](/data/papers/index.md#wilquet2009) measure; the paper
  states no column optical depth. `absorbCoeff` stands in for the
  unidentified UV-blue absorber, whose visible-band τ has no published table —
  a judged value, kept small enough to tint without hiding the cloud texture.
- **Mars** — τ_R from the 6.1 hPa mean CO₂ column × 2.45 (same scaling): 0.026×
  Earth. τ_Mie = 0.2, under the clear-season dust columns
  [Lemmon 2015](/data/papers/index.md#lemmon2015) Sect. 4.1 report (Spirit below ~0.3,
  Opportunity below ~0.5) — the global mosaics are imaged through that same
  dust, so a value under the measured column limits double-counting.
  `absorbCoeff` from measured dust single-scattering albedo ω̃ ≈
  [0.97, 0.90, 0.75] ([Wolff 2009](/data/papers/index.md#wolff2009)
  Fig. 12, whose bluest measured point, at 440 nm, is ≈ 0.77 — the blue 0.75
  extrapolates below the data, an open decision, `stellata-uadc.69.22`):
  τ_a = τ_Mie·(1/ω̃ − 1).
- **Titan** — τ_R from the full 1.5-bar N₂ column
  ([Lindal 1983](/data/papers/index.md#lindal1983); 10.9× Earth's column
  at 1.35 m/s²): mostly buried under the haze, but its top is the real
  high-altitude blue limb Cassini images show. τ_Mie = 2.5, below the haze
  column the Huygens DISR model of
  [Tomasko 2008a](/data/papers/index.md#tomasko2008) gives: ≈ 8 at
  550 nm (≈ 6–12 across 650–450 nm), reaching 2–5 only past ~900 nm —
  an open decision (`stellata-uadc.69.17`).

<a id="moons"></a>**Moons.** The 18 major moons — Earth's Moon; Jupiter's Galileans (Io,
Europa, Ganymede, Callisto); Saturn's Mimas, Enceladus, Tethys, Dione,
Rhea, Titan, Iapetus; Uranus's Miranda, Ariel, Umbriel, Titania,
Oberon; and Neptune's Triton — carry J2000 osculating orbital elements
in `src/client/solar-system/ephemerides/moon-ephemeris.ts`, from two sources: the
Moon and the Galileans from the JPL Solar System Dynamics
planetary-satellite mean-elements table
(https://ssd.jpl.nasa.gov/sats/elem/); the Saturnians and Triton
re-derived from JPL Horizons osculating ecliptic elements at J2000
rotated into their reference planes, because the summary table's
node/ω/M triplets for those systems are not in the frame its legend
states (verified against Horizons state vectors). Sidereal periods are
stored at full published precision — a 1e-4 relative truncation puts
Io half an orbit off by 2026. Each moon's elements are
referred to the plane JPL tabulates them against, and that plane's
ICRS north pole is stored per moon so the resolver can rotate the
orbit into the ecliptic: the local **Laplace plane** for most (its
outward tilt for Callisto, Titan and Iapetus preserved rather than
collapsed onto the planet's equator), **Uranus's equatorial plane**
for the Uranian regulars, and — uniquely — the **ecliptic** for the
Moon, whose orbit tracks the ecliptic rather than Earth's equator (an
equatorial reference would swing its inclination 18°–29° over the
18.6-year nodal cycle). Triton is retrograde (i ≈ 157°). Node and
periapsis precession rates are dropped except where the Horizons
truth corpus showed them at on-sky-visible scale by 2026: Triton
carries its ~675-yr node precession about the Laplace pole, and Mimas
carries the ±43° / 71.8-yr Mimas–Tethys 4:2 resonance libration of
its mean longitude (both fitted to the corpus and consistent with
published values). Elsewhere the frozen-J2000 orientation reads
correctly over the model-clock window;
`src/client/solar-system/ephemerides/moon-sky-truth.test.ts` pins every moon's
geocentric parent-relative position angle and separation against
frozen Horizons truth at four epochs (data/horizons/). Mean radii from NASA/JPL fact sheets; geometric albedos span
the near-unity icy surfaces (Enceladus ≈ 0.99, Mimas ≈ 0.96) to the
dark carbonaceous ones (Callisto ≈ 0.22, Iapetus's leading hemisphere
far darker still), in `MOON_PHYSICAL` alongside representative colours.
Minor / irregular moons, Pluto's satellites, and moon ring systems are
out of scope. Parent gravitational parameters GM (Kepler III → a moon's
period) live on the parent `Planet` entries. The resolver
(`moonOffsetEcliptic`) Kepler-solves each moon in its reference plane
and rotates it into the ecliptic; `earthMoonSplit` divides [Standish 1992](/data/papers/index.md#standish1992)'s
Earth–Moon barycentre into Earth-centre and Moon. Phase photometry is
per-body: only the Moon carries a measured curve ([Planet phase
functions](#planet-phase-functions)), the rest render Lambertian.

<a id="planet-rotation"></a>**Planet rotation.** Per-body pole (RA/Dec, ICRS) and prime-meridian
angle `W(t) = W0 + Ẇ·d` from the IAU Working Group on Cartographic
Coordinates and Rotational Elements 2015 report
([Archinal 2018](/data/papers/index.md#archinal2018)), values as distributed in NAIF
`pck00011.tpc`. Only the main linear
terms ship: the periodic nutation/precession corrections are sub-degree
(largest: Neptune's ±0.7° pole nod) and invisible at render scale,
while the linear pole rates keep the visually meaningful long-term
behaviour (Earth's axial precession moves the pole ~30° across the
model-clock window). The elements evaluate against **TDB** like the
ephemerides do ([Timescales](/src/client/solar-system/time/README.md#timescales));
reading the UTC clock directly instead is 0.29° of Earth spin, which is
resolvable on a textured globe. The
regression corpus pins Earth's sub-solar longitude at an
equation-of-time zero crossing (Greenwich noon → ~0° lon).
Implementation: `src/client/solar-system/planets/rotation/rotation-elements-pure.ts`.

**Ring systems.** Each ringed body renders an annulus in its
equatorial (IAU-pole) plane textured by a 2048×1 radial strip.
Saturn (74,510→140,390 km) is coloured by Björn Jónsson's
Voyager/Cassini radial colour + transparency profiles; Uranus
(41,600→51,300 km, the 10 narrow main rings) and Neptune
(40,900→63,100 km, all five rings) are built from occultation +
Voyager 2 ring tables at **true opacity** — `1 − e^−τ`, box-averaged
so equivalent width is conserved — which makes them the barely-there
charcoal threads they really are (ring-particle albedo ~0.05).
Uranus's ε ring dominates and finally gives its ~98° obliquity a
visible cue; Neptune's Le Verrier and Adams rings (arcs folded in as
an azimuthal average) sit at 2–4/255 alpha, and the τ~10⁻⁴ Galle and
Lassell sheets quantise to zero. Jupiter's rings (τ ≤ 10⁻⁵) fall
three orders below the 8-bit floor and ship no strip at all —
scoping analysis in [Ring strips](/data/textures/README.md#ring-strips--true-opacity-and-the-8-bit-floor).
Lighting of the drawn annulus is a deliberately simple model:
full strip colour on the sunlit face, a dimmed transmitted factor on
the unlit face, both dying off as illumination goes edge-on to the
ring plane, and an analytic ray–ellipsoid planet-shadow test that
drops the occluded far-side segment to a residual floor. Beyond that
the drawn annulus carries a phase-angle term and nothing else: no
forward-scatter term, which is where Jupiter's dust rings would live,
and no grazing-illumination falloff, so it still takes the host's full
irradiance at any solar elevation above ~1° (`stellata-2f6.61`).

<a id="saturns-ring-brightness"></a>**Saturn's ring brightness.** The ring system carries most of
Saturn's light and its contribution swings with the tilt of the ring
plane, so the *unresolved* magnitude runs the joint phase-angle /
ring-tilt law of [Mallama 2018](/data/papers/index.md#mallamahilton2018) Eq. 10
([Mallama 2012](/data/papers/index.md#mallama2012)),
`ΔV = −1.825·sin β + 0.026·α − 0.378·sin β·e^(−2.25·α)`, differenced
against the globe-alone curve to give a flux multiplier on φ(α). β is
the effective inclination `√(β_v·β_h)` built from the viewer's and
the Sun's Saturnicentric latitudes about the body's IAU pole — the
same pole the annulus is posed on. Saturn swings 0.96 mag from a
ring-plane crossing to rings wide open at opposition (a factor of
2.43), against the ~1.0–1.2 mag the real planet shows once its
9.0–10.1 AU distance variation is removed. The fit is Earth-based and
stellata is camera-anywhere, so all three of its bounds are handled
explicitly rather than extrapolated through — α > 6.5°, β > 27°, and
the backlit geometry the published rule zeroes outright.

The law is evaluated as an **opposition amplitude times one phase
shape**. The amplitude is the difference at α = 0, where the two papers'
zero points are directly comparable; it carries the whole β dependence
and floors at zero near edge-on, below β ≈ 0.94°, where the 0.036 mag
between those zero points swamps the tilt term. The α-response is taken
at the fit's own β = 27° bound and reused at every tilt, because a
per-tilt one is not usable: the 0.026 mag/deg slope was fitted where the
rings dominate the system and is unconstrained near edge-on, so below
β ≈ 6.06° it drives the *system* fainter than the globe alone and the
difference crosses zero inside the fitted α range. Ring flux and the
surge term both scale with the rings' projected area, so the *fractional*
phase response is nearly tilt-invariant in any case — the apparent tilt
dependence of a per-tilt difference is the low-β dilution artefact.

The **drawn annulus rides the same curve**, normalised to 1 at
opposition — which is the anchor its strip already carries, a
zero-phase geometric albedo — so the resolved rings brighten through
opposition by what the point source does and the resolvedness band
cannot step. Cassini/ISS corroborates the width independently:
[Déau 2013](/data/papers/index.md#deau2013) measure the surge half-width at 0.2° where τ > 1.5 (0.25°
over τ > 1) and ≥ 0.26° in the C ring and Cassini Division, against the
`ln2/2.25` = 0.308° of the Earth-based exponential in [Mallama 2018](/data/papers/index.md#mallamahilton2018) Eq. 10 (from [Mallama 2012](/data/papers/index.md#mallama2012) Table 2). The surge is
strip-averaged rather than per-radius because the per-region amplitudes
(~1.25 B, ~1.4 A, ~1.5 C and Cassini Division) collapse to a few
percent once flux-weighted, and because amplitude is not simply
correlated with optical depth — it falls with τ below τ ≈ 0.7 in the A, B
and C rings with wide scatter, holds near-constant above τ ≈ 1, and the
Cassini Division follows neither — so the strip's own opacity channel is
not a usable proxy for it.
[Ring photometry](/src/client/solar-system/planets/rings/README.md#ring-photometry--the-unresolved-magnitude).

**Earth night lights.** NASA Black Marble 2016 (Suomi NPP VIIRS)
blended in as an *emissive* term — no limb darkening, unlike the
reflected day texture — ramping in across a narrow band past the
geometric terminator. With rotation on the model clock, the hemisphere
showing its lights is the one actually dark at `t`.

**True-eclipse dimming.** A planet geometrically behind its host's
physical disc dims by the occluded area fraction (closed-form
circle-circle lens, the binaries eclipse-photometry math); a full
eclipse renders nothing at all — zero flux, quad collapsed — since
even a 7.5-mag residual is visible on a mag −1 Mercury behind Sol.
Glow through the host's perceptual halo
stays undimmed — the halo is a rendering artefact, not a surface. The
reverse transit (planet in front) would dim the host by (R_p/R_host)²
≲ 10⁻² mag and is deliberately not modelled.

**Planet geometric albedos** (V-band) from [Mallama 2017](/data/papers/index.md#mallama2017) and the NASA fact sheets
above: Mercury 0.142, Venus 0.689, Earth 0.434, Mars 0.170,
Jupiter 0.538, Saturn 0.499, Uranus 0.488, Neptune 0.442, Pluto 0.49
(HST + New Horizons reconnaissance). Drives the reflected-light
apparent magnitude formula in `src/client/solar-system/`.

<a id="planet-phase-functions"></a>**Planet phase functions.** Per-planet empirical V-band phase curves
from [Mallama 2017](/data/papers/index.md#mallama2017). Mercury,
Venus, Mars and Jupiter each carry a polynomial
`ΔV(α°) = c1·α + c2·α² + …` from the paper's Tables A-1.2, A-2.2,
A-4.2, A-5.2; Earth uses a cubic fit through the four discrete
values published in Table A-3.1; Saturn's **globe** uses
[Mallama 2018](/data/papers/index.md#mallamahilton2018) Eq. 12, the 4th-order fit to
[Dyudina 2005](/data/papers/index.md#dyudina)'s Pioneer-derived
scattering model, valid 6°–150° and carried down to 0° where it tracks
the α < 6.5° globe fit (Eq. 11) inside 0.011 mag. Every curve is a
globe anchored on its α=0 geometric albedo, so `c0 = 0` throughout;
Saturn's rings are a separate term ([Saturn's ring brightness](#saturns-ring-brightness) above).
The renderer multiplies the flux factor `10^(−ΔV/2.5)` into
the apparent-magnitude formula in place of the Lambertian default
whenever a planet carries coefficients and α is inside the published
validity bound. [Mallama 2017](/data/papers/index.md#mallama2017) publishes no phase polynomial for
Uranus, Neptune or Pluto — the first two because their max α from
Earth is "negligible" (the paper models latitude/temporal effects
instead), Pluto because the paper doesn't cover it. Those three —
and every future exoplanet — fall back to the Lambertian phase
function `φ(α) = (sin α + (π − α)·cos α)/π`. See
`src/client/solar-system/phase-function.ts` for the per-planet coefficients.

**The Moon's phase curve.** [Mallama 2017](/data/papers/index.md#mallama2017) covers planets only, so Earth's
Moon takes the classic lunar phase law from Allen's *Astrophysical
Quantities* ([Cox 2000](/data/papers/index.md#cox2000)):
`m = −12.73 + 1.49·|φ| + 0.043·φ⁴` for φ in radians, which
in the ΔV(α°) form the renderer stores is
`ΔV = 0.026·α + 4e-9·α⁴`, valid to α ≈ 150°. It reproduces the measured
full-to-quarter brightness ratio of ~11×, against the 3.14× a Lambertian
sphere predicts — a regolith surface is far darker off full phase than a
diffuse one, and the gap peaks at 1.54 mag near α = 120°. Because c0 = 0
the −12.74 full-Moon calibration is untouched; the opposition surge
inside ~5° is sharper than the linear term, which averages over it.
The curve's ratio to Lambert dips to 0.238 near α = 129°, just under the
shared `PHASE_RATIO_MIN` floor on the mesh scalar, costing at most
0.055 mag over α ∈ [112°, 141°] — an order of magnitude less than
Mercury already loses to the same floor.

<a id="why-no-other-moon-carries-one"></a>**Why no other moon carries one.** The Moon is the only body in
`MOON_PHYSICAL` whose phase curve is measured across the range a camera
can occupy, because it is the only one Earth sees at every phase. Every
other in-scope moon is observed from Earth within a few degrees of full
— the Galileans reach α ≈ 12°, Jupiter's own bound — so a published
curve would be an extrapolation everywhere the user actually flies, and
the renderer would anchor-scale it back to Lambert past its αmax anyway.
Those moons keep the Lambertian fallback, for the same reason Uranus and
Neptune do.

**Orbital plane orientation.** Sol's planet system is rendered in its
native ecliptic plane (J2000 obliquity ε = 23.4392911°), so the ring
layout matches what an observer at Sol sees on the sky. For all
*other* host stars (future exoplanets), ring planes default to the
galactic plane — exoplanet-system orientations are generally unknown,
and aligning to the galactic plane gives the user a consistent visual
cue that a focused star has planets without implying a measured
orientation we don't have. The per-host-plane →
ICRS rotation is composed once at attach and reused by the orbit-ring
and planet-body renderers (`src/client/solar-system/ephemerides/orbit-rings-layer.ts`
for the focus-only ring layer;
`src/client/solar-system/planets/planet-body-field.ts` for the global,
focus-independent body field). The rotation is anchored on the north
ecliptic pole in ICRS, `(0, −sin ε, cos ε)` — RA 18h, Dec +66.56°;
the y-component is negative.

**Time `t`.** All planet positions are evaluated at the model clock `t`
(Unix seconds, double) via `Stellata.getT()`, driven by the time-scrubber
widget; the bottom-right time readout displays the UTC timestamp the
positions correspond to. Every time-varying visual now shares this one
clock: planet ephemerides, binary orbital motion, the load-time
proper-motion advance ([Current-epoch star positions](/docs/science-catalog-ingestion.md#current-epoch-star-positions--space-motion-propagation-to-t)),
AND variable-star
pulsation — the latter formerly rode a separate cosmetic `uTime`
real-seconds clock, now reversed so pulsation runs at real catalogue periods on
`t` and responds to the same time-warp.

Per-`t` cache granularity is 60 seconds: at billboarded-disc pixel
scale, sub-minute planet motion is invisible (Mercury moves ~3e-5 rad
seen from Earth in 60s ≈ 6″, well below pixel resolution at any
zoom). A future time-scrubber UI would plug in by overriding
`Stellata.setT()`.

**Heliopause boundary.** Modelled as an asymmetric ellipsoid centred
on Sol, aligned to the interstellar-medium inflow direction — the
heliosphere's shape is set by the Sun's motion relative to the Local
Interstellar Cloud, not by the solar apex of motion relative to
nearby stars. The cited measurements:

- Upwind boundary at **122 AU** — Voyager 1 heliopause crossing,
  2012-08-25.
- Flank inferred at **~115 AU** from Voyager 2 heliopause crossing
  2018-11-05, combined with the apex-aligned ellipsoid model.
- Heliotail at **200 AU** — IBEX / Cassini ENA observations.
- Nose (upwind apex) direction: where the IBEX/Ulysses interstellar He
  inflow arrives from, J2000 ecliptic (λ, β) = (255.7°, 5.1°) ≈ ICRS RA
  17h00m, Dec −17.6° — the reverse of the flow direction (75.7°, −5.1°)
  [McComas 2015](/data/papers/index.md#mccomas2015) Table 3 gives. (An earlier revision anchored the
  nose at the solar apex, RA 17h53m Dec +27.4° — ~47° off; Voyager 1's
  outbound direction sits ~30° from the corrected nose, consistent
  with its 122 AU crossing.)

The heliopause is **static on human timescales**. Solar-cycle
variations in the upwind distance are at the few-AU level across the
11-year cycle, well below the 122 AU upwind anchor; we don't animate
the boundary.

Construction details (sphere scale, offset, rotation), rendering, and
label anchoring: see `src/client/solar-system/heliopause/README.md`.

Implementation: `src/client/solar-system/heliopause/heliopause.ts` and
`src/client/webgpu/fresnel-shell/fresnel-shell-tsl.ts`.

