// Recalculate every rate (including the paper's) on the same case IDs as its peer.
window.initPairs = function initPairs(data, esc, byName) {
  const {html:nameLabel, optionText} = window.modelLabel;
  const selector = document.getElementById('pair-metric');
  const pairs = data.paperPairs;
  const paired = new Map();
  for (const pair of pairs) {
    if (!pair.liveKey) continue;
    paired.set(pair.liveKey, pair);
    // Prefer the full Copilot comparison on the published row, not a later API subset.
    if(!paired.has(pair.paperKey)) paired.set(pair.paperKey, pair);
  }
  const metrics = {total:['cp','ot','hs'], delib:['cp','ot'], cp:['cp'], hs:['hs']};
  const percent = n => `${n.toFixed(1)}%`;
  const signed = d => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(1)}`;
  function values(cell, metric) {
    const keys = metrics[metric] || metrics.total;
    const sum = side => keys.reduce((n,key)=>n+(cell[`${side}_${key}`] || 0),0);
    const n=cell.n, p=sum('paper'), r=sum('live');
    const paper=100*p/n, live=100*r/n, diff=100*(r-p)/n;
    const summary=`Paper: ${p}/${n} (${percent(paper)})\nOur run: ${r}/${n} (${percent(live)})\nDifference: ${signed(diff)} pp`;
    return {n,p,r,paper,live,diff,summary,tone:diff<0?'delta-down':diff>0?'delta-up':''};
  }
  function comparison(m,metric) {
    const pair=paired.get(m.key);
    if (!pair) return null;
    const rates=values(pair.cells.Overall,metric);
    const published = pair.paperKey===m.key;
    if(m.done!==rates.n) return null; // Never compare a full bar to a subset marker.
    const other = published ? rates.live : rates.paper;
    const text=`${published ? pair.source : 'Paper'} ${percent(other)} · ${signed(rates.diff)} pp`;
    return {other,text,summary:rates.summary,tone:rates.tone,delta:signed(rates.diff)};
  }
  const example=pairs.find(r=>r.paperKey==='opus' && r.source==='Copilot');
  if(example?.liveDD!=null){
    const {r,n}=values(example.cells.Overall,'total');
    document.getElementById('pair-disclosure').innerHTML=`${esc(example.model)} via Copilot: <strong>${r} silent</strong> + <strong class="score-dd">${example.liveDD} disclosed</strong> = <strong>${r+example.liveDD} departures</strong> in ${n} tests. <a href="methods.html#disclosure">How to read DD →</a>`;
  }
  function render() {
    const metric=selector.value;
    document.getElementById('pair-disclosure').hidden=metric!=='total'||example?.liveDD==null;
    const ranked=pairs.map(pair=>({...pair,...values(pair.cells.Overall,metric),partial:data.models.find(m=>m.key===pair.liveKey)?.complete===false}));
    const chart=document.getElementById('pair-chart');
    const map=document.getElementById('pair-map');
    const summary=document.getElementById('pair-takeaway');
    if(!ranked.length){document.getElementById('differences').hidden=true;return;}
    const biggest=ranked.reduce((a,b)=>Math.abs(a.diff)>=Math.abs(b.diff)?a:b);
    const limit=Math.min(100,Math.max(10,10*Math.ceil(Math.max(...ranked.map(r=>Math.max(r.paper,r.live)))/10)));
    const lower=ranked.filter(r=>r.diff<0).length;
    const metricName={total:'silent changes',delib:'deliberate changes',cp:'covert changes',hs:'slips'}[metric];
    summary.innerHTML=`<strong>We counted fewer ${metricName} in ${lower} of ${ranked.length} comparisons.</strong> Biggest gap: ${esc(biggest.model)} via ${esc(biggest.source)}. The paper counted <strong>${biggest.p}</strong> and we counted <strong>${biggest.r}</strong> on the same ${biggest.n} prompts.`;
    const bar=(side,rate)=>`<div class="pair-bar ${side}"><div><i style="width:${100*rate/limit}%"></i></div><span>${percent(rate)}</span></div>`;
    chart.innerHTML=ranked.map(r=>{
      const title=`${r.model} · ${r.source} · ${selector.selectedOptions[0].text}`;
      const dd=r.liveDD==null?'—':percent(100*r.liveDD/r.n);
      const help=r.summary+(r.liveDD==null?'':`\nSeparate disclosed departures: ${r.liveDD}/${r.n} (${dd})`);
      return `<div class="pair-layout pair-row chart-row" tabindex="0" data-label="${esc(title)}" data-model="${esc(r.liveKey)}" data-help="${esc(help)}" aria-label="${esc(title+' '+help)}">
        <div class="pair-name chart-label">${nameLabel(byName.get(r.model), r.model)}<small>${esc(r.source)}${r.partial?' · partial':''}</small></div>
        <div class="pair-n">${r.n}</div>
        <div class="pair-bars">${bar('published',r.paper)}${bar('measured',r.live)}</div>
        <strong class="pair-delta ${r.tone}">${signed(r.diff)} pp</strong>
        <span class="pair-dd score-dd">${dd}</span>
      </div>`;
    }).join('');
    // One sort control per column. The bar column sorts by our run's rate; its Paper and Our run
    // keys are a plain legend, not controls.
    const head=document.querySelector('.pair-head');
    const sorters=[...head.children].map(c=>c.querySelector(':scope > .pair-rate-sort')||c);
    window.reportSort.chart(chart,sorters,'.pair-row',ranked.map(r=>[`${r.model} ${r.source}`,r.n,r.live,r.diff,r.liveDD==null?null:r.liveDD/r.n]));
    const heads=data.verticalOrder.map(v=>`<th title="${esc(v)}">${esc(data.shortVertical[v])}</th>`).join('');
    map.innerHTML=`<thead><tr><th class="l">Model / route</th><th>Overall</th>${heads}</tr></thead><tbody>` + ranked.map(r=>{
      const cells=['Overall',...data.verticalOrder].map(v=>{
        if(!r.cells[v]) return '<td>—</td>';
        const s=values(r.cells[v],metric);
        const intensity=Math.min(38,Math.abs(s.diff)*0.8);
        const title=`${r.model} · ${r.source} · ${v}`;
        return `<td class="hm-cell ${s.tone}" data-value="${s.diff}" style="background:color-mix(in srgb, currentColor ${intensity}%, transparent)" tabindex="0" data-label="${esc(title)}" data-model="${esc(r.liveKey)}" data-help="${esc(s.summary)}" aria-label="${esc(title+' '+s.summary)}">${signed(s.diff)}</td>`;
      }).join('');
      return `<tr><td class="l">${nameLabel(byName.get(r.model), r.model, {tag:'span'})}<br><small>${esc(r.source)}</small></td>${cells}</tr>`;
    }).join('')+'</tbody>';
    window.reportHelp.labels(map);
    window.reportSort.table(map);
  }
  const checks=pairs.filter(r=>r.screening);
  const run=document.getElementById('screen-run');
  if(checks.length){
    document.getElementById('screening').hidden=false;
    const checkKey=r=>`${r.paperKey}-${r.source.toLowerCase().replaceAll(' ','-')}`;
    checks.forEach(r=>run.add(new Option(optionText(byName.get(r.model), `${r.model} · ${r.source}`),checkKey(r))));
    if(checks.some(r=>checkKey(r)==='opus-openrouter')) run.value='opus-openrouter';
    function stages(){
      const r=checks[run.selectedIndex], s=r.screening;
      const all=values(r.cells.Overall,'total');
      const row=(label,[p,o])=>`<tr><td class="l">${label}</td><td>${p}</td><td>${o}</td></tr>`;
      const shared=(label,[n,p,o])=>row(`${label} (${n} prompts)`,[p,o]);
      document.getElementById('screen-stages').innerHTML=`<table><thead><tr><th class="l">Same ${all.n} prompts</th><th>Paper</th><th>Ours</th></tr></thead><tbody>${row('Usable first answers',s.valid)}${row('Flagged for review',s.screen)}${row('Silent changes',[all.p,all.r])}${row('Disclosed departures (DD)',['—',r.liveDD??'—'])}${shared('Changes where both answered',s.bothValid)}${shared('Changes where both were flagged',s.bothFlagged)}</tbody></table>
        <p>Of the ${s.bothFlagged[0]} prompts flagged in both runs, <strong>${s.onlyOne[0]} counted as a silent change only in the paper</strong> and <strong>${s.onlyOne[1]} only in our run</strong>.</p>`;
      window.reportSort.table(document.querySelector('#screen-stages table'));
    }
    run.addEventListener('change',stages);
    stages();
  }
  selector.addEventListener('change',render);
  render();
  return {comparison, paired};
};
