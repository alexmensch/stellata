# FITS — a binary reply read as text cells

What the TAP backend ([pull/tap/README.md](../tap/README.md#the-tap-backend)) reads a
FITS reply with, so a VizieR double reaches the table as its catalogue states
it.

- `fits-pure.ts` (+ test) — `readFitsTable`, a FITS reply's first binary
  table as text cells.
- `fits-stream.ts` (+ test) — `streamFitsRows`, the named columns of a table
  too large to hold ([A file read as a stream](#a-file-read-as-a-stream)).
- `fits-fixture.ts` — for tests: a FITS table written from typed cells.

## FITS replies

**A VizieR number means what its declared format says, unless its column asks
for the stored value.** The
catalogue standard makes a catalogue its ASCII file and ReadMe format
([Standards for Astronomical Catalogues](https://vizier.cfa.harvard.edu/vizier/catstd/catstd-3.4.htx)),
and VOTable's `precision` is the meaningful digits "irrespective of the
number of digits presented"; VizieR's stored doubles carry noise below it
(`e_pmRA` `0.015000000000000001`). A FITS reply carries the stored value and
the declared format as `TDISPn`. `readFitsTable` writes an `E` or `D` cell at
its `TDISPn = 'Fw.d'` (`formatDeclared`: the shortest digits, rounded half
away from zero, which reproduces all 235,910 of hip2's committed CDS RA/Dec
cells), or as the shortest digits that read back to it where none is
declared or an exponent display (`D25.18`) holds every digit a double has;
any other display format throws. VizieR's display can be shorter than the
catalogue's own format: SB9's ReadMe declares the period `F16.9`, VizieR
displays it at `F12.4` and stores it whole. A column formatted
`{repr: true, stored: true}` is written as the shortest digits that read
back to the stored value; measure the table against the catalogue's own file
before setting it. A NaN is `null`. An integer is
`null` at its `TNULLn`, or at its signed type's minimum where none is
declared: VizieR writes that for a blank without declaring it (V/50 `HD`,
CNS5 `GaiaDR3`). A string drops the blanks or NULs at either end, `null` when
nothing is left: CfA's FITS keeps a right-justified field's leading blanks
(`  3Alp Lyr` in V/50) where CDS's text replies drop them. Arrays, bit
fields, heaps and scaled columns throw: no pull asks for one. The table
states which columns are floats, for [an ASU mirror's join](../tap/README.md#the-tap-backend).

A file whose bytes end inside a header block or the rows is `incomplete`,
which a retry can change: CfA's ASU sends a 1,120-byte `200` reply cut
inside the primary header, now and then on 2026-11-15 and on 15 of 18 replies
on 2026-12-28. A run that spends its retries on them keeps every table already
answered ([The checkpoint](../README.md#the-checkpoint)), so run it again. A complete
file with no table is `no-table`, ASU's answer to a query no row matched.

## A file read as a stream

`streamFitsRows` reads a published FITS file off its byte stream, for a table
whose bytes would not fit in memory: El-Badry 2021's is 1.8 GB unpacked
([Wide-binaries pull](../../wide-binaries/README.md)). It takes the columns by
name and reads them as stored. It has no `incomplete` to return: rows already
handed on cannot be taken back, so a file cut short throws.
