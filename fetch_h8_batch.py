"""Fetch one original rank-eight batch with HTTP Range and verify its SHA-256."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen


BASE = 'https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/h8-20261201/'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('identifier', help='P8_K11, a full catalogue record ID, or h8_b01234')
    parser.add_argument('--manifest',type=Path,help='Use a local h11-8-manifest.json.gz')
    parser.add_argument('--output',type=Path,help='Output path for the original batch ZIP')
    args = parser.parse_args()
    manifest = args.manifest.read_bytes() if args.manifest else urlopen(BASE+'h11-8-manifest.json.gz',timeout=90).read()
    index = json.loads(gzip.decompress(manifest))
    if index['tag']!='h8-20261201' or index['rank']!=8:
        raise ValueError('Wrong release manifest')
    identifier=args.identifier.strip()
    poly=re.match(r'^P8_(?:K)?\d+(?=_|$)',identifier,re.IGNORECASE)
    if poly:identifier=poly.group().upper()
    matches=[(v,b) for v in index['volumes'] for b in v['batches']
             if identifier==b['job'] or identifier in b['polytope_ids']]
    if len(matches)!=1:parser.error('The identifier does not select exactly one published batch')
    volume,batch=matches[0]
    if not re.fullmatch(r'h11-8-four-tables-(service|newservice2)-\d{3}\.zip',volume['file']):
        raise ValueError('Unexpected release filename')
    start=batch['offset']
    end=start+batch['bytes']-1
    request=Request(BASE+volume['file'],headers={'Range':f'bytes={start}-{end}'})
    with urlopen(request,timeout=90) as reply:
        if reply.status!=206 or reply.headers.get('Content-Range')!=f"bytes {start}-{end}/{volume['bytes']}":
            raise IOError('The download server did not provide the requested byte range')
        data=reply.read(batch['bytes']+1)
    if len(data)!=batch['bytes'] or hashlib.sha256(data).hexdigest()!=batch['sha256']:
        raise IOError('Downloaded batch failed its SHA-256 check')
    output=args.output or Path(batch['job']+'.zip')
    with output.open('xb') as stream:
        stream.write(data)
    print(output)


if __name__=='__main__':
    main()
