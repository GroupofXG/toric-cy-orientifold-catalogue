/* The original catalogue and the compact views have the same primary keys.
   Each list of positive TX deltas names the FRSTs carrying exactly one row body. */
window.catalogueData=(()=>{
  "use strict";
  const releases="https://github.com/GroupofXG/toric-cy-orientifold-catalogue/releases";
  let ready;
  const config=()=>ready??=fetch("./data/index/reader.json").then(async r=>{
    if(!r.ok)throw Error("The catalogue manifest is unavailable. Reload this page.");
    const cfg=await r.json();
    if(!/^(?:local|[0-9a-f]{40})$/.test(cfg.commit))throw Error("Invalid catalogue data revision.");
    return cfg;
  });
  async function data(path) {
    const cfg=await config();
    const url=cfg.commit==="local" ? new URL("./packed/"+path,document.baseURI)
      : new URL("https://raw.githubusercontent.com/GroupofXG/toric-cy-orientifold-catalogue/"+cfg.commit+"/"+path);
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const res=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer"});
        if(res.ok)return res;
        if(attempt || res.status<500)throw Error("GitHub returned HTTP "+res.status+" for this block.");
      }catch(e){
        if(attempt || !(e instanceof TypeError))throw e;
      }
      await new Promise(resolve=>setTimeout(resolve,700));
    }
  }
  async function unzip(response,hash) {
    if(!response.ok)throw Error("The index is unavailable (HTTP "+response.status+").");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(hash) {
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
      if(actual!==hash)throw Error("The record block failed its SHA-256 check.");
    }
    if(bytes[0]!==31||bytes[1]!==139)return JSON.parse(new TextDecoder().decode(bytes));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }
  let last;
  async function load(rank){
    const url="./data/index/";
    const [idx,files]=await Promise.all([
      rank===8 ? fetch(url+"h8.json").then(r=>r.json()) : fetch(url+"nid-h"+rank+".json.gz").then(r=>unzip(r)),
      fetch(url+"views-h"+rank+".json.gz").then(r=>unzip(r))
    ]);
    const records=new Map();
    for(const [path,hash,keys] of files){
      for(const key of keys){
        const pid=rank===8?key[0]:key;
        let volume,tag,offset,bytes,sha,count,h21,bits,patterns;
        if(rank===8) {
          const [batch,h,f]=idx.polytopes[pid];
          [volume,offset,bytes,sha]=idx.batches[batch];tag="h8-20261201";
          count=key.slice(1);h21=h;bits=f;
        } else {
          const [v,o,b,d,h,c,m,...sizes]=idx.objects[pid];
          volume=idx.volumes[v][0];tag=idx.volumes[v][4]||idx.tag;
          offset=o;bytes=b;sha=d;count=sizes;h21=h;bits=2+Number(c);patterns=m;
        }
        records.set(pid.slice(pid.indexOf("_")+1),{rank,pid,path,hash,volume,tag,offset,bytes,sha,count,h21,bits,patterns});
      }
    }
    return records;
  }
  function index(rank) {
    if(last?.rank!==rank){
      const pending=load(rank);
      last={rank,pending};
      pending.catch(()=>{if(last?.pending===pending)last=null;});
    }
    return last.pending;
  }
  function decode(code){
    if(Number.isSafeInteger(code))return code;
    const bytes=atob(code);
    let n=0,shift=0,delta=0,total=0;
    const values=new Uint32Array(bytes.length);
    for(let i=0;i<bytes.length;i++){
      const b=bytes.charCodeAt(i);
      delta+=(b&127)*2**shift;
      if(b&128){shift+=7;continue;}
      total+=delta;
      if(delta<=0||total>0xffffffff)throw Error("Invalid FRST list.");
      values[n++]=total;delta=shift=0;
    }
    if(shift||!n)throw Error("Incomplete FRST list.");
    return values.subarray(0,n);
  }
  function has(list,x){
    if(typeof list==="number")return x>=1&&x<=list;
    let l=0,h=list.length;
    while(l<h){const m=(l+h)>>>1;if(list[m]<x)l=m+1;else h=m;}
    return list[l]===x;
  }
  function unpack(raw,spec){
    const [polytope,actions,tri,groups,defs,values]=raw;
    const all=groups.map(([slot,body,poly,fixed,code])=>[actions[slot],values[body],values[poly],fixed?.map(i=>values[i])??null,decode(code)]);
    const coeff=defs.map(([r,code])=>[r,decode(code)]);
    const {pid,rank}=spec;
    function first(id){
      if(!id)return tri.triangulation_id;
      let min=Infinity;
      for(const [a,,,,list] of all)if(a.involution_id===id)min=Math.min(min,typeof list==="number"?1:list[0]);
      if(min===Infinity)return null;
      return pid+"_TX"+min;
    }
    function entry(id){
      if(!id||!id.startsWith(pid+"_TX"))throw Error("Use an FRST label from this polytope, such as TX1.");
      const n=Number(id.split("_TX")[1]);
      if(!Number.isSafeInteger(n)||n<1||id!==pid+"_TX"+n)throw Error("Invalid triangulation number.");
      if(rank===8 && id!==tri.triangulation_id)return null;
      const sectors=[],coefficients={},linked=new Set();
      for(const [a,fields,polynomials,fixed_loci,ids] of all)if(has(ids,n)){
        const involution_id=a.involution_id;
        const orientifold_id=id+involution_id.slice(pid.length)+(fields.polynomial_parity===1?"_Pplus":"_Pminus");
        linked.add(a);sectors.push({orientifold_id,triangulation_id:id,involution_id,...fields,polynomials,fixed_loci});
      }
      for(const [row,ids] of coeff)if(has(ids,n)){
        const key=id+"_"+row.orientifold_id.split("_").slice(3).join("_");
        coefficients[key]={...row,orientifold_id:key};
      }
      if(!linked.size||sectors.length!==2*linked.size)throw Error(id+" is absent or incomplete.");
      return {id,polytope,triangulation:id===tri.triangulation_id?tri:null,involutions:[...linked],sectors,coefficients};
    }
    return {polytope,actions,first,entry};
  }
  let latest;
  async function view(spec){
    if(latest?.pid===spec.pid)return latest;
    const block=await unzip(await data(spec.path),spec.hash);
    const row=block.find(x=>x[0].polytope_id===spec.pid);
    if(!row)throw Error("This block lacks "+spec.pid+".");
    return latest={pid:spec.pid,...unpack(row,spec)};
  }
  return {releases,index,view,config,search:path=>path.endsWith("groups.json.gz")?fetch("./data/index/"+path.replace("/groups","-groups")):data("search/"+path)};
})();
