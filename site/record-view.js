"use strict";
window.catalogueRecords = (() => {
  // Build markup using DOM nodes, including for symbols loaded from a local ZIP.
  function make(tag, content, cls) {
    const el = document.createElement(tag);
    if (content != null) el.append(content);
    if (cls) el.className = cls;
    return el;
  }
  function group(...values) {
    const f = document.createDocumentFragment();
    f.append(...values);
    return f;
  }
  const exact = v => v == null ? "Unavailable" : String(v).replace(/^-/, "−");
  const tuple = v => v == null ? "Unavailable" : "(" + v.map(exact).join(", ") + ")";
  const math = (...values) => make("span", group(...values), "record-math");
  // Native MathML positions scripts using the font's OpenType MATH tables.
  function m(tag,...children) {
    const n=document.createElementNS("http://www.w3.org/1998/Math/MathML",tag);
    n.append(...children);
    return n;
  }
  const formula=(...parts)=>m("math",m("mrow",...parts));
  const token=v=>m(typeof v==="string" && /^[a-z]$/i.test(v)?"mi":"mn",String(v));
  function symbol(letter,index,power) {
    const base=m("mi",letter);
    if(index!=null && power!=null)return m("msubsup",base,token(index),token(power));
    if(index!=null)return m("msub",base,token(index));
    if(power!=null)return m("msup",base,token(power));
    return base;
  }
  const indexed=(letter,index,power)=>formula(symbol(letter,index,power));
  function hodgeSymbol(letter,p,q) {
    const base=m("msup",m("mi",letter),m("mrow",m("mn",String(p)),m("mo",","),m("mn",String(q))));
    return letter==="H"?formula(base,m("mo","("),m("mi","X"),m("mo",")")):formula(base);
  }
  function named(value) {
    const name = String(value);
    const short = /^([cf])(\d+)$/.exec(name);
    if (short) return indexed(short[1], short[2]);
    const root = /^rho_cut_(\d+)_(\d+)_root_(\d+)$/.exec(name);
    if (root) {
      const symbol = indexed("ρ", root[1] + "," + root[2] + ";" + root[3]);
      symbol.title = name;
      return symbol;
    }
    return exact(value);
  }
  function rational(value) {
    const f = /^(-?)(\d+)\/(\d+)$/.exec(String(value));
    if (!f) return named(value);
    const frac=m("mfrac",m("mn",f[2]),m("mn",f[3]));
    return f[1]?formula(m("mo","−"),frac):formula(frac);
  }
  function product(powers, letter) {
    const terms=[];
    powers.forEach((p, i) => {
      if(p)terms.push(symbol(letter,i,p===1?null:exact(p)));
    });
    return terms.length?formula(...terms):"1";
  }
  function terms(entries) {
    const out = make("span", null, "record-expression");
    for (const [coefficient, monomial] of entries) {
      if (coefficient === 0) continue;
      const raw = String(coefficient), negative = raw.startsWith("-");
      const c = negative ? raw.slice(1) : raw;
      const term = math(negative ? (out.hasChildNodes() ? "− " : "−") : (out.hasChildNodes() ? "+ " : ""));
      if (monomial === "1") term.append(rational(c));
      else {
        if (c !== "1") term.append(rational(c), " ");
        term.append(monomial);
      }
      if (out.hasChildNodes()) out.append(" ");
      out.append(term);
    }
    return out.hasChildNodes() ? out : "0";
  }
  const linear = (v, letter) => v == null ? "Unavailable" :
    terms(v.map((c, i) => [c, indexed(letter, i)]));
  function sequence(parts) {
    const out = document.createDocumentFragment();
    parts.forEach((p, i) => { if (i) out.append(", "); out.append(p); });
    return out;
  }
  const list = () => make("dl", null, "record-fields");
  function label(group, name, value) {
    const line = make("div");
    line.append(make("dt", name, "field-name"), make("dd", value instanceof Node ? value : exact(value)));
    group.append(line);
  }
  function heading(parent, title) { parent.append(make("h4", title)); }
  function table(headers, rows, name, cls = "") {
    const frame = make("div", null, "record-scroll"), t = make("table", null, cls);
    frame.tabIndex = 0;
    frame.setAttribute("role", "region");
    frame.setAttribute("aria-label", name);
    t.setAttribute("aria-label", name);
    const h = t.createTHead().insertRow();
    for (const header of headers) { const th = make("th", header); th.scope = "col"; h.append(th); }
    const body = t.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      row.forEach((value, i) => {
        const td = make("td", value ?? "—");
        if (cls === "record-loci") td.dataset.label = headers[i];
        tr.append(td);
      });
    }
    frame.append(t);
    return frame;
  }
  function nav() {
    const links = make("nav", null, "record-nav");
    links.setAttribute("aria-label","Linked catalogue tables");
    for (const [id, title] of [["polytope","Polytope"],["triangulation","Triangulation"],["involution","Involution"],["eigenfamilies","Eigenfamilies"]]) {
      const a = make("a", title); a.href = "#record-" + id;
      a.addEventListener("click", e => {
        const target = document.getElementById("record-" + id);
        if (target && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault(); target.tabIndex = -1; target.focus({preventScroll:true}); target.scrollIntoView();
        }
      });
      links.append(a);
    }
    return links;
  }
  function polytope(r) {
    const panel = make("div", null, "record-panel"), facts = list();
    label(facts, "Catalogue ID", r.polytope_id);
    if (r.legacy_id != null) label(facts, "Legacy ID", r.legacy_id);
    for (const [p, field] of [[1, "h11"], [2, "h21"]]) {
      label(facts, math(hodgeSymbol("h", p, 1), "(", make("i","X"), ")"), r[field]);
    }
    panel.append(facts);
    heading(panel, "Cox coordinates");
    const weights = r.weights || [], finite = r.finite_actions || [];
    panel.append(table(["Coordinate", "Primitive ray", ...weights.map((_,i) => indexed("Q", i)),
      ...finite.map((a,i) => math(indexed("g", i), " (mod " + a.order + ")"))],
      (r.rays || []).map((ray,i) => [indexed("x",i), tuple(ray), ...weights.map(w => exact(w[i])),
        ...finite.map(f => exact(f.exponents[i]))]), "Rays, GLSM weights and finite generator exponents", "record-rays"));
    panel.append(make("p", "Q columns give the GLSM weights. " +
      (finite.length ? "Generator exponents are given modulo the indicated orders." : "The finite Cox group is trivial."), "record-note"));
    return panel;
  }
  function integral(space,indices) {
    const terms=[m("msub",m("mo","∫"),m("mi",space))];
    const powers=new Map();
    for(const index of indices)powers.set(index,(powers.get(index)||0)+1);
    for(const [index,n] of powers)terms.push(symbol("J",index,n>1?n:null));
    return formula(...terms);
  }
  function intersections(title,space,entries) {
    const panel=make("div",null,"intersection-block");
    const count=make("span",null,"intersection-count");
    heading(panel,group(title,make("i",space),count));
    const labels=space==="X"?["i","j","k"]:["i","j","k","l"];
    const key=make("div",group("(",labels.join(", "),")",make("span","↦"),integral(space,labels)),"intersection-key");
    const grid=make("ul",null,"intersection-grid"), empty=make("p",null,"record-note");
    grid.setAttribute("aria-label",title+space);
    const pager=make("div",null,"intersection-pages");
    const prev=make("button","Previous"),next=make("button","Next"),position=make("span");
    for(const b of [prev,next]){
      b.type="button";
      b.setAttribute("aria-label",b.textContent+" entries on "+space);
    }
    position.setAttribute("aria-live","polite");
    pager.append(prev,position,next);
    panel.append(key,grid,empty,pager);
    let start=0,selected=entries,full=false,expanded=false,previousBasis="";
    const size=8;
    function show(){
      const n=selected?.length||0;
      count.textContent=entries==null?"":n===entries.length?n+(n===1?" entry":" entries"):n+" of "+entries.length;
      empty.hidden=n>0;
      empty.textContent=entries==null?"Unavailable.":"No nonzero entries.";
      key.hidden=!n || full;grid.hidden=!n;
      pager.hidden=n<=size || expanded;
      prev.disabled=start===0; next.disabled=start+size>=n;
      position.textContent=(start+1)+"–"+Math.min(start+size,n)+" of "+n;
      const cells=document.createDocumentFragment();
      const rows=expanded?selected:selected?.slice(start,start+size);
      for(const [indices,value] of rows||[]){
        const cell=make("li");
        const lhs=full?integral(space,indices):make("span",tuple(indices),"intersection-index");
        if(!full) cell.title="Integral on "+space+" of "+indices.map(i=>"J"+i).join(" · ")+" = "+exact(value);
        cell.append(lhs,make("span",full?"=":"↦","intersection-op"),make("span",full?rational(value):exact(value),"intersection-value"));
        cells.append(cell);
      }
      grid.replaceChildren(cells);
    }
    prev.onclick=()=>{start-=size;show();};
    next.onclick=()=>{start+=size;show();};
    function render(basis,formulas,all) {
      const matching=basis===""?entries:entries?.filter(([ix])=>ix.includes(Number(basis)));
      if(previousBasis!==basis)start=0;
      previousBasis=basis;
      selected=matching;full=formulas;expanded=all;
      show();
    }
    return {panel,render};
  }
  // Print the entire filtered tensor, then restore the reader's two page positions.
  for(const name of ["beforeprint","afterprint"]){
    window.addEventListener(name,()=>{
      for(const pair of document.querySelectorAll("#result .intersection-pair"))pair.dispatchEvent(new Event(name));
    });
  }
  function triangulation(r) {
    const panel=make("div",null,"record-panel"),two=make("div",null,"intersection-pair");
    const triple=intersections("Triple intersections on ","X",r.triple_intersections);
    const quad=intersections("Quadruple intersections on ","A",r.ambient_intersections);
    two.append(triple.panel,quad.panel);
    const tools=make("div",null,"intersection-tools");
    tools.append(make("p","Nonzero products in the J basis. Each symmetric entry appears once.","record-note"));
    const choice=make("select");
    choice.add(new Option("All products",""));
    if(r.divisor_basis?.length>1){
      r.divisor_basis.forEach((_,i)=>choice.add(new Option("Containing J"+i,i)));
      choice.setAttribute("aria-label","Filter both intersection tensors by divisor");
      tools.append(choice);
    }
    const notation=make("select");
    notation.setAttribute("aria-label","Intersection notation");
    notation.add(new Option("Indices","indices"));
    notation.add(new Option("Full formulas","full"));
    tools.append(notation);
    const expand=make("button","Show all");
    expand.type="button";
    expand.setAttribute("aria-expanded","false");
    expand.setAttribute("aria-label","Show all matching intersection numbers");
    if(Math.max(r.triple_intersections?.length||0,r.ambient_intersections?.length||0)>8)tools.append(expand);
    let all=false;
    function render(printing=false){
      const full=notation.value==="full";
      two.classList.toggle("full-formulas",full);
      for(const section of [triple,quad])section.render(choice.value,full,all||printing);
    }
    expand.onclick=()=>{
      all=!all;expand.textContent=all?"Show fewer":"Show all";
      expand.setAttribute("aria-expanded",String(all));
      expand.setAttribute("aria-label",all?"Paginate intersection numbers":"Show all matching intersection numbers");
      render();
    };
    notation.onchange=choice.onchange=()=>render();
    two.addEventListener("beforeprint",()=>render(true));
    two.addEventListener("afterprint",()=>render());
    render();
    panel.append(tools,two);
    heading(panel, "Divisors");
    const basis = make("div", null, "math-list");
    for (const [i,v] of (r.divisor_basis || []).entries()) {
      basis.append(make("span", group(indexed("J",i), " = ", linear(v, "D"))));
    }
    panel.append(basis, table(["Divisor", "Class in J", ...[[0,0],[1,0],[2,0],[1,1]].map(([p,q]) => hodgeSymbol("h", p, q))],
      (r.divisor_classes || []).map((row,i) => [indexed("D",i), linear(row,"J"),
        ...Array.from({length:4}, (_,j) => exact(r.divisor_hodge?.[i]?.[j]))]), "Divisor classes and coordinate-divisor Hodge numbers", "record-divisors"));
    heading(panel,"Stanley–Reisner generators");
    const sr = make("div", null, "math-list record-sr");
    for (const indices of (r.SR || [])) sr.append(math(...indices.map(i => indexed("x",i))));
    if (!sr.childNodes.length) sr.textContent = r.SR == null ? "Unavailable." : "No generators.";
    panel.append(sr);
    return panel;
  }
  function involution(r) {
    const facts = list();
    label(facts, "Catalogue ID", r.involution_id);
    label(facts, "Action", ({divisor_exchange:"Divisor exchange (NID)",reflection:"Coordinate reflection (REF)"})[r.type] ?? r.type);
    if (r.exchanged_pairs) label(facts, "Exchanged pairs", sequence(r.exchanged_pairs.map(([a,b]) => math(indexed("x",a), " ↔ ", indexed("x",b)))));
    if (r.flipped_coordinates) label(facts, "Flipped signs", sequence(r.flipped_coordinates.map(i => indexed("x",i))));
    if (r.reflection_class) label(facts, "Class in N/2N", tuple(r.reflection_class));
    return facts;
  }
  function fixedRows(rows) {
    if (rows == null) return make("p", "Fixed-locus data unavailable.", "record-note");
    if (!rows.length) return make("p", "Empty fixed set.", "record-note");
    return table(["Locus", "O-plane", "Zero coordinates", "Equations", "Euler", "Point count"],
      rows.map(r => [r.label, r.type ?? r.plane_type,
        r.zero_coordinates?.length ? sequence(r.zero_coordinates.map(i => indexed("x", i))) : "—",
        r.equations?.length ? sequence(r.equations.map(named)) : "—",
        r.euler == null ? "—" : exact(r.euler), r.point_count ?? "—"]),
      "Fixed components on the hypersurface", "record-loci");
  }
  function hodge(r,poly) {
    const box = make("div",null,"record-hodge");
    heading(box,"Hodge splitting");
    const odd = r.hodge_splitting;
    if (odd) {
      box.append(table(["Cohomology","Even (+)","Odd (−)","Total"], [[1,"h11","h11_minus"],[2,"h21","h21_minus"]].map(([p,total,key]) =>
        [hodgeSymbol("H",p,1), Number.isInteger(odd[key]) && Number.isInteger(poly[total]) ? poly[total]-odd[key] : "Unavailable",
          exact(odd[key]), exact(poly[total])]), "Hodge eigenspace dimensions"));
    } else {
      const message = r.smoothness === "singular" ? "Not applicable. The generic hypersurface is singular." :
        r.smoothness == null && (r.euler_fixed != null || r.fixed_loci != null) ? "Undetermined. Generic smoothness is unresolved in this edition." :
        r.smoothness == null ? "Unavailable. This record has no verified smooth hypersurface." : "Unavailable in this record.";
      box.append(make("p", message, "record-note"));
    }
    return box;
  }
  function polynomials(map) {
    const panel = make("div", null, "record-equations");
    heading(panel,"Fixed-locus polynomials");
    const rows = Object.entries(map || {}).map(([name,poly]) => [named(name), terms(poly.map(([c,v]) => [c,product(v,"x")]))]);
    if (rows.length) panel.append(table(["Name", "Cox polynomial"], rows, "Fixed-locus polynomial definitions"));
    else panel.append(make("p", map == null ? "Unavailable." : "No named equations.", "record-note"));
    return panel;
  }
  function coefficients(def) {
    const panel = make("div", null, "record-equations");
    heading(panel,"Generic coefficients and roots");
    const pairs = Object.entries(def.generic_cox_coefficients || {}).map(([name,v]) => [named(name), product(v,"x")]);
    if (pairs.length) panel.append(table(["Coefficient", "Cox monomial"], pairs, "Generic coefficient definitions"));
    const sets = def.root_sets || [];
    if (sets.some(s => s.symbols.some(name => /^rho_cut_\d+_\d+_root_\d+$/.test(name)))) {
      panel.append(make("p", group(indexed("ρ","a,b;k"), " denotes ", make("code","rho_cut_a_b_root_k"), " in the coefficient definitions."), "record-note"));
    }
    for (const roots of sets) {
      const equation = terms(roots.univariate_terms.map(([c,k]) => [c,k === 0 ? "1" : indexed("t", null, k === 1 ? null : k)]));
      panel.append(make("p", group(equation, " = 0")), make("p", group("Distinct nonzero roots  ", sequence(roots.symbols.map(named))), "record-note"));
    }
    return panel;
  }
  return {nav, polytope, triangulation, involution, fixedRows, hodge, polynomials, coefficients, list, label};
})();
