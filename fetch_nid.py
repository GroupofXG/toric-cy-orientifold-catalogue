"""Fetch one original four-table ZIP from a published high-rank NID edition."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen

SITE='https://groupofxg.github.io/toric-cy-orientifold-catalogue/'
DOWNLOAD='https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/'


def fetch(identifier,output=None):
    m=re.fullmatch(r'(P(9|1[012])_K[1-9]\d*)(?:_[A-Za-z0-9_]+)?',identifier)
    if not m:raise ValueError('Enter a public polytope or record identifier')
    key,rank=m.groups()
    with urlopen(SITE+'data/index/nid-h'+rank+'.json.gz',timeout=90) as response:
        data=json.loads(gzip.decompress(response.read()))
    if data['rank']!=int(rank):raise ValueError('Unexpected rank manifest')
    v,offset,size,digest,*_=data['objects'][key]
    output=output or Path(key+'.zip')
    parts=data.get('segments',{}).get(key)
    if parts is not None:
        if not parts or len(set(parts))!=len(parts) or parts[0]!=v or sum(data['volumes'][i][1] for i in parts)!=size:
            raise ValueError('Invalid split-object manifest')
    h=hashlib.sha256()
    with output.open('xb') as stream:
        try:
            for i in (parts if parts is not None else [v]):
                name,total,part_digest,_,tag=data['volumes'][i]
                start=0 if parts is not None else offset
                expected=total if parts is not None else size
                end=start+expected-1
                req=Request(DOWNLOAD+tag+'/'+name,headers={} if parts is not None else {'Range':f'bytes={start}-{end}'})
                with urlopen(req,timeout=90) as response:
                    if parts is None:
                        if response.status!=206 or response.headers.get('Content-Range')!=f'bytes {start}-{end}/{total}':
                            raise IOError('GitHub did not return the requested byte range')
                    elif response.status!=200:
                        raise IOError('GitHub did not return the complete segment')
                    count=0; chunk_hash=hashlib.sha256() if parts is not None else None
                    for buf in iter(lambda:response.read(1<<20),b''):
                        count+=len(buf)
                        if count>expected:raise IOError('Unexpected response size')
                        h.update(buf)
                        if chunk_hash:chunk_hash.update(buf)
                        stream.write(buf)
                    if count!=expected or chunk_hash and chunk_hash.hexdigest()!=part_digest:
                        raise IOError('Segment size or SHA-256 differs')
            if stream.tell()!=size or h.hexdigest()!=digest:raise IOError('Original ZIP SHA-256 mismatch')
        except BaseException:
            stream.close();output.unlink();raise
    return output


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('identifier');p.add_argument('--output',type=Path)
    a=p.parse_args(); print(fetch(a.identifier,a.output))
