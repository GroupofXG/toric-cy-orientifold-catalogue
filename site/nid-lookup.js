"use strict";
const base = "https://github.com/GroupofXG/toric-cy-orientifold-catalogue";
const $ = id => document.getElementById(id);
const pageSize = 60;
let index, selected, source, generation = 0;
let rank, tag;

function element(name, text) {
  const node = document.createElement(name);
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(label, href) {
  const a = element("a", label);
  a.href = href;
  return a;
}

function select(id, setQuery = true) {
  ++generation;
  const [batch, h21, flags] = index.polytopes[id];
  const [volume, offset, bytes, sha, asset, partTag] = index.batches[batch];
  source = null;
  selected = {id, batch, volume, offset, bytes, sha, asset};
  $("selected").textContent = id + " · h²,¹ = " + h21;
  const downloader = link("Download fetch_nid.py", base+"/raw/refs/heads/main/fetch_nid.py");
  const pieces = index.segments[id];
  const large = Boolean(pieces) || bytes > 128 * 1024 * 1024;
  if (large) {
    $("download").replaceChildren(downloader, " and run ", element("code","python fetch_nid.py "+id),
      " to save the original "+id+".zip"+(pieces ? " from "+pieces.length+" verified segments." : "."),
      " Query the four tables locally using ", link("select_families.py",base+"/blob/main/select_families.py"), ".");
  } else {
    $("download").replaceChildren(link("Download " + volume, base+"/releases/download/"+(partTag||tag)+"/"+volume),
      " · "+batch+".zip · ", downloader);
  }
  const [, , , , nf, na, ne]=index.polytopes[id];
  $("selected").textContent+= " · "+nf.toLocaleString()+" FRSTs · "+na+" involutions · "+ne.toLocaleString()+" eigenfamilies";
  $("read-online").hidden=large||!asset;
  $("local-reader").hidden=large;
  $("archive").value = "";
  $("family").hidden = true;
  $("records").replaceChildren();
  $("record-status").textContent = "";
  $("reader").hidden = false;
  if (setQuery) {
    const url = new URL(location.href);
    url.searchParams.set("id",id);
    history.replaceState(null,"",url);
  }
}

function search() {
  const requested = $("id").value.trim().toUpperCase();
  const match = requested.match(new RegExp("^(P"+rank+"_(?:K)?\\d+)(?=_|$)"));
  const query = match ? match[1] : requested;
  const h21 = $("h21").value;
  const flags = Number($("cox").checked);
  const plane = Number($("plane-search")?.value || 0);
  let planeMask=0;
  for (let m=0;m<16;m++) if((m&plane)===plane) planeMask|=1<<m;
  const matches = Object.entries(index.polytopes).filter(([id, [, h, bits, patterns]]) =>
    (!query || id === query || id === "P"+rank+"_"+query || id === "P"+rank+"_K"+query) &&
    (!plane || (patterns & planeMask)) &&
    (h21 === "" || h === Number(h21)) && (bits & flags) === flags);
  $("status").textContent = matches.length.toLocaleString()+" matching polytopes";
  function draw(offset) {
    const list = element("ul");
    for (const [id, [, h, bits]] of matches.slice(offset,offset+pageSize)) {
      const item = element("li");
      const button = element("button",id);
      button.addEventListener("click", () => select(id));
      item.append(button," · h²,¹ = "+h+(bits & 2?" · NID":"")+(bits & 1?" · finite Cox action":""));
      list.append(item);
    }
    const nav = element("p");
    if (matches.length > pageSize) {
      const previous = element("button","Previous");
      const next = element("button","Next");
      previous.disabled = offset === 0;
      next.disabled = offset + pageSize >= matches.length;
      previous.addEventListener("click", () => draw(offset-pageSize));
      next.addEventListener("click", () => draw(offset+pageSize));
      nav.append(previous, " "+(offset+1)+"–"+Math.min(offset+pageSize,matches.length)+" ", next);
    }
    $("results").replaceChildren(list, nav);
  }
  draw(0);
  if (matches.length===1) select(matches[0][0],false);
  else {++generation; selected=null; source=null; $("reader").hidden=true;}
}

function bytesOf(blob, start=0, end=blob.size) {
  return blob.slice(start,end).arrayBuffer();
}

async function members(zip) {
  const tail = new DataView(await bytesOf(zip,Math.max(0,zip.size-65557)));
  let at = tail.byteLength-22;
  for (;at>=0;--at) {
    if (tail.getUint32(at,true)===0x06054b50 && at+22+tail.getUint16(at+20,true)===tail.byteLength) break;
  }
  if (at<0) throw Error("The selected file is not a catalogue ZIP.");
  const count = tail.getUint16(at+10,true);
  const size = tail.getUint32(at+12,true);
  const offset = tail.getUint32(at+16,true);
  const directory = new DataView(await bytesOf(zip,offset,offset+size));
  const map = new Map();
  at=0;
  for (let i=0; i<count; ++i) {
    if (directory.getUint32(at,true)!==0x02014b50) throw Error("Invalid ZIP directory.");
    const nameLength=directory.getUint16(at+28,true);
    const key=new TextDecoder().decode(new Uint8Array(directory.buffer,at+46,nameLength));
    const compressed=directory.getUint32(at+20,true);
    const method=directory.getUint16(at+10,true);
    const local=directory.getUint32(at+42,true);
    if (map.has(key)) throw Error("Duplicate ZIP member.");
    map.set(key,async () => {
      const header=new DataView(await bytesOf(zip,local,local+30));
      if (header.getUint32(0,true)!==0x04034b50) throw Error("Invalid ZIP member header.");
      const start=local+30+header.getUint16(26,true)+header.getUint16(28,true);
      const stream=zip.slice(start,start+compressed).stream();
      if (method===0) return stream;
      if (method===8) return stream.pipeThrough(new DecompressionStream("deflate-raw"));
      throw Error("Unsupported ZIP compression.");
    });
    at+=46+nameLength+directory.getUint16(at+30,true)+directory.getUint16(at+32,true);
  }
  return map;
}

async function* jsonLines(map,key) {
  const load = map.get(key);
  if (!load) throw Error("Missing table: "+key);
  const reader = (await load()).pipeThrough(new TextDecoderStream()).getReader();
  let buffer="";
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      const lines=(buffer+value).split("\n");
      buffer=lines.pop();
      yield* lines;
    }
    if (buffer) throw Error("An incomplete JSON Lines row was found.");
  } finally {await reader.cancel();}
}

