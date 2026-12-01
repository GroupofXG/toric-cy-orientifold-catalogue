"use strict";
const base = "https://github.com/GroupofXG/toric-cy-orientifold-catalogue";
const $ = id => document.getElementById(id);
const pageSize = 60;
let index, selected, source, generation = 0;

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
  const [volume, offset, bytes, sha] = index.batches[batch];
  source = null;
  selected = {id, batch, volume, offset, bytes, sha};
  $("selected").textContent = id + " · h²,¹ = " + h21;
  $("download").replaceChildren(link("Download " + volume, base+"/releases/download/h8-20261201/"+volume),
    " · Original batch: "+batch+".zip · ",
    link("Get just this batch (Python)", base+"/blob/main/fetch_h8_batch.py"));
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
  const match = requested.match(/^(P8_(?:K)?\d+)(?=_|$)/);
  const query = match ? match[1] : requested;
  const h21 = $("h21").value;
  const flags = Number($("cox").checked) + 2 * Number($("nid").checked);
  const matches = Object.entries(index.polytopes).filter(([id, [, h, bits]]) =>
    (!query || id === query || id === "P8_"+query || id === "P8_K"+query) &&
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

async function loadFile() {
  const file=$("archive").files[0];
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
  const prefix='{"orientifold_id":"'+id+'_';
  const families=[];
  let count=0;
  for await (const line of jsonLines(map,"h11=8/orientifolds.jsonl")) {
    if (sequence!==generation) return;
    if (!line.startsWith(prefix)) continue;
    const [, , t, a, p]=line.slice(prefix.length-id.length-1,line.indexOf('"',prefix.length)).split("_");
    if ((tri && t!==tri)||(action && a!==action)||(parity && p!==parity)) continue;
    const row=JSON.parse(line);
    if (plane && !row.fixed_loci?.some(locus=>(locus.type ?? locus.plane_type)===plane)) continue;
    if (++count<=40) families.push(row);
  }
  const wants=[["polytopes.jsonl","polytope_id",new Set([id]),"Polytope"],
    ["triangulations.jsonl","triangulation_id",new Set(families.map(row=>row.triangulation_id)),"Triangulations"],
    ["involutions.jsonl","involution_id",new Set(families.map(row=>row.involution_id)),"Involutions"],
    ["../definitions/coefficients.jsonl","orientifold_id",new Set(families.map(row=>row.orientifold_id)),"Coefficient definitions"]];
  const records=await Promise.all(wants.map(async ([file,field,keys,label])=>{
    const rows=[];
    const marker='{"'+field+'":"';
    if (keys.size) for await (const line of jsonLines(map,file.startsWith("../")?file.slice(3):"h11=8/"+file)) {
      if (sequence!==generation) return null;
      if (line.startsWith(marker) && keys.has(line.slice(marker.length,line.indexOf('"',marker.length)))) rows.push(JSON.parse(line));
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
  const response=await fetch("data/index/h8.json");
  if (!response.ok) throw Error("The rank-eight lookup index could not be loaded.");
  index=await response.json();
  $("id").value=new URLSearchParams(location.search).get("id")||"";
  search();
})().catch(error=>{$("status").textContent=error.message;});
