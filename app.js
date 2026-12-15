'use strict';
const get=id=>document.getElementById(id);
const sample=Packlight.sample();
const num=x=>x.toLocaleString('en-US');
const hex=x=>'0x'+x.toString(16).toUpperCase();
const signed=x=>(x>0?'+':'')+num(x);
function add(parent,tag,text,style=''){
  const el=document.createElement(tag); el.textContent=text; el.className=style; parent.append(el); return el;
}
let state,page=0;
function track(title,stats,max){
  const label=add(get('tracks'),'div','','line');
  add(label,'b',title);add(label,'small',num(stats.extent)+' B');
  const bar=add(get('tracks'),'div','','bar');
  let start=0;
  function segment(end,kind){
    if(end<=start)return;
    const item=add(bar,'i','',kind);
    item.style.width=100*(end-start)/max+'%';
    item.title=(kind?'Unlisted':'Occupied')+' · '+hex(start)+' to '+hex(end)+' (exclusive)';
    start=end;
  }
  for(const hole of stats.holes){segment(hole.start,'');segment(hole.end,'gap');}
  segment(stats.extent,'');
}
function table(){
  if(!state)return;
  const rows=state.rows.filter(r=>(get('all').checked||r.kind!=='Same')&&r.name.toLowerCase().includes(get('search').value.toLowerCase()));
  const body=document.querySelector('tbody');body.replaceChildren();
  get('count').textContent=num(rows.length)+(rows.length===1?' item':' items');
  for(const r of rows.slice(page*50,(page+1)*50)){
    const line=add(body,'tr','');
    for(const v of [r.name,r.kind,r.after?hex(r.after.start):'—',r.before?num(r.before.size):'—',r.after?num(r.after.size):'—',signed(r.delta)]) add(line,'td',v);
    line.title=[r.before,r.after].map(x=>x?hex(x.start)+' '+x.label:'—').join(' → ');
  }
  get('pages').hidden=rows.length<=50;
  get('prev').disabled=page===0;
  get('next').disabled=(page+1)*50>=rows.length;
}
function invalidate(message){
  get('result').hidden=true; get('notice').textContent=message; state=null;
}
function render(){
  try{
    const texts=[get('left').value,get('right').value];
    const [a,b]=texts.map((text,i)=>{
      try{return Packlight.parse(text);}catch(e){throw Error((i?'Candidate':'Baseline')+' · '+e.message);}
    });
    const r=Packlight.compare(a,b,get('limit').valueAsNumber);
    state=r; page=0;
    get('mode').textContent=texts.every((s,i)=>s===sample[i])?'Synthetic sample · Two builds of a dashboard':'Local comparison · Data stays in this tab';
    get('label').textContent=r.remaining<0?'Over budget':r.remaining===0?'At the limit':'Space remaining';
    get('amount').textContent=num(Math.abs(r.remaining))+' B';
    get('equation').textContent=signed(r.delta)+' B from baseline';
    get('tracks').replaceChildren();
    const max=Math.max(a.extent,b.extent);
    track('Baseline',a,max);track('Candidate',b,max);
    const hint=get('hint');hint.replaceChildren();
    add(hint,'b','Occupied '+signed(r.occupiedDelta)+' B   ·   Unlisted '+signed(r.gapDelta)+' B');
    const gap=r.candidate.largestGap;
    if(gap)add(hint,'p','Largest gap begins at '+hex(gap.start)+' and spans '+num(gap.bytes)+' bytes.');
    get('notice').textContent=a.shared||b.shared?'Overlapping ranges detected. Occupied bytes count each address once.':'';
    get('result').hidden=false;table();get('panel').open=false;
  }catch(e){invalidate(e.message);}
}
function restore(){
  [get('left').value,get('right').value]=sample;
  get('limit').value='131072';get('search').value='';get('all').checked=false;render();
}
for(const [id,target] of [['first','left'],['second','right']]){
  const changed=()=>invalidate('Inputs changed. Compare to update the result.');
  get(target).oninput=changed;
  get(id).onchange=async e=>{
    const file=e.target.files[0]; if(!file)return;
    e.target.value=''; changed(); get(target).value='';
    if(file.size>Packlight.maximum)return invalidate('File exceeds 4 MiB.');
    try{get(target).value=await file.text();changed();}catch{invalidate('Could not load this file.');}
  };
}
get('run').onclick=()=>{get('search').value='';render();};
get('reset').onclick=restore;
get('limit').oninput=()=>{if(!get('panel').open)render();else invalidate('Compare to apply this limit.');};
get('search').oninput=get('all').onchange=()=>{page=0;table();};
get('next').onclick=()=>{page++;table();};
get('prev').onclick=()=>{page--;table();};
get('save').onclick=()=>{
  if(!state)return;
  const a=document.createElement('a');
  a.download='ifs-diff.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
restore();
