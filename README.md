# Toric Calabi–Yau Orientifold Catalogue

This repository accompanies **Toric Calabi–Yau orientifolds: constructions, fixed loci and O-plane charges** by Xu Cao and Xin Gao. [arXiv:2611.22785](https://arxiv.org/abs/2611.22785)

**[Search by scientific properties](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1)** · [Look up a catalogue ID](https://groupofxg.github.io/toric-cy-orientifold-catalogue/#lookup) · [Data releases](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases) · [Reader’s guide](https://groupofxg.github.io/toric-cy-orientifold-catalogue/guide.html)

## Coverage

The catalogue covers favourable polytopes at $h^{1,1}=1$ through $8$ and their fine, regular, star triangulations (FRSTs). For each FRST it records the compatible divisor exchanges (NID) and the nontrivial reflection classes realised by Cox coordinate sign changes (REF). The two polynomial parities have separate records.

| $h^{1,1}$ | Polytopes | FRSTs | Involutions | Eigenfamily records | Download |
|---:|---:|---:|---:|---:|---|
| 1 | 5 | 5 | 80 | 160 | [ZIP · 9 KB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-1-four-tables.zip) |
| 2 | 36 | 48 | 564 | 1,488 | [ZIP · 60 KB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-2-four-tables.zip) |
| 3 | 243 | 525 | 3,685 | 15,824 | [ZIP · 682 KB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-3-four-tables.zip) |
| 4 | 1,185 | 5,330 | 18,115 | 161,068 | [ZIP · 7.6 MB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-4-four-tables.zip) |
| 5 | 4,897 | 56,714 | 74,471 | 1,709,590 | [ZIP · 90 MB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-5-four-tables.zip) |
| 6 | 16,608 | 584,281 | 252,068 | 17,576,040 | [ZIP · 1.05 GB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/h11-6-four-tables.zip) |
| 7 | 48,221 | 5,990,333 | 730,422 | 179,981,786 | [68 ZIP volumes · 6.24 GB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/h7-20261122) |
| 8 | 120,759 | 61,096,127 | 1,826,138 | 1,834,407,208 | [259 ZIP volumes · 64.14 GB](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/h8-20261201) |
| **Total** | **191,954** | **67,733,363** | **2,905,543** | **2,033,853,164** | |

Rank eight has 1,832,883,810 REF eigenfamilies and 1,523,398 NID eigenfamilies. The generic smoothness verdict is unresolved for 9,060 families within the per-family budget of 10 seconds and 4 GiB.

An involution is counted once on its polytope and can occur on several FRSTs. The smoothness field refers to a general member of the specified eigenfamily. Rank seven contributes 179,709,990 REF and 271,796 NID eigenfamily records. The smoothness field is `null` for 6 REF and 26,023 NID records at this rank.

<!-- NID HIGH START -->
## Higher-rank divisor exchanges

These ranks cover favourable polytopes with a proper divisor exchange, every compatible FRST and both polynomial parities. Counts of FRSTs include each supporting fan once per polytope. [Search the NID catalogue](https://groupofxg.github.io/toric-cy-orientifold-catalogue/nid.html)

| $h^{1,1}$ | NID-positive polytopes | Supporting FRSTs | Eigenfamilies | Download |
|---:|---:|---:|---:|---|
| 9 | 22,675 | 3,886,311 | 7,852,324 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h9-v1) |
| 10 | 36,368 | 19,599,859 | 39,381,130 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h10-v1) |
| 11 | 51,526 | 90,828,856 | 182,028,204 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h11-v1) |
| 12 | 67,582 | 415,830,619 | 832,660,186 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h12-v1) |

Download one polytope with `python fetch_nid.py P<h>_K<n>` using its catalogue ID. Each release includes a compressed TSV mapping external geometry keys to catalogue IDs and recording FRST support. Rank nine lists NID-positive objects. Higher ranks list every admitted exchange candidate.
<!-- NID HIGH END -->

## Find a record

