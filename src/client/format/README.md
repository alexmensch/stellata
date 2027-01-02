# Shared field formatters

Pure display formatters shared between the tier-1 hover cards
(`../hover/`) and the tier-2 focus card (`../focus-card/`). Both tiers
are camera-relative / intrinsic by design, and any field they both
surface must show the IDENTICAL value — one formatter per field is
what enforces that. All functions are pure and vitest-pinned.

```
spectral-format.ts        formatSpectral(raw, spectClass, lumClass,
                          estimated?) → { label, descriptor }. `estimated`
                          marks class bytes derived from brightness rather
                          than observed, and appends "(estimated)" to the
                          descriptor. Label keeps the PRIMARY
                          component of a composite ("K0III+K7V" →
                          "K0 III") and normalises spacing; descriptor
                          is plain language ("orange giant") composed
                          from the shipped numeric class bytes, with
                          white-dwarf / Wolf-Rayet / carbon overrides.
                          The byte codes are spectral-record-bytes.ts's
                          (src/catalog-format/spectral/); the label is a
                          string cleanup, not a parse.
physical-format.ts        Radii (stars "X R☉" — catalog physicalRadius
                          is already solar radii; planets "X R⊕ (km)",
                          R⊕ being Earth's model equatorial radius from
                          RELIEF_BODIES, so Earth reads exactly 1),
                          axis pairs, apparent-mag-from-camera (always
                          shown; "—" only for degenerate distances),
                          signed magnitude, variability label + value
                          ("Eclipsing binary" / "Ellipsoidal variable"
                          for the two pair classes, by the type byte
                          alone; else "Variable"; the swing to two
                          decimals, three under 0.01; the value ends
                          "with <companion>" where
                          eclipsingCompanionName gives one), formatPeriod
                          (minutes under an hour, hours under a day,
                          days under a year, then years — every star
                          card period, pulse or orbit), coarse
                          provenance ("Gaia DR3 · Hipparcos · HD ·
                          Gliese" from populated id fields; a synthetic
                          promoted companion reads "WDS" — its record
                          was minted from a WDS measurement; a row with
                          no ids at all reads "Tycho-2"), formatKm.
velocity-format.ts        spaceVelocity(vx, vy, vz) → { kms, lDeg,
                          bDeg }: km/s magnitude of the catalog's
                          pc/yr heliocentric space motion + galactic
                          ℓ/b of the velocity VECTOR (its instantaneous
                          heading, via ICRS_TO_GAL_M3 from
                          /src/astro-core/galactic-coords.ts). The
                          formatter puts the heading on its own line
                          (consumers use white-space: pre-line).
angle-format.ts           fmtLonDeg: a longitude as whole degrees in
                          [0, 360), rounded BEFORE wrapping so 359.6
                          reads 0°, never 360°. The galactic and
                          ecliptic grid labels
                          (../galactic/coord-spheres/) and the
                          space-velocity heading share it.
probe-format.ts           Deep-space-probe mission stats:
                          formatSolDistance (AU + light-hours — the
                          light-time is what makes the AU figure mean
                          something), formatProbeSpeed (the sampler's
                          interpolated pc/s → km/s), formatProbeLaunch
                          + formatProbeSignal. Both dates render through
                          one UTC convention with the month NAMED —
                          "1977-Aug-20", because a numeric month reads
                          day-first or day-last by country and a
                          misreadable mission date is worse than none.
                          The order lives in a format string and the
                          part values come from a pinned-locale Intl
                          formatter, so neither is spelled out at a call
                          site. The distance and speed are the
                          card tiers' one Sol-relative pair — see
                          ../focus-card/README.md#frame-of-reference-principle
                          for why they're admitted.
moon-list-format.ts       moonRosterText(names, maxNames?) → capped
                          comma roster for the hover card's "Moons …"
                          line (truncating to "+N more"). The focus
                          card renders the same names as a standard
                          'Moons' row, one per line (the 'Known
                          companions' shape). Names come from
                          moonNamesOf (solar-system/planet-system.ts)
                          in semi-major-axis order on both tiers.
star-companion-format.ts  Binary-role card lines, read from
                          binaries.bin: companionOfLines (secondary
                          "Orbits <A>" blocks with per-tier detail),
                          companionNames (primary side — both cards
                          render them under a "Known companions"
                          label; a no-light companion carries
                          UNKNOWN_BRIGHTNESS_SUFFIX, "(unknown
                          brightness)"), and the hover-composed
                          companionLines. eclipsingCompanionName is the
                          other end of the pair FLAG_ECLIPSES marks
                          for the star,
                          decided by the build
                          (/scripts/catalog/companions/eclipsing-pair/),
                          never by comparing periods here.
                          Hover and focus card call the same functions
                          so the visual-vs-orbit tiering never forks.
                          The binaries slot arrives as its `LateState`
                          and is matched here alone: pending and absent
                          both drop the lines, so a caller passes the
                          state through rather than collapsing it.
                          Tier 1 and Tier 2 share one block shape (ρ on
                          the heading, "P = … · e = …" below); Tier 2
                          appends "(unknown orbital plane)" because its
                          plane ORIENTATION is the only fallback. Tier
                          comes from keplerRelationParams
                          (/src/catalog-format/binaries/),
                          never a raw flag test, so a record the orbit
                          walk skips reads as a visual companion here
                          too.
*.test.ts                 vitest pin per module.
```

Distances are NOT formatted here — `../ui/distance-util.ts`
(`fmtDist` / `fmtDistAuto`) is the existing single source for those and
both tiers call it directly.

Layer-specific formatters stay with their layer: `../hover/formatters/`
holds the per-class hover card assembly; this folder holds only fields
shared across tiers or across object classes.