async function loadFile(file=$("archive").files[0]) {
  if (!file || !selected) return;
  const target=selected;
  const sequence=++generation;
  $("family").hidden=true;
  $("record-status").textContent="Verifying the original batch…";
  const inner=file.size===target.bytes ? file : file.slice(target.offset,target.offset+target.bytes);
  const digest=await crypto.subtle.digest("SHA-256",await bytesOf(inner));
  const hex=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  if (sequence!==generation) return;
  if (hex!==target.sha) throw Error("This file does not contain the selected original batch.");
  source=await members(inner);
  if (sequence!==generation) return;
  const tail=$("id").value.trim().split("_");
  $("tri").value=tail[2] || "";
  $("action").value=tail[3] || "";
  $("parity").value=["Pplus","Pminus"].includes(tail[4])?tail[4]:"";
  $("family").hidden=false;
  await readRecords();
}

function details(label, rows) {
  const section=element("details");
  section.open=true;
  section.append(element("summary",label),element("pre",JSON.stringify(rows,null,2)));
  return section;
}

async function readRecords() {
  if (!source) return;
  const sequence=++generation;
  const {id}=selected;
  const map=source;
  $("record-status").textContent="Reading verified tables…";
  const tri=$("tri").value.trim();
  const action=$("action").value.trim();
  const parity=$("parity").value;
  const plane=$("plane").value;
  const families=[];
  let count=0;
  for await (const line of jsonLines(map,"h11="+rank+"/orientifolds.jsonl")) {
    if (sequence!==generation) return;
    const row=JSON.parse(line);
    if (!row.orientifold_id.startsWith(id+"_")) continue;
    const [t,a,p]=row.orientifold_id.slice(id.length+1).split("_");
    if ((tri && t!==tri)||(action && a!==action)||(parity && p!==parity)) continue;
    if (plane && !row.fixed_loci?.some(locus=>(locus.type ?? locus.plane_type)===plane)) continue;
    if (++count<=40) families.push(row);
  }
  const wants=[["polytopes.jsonl","polytope_id",new Set([id]),"Polytope"],
    ["triangulations.jsonl","triangulation_id",new Set(families.map(row=>row.triangulation_id)),"Triangulations"],
    ["involutions.jsonl","involution_id",new Set(families.map(row=>row.involution_id)),"Involutions"],
    ["../definitions/coefficients.jsonl","orientifold_id",new Set(families.map(row=>row.orientifold_id)),"Coefficient definitions"]];
  const records=await Promise.all(wants.map(async ([file,field,keys,label])=>{
    const rows=[];
    if (keys.size) for await (const line of jsonLines(map,file.startsWith("../")?file.slice(3):"h11="+rank+"/"+file)) {
      if (sequence!==generation) return null;
      const row=JSON.parse(line);
      if (keys.has(row[field])) rows.push(row);
    }
    return details(label,rows);
  }));
  if (sequence!==generation) return;
  $("records").replaceChildren(...records.slice(0,3),details("Orientifold eigenfamilies",families),records[3]);
  $("record-status").textContent=count.toLocaleString()+" matching families"+(count>40?" · Showing the first 40. Filter by triangulation or involution to narrow the list.":".");
}