The rank-eight reader locates public IDs and filters polytopes by $h^{2,1}$, NID availability and finite Cox action. Open the corresponding volume or original batch ZIP in the page to inspect fixed loci, Euler data, and the linked tables. The single-batch downloader fetches just the required ZIP member and verifies its SHA-256. [Rank-eight reader](https://groupofxg.github.io/toric-cy-orientifold-catalogue/rank-eight.html) · [Single-batch downloader](fetch_h8_batch.py)

```sh
python fetch_h8_batch.py P8_K11 --output P8_K11.zip
python select_families.py P8_K11.zip --kind REF --plane O7 --count
```

You can start with a physics question even if you do not know a catalogue ID. Select a Hodge number and the O-planes that must occur together, then narrow the results by involution type, parity or generic smoothness. Each match is one polynomial eigenfamily on one triangulation for one involution. Open its ID to inspect the fixed components and their equations, or share the query URL with a colleague.

* [Families with both O3 and O7 at $h^{1,1}=2$](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&rank=2&planes=O3,O7) (152 eigenfamilies).
* [Smooth reflection families with O7 and whole fixed-set Euler characteristic 48 at $h^{1,1}=3$](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&rank=3&kind=REF&planes=O7&smooth=smooth&euler=48) (231 eigenfamilies).
* [Local-D7 configurations with $L_{\mathrm{D3}}\geq 12$ at $h^{1,1}=3$](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&rank=3&d3=12..) (724 eigenfamilies). This search uses equation (31) of the paper for smooth, Ω-odd families with a nonempty fixed set classified entirely as O3 or O7. The O3 point count, fixed-set Euler characteristic and D3 tadpole accept exact values and inclusive ranges, such as `3..5` or `12..`.

Paste a catalogue ID into the search page, or follow a record link directly. For example, `P2_1_T0_I1_Pplus` is the positive polynomial parity of divisor exchange 1 on triangulation 0 of polytope 1 at $h^{1,1}=2$. Its fixed locus is an O5 curve of Euler characteristic $-18$. The page also lets you switch to the other parity or export the selected triangulation and its associated records as JSON. [Open this example](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?h=2&p=1&t=P2_1_T0&i=P2_1_I1&s=Pplus)

Ranks one through six have a single download per rank. Rank seven has 68 volumes, each containing the original public batch archives under `batches/`. The detail page for a rank-seven record links its volume and names the inner batch. Each batch contains the four UTF-8 JSON Lines tables and the coefficient definitions. The IDs link each eigenfamily to its geometry and action.

| File | One row describes |
|---|---|
| `polytopes.jsonl` | A polytope and its ordered rays, Cox weights and finite actions. |
| `triangulations.jsonl` | An FRST of that polytope, with its Stanley–Reisner ideal, divisor data and intersection numbers. |
| `involutions.jsonl` | A divisor exchange or coordinate reflection on a polytope. |
| `orientifolds.jsonl` | A triangulation, an involution and a polynomial parity, with fixed loci, their Euler data and the generic smoothness verdict. |

In `orientifolds.jsonl`, use `triangulation_id` and `involution_id` to look up the corresponding rows. Every rank download includes `definitions/coefficients.jsonl`, which defines symbolic coefficients and algebraic roots by `orientifold_id`. Some original batch notes also refer to a companion evidence archive from the earlier computations. The release checksums identify the exact ZIP files distributed with this edition. [Field definitions in Appendix A](https://arxiv.org/html/2611.22785v1#A1.SS1) · [Archive checksums](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h1-h6-20261120/SHA256SUMS.txt)

For a local search, download the ZIP for the Hodge number of interest. The supplied [Python script](select_families.py) reads the compressed archive directly. This query counts smooth REF eigenfamilies with an O7 component and a **whole fixed-set** Euler characteristic of 48 at $h^{1,1}=3$.

```sh
python select_families.py h11-3-four-tables.zip --kind REF --smoothness smooth --plane O7 --euler 48 --count
```

The result is 231. Omit `--count` to write the matching JSON Lines records to standard output.

At rank seven, pass one or more numbered volumes as separate arguments. The result covers the supplied volumes. To search the entire rank without downloading the volumes, use the [rank-seven property search](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&rank=7).

```sh
python select_families.py h11-7-four-tables-part001.zip h11-7-four-tables-part002.zip --kind NID --count
```

To export the full records behind a web search, copy its URL and pass it to the same script along with the corresponding rank ZIP. This example writes all 152 eigenfamilies that contain both O3 and O7 at rank two to a JSON Lines file.

```sh
python select_families.py h11-2-four-tables.zip --query-url 'https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&rank=2&planes=O3,O7' > h2-o3-o7.jsonl
```

## Original catalogue

The original divisor-exchange and coordinate-reflection data are available separately. For studies that use those files, cite the catalogue paper by Xu Cao, Hongfei Gao and Xin Gao. [Original repository](https://github.com/GroupofXG/anewcydatabase) · [Original data release](https://github.com/GroupofXG/anewcydatabase/releases/tag/data-v1) · [JHEP 10 (2024) 188](https://doi.org/10.1007/JHEP10(2024)188)

## Citation

When citing a record, give its catalogue ID, the release tag (`h1-h6-20261120`, `h7-20261122` or `h8-20261201`), and the accompanying paper.

```bibtex
@misc{Cao:2026oee,
  author        = {Cao, Xu and Gao, Xin},
  title         = {Toric {Calabi--Yau} orientifolds: constructions, fixed loci and {O-plane} charges},
  year          = {2026},
  eprint        = {2611.22785},
  archivePrefix = {arXiv},
  primaryClass  = {hep-th}
}
```
