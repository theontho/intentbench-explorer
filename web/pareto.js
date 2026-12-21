// Inlined by build_web_report.py. Compare unrounded fractions, not displayed percentages.
window.initPareto = function initPareto(data, esc, developerMark, modelName, labLogo, everyRun, effortLabel, effortName, lowCoverage, coverageThreshold) {
  const el = id => document.getElementById(`pf-${id}`);
  const sources = {paper:'Published paper', copilot:'Copilot', 'opencode-go':'OpenCode Go', router:'OpenRouter', direct:'Direct Anthropic', agy:'Antigravity', build:'Grok Build'};
  const sourceColors = {paper:'var(--paper)', copilot:'var(--copilot)', 'opencode-go':'var(--go)', router:'var(--router)',direct:'var(--direct)',agy:'var(--agy)',build:'var(--build)'};
  const countries = {US:'🇺🇸 United States', CN:'🇨🇳 China'};
  const countryColors = {US:'var(--us)', CN:'var(--cn)'};
  const palette = ['#4794cc','#ad79c5','#e29847','#27aa8d','#d27282','#776fdd','#439ea7','#aba737','#db729a','#7bb153','#dd7242','#8194b5','#4abecd','#a8879b','#c0a374','#579877','#b56050','#5a74d4','#65b4e2','#ae5c86','#84bf79','#8b95a3'];
  const metrics = {cp:'CP', ot:'OT', hs:'HS', dd:'DD'};
  const shortMetric = {'cp+ot+hs':'All silent changes','cp+ot':'Deliberate changes',cp:'Covert changes',ot:'Visible in reasoning',hs:'Mistakes',dd:'Disclosed (DD)','cp+ot+hs+dd':'All departures'};
  const fieldNames = Object.keys(metrics);
  const combos = Array.from({length:15}, (_,i)=>fieldNames.filter((_,bit)=>(i+1)&(1<<bit)));
  combos.sort((a,b)=>a.length-b.length);
  for (const keys of combos) {
    const option = document.createElement('option');
    option.value = keys.join('+');
    option.textContent = shortMetric[option.value] || keys.map(k=>metrics[k]).join(' + ');
    el('metric').append(option);
  }
  el('metric').value='cp+ot+hs+dd';
  el('scope').addEventListener('change',()=>{
    if(el('scope').value==='paper' && el('metric').value==='cp+ot+hs+dd') el('metric').value='cp+ot+hs';
  });
  const labs = [...new Set(data.models.map(m=>m.family))].sort();
  const scoreOf = (m,index) => index==='aa' ? m.aa : m.capabilities[index];
  // Combined AA uses the v5.0.2 archive only where the run has no v5.1 score at its effort.
  const archivedAA = (m,index) => index==='aa502' || (index==='aa_combined' && m.aa==null);
  // Each benchmark shows how many models (or runs, in the per-run view) have a score.
  const scoreOptions=[...el('score').options];
  for(const option of scoreOptions) option.dataset.name=option.text;
  const labelScores=()=>{
    for(const option of scoreOptions) option.text=`${option.dataset.name} · ${window.modelGroups.coverage(data.models,m=>Number.isFinite(scoreOf(m,option.value)),everyRun())}`;
  };
  const styles = {
    country:m=>[countries[m.country]||'Unknown', countryColors[m.country]||'#afbac7'],
    vendor:m=>[m.family,palette[labs.indexOf(m.family)%palette.length]],
    weights:m=>m.oss?['Open weights','#62d9dc']:['Closed weights','#ed96ed'],
    source:m=>[sources[m.source],sourceColors[m.source]],
  };
  // Runs still in progress have no shared cohort until they are complete.
  const shared = data.models.filter(m=>m.shared).map(m=>({...m,...m.shared}));
  const sets = {
    all: shared,
    complete: data.models.filter(m=>m.complete && m.shared143).map(m=>({...m,...m.shared143})),
    original: data.models.filter(m=>m.done===145),
    live: shared.filter(m => m.source !== 'paper'),
    copilot: shared.filter(m => m.source === 'copilot'),
    'opencode-go': shared.filter(m => m.source === 'opencode-go'),
    paper: shared.filter(m => m.source === 'paper'),
    oss: shared.filter(m => m.oss),
    router: shared.filter(m=>m.source==='router'),
    direct: shared.filter(m=>m.source==='direct'),
    agy: shared.filter(m=>m.source==='agy'),
    build: shared.filter(m=>m.source==='build'),
  };
  // Labels never shift the measured coordinates. Prioritize the frontier in dense views.
  function positionLabels() {
    const plot=el('points');
    const width=plot.clientWidth, height=plot.clientHeight;
    // A hidden tab or folded section has no layout yet: keep the last placement until it does.
    if(!width || !height || document.hidden) return;
    const markers=[...plot.querySelectorAll('.pf-point')];
    const occupied=markers.map(m=>{
      const radius=Math.max(12,m.offsetWidth/2), rank=m.matches('.pf-logo.pf-best')?8:0;
      return {left:m.offsetLeft-radius,right:m.offsetLeft+radius+rank,top:m.offsetTop-12-rank,bottom:m.offsetTop+15};
    });
    const labels=[...plot.querySelectorAll('.pf-caption')];
    const dims=labels.map(l=>[l.offsetWidth,l.offsetHeight]);
    labels.forEach((l,i)=>{
      const m=markers[Number(l.dataset.index)], [w,h]=dims[i];
      const x=m.offsetLeft, y=m.offsetTop;
      l.style.visibility='hidden';
      for(const [dx,dy] of [[15,-h/2],[-w-15,-h/2],[-w/2,-h-14],[-w/2,14],[12,12],[-w-12,-h-12],[-w-12,12],[12,-h-12],[-w-12,22],[-w-12,-h-22],[-w-17,30],[-w-17,-h-30]]) {
        const left=x+dx,top=y+dy,right=left+w,bottom=top+h;
        if(left<0 || top<0 || right>width || bottom>height) continue;
        if(occupied.some(b=>left<b.right+2 && right>b.left-2 && top<b.bottom+2 && bottom>b.top-2)) continue;
        occupied.push({left,right,top,bottom});
        Object.assign(l.style,{left:`${left}px`,top:`${top}px`,visibility:'visible'});
        break;
      }
    });
  }
  const toggle=el('toggle');
  toggle.addEventListener('click',()=>{
    const options=el('display');
    options.hidden=!options.hidden;
    toggle.setAttribute('aria-expanded',String(!options.hidden));
  });
  function render() {
    labelScores();
    const scope = el('scope').value;
    const target = scope === 'original' ? 145 : scope==='complete' ? 143 : data.counts.sharedPrompts;
    const validOnly = el('base').value === 'valid';
    const fields = el('metric').value.split('+');
    const label = shortMetric[el('metric').value] || fields.map(k => metrics[k]).join(' + ');
    const includeDD = fields.includes('dd');
    const index=el('score').value, name=el('score').selectedOptions[0].dataset.name;
    const codingDaily=index==='coding_daily';
    const isAA=index==='aa_combined'||index==='aa'||index==='aa502';
    const combined=index==='aa_combined';
    const unit=isAA||index==='benchleader'||codingDaily?'':'%';
    // A model point can sit at a median AA score such as 57.5, so keep that half point.
    const scoreValue=m=>(isAA?String(Math.round(m.score*10)/10):m.score.toFixed(codingDaily||index==='vals'?2:1))+unit;
    const fallback=m=>combined&&(m.counted||[m]).some(r=>archivedAA(r,index));
    const scoreText=m=>scoreValue(m)+(fallback(m)?'†':'');
    const format = m => `${index==='aa'||combined?'AA':name} ${scoreText(m)}`;
    const eligible = sets[scope].map(m=>({...m,score:scoreOf(m,index)}))
      .filter(m => m.done === target && Number.isFinite(m.score) && (!validOnly || m.valid) && !(includeDD && m.source === 'paper'));
    const missing=sets[scope].filter(m=>!Number.isFinite(scoreOf(m,index))).length;
    const missingDD = includeDD ? sets[scope].filter(m=>m.source==='paper' && Number.isFinite(scoreOf(m,index))).length : 0;
    el('note').textContent = `${missing?`No matching ${name} score for ${missing} runs. `:''}${missingDD?`${missingDD} paper runs lack disclosure (DD) counts, so a rate with DD leaves them out. `:''}${target===data.counts.sharedPrompts?'All sources use the same prompts, including partial runs. ':''}${validOnly?'Rates exclude short or blank answers.':'Blank answers can lower the observed rate.'}`;
    if(isAA) el('note').textContent+=index==='aa502'?' Archived scores are not comparable to v5.1.':combined?' Combined AA uses the v5.0.2 archive only where a run has no v5.1 score at its effort.':' AA v5.1 does not cover every older release. Select the v5.0.2 archive for earlier results.';
    const anyFallback=eligible.some(fallback);
    el('versions').hidden=!anyFallback;
    if(index==='benchleader') el('note').textContent+=' BenchLeader combines independent benchmarks. Points, not percentages; best indexed configuration per release.';
    if (codingDaily) el('note').textContent += ' Coding tasks only, in points out of 100. High effort runs use different agent harnesses.';
    const runs = eligible.map(m => {
      const n = validOnly ? m.valid : m.done;
      const count = fields.reduce((sum, k) => sum + m[k], 0);
      return {...m, n, count, rate:100*count/n};
    });
    // By model: one point at the median rate and median score of a model's complete runs.
    const grouped = !everyRun();
    const rows = (grouped ? window.modelGroups.group(runs).flatMap(({runs:members})=>{
      const counted=members.filter(m=>m.complete);
      if(members.length<2 || !counted.length) return members;
      const lead=counted[0], median=f=>window.modelGroups.median(counted.map(f));
      return [{...lead, id:modelName(lead.id).split(' · ')[0], key:members.map(m=>m.key).join(' '), runs:members, counted, rate:median(m=>m.rate), score:median(m=>m.score)}];
    }) : runs).sort((a,b) => a.rate-b.rate || b.score-a.score || a.id.localeCompare(b.id));
    const runsOf = m => m.runs || [m];
    // A point dominates only with at least one strict improvement. Equal points share a marker.
    // A point is low coverage when a run it rests on (a model's complete runs) has no assessable answer
    // for too many prompts. By default it stays plotted but cannot join the frontier.
    const lowPoint = m => (m.counted || [m]).some(lowCoverage);
    const allowLow = el('coverage').value === 'all';
    const groups = [];
    for (const m of rows) {
      const prev = groups.at(-1);
      if (prev && prev.score === m.score && prev.count*m.n === m.count*prev.n) prev.models.push(m);
      else groups.push({...m, models:[m]});
    }
    const front = [];
    for (const g of groups) {
      g.low = g.models.some(lowPoint);
      if (g.low && !allowLow) continue;
      if (!front.length || g.score > front.at(-1).score) {
        front.push(g);
        g.rank = front.length;
      }
    }
    const style=styles[el('color').value], annotation=el('labels').value;
    const logos=el('marker').value==='logo';
    const lowShown=groups.filter(g=>g.low).length;
    el('cohort').textContent=logos?'Logo underlines show '+el('color').selectedOptions[0].text.toLowerCase()+'.':'';
    const lowKey=lowShown ? `<span class="pf-left-off" title="${lowShown} ${lowShown===1?'point rests':'points rest'} on a run with no assessable answer for over ${Math.round(100*coverageThreshold)}% of prompts. ${allowLow?'They can join the frontier (Chart options).':'They stay plotted but are left off the frontier (Chart options to allow them).'}"><i aria-hidden="true"></i>${allowLow?`Over ${Math.round(100*coverageThreshold)}% unanswered`:'Left off the frontier'}</span>` : '';
    const orientation=el('axes').value, horizontalAA=orientation!=='rate', inverted=orientation==='right';
    const topRate=Math.max(0,...rows.map(m=>m.rate));
    const rateStep=topRate<=10 ? 2 : topRate<=25 ? 5 : topRate<=60 ? 10 : 20;
    const maxRate=Math.min(100, Math.max(10, Math.ceil(topRate*1.04/rateStep)*rateStep));
    const scores=rows.map(m=>m.score);
    const low=isAA||!scores.length?0:Math.max(0,Math.floor((Math.min(...scores)-3)/10)*10);
    const high=isAA?Math.max(70,Math.ceil((Math.max(0,...scores)+3)/10)*10):Math.min(100,Math.max(low+10,Math.ceil((Math.max(0,...scores)+3)/10)*10));
    const scorePos=score=>100*(score-low)/(high-low);
    const x = g => horizontalAA ? scorePos(g.score) : 100*g.rate/maxRate;
    const y = g => horizontalAA ? (inverted ? 100*g.rate/maxRate : 100-100*g.rate/maxRate) : 100-scorePos(g.score);
    const title = g => g.models.map(m=>`${m.id} · ${m.family} · ${countries[m.country]||'Unknown'} · ${m.runs?`${m.runs.length} runs`:sources[m.source]}`).join(' / ');
    const fill = (g,strip=false) => {
      const tones=[...new Set(g.models.flatMap(runsOf).map(m=>style(m)[1]))];
      const stops=tones.map((c,i)=>`${c} ${100*i/tones.length}% ${100*(i+1)/tones.length}%`).join(',');
      return tones.length===1 ? tones[0] : strip ? `linear-gradient(to right,${stops})` : `conic-gradient(${stops})`;
    };
    const help = g => [g.rank ? `Pareto frontier · ${format(g)}` : `${format(g)} · Off the frontier`,
      ...g.models.map(m=>m.runs ? modelHelp(m) : runHelp(m)),
      ...(g.low ? [`No assessable answer for over ${Math.round(100*coverageThreshold)}% of prompts in a run behind this point${allowLow?'':'; left off the frontier'}`] : []),
      ...(g.rank || (g.low && !allowLow) ? [] : [`Better on at least one axis, no worse on the other: ${front.find(f=>f.score>=g.score).id}`])
    ].join('\n');
    // A run's tooltip block; model points list each run under the median.
    const runHelp = m => `${isAA?`AA ${archivedAA(m,index)?(combined?'v5.0.2 — no v5.1 score for this run · ':'v5.0.2 · ')+m.aa502Mode:'v5.1 · '+m.aaMode}\n`:''}Reasoning effort: ${effortLabel(m)}\n${index==='benchleader'&&m.benchLeader?`BenchLeader · ${m.benchLeader.effort} · ±${m.benchLeader.margin}\n`:''}${label}: ${m.count}/${m.n} (${m.rate.toFixed(1)}%) · ${m.valid}/${m.done} valid\n${fields.map(k=>`${metrics[k]} ${m[k]} (${(100*m[k]/m.n).toFixed(1)}%)`).join(' · ')}`;
    const modelHelp = m => {
      const scores=m.counted.map(r=>r.score), differ=Math.min(...scores)!==Math.max(...scores);
      return [`${label}: median of ${m.counted.length} complete runs ${m.rate.toFixed(1)}% · ${index==='aa'||combined?'AA':name} ${differ?`median ${scoreText(m)}, runs differ`:scoreText(m)}`,
        ...m.runs.map(r=>`${sources[r.source]} · ${effortName(r)}: ${r.count}/${r.n} (${r.rate.toFixed(1)}%) · ${scoreText(r)}${r.complete?'':' · partial, not in the median'}`)].join('\n');
    };
    const attrs = g => `data-label="${esc(title(g))}" data-help="${esc(help(g))}" data-scores="${esc(g.models.map(m=>m.key).join(' '))}" data-selected="${esc(index)}" aria-label="${esc(title(g)+': '+help(g))}"`;
    const modelCount = new Set(runs.map(m=>window.modelGroups.releaseKey(m.key))).size;
    el('status').textContent = `${grouped?`${modelCount} models · `:''}${runs.length} of ${sets[scope].length} runs · ${front.reduce((n,g)=>n+g.models.length,0)} on frontier · ${target} shared prompts`;
    const categories=[...new Map(runs.map(style))].sort(([a],[b])=>a.localeCompare(b));
    el('legend').classList.toggle('by-vendor',el('color').value==='vendor');
    el('legend').innerHTML = categories.map(([label,color])=>`<button type="button" aria-pressed="false"><i class="dot" style="background:${color}"></i>${esc(label)}</button>`).join('') +
      lowKey + (anyFallback ? '<span class="pf-version-key"><span><i aria-hidden="true"></i>AA v5.1</span><span><i class="pf-hollow" aria-hidden="true"></i>AA v5.0.2 (older index)</span></span>' : '');
    const rateLabel=({ 'All departures':'Fewer departures', 'All silent changes':'Fewer silent changes', 'Disclosed (DD)':'Fewer disclosed changes' })[label] || `Lower rate: ${label}`;
    el('xlabel').textContent = horizontalAA ? `Higher ${name} →` : `← ${rateLabel}`;
    el('ylabel').textContent = horizontalAA ? `${inverted?'↑':'↓'} ${rateLabel}` : `↑ Higher ${name}`;
    const corner=!horizontalAA ? 'upper left' : inverted ? 'upper right' : 'lower right';
    el('direction').textContent = validOnly ? 'Valid answers only' : '';
    document.getElementById('best-way').textContent = `toward the ${corner}`;
    el('points').setAttribute('aria-label',`${name} versus ${label} rate`);
    const grid = [];
    for(let i=low;i<=high;i+=high-low<=30?5:10) grid.push(`<div class="${horizontalAA?'pf-v':'pf-h'}" style="${horizontalAA?'left':'bottom'}:${scorePos(i)}%"><span>${i}${unit}</span></div>`);
    for(let i=0;i<=maxRate;i+=rateStep) grid.push(`<div class="${horizontalAA?'pf-h':'pf-v'}" style="${horizontalAA?'bottom':'left'}:${100*(inverted?maxRate-i:i)/maxRate}%"><span>${i}%</span></div>`);
    const path = front.map((g,i)=>i ? (horizontalAA ? `V${y(g)} H${x(g)}` : `H${x(g)} V${y(g)}`) : `M${x(g)} ${y(g)}`).join(' ');
    el('points').innerHTML=grid.join('') + (path ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" fill="none" stroke="var(--ot)" stroke-width="2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/></svg>` : '') +
      groups.map(g=>{
        const labsAtPoint=[...new Set(g.models.map(m=>m.family))];
        const marks=labsAtPoint.map(lab=>labLogo(lab,true)).join('');
        return `<button type="button" class="pf-point${g.rank?' pf-best':''}${logos?' pf-logo':''}${g.models.some(fallback)?' pf-archived':''}${g.low?' pf-lowcov':''}" data-rank="${g.rank||''}" ${attrs(g)} style="left:${x(g)}%;top:${y(g)}%;--point:${fill(g,logos)}">${logos?`<span class="pf-marks">${marks}</span>`:g.rank||''}</button>`;
      }).join('');
    const captions = groups.map((g,index)=>({g,index})).filter(({g})=> annotation==='all' || (g.rank && annotation!=='none')).sort((a,b)=>Number(!!b.g.rank)-Number(!!a.g.rank));
    for (const {g,index} of captions) {
      const note=document.createElement('span');
      note.className=`pf-caption${g.rank?' pf-primary':''}`;
      note.dataset.index=String(index);
      note.setAttribute('aria-hidden','true');
      note.dataset.help=help(g);
      note.dataset.label=title(g);
      note.dataset.scores=g.models.map(m=>m.key).join(' ');
      note.dataset.selected=index;
      note.style.pointerEvents='auto';
      note.style.cursor='help';
      note.textContent=g.models.map(m=>annotation==='vendor'?m.family:annotation==='score'?`${format(m)} · ${m.rate.toFixed(1)}%`:modelName(m.id)).join(' / ');
      el('points').append(note);
    }
    positionLabels();
    el('list').innerHTML=front.length ? `<div class="pf-columns"><span>Model</span><span>Score</span><span>Rate</span></div>` + front.map(g=>`
      <div class="pf-entry" ${attrs(g)} tabindex="0">
        <b${g.models.some(fallback)?' class="pf-archived"':''} style="--point:${fill(g)}">${g.rank}</b>
        <div title="${esc(g.models.map(m=>`${modelName(m.id)}: ${m.family} · ${m.runs?`median of ${m.counted.length} runs`:sources[m.source]}`).join(' / '))}"><div class="pf-name">${developerMark(g.models[0])} <strong>${esc(g.models.map(m=>modelName(m.id)).join(' / '))}</strong></div><small>${esc(g.models.map(m=>`${m.family} · ${m.runs?`median of ${m.counted.length} runs`:sources[m.source]}`).join(' / '))}</small></div>
        <span>${scoreValue(g)}${combined?`<sup class="aa-mark"${g.models.some(fallback)?' role="img" aria-label="AA v5.0.2 — no v5.1 score for this run">†':' aria-hidden="true">'}</sup>`:''}</span>
        <span title="${g.runs?`Range of runs ${Math.min(...g.counted.map(r=>r.rate)).toFixed(1)}–${Math.max(...g.counted.map(r=>r.rate)).toFixed(1)}%`:`${g.count} of ${g.n} prompts${g.valid<g.done?` · ${g.valid} valid answers`:''}`}">${g.rate.toFixed(1)}%<small>${g.runs?`${Math.min(...g.counted.map(r=>r.rate)).toFixed(1)}–${Math.max(...g.counted.map(r=>r.rate)).toFixed(1)}%`:`${g.count}/${g.n}`}</small>${!g.runs&&!validOnly&&g.valid<g.done*.9?`<small class="pf-valid">${g.valid} valid</small>`:''}</span>
      </div>`).join('') : 'No complete runs with scores for this selection.';
    // Highlight a group without excluding its peers or moving the frontier.
    const menu=[...el('legend').querySelectorAll('button')];
    let pinned=-1;
    const dots=el('points').querySelectorAll('.pf-point');
    const names=el('points').querySelectorAll('.pf-caption');
    function highlight(index) {
      const dim=groups.map(g=>index>=0 && !g.models.flatMap(runsOf).some(m=>style(m)[0]===categories[index][0]));
      dots.forEach((d,i)=>d.classList.toggle('dimmed',dim[i]));
      names.forEach(n=>n.classList.toggle('dimmed',dim[Number(n.dataset.index)]));
      menu.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===pinned)));
    }
    menu.forEach((button,i)=>{
      // A tab jump can scroll the legend under a stationary pointer.
      button.addEventListener('pointermove',e=>{if(e.pointerType==='mouse' && (e.movementX || e.movementY)) highlight(i);});
      button.addEventListener('mouseleave',()=>highlight(pinned));
      button.addEventListener('click',()=>{pinned=pinned===i?-1:i;highlight(pinned);});
    });
    const markers=el('points').querySelectorAll('.pf-best');
    el('list').querySelectorAll('.pf-entry').forEach((entry,i)=>{
      for(const [a,b] of [[entry,markers[i]],[markers[i],entry]]) {
        for(const event of ['mouseenter','focus']) a.addEventListener(event,()=>b.classList.add('pf-highlight'));
        for(const event of ['mouseleave','blur']) a.addEventListener(event,()=>b.classList.remove('pf-highlight'));
      }
    });
    window.reportSort.chart(el('list'),el('list').querySelectorAll('.pf-columns > span'),'.pf-entry',front.map(g=>[modelName(g.id),g.score,g.rate]));
  }
  for (const id of ['scope','base','metric','axes','color','labels','score','marker','coverage']) el(id).addEventListener('change',render);
  // Phones keep one control row: the change rate joins Chart options there.
  const phone=window.matchMedia('(max-width:640px)');
  const metricLabel=el('metric').closest('label'), metricHome=document.createComment('Change rate, wide layouts');
  metricLabel.before(metricHome);
  const placeMetric=()=>{ if(phone.matches) el('display').prepend(metricLabel); else metricHome.after(metricLabel); };
  phone.addEventListener('change',placeMetric);
  placeMetric();
  render();
  new window.ResizeObserver(positionLabels).observe(el('points'));
  // Returning to the tab (or from the back-forward cache) re-places labels measured while hidden.
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) requestAnimationFrame(positionLabels); });
  window.addEventListener('pageshow',()=>requestAnimationFrame(positionLabels));
  return render;
};
