"""Query the catalogue's static property index with Python 3 and the standard library.

Keep select_families.py alongside this module. A count reads grouped statistics
only. A search fetches just the identifier blocks needed for the requested rows.

    from catalogue import Catalogue

    db = Catalogue()
    db.count(rank=2, planes=["O3", "O7"])
    db.count(scope="nid-all", smooth="smooth", o3="1..", d3="12..")
    db.search(scope="nid", smooth="smooth", d3="12..", limit=10, offset=0)
    db.search(query_url="?search=1&rank=3&kind=REF&planes=O7", limit=5)
    db.record("P6_15534_T21_I1_Pminus")
    db.record("P9_K1_TX2_I1_Pplus", geometry=True)

The default scope is 1–8. Use scope="nid" for 9–12, scope="nid-all" for
NID at ranks 1–12, scope="all" for all records, or supply a single rank.
Reflections are available at ranks 1–8 only.
Filter names and exact ranges match the web search. Use smooth="null" for
unresolved smoothness. A search link's page number is ignored, so pagination
always starts at the supplied zero-based offset. Results are summaries with
stable identifiers and record URLs, ordered as on the website.
"""
from array import array
from base64 import b64decode
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from functools import lru_cache
import gzip
from hashlib import sha256
from io import BytesIO
from itertools import accumulate
import json
import re
import sys
from tempfile import SpooledTemporaryFile
from urllib.parse import urlencode, urljoin
from urllib.request import Request, urlopen
from zipfile import ZipFile

from select_families import (CATEGORIES, MAX_SAFE_INTEGER, PLANE_BITS,
                             query_ranks, url_filters, within)

SITE = "https://groupofxg.github.io/toric-cy-orientifold-catalogue/"
RAW = "https://raw.githubusercontent.com/GroupofXG/toric-cy-orientifold-catalogue/"
RELEASES = "https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/"
FAMILY_ID = re.compile(r"P([1-9]|1[012])_([KN]?(?:0|[1-9][0-9]*))_"
                       r"(T(?:X[1-9][0-9]*|0|[1-9][0-9]*))_([IR][1-9][0-9]*)_(Pplus|Pminus)")
COLUMNS = ("h21", "finite", "kind", "poly_parity", "omega", "smooth", "planes",
           "fixed_state", "euler", "o3", "h11_minus", "h21_minus", "count", "start")
FILTERS = set(CATEGORIES) | {"scope", "planes", "h21", "h11minus", "h21minus", "o3", "euler", "d3"}
ALIASES = {"parity": "poly_parity", "fixed": "fixed_state",
           "h11minus": "h11_minus", "h21minus": "h21_minus"}


def _query(query_url, options):
    all_ranks = False
    if query_url is not None:
        if options or not query_url:
            raise ValueError("Use a search URL or individual filters.")
    else:
        unknown = options.keys() - FILTERS
        if unknown:
            raise TypeError("Unknown catalogue filters: " + ", ".join(sorted(unknown)))
        params = {k: v for k, v in options.items() if v is not None and v != ""}
        # Across both web collections is a Python-only convenience.
        if params.get("scope") == "all":
            del params["scope"]
            all_ranks = "rank" not in params
        if "planes" in params and not isinstance(params["planes"], str):
            params["planes"] = ",".join(params["planes"])
        if isinstance(params.get("finite"), bool):
            params["finite"] = int(params["finite"])
        query_url = "?search=1&" + urlencode(params)
    fields = url_filters(query_url)
    ranks = query_ranks(query_url, fields)
    if all_ranks and fields.get("kind") != "REF":
        ranks = range(1, 13)
    return ranks, fields


def _delta_ids(data):
    """Decode the signed difference from the previous ID, reset at each block."""
    out = array("Q")
    previous = value = shift = 0
    for b in data:
        value |= (b & 127) << shift
        if b & 128:
            shift += 7
            if shift > 49:
                raise ValueError("Oversized identifier delta")
            continue
        previous += (value >> 1) ^ -(value & 1)
        if not 0 <= previous <= MAX_SAFE_INTEGER or value >> 1 > MAX_SAFE_INTEGER:
            raise ValueError("Invalid packed identifier")
        out.append(previous)
        value = shift = 0
    if shift:
        raise ValueError("Truncated identifier block")
    return out


