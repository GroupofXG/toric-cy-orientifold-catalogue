"""Offline regression tests for the Python catalogue and ZIP reader.

Run python -m unittest test_catalogue from the repository root.
"""
import gzip
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from catalogue import Catalogue, COLUMNS, SITE
from select_families import inputs, count_matches, query_ranks, url_filters


def pack(values):
    previous = 0
    out = bytearray()
    for value in values:
        delta = value - previous
        previous = value
        n = 2 * delta if delta >= 0 else -2 * delta - 1
        while n >= 128:
            out.append((n & 127) | 128)
            n >>= 7
        out.append(n)
    return bytes(out)


def write_index(base, rank):
    # Each rank spans two blocks. The first group crosses the block boundary.
    kind = "REF" if rank < 9 else "NID"
    data = {
        "version": 1, "rank": rank, "action_stride": 8, "tri_stride": 32,
        "chunk_size": 2, "fields": COLUMNS, "polytopes": ["K2", "K10"],
        "groups": [
            [52, 0, kind, 1, -1, "smooth", 5, "listed", 49, 3, 1, 2, 3, 0],
            [41, 1, "NID", -1, 1, None, 0, "unavailable", None, None, None, None, 1, 3],
        ],
    }
    if rank >= 7:
        data["encoding"] = "delta-varint-v1"
    directory = base / ("search" if rank <= 7 else "packed/search") / f"h{rank}"
    directory.mkdir(parents=True)
    groups = directory / "groups.json.gz" if rank <= 7 else base / f"data/index/h{rank}-groups.json.gz"
    groups.write_bytes(gzip.compress(json.dumps(data).encode()))
    if rank >= 8:
        (directory / "groups.json.gz").write_bytes(groups.read_bytes())
    for i, values in enumerate(((281, 1 if rank < 7 else 25), (43, 302))):
        block = pack(values) if rank >= 7 else struct.pack("<dd", *values)
        (directory / f"p{i}.bin.gz").write_bytes(gzip.compress(block))


class SearchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        base = Path(folder.name)
        (base / "data/index").mkdir(parents=True)
        (base / "data/index/reader.json").write_text('{"commit":"local"}', encoding="ascii")
        for rank in range(1, 13):
            write_index(base, rank)
        cls.base = base

    def setUp(self):
        self.db = Catalogue(base_url=self.base.as_uri())

    def test_scopes_and_lazy_counts(self):
        self.assertEqual(self.db.count(), 32)
        self.assertEqual(self.db.count(scope="nid"), 16)
        self.assertEqual(self.db.count(scope="all"), 48)
        self.assertEqual(self.db.count(scope="all", kind="REF"), 24)
        self.assertEqual(self.db.count(scope="all", kind="NID"), 24)
        self.assertEqual(self.db.count(query_url="?search=1&scope=nid&page=2"), 16)
        self.assertEqual(self.db.count(rank=12), 4)
        self.assertEqual(self.db._block.cache_info().misses, 0)

    def test_web_filters(self):
        fields = dict(rank=9, d3="49/4", smooth="smooth", kind="NID", planes=["O3", "O7"],
                      h21=52, h11minus=1, h21minus=2, fixed="listed", omega=-1,
                      parity=1, finite=False, euler="48..", o3="..3")
        self.assertEqual(self.db.count(**fields), 3)
        self.assertEqual(self.db.count(rank=9, d3="..12"), 0)
        self.assertEqual(self.db.count(rank=9, d3="12.25.."), 3)
        self.assertEqual(self.db.count(rank=9, planes="O5"), 0)
        self.assertEqual(self.db.count(rank=9, o3=0), 0)
        rows = self.db.search(query_url="?search=1&rank=9&smooth=null&fixed=unavailable&finite=1")
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["local_d7_L_D3"])
        self.assertIsNone(rows[0]["o3_points"])
        self.assertIsNone(rows[0]["smoothness"])

    def test_all_nid(self):
        url = "?search=1&scope=nid-all"
        rows = self.db.search(scope="all", kind="NID")
        self.assertEqual(len(rows), 24)
        self.assertEqual(self.db.search(scope="nid-all"), rows)
        self.assertEqual(self.db.search(query_url=url), rows)
        self.assertEqual(self.db.search(query_url=url + "&kind=NID"), rows)
        self.assertEqual(self.db.count(query_url=url + "&rank="), 24)
        self.assertEqual(self.db.count(query_url=url + "&rank=3"), 1)
        self.assertEqual(self.db.count(query_url=url + "&rank=12"), 4)
        self.assertEqual(self.db.count(query_url=url + "&smooth=smooth&o3=1..&d3=12.."), 12)
        self.assertEqual(self.db.search(query_url=url, offset=7, limit=2), rows[7:9])
        with self.assertRaises(ValueError):
            self.db.search(scope="nid-all", kind="REF")
        with self.assertRaises(ValueError):
            self.db.count(query_url=url + "&rank=1&kind=REF")

    def test_identifiers_and_order(self):
        row = self.db.search(rank=6, offset=1, limit=1)[0]
        self.assertEqual(row["orientifold_id"], "P6_K2_T0_R1_Pplus")
        rows = self.db.search(rank=12)
        self.assertEqual(rows[0]["record_url"], SITE + "?h=12&p=K10&t=P12_K10_TX1&i=P12_K10_I1&s=Pplus")
        self.assertEqual(rows[0]["local_d7_L_D3"], 12.25)
        self.assertEqual(rows[1]["orientifold_id"], "P12_K2_TX1_I1_Pplus")
        self.assertEqual(rows[2]["orientifold_id"], "P12_K2_TX2_I3_Pplus")
        self.assertEqual(self.db.search(limit=2, offset=31, scope="all")[1]["h11"], 9)
        self.assertEqual(self.db.search(limit=2, offset=31)[0]["h11"], 8)
        self.assertEqual(self.db.search(rank=12, offset=4), [])
        self.assertEqual(self.db.search(rank=9, limit=0), [])
        all_rows = list(self.db.iter_search(scope="all", planes="O3,O7"))
        self.assertEqual(len(all_rows), 36)
        for offset in (0, 2, 12, 31, 35, 36, 40):
            self.assertEqual(self.db.search(scope="all", planes="O3,O7", offset=offset, limit=6),
                             all_rows[offset:offset + 6])

    def test_skip_unwanted_blocks(self):
        db = Catalogue(index_url=(self.base / "packed/search").as_uri())
        db.search(rank=12, offset=3, limit=1)
        db.search(rank=12, offset=2, limit=1)
        self.assertEqual(db._block.cache_info().misses, 1)

    def test_invalid_arguments(self):
        for args in (dict(rank=13), dict(rank=9, kind="REF"), dict(scope="nid", kind="REF"),
                     dict(limit=-1), dict(offset=1.5), dict(d3="1/3"), dict(o3="-1"),
                     dict(query_url="?search=1", rank=9), dict(planes="O4")):
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.db.search(**args)
        with self.assertRaises(TypeError):
            self.db.search(unknown="1")


class RecordTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.db = Catalogue(self.base.as_uri())
        self.write("data/index/reader.json", {"commit": "local"})
        self.write("data/manifest.json", {"h11": [
            {"value": h, "batch_index": f"index/h{h}.json"} for h in (2, 7)]})

    def write(self, path, obj):
        file = self.base / path
        file.parent.mkdir(parents=True, exist_ok=True)
        raw = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
        if path.endswith(".gz"):
            raw = gzip.compress(raw)
        file.write_bytes(raw)
        return sha256(raw).hexdigest()

    @staticmethod
    def batch(h, fan, aid="I1"):
        pid = f"P{h}_K1"
        tid = pid + "_" + fan
        oid = tid + "_" + aid + "_Pplus"
        buf = BytesIO()
        with ZipFile(buf, "w", ZIP_DEFLATED) as z:
            for name, row in (
                ("polytopes", dict(polytope_id=pid)),
                ("triangulations", dict(triangulation_id=tid, polytope_id=pid, SR=[[2, 5]])),
                ("involutions", dict(involution_id=pid + "_" + aid, polytope_id=pid)),
                ("orientifolds", dict(orientifold_id=oid, involution_id=pid + "_" + aid,
                                      triangulation_id=tid, polynomial_parity=1, fixed_loci=[])),
            ):
                z.writestr(f"h11={h}/{name}.jsonl", json.dumps(row, separators=(",", ":")) + "\n")
            z.writestr("definitions/coefficients.jsonl", b"")
        return buf.getvalue()

    def test_zip_record(self):
        digest = self.write("data/low.zip", self.batch(2, "T0"))
        self.write("data/index/h2.json", {"polytopes": {"K1": "b"},
                                          "batches": {"b": {"file": "low.zip", "sha256": digest}}})
        row = self.db.record("P2_K1_T0_I1_Pplus")
        self.assertEqual(row["triangulation"]["SR"], [[2, 5]])
        self.assertIsNone(row["coefficients"])
        with self.assertRaises(KeyError):
            self.db.record("P2_K1_T0_I1_Pminus")
        with self.assertRaises(ValueError):
            self.db.record("P2_K1_T0_I1")
        self.write("data/low.zip", b"invalid")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            Catalogue(self.base.as_uri()).record("P2_K1_T0_I1_Pplus")

    def test_seven(self):
        data = dict(v=2, p=[dict(polytope_id="P7_K1")],
                    a=[dict(polytope_id="P7_K1", involution_id="P7_K1_R2")],
                    t=[["P7_K1_TX1", [0, 0], 0]], keys=["SR", "divisor_basis"],
                    terms=[[[1, 3], [2, 4], [3, 5]], None], vals=[[[0, 2]], [[1, 4]]],
                    patterns=[[0, 1]], sheets=[[["R2", "R2"], [[0, -1], [[0, 1], [-1, 0]]]]],
                    famKeys=["polynomial_parity", "fixed_loci"], famValues=[[1, -1], [None, [0]]],
                    fam=[[0, 0], [1, 1]], components=[{"type": "O3"}], coef=[{"c": 3}])
        digest = self.write("data/b.gz", data)
        self.write("data/index/h7.json", {"polytopes": {"K1": "b"},
                                          "batches": {"b": {"file": "b.gz", "sha256": digest}}})
        oid = "P7_K1_TX1_R2_Pminus"
        row = self.db.record(oid)
        self.assertEqual(row["triangulation"]["SR"], [[1, 3], [3, 5]])
        self.assertEqual(row["orientifold"]["fixed_loci"], [{"type": "O3"}])
        self.assertEqual(row["coefficients"], {"orientifold_id": oid, "c": 3})
        row["orientifold"]["fixed_loci"].clear()
        self.assertTrue(self.db.record(oid)["orientifold"]["fixed_loci"])
        self.assertIsNone(self.db.record("P7_K1_TX1_R2_Pplus")["coefficients"])

    def test_compact(self):
        for h in (8, 9, 10, 11, 12):
            pid = f"P{h}_K1"
            path = f"views/h{h}/b.gz"
            # AQI= encodes TX1, TX3. A bare integer 3 denotes TX1 through TX3.
            block = [[dict(polytope_id=pid), [dict(polytope_id=pid, involution_id=pid + "_I1")],
                      dict(triangulation_id=pid + "_TX1", polytope_id=pid),
                      [[0, 0, 1, [2], "AQI="], [0, 3, 1, None, 3]],
                      [[dict(orientifold_id=pid + "_TX1_I1_Pplus", c=10), "AQI="]],
                      [dict(polynomial_parity=1), {"f": []}, {"type": "O7"}, dict(polynomial_parity=-1)]]]
            digest = self.write("packed/" + path, block)
            keys = [[pid, 1, 1, 2]] if h == 8 else [pid]
            self.write(f"data/index/views-h{h}.json.gz", [[path, digest, keys]])
            self.assertIsNotNone(self.db.record(pid + "_TX1_I1_Pplus")["triangulation"])
            if h == 8:
                continue
            oid = pid + "_TX3_I1_Pplus"
            row = self.db.record(oid)
            self.assertIsNone(row["triangulation"])
            self.assertEqual(row["coefficients"]["orientifold_id"], oid)
            self.assertEqual(row["orientifold"]["fixed_loci"], [{"type": "O7"}])
            self.assertIsNone(self.db.record(pid + "_TX2_I1_Pminus")["orientifold"]["fixed_loci"])
            with self.assertRaises(KeyError):
                self.db.record(pid + "_TX2_I1_Pplus")

    def test_verified_byte_ranges(self):
        for h in (8, 10):
            data = self.batch(h, "TX2")
            oid = f"P{h}_K1_TX2_I1_Pplus"
            spec = [100, len(data), sha256(data).hexdigest()]
            if h == 8:
                tag = "h8-20261201"
                self.write("data/index/h8.json", {"polytopes": {"P8_K1": ["b"]},
                                                   "batches": {"b": ["v.zip", *spec]}})
            else:
                tag = "nid-h10-v2"
                self.write("data/index/nid-h10.json.gz", {
                    "objects": {"P10_K1": [0, *spec]}, "tag": "nid-h10-v1",
                    "volumes": [["v.zip", 0, "", 0, tag]]})
            end = 99 + len(data)

            def fetch(req, timeout):
                self.assertTrue(req.full_url.endswith("/download/" + tag + "/v.zip"))
                self.assertEqual(req.get_header("Range"), f"bytes=100-{end}")
                return response

            # Prime the local volume index before mocking the release request.
            url = "h8.json" if h == 8 else "nid-h10.json.gz"
            self.db._json(self.base.as_uri() + "/data/index/" + url)
            with patch("catalogue.urlopen", fetch):
                for status, raw, error in ((206, data, None), (200, data, "byte range"),
                                           (206, data[:-1], "Truncated"), (206, bytes(len(data)), "SHA-256")):
                    response = BytesIO(raw)
                    response.status = status
                    response.headers = {"Content-Range": f"bytes 100-{end}/9999"}
                    if error:
                        with self.assertRaisesRegex(ValueError, error):
                            self.db.record(oid, geometry=h > 8)
                    else:
                        row = self.db.record(oid, geometry=h > 8)
                        self.assertEqual(row["triangulation"]["SR"], [[2, 5]])