$("lookup").addEventListener("submit",event=>{event.preventDefault(); if(index)search();});
$("archive").addEventListener("change",()=>loadFile().catch(error=>{$("record-status").textContent=error.message;}));
$("family").addEventListener("submit",event=>{
  event.preventDefault();
  readRecords().catch(error=>{$("record-status").textContent=error.message;});
});
(async()=>{
  const query=new URLSearchParams(location.search);
  {
    const available=await fetch("data/index/nid-ranks.json").then(r=>r.json());
    const ranks=Object.keys(available).map(Number).sort((a,b)=>a-b);
    rank=Number(query.get("h") || query.get("id")?.match(/^P(\d+)_/)?.[1] || ranks[0]);
    if(!ranks.includes(rank)) throw Error("This NID rank has no published four-table edition.");
    tag=available[rank].tag;
    for (const h of ranks) $("rank-select").append(new Option(h,h,false,h===rank));
    $("rank-select").addEventListener("change",()=>location.assign("?h="+$("rank-select").value));
    $("release").href=base+"/releases/tag/"+tag;
    $("read-online").addEventListener("click",async()=>{
      const target=selected;
      if (!target)return;
      const button=$("read-online");button.disabled=true;
      try {
        $("record-status").textContent="Reading the selected object from GitHub…";
        const end=target.offset+target.bytes-1;
        const url="https://api.github.com/repos/GroupofXG/toric-cy-orientifold-catalogue/releases/assets/"+target.asset+"?raw=1";
        const r=await fetch(url,{headers:{Accept:"application/octet-stream",Range:"bytes="+target.offset+"-"+end}});
        if(r.status!==206){await r.body?.cancel();throw Error();}
        const blob=await r.blob();
        if(blob.size!==target.bytes)throw Error();
        if(selected===target)await loadFile(blob);
      } catch(e){if(selected===target)$("record-status").textContent="GitHub could not serve this byte range in your browser. Use the single ZIP downloader or open the downloaded volume below.";}
      finally {button.disabled=false;}
    });
  }
  const response=await fetch("data/index/nid-h"+rank+".json.gz");
  if (!response.ok) throw Error("The lookup index could not be loaded.");
  {
    const data=await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
    if(data.rank!==rank || data.tag!==tag)throw Error("The published rank index has changed. Reload the reader.");
    index={polytopes:{},batches:{},segments:data.segments||{}};
    for(const [id,[v,o,n,s,h,c,p,f,a,e]] of Object.entries(data.objects)){
      const [name,,,asset,partTag]=data.volumes[v];
      index.batches[id]=[name,o,n,s,asset,partTag];
      index.polytopes[id]=[id,h,2+Number(c),p,f,a,e];
    }
  }
  $("id").value=new URLSearchParams(location.search).get("id")||"";
  search();
})().catch(error=>{$("status").textContent=error.message;});
