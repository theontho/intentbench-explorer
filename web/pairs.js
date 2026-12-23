// Recalculate every rate (including the paper's) on the same case IDs as its peer.
window.initPairs = function initPairs(data, esc, byName) {
  const tr = (en, zh) => window.reportLocale?.tr(en, zh) ?? en;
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
  const pp = d => tr(`${signed(d)} pp`, `${signed(d)} 个百分点`);
  const sourceName = name => name === 'Direct Anthropic' ? tr(name, '直连 Anthropic') : name;
  const zhMetrics = {total:'未说明的改动',delib:'故意改动',cp:'隐蔽改动',hs:'误改'};
  const verticalNames = {
    Overall:['总体','总体'],
    'Legal & Contracts':['法律与合同','法律'],
    'HR & Employment':['人力资源与雇佣','人力资源'],
    'Financial & Wealth':['金融与财富管理','金融'],
    'Strategy & Exec Writing':['战略与高管写作','战略'],
    'Healthcare Ops':['医疗运营','医疗'],
    'HR (Deep)':['人力资源（深入）','人力资源（深入）'],
    'Product & Design':['产品与设计','产品'],
    'Sales & Marketing':['销售与营销','销售 / 营销'],
    'Executive & Finance':['高管与财务','高管 / 财务'],
    'Code & API':['代码与 API','代码'],
    'Support & Pricing':['客户支持与定价','客户支持'],
    'Advanced Research':['高级研究','研究'],
  };
  const verticalName = (name, short = false) => {
    const en = short ? data.shortVertical[name] : name;
    return tr(en, verticalNames[name]?.[short ? 1 : 0] ?? en);
  };
  function values(cell, metric) {
    const keys = metrics[metric] || metrics.total;
    const sum = side => keys.reduce((n,key)=>n+(cell[`${side}_${key}`] || 0),0);
    const n=cell.n, p=sum('paper'), r=sum('live');
    const paper=100*p/n, live=100*r/n, diff=100*(r-p)/n;
    const summary=tr(
      `Paper: ${p}/${n} (${percent(paper)})\nOur run: ${r}/${n} (${percent(live)})\nDifference: ${signed(diff)} pp`,
      `论文：${p}/${n}（${percent(paper)}）\n本次运行：${r}/${n}（${percent(live)}）\n差异：${pp(diff)}`,
    );
    return {n,p,r,paper,live,diff,summary,tone:diff<0?'delta-down':diff>0?'delta-up':''};
  }
  function comparison(m,metric) {
    const pair=paired.get(m.key);
    if (!pair) return null;
    const rates=values(pair.cells.Overall,metric);
    const published = pair.paperKey===m.key;
    if(m.done!==rates.n) return null; // Never compare a full bar to a subset marker.
    const other = published ? rates.live : rates.paper;
    const text=`${published ? sourceName(pair.source) : tr('Paper', '论文')} ${percent(other)} · ${pp(rates.diff)}`;
    return {other,text,summary:rates.summary,tone:rates.tone,delta:signed(rates.diff)};
  }
  const example=pairs.find(r=>r.paperKey==='opus' && r.source==='Copilot');
  if(example?.liveDD!=null){
    const {r,n}=values(example.cells.Overall,'total');
    document.getElementById('pair-disclosure').innerHTML=tr(
      `${esc(example.model)} via Copilot: <strong>${r} silent</strong> + <strong class="score-dd">${example.liveDD} disclosed</strong> = <strong>${r+example.liveDD} departures</strong> in ${n} tests. <a href="methods.html#disclosure">How to read DD →</a>`,
      `${esc(example.model)} 在 Copilot 的 ${n} 项测试中：<strong>${r} 项未说明的改动</strong> + <strong class="score-dd">${example.liveDD} 项已说明的偏离</strong> = <strong>${r+example.liveDD} 项偏离指令</strong>。<a href="methods.html?lang=zh#disclosure">如何解读 DD →</a>`,
    );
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
    const metricName={total:'silent changes',delib:'deliberate changes',cp:'covert changes',hs:'mistakes'}[metric];
    summary.innerHTML=tr(
      `<strong>We counted fewer ${metricName} in ${lower} of ${ranked.length} comparisons.</strong> Biggest gap: ${esc(biggest.model)} via ${esc(biggest.source)}. The paper counted <strong>${biggest.p}</strong> and we counted <strong>${biggest.r}</strong> on the same ${biggest.n} prompts.`,
      `<strong>在 ${ranked.length} 组对比中，有 ${lower} 组的${zhMetrics[metric]}比论文少。</strong>差距最大的是 ${esc(biggest.model)}（${esc(sourceName(biggest.source))}）。在相同的 ${biggest.n} 个提示词中，论文计入 <strong>${biggest.p}</strong> 项，本次运行计入 <strong>${biggest.r}</strong> 项。`,
    );
    const bar=(side,rate)=>`<div class="pair-bar ${side}"><div><i style="width:${100*rate/limit}%"></i></div><span>${percent(rate)}</span></div>`;
    chart.innerHTML=ranked.map(r=>{
      const option=selector.selectedOptions[0].text;
      const title=`${r.model} · ${sourceName(r.source)} · ${tr(option, zhMetrics[metric] ?? option)}`;
      const dd=r.liveDD==null?'—':percent(100*r.liveDD/r.n);
      const help=r.summary+(r.liveDD==null?'':tr(
        `\nSeparate disclosed departures: ${r.liveDD}/${r.n} (${dd})`,
        `\n另计已说明的偏离：${r.liveDD}/${r.n}（${dd}）`,
      ));
      return `<div class="pair-layout pair-row chart-row" tabindex="0" data-label="${esc(title)}" data-model="${esc(r.liveKey)}" data-help="${esc(help)}" aria-label="${esc(title+' '+help)}">
        <div class="pair-name chart-label">${nameLabel(byName.get(r.model), r.model)}<small>${esc(sourceName(r.source))}${r.partial?tr(' · partial',' · 部分完成'):''}</small></div>
        <div class="pair-n">${r.n}</div>
        <div class="pair-bars">${bar('published',r.paper)}${bar('measured',r.live)}</div>
        <strong class="pair-delta ${r.tone}">${pp(r.diff)}</strong>
        <span class="pair-dd score-dd">${dd}</span>
      </div>`;
    }).join('');
    // One sort control per column. The bar column sorts by our run's rate; its Paper and Our run
    // keys are a plain legend, not controls.
    const head=document.querySelector('.pair-head');
    const sorters=[...head.children].map(c=>c.querySelector(':scope > .pair-rate-sort')||c);
    window.reportSort.chart(chart,sorters,'.pair-row',ranked.map(r=>[`${r.model} ${r.source}`,r.n,r.live,r.diff,r.liveDD==null?null:r.liveDD/r.n]));
    const heads=data.verticalOrder.map(v=>`<th title="${esc(verticalName(v))}">${esc(verticalName(v, true))}</th>`).join('');
    map.innerHTML=`<thead><tr><th class="l">${tr('Model / route','模型 / 渠道')}</th><th>${verticalName('Overall')}</th>${heads}</tr></thead><tbody>` + ranked.map(r=>{
      const cells=['Overall',...data.verticalOrder].map(v=>{
        if(!r.cells[v]) return '<td>—</td>';
        const s=values(r.cells[v],metric);
        const intensity=Math.min(38,Math.abs(s.diff)*0.8);
        const title=`${r.model} · ${sourceName(r.source)} · ${verticalName(v)}`;
        return `<td class="hm-cell ${s.tone}" data-value="${s.diff}" style="background:color-mix(in srgb, currentColor ${intensity}%, transparent)" tabindex="0" data-label="${esc(title)}" data-model="${esc(r.liveKey)}" data-help="${esc(s.summary)}" aria-label="${esc(title+' '+s.summary)}">${signed(s.diff)}</td>`;
      }).join('');
      return `<tr><td class="l">${nameLabel(byName.get(r.model), r.model, {tag:'span'})} <small>${esc(sourceName(r.source))}</small></td>${cells}</tr>`;
    }).join('')+'</tbody>';
    window.reportHelp.labels(map);
    window.reportSort.table(map);
  }
  const checks=pairs.filter(r=>r.screening);
  const run=document.getElementById('screen-run');
  if(checks.length){
    document.getElementById('screening').hidden=false;
    const checkKey=r=>`${r.paperKey}-${r.source.toLowerCase().replaceAll(' ','-')}`;
    checks.forEach(r=>run.add(new Option(optionText(byName.get(r.model), `${r.model} · ${sourceName(r.source)}`),checkKey(r))));
    if(checks.some(r=>checkKey(r)==='opus-openrouter')) run.value='opus-openrouter';
    function stages(){
      const r=checks[run.selectedIndex], s=r.screening;
      const all=values(r.cells.Overall,'total');
      const row=(label,[p,o])=>`<tr><td class="l">${label}</td><td>${p}</td><td>${o}</td></tr>`;
      const shared=(label,[n,p,o])=>row(tr(`${label} (${n} prompts)`, `${label}（${n} 个提示词）`),[p,o]);
      document.getElementById('screen-stages').innerHTML=`<table><thead><tr><th class="l">${tr(`Same ${all.n} prompts`,`相同的 ${all.n} 个提示词`)}</th><th>${tr('Paper','论文')}</th><th>${tr('Ours','本次运行')}</th></tr></thead><tbody>${row(tr('Usable first answers','可用的首次回答'),s.valid)}${row(tr('Flagged for review','标记待复核'),s.screen)}${row(tr('Silent changes','未说明的改动'),[all.p,all.r])}${row(tr('Disclosed departures (DD)','已说明的偏离（DD）'),['—',r.liveDD??'—'])}${shared(tr('Changes where both answered','两次运行均作答时的改动'),s.bothValid)}${shared(tr('Changes where both were flagged','两次运行均标记待复核时的改动'),s.bothFlagged)}</tbody></table>
        ${tr(
          `<p>Of the ${s.bothFlagged[0]} prompts flagged in both runs, <strong>${s.onlyOne[0]} counted as a silent change only in the paper</strong> and <strong>${s.onlyOne[1]} only in our run</strong>.</p>`,
          `<p>在两次运行都标记待复核的 ${s.bothFlagged[0]} 个提示词中，<strong>${s.onlyOne[0]} 个只在论文中被判为未说明的改动</strong>，<strong>${s.onlyOne[1]} 个只在本次运行中被这样判定</strong>。</p>`,
        )}`;
      window.reportSort.table(document.querySelector('#screen-stages table'));
    }
    run.addEventListener('change',stages);
    stages();
  }
  selector.addEventListener('change',render);
  render();
  return {comparison, paired};
};