class ArchiveTests(unittest.TestCase):
    def test_nid_only_link(self):
        with TemporaryDirectory() as tmp:
            paths = []
            for h in (3, 12):
                path = Path(tmp) / f"rank{h}.zip"
                paths.append(path)
                if h == 12:
                    path.write_bytes(self.object_zip(h, 1))
                else:
                    with ZipFile(path, "w") as archive:
                        archive.writestr("h11=3/involutions.jsonl",
                                         '{"involution_id":"P3_K1_R1","type":"reflection"}\n'
                                         '{"involution_id":"P3_K1_I1","type":"divisor_exchange"}\n')
                        archive.writestr("h11=3/orientifolds.jsonl",
                                         '{"involution_id":"P3_K1_R1"}\n{"involution_id":"P3_K1_I1"}\n')
            for suffix in ("", "&kind=NID"):
                url = "?search=1&scope=nid-all" + suffix
                filters = url_filters(url)
                ranks = query_ranks(url, filters)
                self.assertEqual(filters, {"kind": "NID"})
                self.assertEqual(count_matches(inputs(paths, ranks), filters, True), 2)
            with self.assertRaises(ValueError):
                url_filters("?search=1&scope=nid-all&kind=REF")

    @staticmethod
    def object_zip(h, n):
        pid = f"P{h}_K{n}"
        buf = BytesIO()
        with ZipFile(buf, "w", ZIP_DEFLATED) as z:
            for key, row in (
                ("polytopes", {"polytope_id": pid}),
                ("involutions", {"involution_id": pid + "_I1", "type": "divisor_exchange"}),
                ("orientifolds", {"orientifold_id": pid + "_TX1_I1_Pplus", "involution_id": pid + "_I1"}),
            ):
                z.writestr(f"h11={h}/{key}.jsonl", json.dumps(row) + "\n")
        return buf.getvalue()

    def test_nested_and_direct(self):
        with TemporaryDirectory() as tmp:
            for h in (7, 8, 9, 10, 11, 12):
                path = Path(tmp) / f"rank{h}.zip"
                with ZipFile(path, "w", ZIP_STORED if h % 2 else ZIP_DEFLATED) as volume:
                    for n in (1, 2):
                        name = f"objects/P{h}_K{n}.zip" if h >= 9 else f"batches/h{h}_b{n:05d}.zip"
                        volume.writestr(name, self.object_zip(h, n))
                url = f"?search=1&rank={h}&kind=NID"
                filters = url_filters(url)
                ranks = query_ranks(url, filters)
                self.assertEqual(count_matches(inputs([path], ranks), filters, True), 2)
                with self.assertRaises(ValueError):
                    inputs([path, path], ranks)
            for n in (1, 2):
                (Path(tmp) / f"P12_K{n}.zip").write_bytes(self.object_zip(12, n))
            paths = inputs([str(Path(tmp) / "P12_*.zip")], [12])
            self.assertEqual(count_matches(paths, {"id": "P12_K2_TX1_I1_Pplus"}, True), 1)
            with self.assertRaises(ValueError):
                inputs([Path(tmp) / "P12_K1.zip"], range(1, 9))


if __name__ == "__main__":
    unittest.main()
