# Wide binaries — El-Badry 2021

One TSV cut from VizieR `J/MNRAS/506/2269/catalog`, the catalogue of
[El-Badry 2021](/data/papers/index.md#elbadry2021): 1.8 M pairs of Gaia EDR3
sources close enough in place, parallax and proper motion to be a bound pair,
each with the odds that it is a chance one. EDR3 and DR3 share one
`source_id` space.

```
wide_binaries.tsv   9,091 pairs, every one whose two sources
                    build:binaries can bind.
```

| Column | What it is |
| --- | --- |
| `source_id_1`, `source_id_2` | the pair's Gaia DR3 sources, in the catalogue's order |
| `chance_alignment_ratio` | the catalogue's `R`: the density of chance pairs over the density of all candidates at the pair's place in parameter space. Near 0 is a real pair. It is a ratio, not a probability, and passes 1 |

Every ratio is here, not only the small ones: the cut that reads a pair as
bound belongs to its one consumer.

## Licence

CC BY 4.0, on the author's own release of the
[catalogue](https://zenodo.org/records/4435257)
([Licences of catalogue tables](/data/README.md#licences-of-catalogue-tables)).

## Consumed by

`WIDE_BINARIES` (`scripts/binaries/optical/`), which binaries Stage 5's
wide-binary witness reads
([What each witness decides](/scripts/binaries/optical/README.md#what-each-witness-decides)).
A pair missing here says nothing: the catalogue leaves out pairs closer than
Gaia resolves, resolved triples, and any past 1 kpc or with a poor
parallax.

## Refresh

`pnpm run refresh:wide-binaries`
([Wide-binaries pull](/scripts/refresh/wide-binaries/README.md)). The
catalogue is published once and frozen; the cut moves with the astrometry
request and the magnitude pull.