def _local_d7(row):
    # The stored integer Euler number is four times the local-stack tadpole.
    return (row["smooth"] == "smooth" and row["omega"] == -1 and
            row["fixed_state"] == "listed" and row["planes"] in (1, 4, 5)
            and type(row["euler"]) is int)


def _matching(meta, filters):
    fields = meta["fields"]
    mask = filters.get("planes", 0)
    tests = [(fields.index(ALIASES.get(k, k)), v) for k, v in filters.items()
             if k not in ("planes", "o3", "euler", "d3")]
    ranges = [(fields.index("euler" if k == "d3" else k), filters[k])
              for k in ("euler", "o3", "d3") if k in filters]
    plane_col = fields.index("planes")
    for values in meta["groups"]:
        if values[plane_col] & mask != mask or any(values[i] != v for i, v in tests):
            continue
        if any(not within(values[i], bounds) for i, bounds in ranges):
            continue
        row = dict(zip(fields, values))
        if "d3" not in filters or _local_d7(row):
            yield row


def _summary(meta, row, packed):
    if not 0 <= packed <= MAX_SAFE_INTEGER or packed != int(packed):
        raise ValueError("Invalid identifier in the search index")
    slot, action_no = divmod(int(packed), meta["action_stride"])
    slot, tri_code = divmod(slot, meta["tri_stride"])
    if slot >= len(meta["polytopes"]):
        raise ValueError("Missing polytope in the search index")
    h, suffix = meta["rank"], meta["polytopes"][slot]
    pid = f"P{h}_{suffix}"
    tid = pid + ("_TX" if tri_code % 2 else "_T") + str(tri_code // 2)
    action = ("R" if row["kind"] == "REF" else "I") + str(action_no)
    aid = pid + "_" + action
    parity = "Pplus" if row["poly_parity"] == 1 else "Pminus"
    url = SITE + "?" + urlencode({"h": h, "p": suffix, "t": tid, "i": aid, "s": parity})
    if row["fixed_state"] == "empty":
        planes = "Empty fixed set"
    elif row["fixed_state"] == "unavailable":
        planes = "Unavailable"
    else:
        planes = " + ".join(k or "Unassigned" for k, bit in PLANE_BITS.items()
                           if row["planes"] & bit) or "Unassigned"
    return {
        "orientifold_id": f"{tid}_{action}_{parity}",
        "polytope_id": pid, "triangulation_id": tid, "involution_id": aid,
        "h11": h, "h21": row["h21"], "kind": row["kind"],
        "polynomial_parity": row["poly_parity"], "omega_parity": row["omega"],
        "smoothness": row["smooth"], "fixed_state": row["fixed_state"],
        "plane_types": planes, "euler_fixed": row["euler"], "o3_points": row["o3"],
        "h11_minus": row["h11_minus"], "h21_minus": row["h21_minus"],
        "finite_cox": row["finite"], "local_d7_L_D3": row["euler"] / 4 if _local_d7(row) else None,
        "record_url": url,
    }


def _zip_rows(file, h, pid, tid, aid, oid):
    """Read one row per table, without expanding a whole volume or JSONL file."""
    with ZipFile(file) as z:
        def read(table, key, target):
            directory = "definitions" if table == "coefficients" else f"h11={h}"
            # The public JSONL exports start every row with the primary key.
            prefix = ('{"' + key + '":"' + target + '"').encode()
            with z.open(directory + "/" + table + ".jsonl") as lines:
                for line in lines:
                    if line.startswith(prefix):
                        return json.loads(line)
            if table != "coefficients":
                raise KeyError(target)

        family = read("orientifolds", "orientifold_id", oid)
        return (read("polytopes", "polytope_id", pid), read("triangulations", "triangulation_id", tid),
                read("involutions", "involution_id", aid), family,
                read("coefficients", "orientifold_id", oid))


def _find(rows, key, value):
    for row in rows:
        if row[key] == value:
            return row
    raise KeyError(value)


def _seven_rows(data, pid, tid, aid, oid, sign):
    """Decode just the selected fan and sheet column in the rank-seven projection."""
    if data["v"] != 2:
        raise ValueError("Unsupported rank-seven record format")
    for name, values, pattern in data["t"]:
        if name == tid:
            break
    else:
        raise KeyError(tid)
    sheet, pos = data["patterns"][pattern]
    labels, columns = data["sheets"][sheet]
    for label, (families, coeffs) in zip(labels, columns):
        if pid + "_" + label != aid:
            continue
        slot = families[pos] if isinstance(families, list) else families
        indices = data["fam"][slot]
        fields = {k: data["famValues"][i][indices[i]] for i, k in enumerate(data["famKeys"])}
        if fields["polynomial_parity"] != sign:
            continue
        if fields["fixed_loci"] is not None:
            fields["fixed_loci"] = [data["components"][i] for i in fields["fixed_loci"]]
        family = dict(orientifold_id=oid, triangulation_id=tid, involution_id=aid, **fields)
        c = coeffs[pos] if isinstance(coeffs, list) else coeffs
        coeff = dict(orientifold_id=oid, **data["coef"][c]) if c >= 0 else None
        tri = dict(triangulation_id=tid, polytope_id=pid)
        for i, key in enumerate(data["keys"]):
            encoded, terms = data["vals"][i][values[i]], data["terms"][i]
            tri[key] = encoded if terms is None else [terms[j] for j in accumulate(encoded)]
        return (_find(data["p"], "polytope_id", pid), tri,
                _find(data["a"], "involution_id", aid), family, coeff)
    raise KeyError(oid)


def _has_tx(code, number):
    """A count means TX1..TXn. A string contains positive varint differences."""
    if type(code) is int:
        return 1 <= number <= code
    total = shift = delta = 0
    for b in b64decode(code, validate=True):
        delta |= (b & 127) << shift
        if b & 128:
            shift += 7
            if shift > 28:
                raise ValueError("Oversized FRST difference")
            continue
        total += delta
        if not delta or total > 0xffffffff:
            raise ValueError("Invalid FRST number")
        if total >= number:
            return total == number
        shift = delta = 0
    if shift or not total:
        raise ValueError("Incomplete FRST list")
    return False


def _compact_rows(block, pid, tid, aid, oid, sign, number):
    for poly, actions, tri, groups, definitions, values in block:
        if poly["polytope_id"] != pid:
            continue
        for slot, body, polys, fixed, code in groups:
            if (actions[slot]["involution_id"] != aid or values[body]["polynomial_parity"] != sign
                    or not _has_tx(code, number)):
                continue
            family = dict(orientifold_id=oid, triangulation_id=tid, involution_id=aid,
                          polynomials=values[polys], **values[body])
            family["fixed_loci"] = None if fixed is None else [values[i] for i in fixed]
            coeff = None
            for row, ids in definitions:
                if (row["orientifold_id"].rsplit("_", 2)[1:] == oid.rsplit("_", 2)[1:]
                        and _has_tx(ids, number)):
                    coeff = dict(row, orientifold_id=oid)
                    break
            return poly, tri if tri["triangulation_id"] == tid else None, actions[slot], family, coeff
        break
    raise KeyError(oid)


class Catalogue:
    """Read the published website or a mirror. Caches are local to this instance.

    base_url is the site root. To test an independent index tree, set index_url
    to the directory containing hN/groups.json.gz and hN/p0.bin.gz, etc.
    Both accept HTTP(S) and file URLs. No archive or token is required.
    """

    def __init__(self, base_url=SITE, *, index_url=None, timeout=60):
        self.base_url = base_url.rstrip("/") + "/"
        self.index_url = index_url.rstrip("/") + "/" if index_url else None
        self.timeout = timeout
        self._rank = lru_cache(maxsize=12)(self._rank)
        self._block = lru_cache(maxsize=3)(self._block)
        self._packed_root = lru_cache(maxsize=1)(self._packed_root)
        self._manifest = lru_cache(maxsize=1)(self._manifest)
        self._json = lru_cache(maxsize=1)(self._json)
        self._views = lru_cache(maxsize=1)(self._views)
        self._verified = lru_cache(maxsize=1)(self._verified)

    def _read(self, url):
        with urlopen(url, timeout=self.timeout) as response:
            raw = response.read()
        return gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw

    def _packed_root(self):
        reader = json.loads(self._read(self.base_url + "data/index/reader.json"))
        commit = reader["commit"]
        if commit == "local":
            return self.base_url + "packed/search/"
        if not re.fullmatch(r"[A-Fa-f0-9]{40}", commit):
            raise ValueError("Invalid reader data revision")
        return RAW + commit + "/search/"

    def _json(self, url):
        return json.loads(self._read(url))

    def _manifest(self):
        url = self.base_url + "data/manifest.json"
        info = self._json(url)
        root = urljoin(url, info.get("data_base_url", ".").rstrip("/") + "/")
        return root, {item["value"]: item["batch_index"] for item in info["h11"]}

    def _verified(self, url, digest):
        with urlopen(url, timeout=self.timeout) as response:
            raw = response.read()
        if sha256(raw).hexdigest() != digest:
            raise ValueError("Catalogue block failed SHA-256 verification")
        return json.loads(gzip.decompress(raw)) if raw.startswith(b"\x1f\x8b") else raw

    def _views(self, h):
        files = self._json(self.base_url + f"data/index/views-h{h}.json.gz")
        return {key[0] if h == 8 else key: (path, digest)
                for path, digest, keys in files for key in keys}

    def _release_rows(self, h, pid, tid, aid, oid):
        directory = self.base_url + "data/index/"
        if h == 8:
            idx = self._json(directory + "h8.json")
            batch = idx["polytopes"][pid][0]
            volume, start, size, digest = idx["batches"][batch]
            tag = "h8-20261201"
        else:
            idx = self._json(directory + f"nid-h{h}.json.gz")
            slot, start, size, digest = idx["objects"][pid][:4]
            name = idx["volumes"][slot]
            volume = name[0]
            tag = name[4] if len(name) > 4 and name[4] else idx["tag"]
        if (type(start) is not int or type(size) is not int or start < 0 or size < 1
                or not re.fullmatch(r"[\w.-]+/[\w.-]+\.zip", tag + "/" + volume)):
            raise ValueError("Invalid catalogue volume index")
        end = start + size - 1
        request = Request(RELEASES + tag + "/" + volume,
                          headers={"Range": f"bytes={start}-{end}", "Accept-Encoding": "identity"})
        with SpooledTemporaryFile(max_size=16 << 20) as file:
            check = sha256()
            with urlopen(request, timeout=self.timeout) as response:
                span = response.headers.get("Content-Range", "")
                if response.status != 206 or not re.fullmatch(rf"bytes {start}-{end}/[0-9]+", span):
                    raise ValueError("GitHub did not return the requested byte range")
                while file.tell() < size:
                    chunk = response.read(min(1 << 20, size - file.tell()))
                    if not chunk:
                        raise ValueError("Truncated release batch")
                    check.update(chunk)
                    file.write(chunk)
                if response.read(1) or check.hexdigest() != digest:
                    raise ValueError("Release batch failed SHA-256 verification")
            file.seek(0)
            return _zip_rows(file, h, pid, tid, aid, oid)

    def record(self, orientifold_id, *, geometry=False):
        """Return one family with its polytope, triangulation, involution and coefficients.

        The optional coefficients row is None when absent. At ranks 9–12 only
        TX1 includes triangulation geometry by default. For other fans, pass
        geometry=True to fetch the matching ZIP slice from GitHub Releases.
        At rank 8, fans beyond TX1 always need that slice. The download is
        verified against the published SHA-256 and discarded after reading.
        Invalid IDs raise ValueError. Missing families raise KeyError.
        """
        oid = orientifold_id
        match = isinstance(oid, str) and FAMILY_ID.fullmatch(oid)
        if not match:
            raise ValueError("Expected a full orientifold ID, e.g. P6_15534_T21_I1_Pminus")
        rank, suffix, fan, label, parity = match.groups()
        h, pid = int(rank), f"P{rank}_{suffix}"
        tid, aid = pid + "_" + fan, pid + "_" + label
        sign = 1 if parity == "Pplus" else -1
        if h <= 7:
            root, ranks = self._manifest()
            index = self._json(urljoin(root, ranks[h]))
            batch = index["batches"][index["polytopes"][suffix]]
            data = self._verified(urljoin(root, batch["file"]), batch["sha256"])
            if h == 7:
                rows = _seven_rows(data, pid, tid, aid, oid, sign)
            else:
                rows = _zip_rows(BytesIO(data), h, pid, tid, aid, oid)
        elif not fan.startswith("TX") or (h >= 9 and label.startswith("R")):
            raise KeyError(oid)
        elif fan != "TX1" and (h == 8 or geometry):
            rows = self._release_rows(h, pid, tid, aid, oid)
        else:
            path, digest = self._views(h)[pid]
            data = self._verified(urljoin(self._packed_root(), "../" + path), digest)
            rows = _compact_rows(data, pid, tid, aid, oid, sign, int(fan[2:]))
        poly, tri, action, family, coeff = rows
        if (poly["polytope_id"] != pid or action["polytope_id"] != pid
                or action["involution_id"] != aid or family["orientifold_id"] != oid
                or family["triangulation_id"] != tid or family["involution_id"] != aid
                or family["polynomial_parity"] != sign
                or (tri is None and (h <= 8 or geometry or fan == "TX1"))
                or (tri is not None and (tri["triangulation_id"] != tid or tri["polytope_id"] != pid))
                or (coeff is not None and coeff["orientifold_id"] != oid)):
            raise ValueError("Inconsistent catalogue rows for " + oid)
        # Packed blocks share dictionaries across families. Keep results independently editable.
        return deepcopy(dict(zip(("polytope", "triangulation", "involution", "orientifold", "coefficients"), rows)))

    def _rank(self, rank):
        if self.index_url or rank <= 7:
            url = (self.index_url or self.base_url + "search/") + f"h{rank}/groups.json.gz"
        else:
            url = self.base_url + f"data/index/h{rank}-groups.json.gz"
        meta = json.loads(self._read(url))
        if (meta.get("version") != 1 or meta.get("rank") != rank
                or not set(COLUMNS).issubset(meta["fields"])
                or meta.get("encoding") not in (None, "delta-varint-v1")
                or any(type(meta[k]) is not int or meta[k] <= 0
                       for k in ("action_stride", "tri_stride", "chunk_size"))):
            raise ValueError(f"Incompatible search index for h11={rank}")
        i, j = (meta["fields"].index(c) for c in ("start", "count"))
        total = 0
        for row in meta["groups"]:
            if len(row) != len(meta["fields"]) or row[i] != total or type(row[j]) is not int or row[j] < 1:
                raise ValueError(f"Inconsistent group offsets for h11={rank}")
            total += row[j]
        meta["total"] = total
        return meta

    def _block(self, rank, number):
        meta = self._rank(rank)
        root = self.index_url or (self.base_url + "search/" if rank <= 7 else self._packed_root())
        data = self._read(root + f"h{rank}/p{number}.bin.gz")
        if meta.get("encoding") == "delta-varint-v1":
            block = _delta_ids(data)
        else:
            block = array("d")
            block.frombytes(data)
            if sys.byteorder != "little":
                block.byteswap()
        size = meta["chunk_size"]
        if len(block) != min(size, meta["total"] - number * size):
            raise ValueError(f"Wrong identifier count for h11={rank}, block {number}")
        return block

    def count(self, *, query_url=None, **filters):
        """Count matching eigenfamilies without fetching any identifier blocks."""
        ranks, fields = _query(query_url, filters)

        def one(h):
            meta = self._rank(h)
            if not fields:
                return meta["total"]
            return sum(row["count"] for row in _matching(meta, fields))

        if len(ranks) == 1:
            return one(ranks[0])
        with ThreadPoolExecutor(max_workers=4) as pool:
            return sum(pool.map(one, ranks))

    def iter_search(self, *, limit=None, offset=0, query_url=None, **filters):
        """Yield summaries, skipping entire groups and blocks before offset."""
        if type(offset) is not int or offset < 0 or (limit is not None and (type(limit) is not int or limit < 0)):
            raise ValueError("Use nonnegative integers for limit and offset")
        ranks, fields = _query(query_url, filters)
        if limit == 0:
            return
        for rank in ranks:
            meta = self._rank(rank)
            size = meta["chunk_size"]
            if not fields and offset >= meta["total"]:
                offset -= meta["total"]
                continue
            for row in _matching(meta, fields):
                if offset >= row["count"]:
                    offset -= row["count"]
                    continue
                pos = row["start"] + offset
                end = row["start"] + row["count"]
                if limit is not None:
                    end = min(end, pos + limit)
                    limit -= end - pos
                offset = 0
                while pos < end:
                    number, start = divmod(pos, size)
                    block = self._block(rank, number)
                    length = min(end - pos, len(block) - start)
                    for i in range(start, start + length):
                        yield _summary(meta, row, block[i])
                    pos += length
                if limit == 0:
                    return

    def search(self, *, limit=25, offset=0, query_url=None, **filters):
        """Return one page of summaries. Use iter_search for unbounded streams."""
        if limit is None:
            raise ValueError("Use iter_search for a query without a limit")
        return list(self.iter_search(limit=limit, offset=offset, query_url=query_url, **filters))
