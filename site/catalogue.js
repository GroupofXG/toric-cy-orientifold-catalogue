"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const opt = (value, label) => new Option(label, String(value));
  const number = value => Number.isSafeInteger(value) ? value.toLocaleString("en-US") : "—";
  const compare = new Intl.Collator("en", {numeric:true}).compare;
  const labelId = row => String(row.involution_id ?? row.invol_id);
  const sectorId = row => row.orientifold_id ?? row.sector_id;
  const sign = n => n === 1 ? "+1" : n === -1 ? "−1" : n ?? "unavailable";
  let ranks = [], dataRoot = new URL("data/", document.baseURI);
  let routeNumber = 0, view = null, latestIndex = null, lastPoly = null, urls = [];

  async function json(url, description) {
    const response = await fetch(url);
    if (response.status === 404) throw Error(description + " is absent from this edition.");
    if (!response.ok) throw Error(description + " could not be loaded (HTTP " + response.status + ").");
    try { return await response.json(); }
    catch { throw Error(description + " did not return valid JSON."); }
  }
  function status(message = "", error = false) {
    $("status").textContent = message;
    $("status").classList.toggle("error", error);
  }
  function disclosure(title, object) {
    const box = el("details");
    box.append(el("summary", title));
    box.addEventListener("toggle", () => {
      if (box.open && !box.querySelector("pre")) box.append(el("pre", JSON.stringify(object, null, 2)));
    });
    return box;
  }
  function download(label, url, filename) {
    const a = el("a", label); a.href = url; a.download = filename; return a;
  }
  function objectLink(label, value, filename) {
    const a = el("a", label); a.href = "#"; a.download = filename;
    a.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], {type:"application/json"}));
      a.href = url; urls.push(url);
    });
    return a;
  }
  function fields(caption, control) {
    const label = el("label",caption); label.append(control); return label;
  }
  function shortPoly(input,h) {
    const match = input.trim().toUpperCase().match(/^(?:P(\d+)_)?([KN]?)(\d+)$/);
    if (!match) throw Error("Enter a catalogue ID such as P2_5, P1_K0, or its local identifier.");
    if (match[1] && Number(match[1]) !== h) throw Error("The polytope ID and the selected Hodge number disagree.");
    return match[2] + match[3].replace(/^0+(?=\d)/,"");
  }
  function lookupId(input,h) {
    const value=input.trim();
    const parsed=value.match(/^P(\d+)_([KN]?\d+)(?:_(TX?\d+))?(?:_([RI]\d+)(?:_(Pplus|Pminus))?)?$/i);
    if (!parsed) return [h,shortPoly(value,h)];
    const rank=Number(parsed[1]), p=shortPoly(parsed[2],rank), prefix="P"+rank+"_"+p;
    const tri=parsed[3] && prefix+"_"+parsed[3].toUpperCase();
    const action=parsed[4] && prefix+"_"+parsed[4].toUpperCase();
    const parity=parsed[5] && (parsed[5].toLowerCase()==="pplus" ? "Pplus" : "Pminus");
    return [rank,p,tri,action,parity];
  }
  function viewURL(h,p,t,i,s) {
    const url = new URL(location.href); url.search = ""; url.hash = "";
    url.searchParams.set("h", h);
    for (const [name,v] of Object.entries({p,t,i,s})) if (v != null && v !== "") url.searchParams.set(name, v);
    return url;
  }
  function navigate(h,p,t,i,s) {
    history.pushState(null, "", viewURL(h,p,t,i,s));
    route();
  }
  function polyLink(h, id) {
    const a = el("a","P"+h+"_"+id);
    a.href = viewURL(h,id);
    return a;
  }
  function browse(rank, ids, selected) {
    const target = $("browse"); target.replaceChildren();
    if (!Array.isArray(ids) || !ids.length) return;
    const box = el("details"), body = el("div");
    box.append(el("summary","Browse " + number(ids.length) + " polytope IDs"), body);
    target.append(box);
    let sorted;
    box.addEventListener("toggle", () => {
      if (!box.open || sorted) return;
      sorted = ids.map(String).sort(compare);
      const size = 60, nav = el("select"), list = el("div", null,"chips");
      for (let j=0;j<sorted.length;j+=size) {
        const end = Math.min(j+size, sorted.length)-1;
        nav.add(opt(j,sorted[j] + " – " + sorted[end]));
      }
      const index = sorted.indexOf(String(selected));
      nav.value = String(index < 0 ? 0 : Math.floor(index/size)*size);
      const show = () => list.replaceChildren(...sorted.slice(+nav.value,+nav.value+size).map(id=>polyLink(rank.value,id)));
      if (sorted.length>size) body.append(fields("ID range",nav));
      body.append(list); nav.addEventListener("change",show); show();
    });
  }
  function catalogueIndex(rank) {
    const url = new URL(rank.batch_index,dataRoot).href;
    if (latestIndex?.url !== url) {
      const pending = json(url,"Batch index for h¹,¹ = "+rank.value);
      latestIndex = {url,pending};
      pending.catch(() => { if(latestIndex?.pending===pending) latestIndex=null; });
    }
    return latestIndex.pending;
  }
  async function getPoly(rank,p,index) {
    const key=rank.value+"/"+p;
    if (lastPoly?.key===key) return lastPoly;
    const full = "P"+rank.value+"_"+p;
    if (index) {
      const slug=index.polytopes[p], batch=index.batches[slug];
      if (slug == null) throw Error(full+" is absent from this edition.");
      if (!batch) throw Error("The catalogue index is missing the batch entry for "+full+".");
      const url=new URL(batch.file,dataRoot);
      if (rank.format === "packed7-v1") {
        const record=await window.readRankSevenBatch(url.href,batch.sha256,rank.value,full);
        const volume = batch.download_url || (batch.bulk_file && rank.bulk_url.replace("/tag/","/download/") + "/" + batch.bulk_file);
        return {key,record,browserFile:url,bulk:rank.bulk_url,volume,batchName:slug};
      }
      const record=await window.readCatalogueBatch(url.href,batch.sha256,rank.value,full);
      return {key,record,zip:url};
    }
    const base=new URL("h"+rank.value+"/p"+p+"/",dataRoot);
    return {key,base,record:await json(new URL("index.json",base),full)};
  }
  const reader=window.catalogueRecords, data=window.catalogueData;
  let archive, pending;
  function button(title,fn,style="text-button") {
    const b=el("button",title,style); b.type="button"; b.addEventListener("click",fn); return b;
  }
  function copy(title,text) {
    return button(title,async e=>{
      const b=e.currentTarget;
      try { await navigator.clipboard.writeText(text); b.textContent="Copied"; }
      catch { b.textContent="Select the text to copy"; }
      setTimeout(()=>{b.textContent=title;},1800);
    });
  }
  function actionTitle(id){
    const local=id.split("_").pop();
    return (local.startsWith("I")?"Divisor exchange #":"Reflection class #")+local.slice(1);
  }
  function heading(p,poly){
    const h=el("h2","Polytope "+p+" · ");
    h.append(el("i","h"),el("sup","1,1")," = "+poly.h11);
    return h;
  }
  function releasePanel(spec,seq,complete,requestId){
    const section=el("div",null,"source"), picker=el("select"), file=el("input");
    const bytes=n=>n<1e6?Math.ceil(n/1e3)+" kB":(n/1e6).toFixed(1)+" MB";
    const caption=complete?"Load intersection numbers and the Stanley–Reisner ideal for this FRST.":"Open the four tables for "+requestId+".";
    section.append(el("p",caption));
    picker.add(opt("com","gh-proxy.com")); picker.add(opt("org","gh-proxy.org"));
    const progress=el("p","","source-progress"); progress.setAttribute("role","status");
    const cancel=button("Cancel",()=>pending?.abort());cancel.hidden=true;
    const title="Read online · "+bytes(spec.bytes);
    const go=button(title,()=>load(picker.value),"");
    file.type="file";file.accept=".zip";file.addEventListener("change",()=>{if(file.files.length)load("local");});
    const bulk=el("a",spec.volume);
    bulk.href=data.releases+"/download/"+spec.tag+"/"+spec.volume;
    section.append(fields("Release relay",picker),go,cancel,
      el("p","Online reading sends the public GitHub file URL and byte range to the selected third party. Your browser verifies SHA-256 before opening the tables.","hint"),
      fields("Or use a local ZIP",file),progress);
    const download=el("small","GitHub volume · ");download.append(bulk);
    section.append(download);
    async function load(source){
      pending?.abort();
      const job=pending=new AbortController(), {signal}=job;
      let timer, stalled=false;
      const watch=()=>{
        clearTimeout(timer);
        if(source!=="local")timer=setTimeout(()=>{stalled=true;job.abort();},35000);
      };
      watch();
      picker.disabled=file.disabled=go.disabled=true;cancel.hidden=false;
      progress.classList.remove("error");progress.textContent="Opening the source archive…";
      try {
        const record=await window.catalogueArchive.open(spec,{source,file:file.files[0],signal,
          progress:n=>{
            if(n===spec.bytes)clearTimeout(timer);else watch();
            progress.textContent=n===spec.bytes?"Verifying the archive…":"Reading "+bytes(n)+" of "+bytes(spec.bytes)+"…";
          }});
        if(seq!==routeNumber)return;
        archive={pid:spec.pid,record};
        await route();
      }catch(e){
        if(seq!==routeNumber)return;
        progress.textContent=stalled?"No data for 35 seconds. Choose another relay or use a local ZIP.":
          signal.aborted?"Transfer cancelled.":e.message+" Choose another source or use a local archive.";
        progress.classList.toggle("error",stalled||!signal.aborted);
        picker.disabled=file.disabled=go.disabled=false;cancel.hidden=true;file.value="";
      }finally{clearTimeout(timer);}
    }
    return section;
  }
  async function showRank(spec,params,seq){
    const {pid,rank:h,count}=spec, p=pid.split("_")[1], action=params.get("i");
    const area=$("result"), local=archive?.pid===pid;
    let rec;
    try{rec=local?archive.record:await data.view(spec);}
    catch(error){
      if(seq!==routeNumber)return;
      area.append(el("h2",pid),releasePanel(spec,seq,false,params.get("t")||pid));
      throw Error("The GitHub record block is unavailable. "+error.message+" You can still use the release below.");
    }
    if(seq!==routeNumber)return;
    const {polytope,actions}=rec;
    if(action && !actions.some(r=>labelId(r)===action))throw Error(action+" is absent from "+pid+".");
    const signal=(pending=new AbortController()).signal;
    let tid=params.get("t") || await rec.first(action,signal);
    if(tid && /^\d+$/.test(tid))tid=pid+"_TX"+tid;
    const n=tid?Number(tid.split("_TX")[1]):null;
    if(tid && (!Number.isSafeInteger(n)||n<1||n>count[0]||tid!==pid+"_TX"+n))throw Error("Choose an FRST from TX1 to TX"+count[0]+" for "+pid+".");
    const entry=tid && await rec.entry(tid,signal);
    if(seq!==routeNumber)return;
    const nav=el("form",null,"entry-picker");
    const tri=el("input"); tri.type="number";tri.id="tri";tri.min=1;tri.max=count[0];tri.required=true;
    tri.value=n??"";tri.placeholder="1–"+count[0];
    const go=el("button","Open FRST","secondary");go.type="submit";
    nav.append(fields("FRST number (TX)",tri),go);
    nav.addEventListener("submit",e=>{e.preventDefault();navigate(h,p,pid+"_TX"+tri.value);});
    if(n>1)nav.append(button("Previous",()=>navigate(h,p,pid+"_TX"+(n-1))));
    if(n && n<count[0])nav.append(button("Next",()=>navigate(h,p,pid+"_TX"+(n+1))));
    if(actions.length>1){
      const act=el("select");act.add(opt("","Select an action"));
      for(const row of actions)act.add(opt(labelId(row),actionTitle(labelId(row))));
      act.onchange=()=>{if(act.value)navigate(h,p,null,act.value);};
      nav.append(fields("First FRST supporting an action",act));
    }
    area.append(heading(p,polytope),el("p",number(count[0])+" FRSTs · "+number(count[1])+" involution"+(count[1]===1?"":"s")+" · "+number(count[2])+" eigenfamilies","meta"));
    if(entry)area.append(reader.nav());
    area.append(nav);
    if(!entry){
      const id=[tid||pid,action?.split("_").pop(),params.get("s")].filter(Boolean).join("_");
      try{
        const hit=JSON.parse(sessionStorage.getItem("catalogue-selection"));
        if(hit?.id===id){
          const facts=reader.list();
          for(const [label,value] of Object.entries(hit.fields))reader.label(facts,label,value);
          area.append(el("h3","Selected search result"),el("code",id),facts);
        }
      }catch{}
      area.append(releasePanel(spec,seq,false,id));
    }
    area.append(sectionTitle("polytope","Polytope"),reader.polytope(polytope),disclosure("Polytope data",polytope));
    if(!entry) {
      if(action)area.append(sectionTitle("involution","Involution"),reader.involution(actions.find(r=>labelId(r)===action)));
      return;
    }
    area.append(sectionTitle("triangulation","Triangulation · "+tid.split("_").pop()));
    if(!entry.triangulation)area.append(releasePanel(spec,seq,true,tid));
    else if(!local){
      const link=el("a","Original volume · "+spec.volume);
      link.href=data.releases+"/download/"+spec.tag+"/"+spec.volume;
      area.append(link);
    }
    selectAction(h,p,tid,entry,action,params.get("s"),area,polytope);
  }
  function sectionTitle(id,text) {
    const title=el("h3",text);
    title.id="record-"+id;
    return title;
  }
  function family(row,coefficients,poly) {
    const box=el("div",null,"sector");
    const title=el("h4",actionTitle(row.involution_id)+" · Polynomial parity "+sign(row.polynomial_parity));
    const code=el("div",null,"record-id");
    code.append(el("code",sectorId(row)),copy("Copy ID",sectorId(row)));
    box.append(title,code,reader.nav());
    const facts=reader.list();
    reader.label(facts,"Ω parity",sign(row.omega_parity));
    reader.label(facts,"Generic smoothness",row.smoothness ?? "No verdict");
    reader.label(facts,"Fixed-set Euler χ",row.euler_fixed);
    const loci=row.fixed_loci;
    const known=loci?.every(x=>x.type!=null && (x.type!=="O3" || Number.isSafeInteger(x.point_count)));
    const points=known?loci.reduce((n,x)=>n+(x.type==="O3"?x.point_count:0),0):null;
    const eligible=row.smoothness==="smooth" && row.omega_parity===-1 && loci?.length &&
      loci.every(x=>x.type==="O3"||x.type==="O7") && Number.isSafeInteger(row.euler_fixed);
    reader.label(facts,"O3 points",points);
    reader.label(facts,"D3 tadpole (local D7 stacks)",eligible?row.euler_fixed/4:"—");
    box.append(facts,reader.hodge(row,poly),el("h4","Fixed loci on X"),reader.fixedRows(row.fixed_loci),reader.polynomials(row.polynomials));
    if (coefficients != null) box.append(reader.coefficients(coefficients),disclosure("Coefficient definitions",coefficients));
    box.append(disclosure("Full eigenfamily record",row));
    return box;
  }
  function selectAction(h,p,tri,entry,requested,parity,area,poly) {
    const invols=entry.involutions, families=entry.sectors ?? entry.orientifolds;
    if (!Array.isArray(invols) || !Array.isArray(families)) throw Error("The FRST record lacks its action or family table.");
    const label=entry.triangulation?.triangulation_id??tri;
    if(entry.triangulation)area.append(reader.triangulation(entry.triangulation),disclosure("Triangulation data · "+label,entry.triangulation));
    area.append(objectLink(entry.triangulation?"Download FRST and linked records (JSON)":"Download linked families without FRST geometry (JSON)",{polytope:poly,triangulation:entry.triangulation??null,involutions:invols,orientifolds:families,coefficients:entry.coefficients ?? {}},label+".json"));
    area.append(sectionTitle("involution","Involution"));
    if (!invols.length) { area.append(el("p","No involutions recorded on this triangulation.")); return; }
    const control=el("select"); control.id="action"; 
    for (const row of invols) control.add(opt(labelId(row),actionTitle(labelId(row))));
    const id=requested ?? labelId(invols[0]);
    const active=invols.find(r=>labelId(r)===id);
    control.value=id;
    control.addEventListener("change",()=>navigate(h,p,tri,control.value));
    area.append(fields("Involution",control));
    if (!active) throw Error(id+" is absent from this triangulation.");
    area.append(reader.involution(active),disclosure("Involution data",active),sectionTitle("eigenfamilies","Eigenfamilies"));
    const records=families.filter(r=>labelId(r)===id).sort((a,b)=>b.polynomial_parity-a.polynomial_parity);
    if (!records.length) area.append(el("p","No eigenfamilies recorded for this involution on this triangulation."));
    let selected;
    for (const row of records) {
      const box=family(row,entry.coefficients?.[sectorId(row)],poly);
      const suffix=sectorId(row).split("_").pop();
      const permalink=el("a","Link to eigenfamily");
      permalink.href=viewURL(h,p,tri,id,suffix);
      box.querySelector(".record-id").append(permalink,copy("Copy link",permalink.href),objectLink("JSON",row,sectorId(row)+".json"));
      area.append(box);
      if (suffix===parity) selected=box;
    }
    if (parity) {
      if (!selected) throw Error(parity+" is absent for this triangulation and involution.");
      selected.dataset.selected=""; selected.scrollIntoView({block:"start"});
    }
  }
  async function showPoly(h,p,loaded,params,seq) {
    const {record,zip,base,browserFile,bulk,volume,batchName}=loaded, full=record.polytope.polytope_id;
    const result=$("result");
    result.append(heading(p,record.polytope),sectionTitle("polytope","Polytope"),reader.polytope(record.polytope),disclosure("Polytope data",record.polytope));
    if (zip) result.append(download("Download source batch (ZIP)",zip.href,zip.pathname.split("/").pop()));
    if (browserFile) {
      result.append(download("Download this browser data file (.gz)",browserFile.href,browserFile.pathname.split("/").pop()));
      if (volume) {
        const a=el("a","Original four tables · " + volume.split("/").pop()); a.href=volume;
        result.append(" · ", a, el("p","Source inside this archive: batches/" + batchName + ".zip","meta"));
      } else if (bulk) { const a=el("a","Original four-table archives"); a.href=bulk; result.append(" · ",a); }
    }
    const all=record.triangulations;
    if (!all.length) { result.append(el("p","No triangulations recorded for this polytope.")); return; }
    const toc=reader.nav();
    result.firstElementChild.after(toc);
    result.append(sectionTitle("triangulation","Triangulation"));
    const control=el("select"); control.id="tri";
    for (const tri of all) control.add(opt(tri.id,String(tri.id).split('_').pop()));
    const action=params.get("i");
    const first=action && !params.has("t") ? all.find(tri=>tri.involutions?.some(row=>labelId(row)===action)) : null;
    const entryId=String(params.get("t") ?? first?.id ?? all[0].id);
    const picked=all.find(tri=>String(tri.id)===entryId || String(tri.id)===full+"_T"+entryId);
    control.value=picked ? String(picked.id) : "";
    control.addEventListener("change",()=>navigate(h,p,control.value));
    result.append(fields("FRST ("+number(all.length)+")",control));
    if (!picked) throw Error("Triangulation "+entryId+" is absent from "+full+".");
    let entry=picked;
    if (!picked.triangulation) {
      const url=new URL(picked.file,base).href;
      if (view?.url!==url) view={url,record:await json(url,"Triangulation "+entryId)};
      entry=view.record;
    }
    if (seq!==routeNumber) return;
    selectAction(h,p,String(picked.id),entry,action,params.get("s"),result,record.polytope);
  }
  function offerBrowse(h){
    const box=el("details"),r=ranks.find(r=>r.value===h);
    if(!r)return;
    box.append(el("summary","Browse "+number(r.polytopes)+" polytopes at h¹,¹ = "+h));
    $("browse").replaceChildren(box);
    box.addEventListener("toggle",async()=>{
      if(!box.open)return;
      box.append(el("p","Loading identifiers…","meta"));
      try{
        const ids=h>=8?Array.from((await data.index(h)).keys()):r.batch_index?Object.keys((await catalogueIndex(r)).polytopes):r.polytope_ids;
        if(!box.isConnected)return;
        browse(r,ids);$("browse").firstChild.open=true;
      }catch(e){box.lastChild.textContent=e.message;}
    });
  }
  async function route() {
    const seq=++routeNumber;
    pending?.abort();
    let params=new URLSearchParams(location.search);
    if(params.has("id")){
      const id=params.get("id");
      try{
        const args=lookupId(id,Number(params.get("h")||(params.get("scope")==="nid"?9:1)));
        const url=viewURL(...args);
        history.replaceState(null,"",url);params=url.searchParams;
      }catch{status("Invalid catalogue ID.",true);return;}
    }
    const h=Number(params.get("h")||params.get("rank")||(params.get("scope")==="nid"?9:1));
    const rank=ranks.find(r=>r.value===h);
    const detail=params.has("p");
    for(const id of ["home","lookup","field-search"])$(id).hidden=detail;
    $("record-bar").hidden=!detail;
    $("result").replaceChildren(); $("browse").replaceChildren();
    for(const u of urls)URL.revokeObjectURL(u);
    urls=[];status();
    if(!rank){status("Choose an available Hodge number.",true);return;}
    $("rank").value=h;$("pid").value=params.get("p")??"";
    if(!detail){offerBrowse(h);return;}
    try{
      const p=shortPoly(params.get("p"),h), full="P"+h+"_"+p;
      status("Loading "+full+"…");
      if(archive?.pid!==full)archive=null;
      if(h>=8){
        const map=await data.index(h);
        if(seq!==routeNumber)return;
        if(!map.has(p)){
          if(map.has("K"+p)){
            const a=polyLink(h,"K"+p);$("result").append("Open the K-prefixed record ",a,".");
          }
          throw Error(full+" is absent from this edition.");
        }
        await showRank(map.get(p),params,seq);
      }else{
        const index=rank.batch_index?await catalogueIndex(rank):null;
        if(seq!==routeNumber)return;
        const loaded=await getPoly(rank,p,index);
        if(seq!==routeNumber)return;
        lastPoly=loaded;
        await showPoly(h,p,loaded,params,seq);
      }
      if(seq===routeNumber)status();
    }catch(error){if(seq===routeNumber)status(error.message,true);}
  }
  async function start() {
    const url=new URL("manifest.json",dataRoot);
    const [manifest,config]=await Promise.all([json(url,"Catalogue manifest"),data.config()]);
    if(manifest.data_base_url)dataRoot=new URL(manifest.data_base_url.replace(/\/?$/,"/"),url);
    ranks=[...manifest.h11,...config.ranks];
    for(const r of ranks){
      $("rank").add(opt(r.value,"h¹,¹ = "+r.value));
      const tr=$(r.value>=9?"high-counts":"counts").insertRow(), th=el("th");th.scope="row";
      const a=el("a",r.value);a.href="?search=1&rank="+r.value;th.append(a);tr.append(th);
      for(const val of [r.polytopes,r.triangulations,r.involutions,r.sectors])tr.append(el("td",number(val)));
      const cell=tr.insertCell();
      if(r.bulk_url){
        const a=el("a","Volumes");a.href=r.bulk_url;cell.append(a);
      }else{
        const file=r.bulk_file??"h11-"+r.value+"-four-tables.zip";
        const base=new URL(manifest.download_base.replace(/\/?$/,"/"),document.baseURI);
        cell.append(download("ZIP",new URL(file,base).href,file));
      }
    }
    for(const high of [false,true]){
      const foot=$(high?"high-counts":"counts").closest("table").createTFoot().insertRow(), total=el("th","Total");
      total.scope="row";foot.append(total);
      for(const key of ["polytopes","triangulations","involutions","sectors"]){
        const sum=ranks.filter(r=>(r.value>=9)===high).reduce((count,r)=>count+r[key],0);
        foot.insertCell().textContent=number(sum);
      }
      foot.insertCell();
    }
    if(document.referrer){
      const ref=new URL(document.referrer);
      if(ref.origin===location.origin && ref.pathname===location.pathname && ref.searchParams.has("search")){
        $("return-link").href=ref;$("return-link").textContent="← Search results";
      }
    }
    $("another").onclick=()=>{$("lookup").hidden=!$("lookup").hidden;if(!$("lookup").hidden){offerBrowse(+$("rank").value);$("pid").select();}};
    $("rank").addEventListener("change",()=>offerBrowse(+$("rank").value));
    $("lookup-form").addEventListener("submit",async event=>{
      event.preventDefault();
      try{
        const args=lookupId($("pid").value,Number($("rank").value));
        const [h,p]=args;
        if(h>=8 && /^\d+$/.test($("pid").value.trim())){
          const map=await data.index(h);
          if(map.has("K"+p)){
            if(map.has(p)){status("Two catalogue IDs share this number. Choose one.");
              $("status").append(" ",polyLink(h,p)," or ",polyLink(h,"K"+p));return;}
            args[1]="K"+p;
          }
        }
        location.assign(viewURL(...args));
      }catch(error){status(error.message,true);}
    });
    window.addEventListener("popstate",route);
    await route();
  }
  start().catch(error=>status(error.message,true));
})();
