/* Ranks 8–12. The Pages manifest identifies one public inner ZIP by
 * offset, byte length and SHA-256. Verify it before opening any table.
 * The reader keeps the compressed Blob and decompresses only needed rows.
 */
(() => {
  "use strict";
  const release = "https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases/download/";
  const endpoints = new Map([["com", "https://gh-proxy.com/"], ["org", "https://gh-proxy.org/"]]);
  const text = new TextDecoder("utf-8", {fatal:true});
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const valid = n => Number.isSafeInteger(n) && n >= 0;
  const zipError = "Invalid catalogue ZIP structure.";
  const mismatch = "This archive does not match the selected batch's SHA-256 checksum.";
  const rangeError = "The relay did not return the exact byte range for this batch.";

  // Web Crypto accepts only whole buffers. Use standard streaming SHA-256
  // for large archives to avoid copying a second 645 MiB buffer into memory.
  const K = Uint32Array.of(
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2);
  const rotr = (x, n) => x >>> n | x << (32 - n);
  class Digest {
    state = Uint32Array.of(0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19);
    words = new Uint32Array(64);
    tail = new Uint8Array(64);
    size = 0;
    block(data, at) {
      const w = this.words, s = this.state;
      for (let i=0; i<16; ++i) w[i] = data.getUint32(at+4*i);
      for (let i=16; i<64; ++i) {
        const a=w[i-15], b=w[i-2];
        w[i] = w[i-16] + (rotr(a,7)^rotr(a,18)^(a>>>3)) + w[i-7] + (rotr(b,17)^rotr(b,19)^(b>>>10));
      }
      let a=s[0], b=s[1], c=s[2], d=s[3], e=s[4], f=s[5], g=s[6], h=s[7];
      for (let i=0; i<64; ++i) {
        const t=h+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+K[i]+w[i];
        const u=(rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c));
        h=g; g=f; f=e; e=(d+t)|0; d=c; c=b; b=a; a=(t+u)|0;
      }
      s[0]+=a; s[1]+=b; s[2]+=c; s[3]+=d; s[4]+=e; s[5]+=f; s[6]+=g; s[7]+=h;
    }
    update(bytes) {
      const n=this.size % 64;
      this.size+=bytes.length;
      let i=0;
      if (n) {
        i=Math.min(64-n,bytes.length);
        this.tail.set(bytes.subarray(0,i),n);
        if (i+n<64) return;
        this.block(new DataView(this.tail.buffer),0);
      }
      const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      for (;i+64<=bytes.length;i+=64) this.block(data,i);
      this.tail.set(bytes.subarray(i));
    }
    end() {
      const pad=new Uint8Array(1+((119-this.size%64)%64)+8);
      pad[0]=128;
      new DataView(pad.buffer).setBigUint64(pad.length-8,BigInt(this.size)*8n);
      this.update(pad);
      return Array.from(this.state, n=>n.toString(16).padStart(8,"0")).join("");
    }
  }

  async function verifiedBlob(spec, options) {
    const {rank, volume, tag, offset, bytes, sha}=spec;
    const {source, file, signal, progress}=options;
    check(valid(offset) && valid(bytes) && bytes>0 && valid(offset+bytes) &&
      /^[a-f0-9]{64}$/i.test(sha), "Invalid batch coordinates or digest.");
    const end=offset+bytes-1;
    let local, body;
    if (source==="local") {
      check(file instanceof Blob && (file.size===bytes || file.size>end), "Choose the original batch ZIP or its complete release volume.");
      local=file.size===bytes ? file : file.slice(offset,end+1);
      body=local.stream();
    } else {
      const known=rank===8
        ? tag==="h8-20261201" && /^h11-8-four-tables-(?:newservice2|service)-\d+\.zip$/.test(volume)
        : tag==="nid-h"+rank+"-v1" && new RegExp("^nid-h"+rank+"-(?:old|new)-\\d+\\.zip$").test(volume);
      check(known && endpoints.has(source), "Unknown release or transfer source.");
      const url=endpoints.get(source)+release+tag+"/"+volume;
      const r=await fetch(url,{
        headers:{Range:"bytes="+offset+"-"+end,Accept:"application/octet-stream"},
        referrerPolicy:"no-referrer",credentials:"omit",redirect:"error",signal
      });
      const match=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(r.headers.get("content-range"));
      if (r.status!==206 || !match || +match[1]!==offset || +match[2]!==end || +match[3]<=end ||
          (r.headers.has("content-length") && Number(r.headers.get("content-length"))!==bytes)) {
        await r.body?.cancel().catch(()=>{});
        throw Error(r.ok ? rangeError : "The release relay returned HTTP "+r.status+".");
      }
      body=r.body;
    }
    signal?.throwIfAborted();
    const digest=bytes>32*1024*1024 ? new Digest() : null;
    let received=0, last=0;
    const measured=body.pipeThrough(new TransformStream({
      transform(chunk, stream) {
        signal?.throwIfAborted();
        received+=chunk.byteLength;
        check(received<=bytes,rangeError);
        digest?.update(chunk);
        if (received===bytes || performance.now()-last>100) {
          last=performance.now();
          progress?.(received,bytes);
        }
        if (!local) stream.enqueue(chunk);
      }
    }),{signal});
    let zip;
    if (local) {
      await measured.pipeTo(new WritableStream(),{signal});
      zip=local;
    } else {
      try {
        zip=await new Response(measured).blob();
      } catch (error) {
        // Some engines report stream cancellation as a generic network failure.
        signal?.throwIfAborted();
        check(received<=bytes,rangeError);
        throw error;
      }
    }
    signal?.throwIfAborted();
    check(received===bytes && zip.size===bytes,rangeError);
    const actual=digest ? digest.end() : hex(new Uint8Array(await crypto.subtle.digest("SHA-256",await zip.arrayBuffer())));
    signal?.throwIfAborted();
    check(actual===sha.toLowerCase(),mismatch);
    return zip;
  }

  // All released inner archives have a standard end directory. Large JSONL
  // *members* can use 64-bit size fields even when compressed below 4 GiB.
  async function members(zip,signal) {
    const read=async(start,size)=>{
      signal?.throwIfAborted();
      check(start>=0 && start+size<=zip.size,zipError);
      return new DataView(await zip.slice(start,start+size).arrayBuffer());
    };
    const length=Math.min(65557,zip.size);
    const tail=await read(zip.size-length,length);
    let end=length-22;
    for (;end>=0;--end) {
      if (tail.getUint32(end,true)===0x06054b50 && end+22+tail.getUint16(end+20,true)===length) break;
    }
    check(end>=0,zipError);
    const count=tail.getUint16(end+10,true);
    const size=tail.getUint32(end+12,true), start=tail.getUint32(end+16,true);
    check(start+size===zip.size-length+end && count<65535,zipError);
    const data=await read(start,size), map=new Map();
    const u16=i=>data.getUint16(i,true), u32=i=>data.getUint32(i,true);
    let at=0;
    for (let i=0;i<count;++i) {
      check(at+46<=size && u32(at)===0x02014b50 && !(u16(at+8)&1),zipError);
      const n=u16(at+28), extra=at+46+n, after=extra+u16(at+30), next=after+u16(at+32);
      check(next<=size,zipError);
      const name=text.decode(new Uint8Array(data.buffer,at+46,n));
      const method=u16(at+10);
      let compressed=u32(at+20), raw=u32(at+24), local=u32(at+42);
      const sentinel=0xffffffff;
      if ([compressed,raw,local].includes(sentinel)) {
        let j=extra;
        while (j+4<=after && u16(j)!==1) j+=4+u16(j+2);
        check(j+4<=after && u16(j)===1,zipError);
        const stop=j+4+u16(j+2);
        j+=4;
        const large=()=>{
          check(j+8<=stop && stop<=after,zipError);
          const v=Number(data.getBigUint64(j,true));
          j+=8;
          check(valid(v),zipError);
          return v;
        };
        if (raw===sentinel) raw=large();
        if (compressed===sentinel) compressed=large();
        if (local===sentinel) local=large();
      }
      const header=await read(local,30);
      check(header.getUint32(0,true)===0x04034b50 && header.getUint16(8,true)===method,zipError);
      const first=local+30+header.getUint16(26,true)+header.getUint16(28,true);
      check(!map.has(name) && first+compressed<=start && (method===0 || method===8),zipError);
      map.set(name,{first,compressed,raw,method});
      at=next;
    }
    check(at===size,zipError);
    return map;
  }

  async function open(spec,options={}) {
    const {pid}=spec, rank=Number(spec.rank);
    const {signal}=options;
    signal?.throwIfAborted();
    check(Number.isInteger(rank) && rank>=8 && rank<=12 &&
      new RegExp("^P"+rank+"_K?\\d+$").test(pid),"Invalid public polytope identifier.");
    const zip=await verifiedBlob({...spec,rank},options);
    const directory=await members(zip,signal);
    const base="h11="+rank+"/", prefix=pid+"_";
    const keys={
      polytopes:"polytope_id",triangulations:"triangulation_id",
      involutions:"involution_id",orientifolds:"orientifold_id",coefficients:"orientifold_id"
    };
    const table=name=>(name==="coefficients" ? "definitions/" : base)+name+".jsonl";
    for (const name of Object.keys(keys)) check(directory.has(table(name)),"Missing table "+table(name)+".");

    // Scan one JSONL field without materializing the entire inflated member.
    // The canonical exports start each row with its public ID. Skip other
    // IDs before JSON.parse, retaining a fallback for other key orderings.
    async function scan(name, idStart, visit, stop) {
      stop?.throwIfAborted();
      const {first,compressed,raw,method}=directory.get(table(name));
      if (!raw) return;
      const key=keys[name], marker='{"'+key+'":"', match=marker+idStart;
      let stream=zip.slice(first,first+compressed).stream();
      if (method===8) stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const reader=stream.getReader();
      const cancel=()=>reader.cancel().catch(()=>{});
      stop?.addEventListener("abort",cancel,{once:true});
      const decoder=new TextDecoder("utf-8",{fatal:true});
      let rest="", length=0, tick=performance.now();
      function process(line) {
        if (!line || (line.startsWith(marker) && !line.startsWith(match))) return false;
        const row=JSON.parse(line);
        return row[key].startsWith(idStart) && visit(row);
      }
      try {
        for (;;) {
          const {done,value}=await reader.read();
          stop?.throwIfAborted();
          if (done) break;
          length+=value.byteLength;
          check(length<=raw,zipError);
          const chunk=rest+decoder.decode(value,{stream:true});
          let at=0,end;
          while ((end=chunk.indexOf("\n",at))!==-1) {
            if (process(chunk.slice(at,end))) return;
            at=end+1;
          }
          rest=chunk.slice(at);
          if (performance.now()-tick>35) {
            await new Promise(resolve=>setTimeout(resolve,0));
            stop?.throwIfAborted();
            tick=performance.now();
          }
        }
        check(length===raw,zipError);
        process(rest+decoder.decode());
      } finally {
        stop?.removeEventListener("abort",cancel);
        await cancel();
        reader.releaseLock();
      }
    }

    let polytope;
    const byAction=new Map();
    await scan("polytopes",pid,row=>{
      if (row.polytope_id!==pid) return false;
      polytope=row;
      return true;
    },signal);
    check(polytope && polytope.h11===rank,"This archive does not contain "+pid+".");
    await scan("involutions",prefix,row=>{
      check(row.polytope_id===pid && !byAction.has(row.involution_id),"Invalid involution record.");
      byAction.set(row.involution_id,row);
    },signal);
    check(byAction.size>0,"No involutions are recorded for "+pid+".");
    signal?.throwIfAborted();

    const normalize=(value,isTri)=>{
      let t=String(value??"").trim().toUpperCase();
      if (!t) return "";
      if (t.startsWith(prefix)) t=t.slice(prefix.length);
      if (isTri && /^\d+$/.test(t)) t="TX"+t;
      check((isTri ? /^TX?\d+$/ : /^[IR]\d+$/).test(t),
            (isTri ? "Enter a triangulation ID" : "Enter an involution ID")+" for "+pid+".");
      return prefix+t;
    };
    const parity=value=>{
      const p=String(value??"").trim().toLowerCase();
      if (!p) return "";
      if (["1","+1","+","pplus"].includes(p)) return "Pplus";
      if (["-1","−1","-","pminus"].includes(p)) return "Pminus";
      throw Error("Use polynomial parity +1 or −1.");
    };
    function validate(row) {
      const {triangulation_id:t,involution_id:a,polynomial_parity:p,orientifold_id:id}=row;
      check(t.startsWith(prefix) && /^TX?\d+$/.test(t.slice(prefix.length)) && byAction.has(a) &&
            (p===1 || p===-1) && id===t+"_"+a.slice(prefix.length)+(p===1?"_Pplus":"_Pminus"),
            "An eigenfamily references a missing or inconsistent parent.");
    }

    async function list(filters={},stop) {
      const tri=normalize(filters.tri,true), action=normalize(filters.action,false);
      const sign=parity(filters.parity);
      const wanted=Array.isArray(filters.plane) ? filters.plane : String(filters.plane??"").split(",");
      const planes=wanted.map(p=>String(p).trim().toUpperCase()).filter(Boolean);
      const limit=Number(filters.limit??40), offset=Number(filters.offset??0);
      check(valid(limit) && limit>0 && valid(offset),"Invalid result page.");
      const rows=[];
      let skip=offset, more=false;
      await scan("orientifolds",tri ? tri+"_" : prefix,row=>{
        validate(row);
        if (tri && row.triangulation_id!==tri || action && row.involution_id!==action ||
            sign && !row.orientifold_id.endsWith("_"+sign)) return false;
        if (!planes.every(p=>row.fixed_loci?.some(l=>(l.type??l.plane_type)===p))) return false;
        if (skip) { --skip; return false; }
        if (rows.length===limit) { more=true; return true; }
        rows.push(row);
        return false;
      },stop);
      return {rows,more};
    }

    async function first(action,stop) {
      const id=normalize(action,false);
      let chosen;
      await scan("orientifolds",prefix,row=>{
        if (id && row.involution_id!==id) return false;
        validate(row);
        chosen=row.triangulation_id;
        return true;
      },stop);
      check(chosen,"No supporting FRST was found for "+(id||pid)+".");
      return chosen;
    }

    let last;
    async function entry(value,stop) {
      stop?.throwIfAborted();
      const id=normalize(value,true);
      check(id,"Select a triangulation.");
      if (last?.id===id) return last;
      const families=new Map(), support=new Map(), coefficients={};
      let triangulation;
      await scan("triangulations",id,row=>{
        if (row.triangulation_id!==id) return false;
        check(row.polytope_id===pid,"The triangulation belongs to a different polytope.");
        triangulation=row;
        return true;
      },stop);
      check(triangulation,id+" is absent from this batch.");
      // Do not assume that rows are ordered, or that each exchange acts on
      // every FRST. Only stop when all possible pairs of signs are accounted for.
      await scan("orientifolds",id+"_",row=>{
        validate(row);
        check(row.triangulation_id===id && !families.has(row.orientifold_id),"Duplicate or inconsistent eigenfamily.");
        families.set(row.orientifold_id,row);
        support.set(row.involution_id,byAction.get(row.involution_id));
        return families.size===2*byAction.size;
      },stop);
      check(families.size>0 && families.size===2*support.size,"Missing eigenfamilies for "+id+".");
      await scan("coefficients",id+"_",row=>{
        const key=row.orientifold_id;
        check(families.has(key) && !Object.hasOwn(coefficients,key),"Invalid coefficient definition.");
        coefficients[key]=row;
      },stop);
      stop?.throwIfAborted();
      last={id,polytope,triangulation,involutions:[...support.values()],sectors:[...families.values()],coefficients};
      return last;
    }

    return {polytope,actions:[...byAction.values()],first,list,entry};
  }
  window.catalogueArchive=Object.freeze({open});
})();
