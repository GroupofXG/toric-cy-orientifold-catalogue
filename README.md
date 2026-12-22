# Toric Calabi–Yau Orientifold Catalogue

This repository accompanies **Toric Calabi–Yau orientifolds: constructions, fixed loci and O-plane charges** by Xu Cao and Xin Gao. [arXiv:2611.22785](https://arxiv.org/abs/2611.22785)

**[Search the catalogue](https://groupofxg.github.io/toric-cy-orientifold-catalogue/)** · [Python queries](#query-with-python) · [Look up a catalogue ID](https://groupofxg.github.io/toric-cy-orientifold-catalogue/#lookup) · [Data releases](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases) · [Reader’s guide](https://groupofxg.github.io/toric-cy-orientifold-catalogue/guide.html)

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

At $h^{1,1}=9$ through $12$ the catalogue includes all proper divisor exchanges (NIDs) on favourable polytopes, every FRST supporting each exchange and both polynomial parities. This range excludes reflections. Counts of FRSTs include each supporting fan once per polytope. [Search the NID catalogue](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?scope=nid)

| $h^{1,1}$ | NID-positive polytopes | Supporting FRSTs | NIDs | Eigenfamilies | Download |
|---:|---:|---:|---:|---:|---|
| 9 | 22,675 | 3,886,311 | 25,629 | 7,852,324 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h9-v1) |
| 10 | 36,368 | 19,599,859 | 40,358 | 39,381,130 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h10-v1) |
| 11 | 51,526 | 90,828,856 | 55,792 | 182,028,204 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h11-v1) |
| 12 | 67,582 | 415,830,619 | 72,833 | 832,660,186 | [Four tables](https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/tag/nid-h12-v1) |
| **Total** | **178,151** | **530,145,645** | **194,612** | **1,061,921,844** | |

Download one polytope with `python fetch_nid.py P<h>_K<n>` using its catalogue ID. Each release includes a compressed TSV mapping external geometry keys to catalogue IDs and recording FRST support. Rank nine lists NID-positive objects. Higher ranks list every admitted exchange candidate.
<!-- NID HIGH END -->

## Query with Python

[Download the Python client (ZIP)](https://groupofxg.github.io/toric-cy-orientifold-catalogue/catalogue-python.zip) and extract it into your working directory. Alternatively, save [catalogue.py](catalogue.py) and [select_families.py](select_families.py) together. The client uses the Python standard library and reads public files over HTTPS. No GitHub token or local copy of a rank is required.

```python
from catalogue import Catalogue

db = Catalogue()
filters = dict(scope="nid", smooth="smooth", o3="1..", euler=48, d3="12..")
print(db.count(**filters))
rows = db.search(**filters, limit=10, offset=0)
for row in rows:
    print(row["orientifold_id"], row["euler_fixed"], row["o3_points"], row["record_url"])
if rows:
    tables = db.record(rows[0]["orientifold_id"])
    print(tables["orientifold"]["fixed_loci"])
```

| Argument | Selection |
|---|---|
| `scope="nid"` | All divisor exchanges at ranks 9–12. The default range is 1–8. Use `scope="nid-all"` or `scope="all", kind="NID"` for exchanges across 1–12. |
| `rank=12` | Only rank 12. With a specific rank, the client infers the relevant range. |
| `planes=["O3", "O7"]` | Both plane types occur in one family. |
| `euler=48`, `o3="1..5"`, `d3="49/4"` | Whole fixed-set Euler number, total O3 points, and local-stack D3 tadpole. Numeric bounds are inclusive. |
| `smooth="smooth"`, `"singular"` or `"null"` | Generic smoothness verdict. A null value records no verdict. |
| `query_url=...` | Reuse the filter settings of a web search in place of keyword filters. Pagination uses `offset` and `limit`. |

This [example search](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&scope=nid&smooth=smooth&o3=1..&euler=48&d3=12..) returns **3,337,031** eigenfamilies. For the assumed D7 configuration, $\chi(\mathrm{Fix}\,\sigma)=48$ fixes $L_{\mathrm{D3}}=12$, so the lower bound on the tadpole is redundant here. For instance, [P12_K29599_TX5064_I1_Pplus](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?h=12&p=K29599&t=P12_K29599_TX5064&i=P12_K29599_I1&s=Pplus) has nine O3 points.

`count` reads grouped statistics. `search` retrieves only the identifier blocks needed for a page. For a stream of summaries, use `db.iter_search(**filters)`. Each result includes the published ID and a record link. See the [field guide](https://groupofxg.github.io/toric-cy-orientifold-catalogue/guide.html#python) for individual records and bulk export.

## Find a record

The [catalogue](https://groupofxg.github.io/toric-cy-orientifold-catalogue/) offers three searches. Choose [NID and REF, ranks 1–8](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1), [NID, ranks 9–12](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?scope=nid&search=1) or [All NIDs, ranks 1–12](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&scope=nid-all). Each result is one triangulation, action and polynomial sign. Click the polytope number to open that family. Use **Copy ID** for the identifier in the published tables. The prefix K is significant. The [Action column](https://groupofxg.github.io/toric-cy-orientifold-catalogue/guide.html#actions) displays the encoded lattice class for a reflection and the polytope’s exchange identifier for an NID.

At ranks 9–12 the browser can read the fixed loci, polynomials, Hodge splitting and Euler data for any family directly from GitHub. For ranks 8–12 it includes the geometry of TX1 on every polytope. Other rank-eight FRSTs and additional high-rank intersection tables can be opened with **Read online**. That button requests the relevant part of a release through the selected third-party relay and verifies its SHA-256. You can instead open a local ZIP in the browser, or use the direct GitHub downloaders [fetch_h8_batch.py](fetch_h8_batch.py) and [fetch_nid.py](fetch_nid.py).

```sh
python fetch_h8_batch.py P8_K11 --output P8_K11.zip
python select_families.py P8_K11.zip --kind REF --plane O7 --count
```

### Example searches

* [All 1,063,774,342 NID eigenfamilies across ranks 1–12](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&scope=nid-all). Open **Counts by Hodge number** to inspect or select a single rank.

* [Smooth NID families with O3 points and a local D3 tadpole of at least 12 across ranks 9–12](https://groupofxg.github.io/toric-cy-orientifold-catalogue/?search=1&scope=nid&smooth=smooth&o3=1..&d3=12..).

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

## Reproducible queries

Save the search URL, release tag and family IDs with your analysis. Counts refer to eigenfamily records. Two triangulations supporting the same involution contribute separate records for each sign. An empty fixed set, a missing fixed-locus decomposition and an unresolved smoothness test have distinct meanings in the tables.

For ranks 8–12 the [reader manifest](site/data/index/reader.json) pins the Git revision containing the identifier blocks and the compressed record views. Property groups and the checksums of the views are in [site/data/index](site/data/index). The four-table downloads above are the source data. To check the Python client locally, run `python -m unittest test_catalogue` from the extracted client directory.

## Original catalogue

The original divisor-exchange and coordinate-reflection data are available separately. For studies that use those files, cite the catalogue paper by Xu Cao, Hongfei Gao and Xin Gao. [Original repository](https://github.com/GroupofXG/anewcydatabase) · [Original data release](https://github.com/GroupofXG/anewcydatabase/releases/tag/data-v1) · [JHEP 10 (2024) 188](https://doi.org/10.1007/JHEP10(2024)188)

## Citation

When citing a record, give its catalogue ID, the release tag (`h1-h6-20261120`, `h7-20261122`, `h8-20261201` or `nid-h9-v1` through `nid-h12-v1`), and the accompanying paper.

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
