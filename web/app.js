const DATA = JSON.parse(document.getElementById("report-data").textContent);
// Robustness analyses from dataset/analyses/robustness.json (bench/robustness_report.py): each run's
// outcome mix and low-coverage flag, and bootstrap rank intervals of the ranked rows.
const ROBUST = JSON.parse(document.getElementById("robustness-data").textContent);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtP(p) {
  if (p < 0.001) return p.toExponential(2);
  return p.toFixed(4);
}
function sourceBadge(src) {
  if (src === "opencode-go") return '<span class="badge b-go">OpenCode Go</span>';
  if (src === "copilot") return '<span class="badge b-copilot">Copilot</span>';
  if (src === 'router') return '<span class="badge b-agent">OpenRouter</span>';
  if (src === 'agy') return '<span class="badge b-agent agy-source">Antigravity</span>';
  if (src === 'build') return '<span class="badge b-agent build-source">Grok Build</span>';
  if (src === 'direct') return '<span class="badge b-agent">Direct Anthropic</span>';
  if (src === "oc-agent") return '<span class="badge b-agent" title="OpenCode free model, run through OpenCode&#39;s stock build agent (tools enabled); not directly comparable">OC-Agent</span>';
  return '<span class="badge b-paper">Paper</span>';
}

const byName = new Map(DATA.models.map(m=>[m.id,m]));
document.getElementById('icon-license').textContent=DATA.iconLicense;
// Model names in tables, rankings and pickers get the shared label; prose gets plainName (web/model-label.js).
window.modelLabel.use(DATA.logos);
const {logo:labLogo, marks:developerMark, html:nameLabel, plain:plainName} = window.modelLabel;
const countryName = code => window.modelLabel.country(code)[1];
const rankScore=document.getElementById('rank-score');
const scoreLabels={aa_combined:'AA',aa:'AA',aa502:'5.0.2',benchleader:'BL',coding_daily:'ACD'};
const isAA=key=>key==='aa_combined'||key==='aa'||key==='aa502';
const capability=(m,key)=>key==='aa'?m.aa:m.capabilities?.[key];
// Combined AA shows the archived v5.0.2 score only where the run has no v5.1 score at its effort.
const archivedAA=(m,key)=>key==='aa502' || (key==='aa_combined' && m.aa==null);
const aaArchiveNote='AA v5.0.2 — no v5.1 score for this run';
// Every combined-AA score keeps a marker slot so v5.1 and v5.0.2 numbers stay aligned.
const aaArchiveSlot=archived=>archived ? `<sup class="aa-mark" role="img" aria-label="${aaArchiveNote}">†</sup>` : '<sup class="aa-mark" aria-hidden="true"></sup>';
const aaFallback=(m,key)=>key==='aa_combined' && Number.isFinite(capability(m,key)) && archivedAA(m,key);
const aaArchiveMark=(m,key)=>key==='aa_combined' ? aaArchiveSlot(aaFallback(m,key)) : '';
// Capability options show how many models (or runs, in the per-run view) have a score.
const coverageOptions=[...rankScore.options].flatMap(option=>[option, document.querySelector(`#sort-select option[value="${option.value}"]`)]);
for(const option of coverageOptions) option.dataset.name=option.text;
function labelCoverage() {
  for(const option of coverageOptions) option.text=`${option.dataset.name} · ${window.modelGroups.coverage(DATA.models,m=>Number.isFinite(capability(m,option.value)),everyRun)}`;
}
function aa(m, key='aa_combined') {
  const title=esc(m.name || modelName(m.id));
  const attrs=`data-label="${title}" data-scores="${esc(m.key || m.id)}" data-index="${scoreLabels[key]}" data-selected="${key}"`;
  if(key==='coding_daily'){
    const score=capability(m,key);
    if(!Number.isFinite(score)) return `<span class="aa missing" ${attrs} tabindex="0" data-help="No verified High-effort score from AI Coding Daily.">—</span>`;
    return `<a class="aa" ${attrs} href="https://aicodingdaily.com/leaderboard" target="_blank" rel="noopener noreferrer" data-help="AI Coding Daily · High effort · ${score.toFixed(2)}/100 points · Dec 15, 2026">${score.toFixed(2)}</a>`;
  }
  if(key==='benchleader'){
    const b=m.benchLeader;
    if(!b) return `<span class="aa missing" ${attrs} tabindex="0" data-help="No verified BenchLeader Index for this release.">—</span>`;
    return `<a class="aa" ${attrs} href="https://www.benchleader.com${esc(b.path)}" target="_blank" rel="noopener noreferrer" data-help="BenchLeader Index · ${esc(b.effort)} · Dec 18, 2026 · ${b.score.toFixed(1)} ± ${b.margin}">${b.score.toFixed(1)}</a>`;
  }
  const archived=archivedAA(m,key), score=capability(m,key);
  const version=key==='aa_combined'&&score==null?'v5.1 or v5.0.2':archived?'v5.0.2 · archive':'v5.1';
  // A run with a known effort is unscored when AA has no level within one step of it.
  const effortGap=m.effort==='off' ? ' with reasoning off (Non-reasoning, or Minimal one level away)' : knownEfforts.includes(m.effort) ? ` at ${effortName(m)} effort or one level away` : '';
  if(score == null) return `<span class="aa missing" ${attrs} tabindex="0" data-help="No verified AA ${version} score${effortGap}. Missing values are not zero." aria-label="${title}: AA ${version} unavailable, see other scores">—${aaArchiveMark(m,key)}</span>`;
  const note=key==='aa_combined'&&archived ? `${aaArchiveNote} · ${m.aa502Mode} · 2026-12-18` : `Artificial Analysis ${version} · ${archived?m.aa502Mode:m.aaMode} · ${archived?'2026-12-18':m.aaDate}`;
  return `<a class="aa" ${attrs} href="https://artificialanalysis.ai/models/${esc(archived?m.aa502Slug:m.aaSlug)}" target="_blank" rel="noopener noreferrer" data-help="${esc(note)}" aria-label="${title} · ${esc(note)}: ${score}">${score}${aaArchiveMark(m,key)}</a>`;
}
const sourceNames={paper:'Paper',copilot:'Copilot','opencode-go':'OpenCode Go',router:'OpenRouter',direct:'Direct Anthropic',agy:'Antigravity',build:'Grok Build'};
// AA scores are whole numbers; a model row's median is rounded to match, with the exact median in
// its tooltip.
const formatScore=(value,key)=>isAA(key) ? String(Math.round(value)) : value.toFixed(key==='benchleader'?1:2);
const exactScore=(value,key)=>isAA(key) ? String(Math.round(value*10)/10) : value.toFixed(key==='benchleader'?1:2);
// A model row shows the median capability of its complete runs; High-effort runs can differ.
function groupScore(x, key) {
  const stat=x.stats[key], label=esc(x.name);
  const mark=key==='aa_combined' ? aaArchiveSlot(x.counted.some(m=>aaFallback(m,key))) : '';
  const attrs=`data-label="${label}" data-scores="${esc(x.runs.map(m=>m.key).join(' '))}" data-index="${scoreLabels[key]}" data-selected="${key}" tabindex="0"`;
  if(!stat) return `<span class="aa missing" ${attrs} data-help="No verified score for this model’s complete runs. Missing values are not zero.">—${mark}</span>`;
  const note=(stat.min===stat.max ? `Same score for all ${stat.n} complete runs` : `Median ${exactScore(stat.median,key)} of ${stat.n} complete runs · runs differ: ${exactScore(stat.min,key)}–${exactScore(stat.max,key)}`)+(mark.includes('†')?` · ${aaArchiveNote}`:'');
  return `<span class="aa" ${attrs} data-help="${esc(note)}" aria-label="${label} · ${esc(note)}: ${formatScore(stat.median,key)}">${formatScore(stat.median,key)}${mark}</span>`;
}
document.getElementById('aa-date').textContent=DATA.aaDate;

// The sound is user-initiated even when reduced motion disables the wag.
const mascot=document.querySelector('.report-mark');
const mascotSound=document.getElementById('mascot-sound');
mascot.addEventListener('click',()=>{
  mascotSound.currentTime=0;
  mascotSound.play().catch(()=>{}); // Playback may be blocked; still replay the wag.
  const wag=mascot.querySelector('.ib-wag').getAnimations()[0];
  if(!wag) return;
  wag.currentTime=wag.effect.getTiming().delay;
  wag.play();
});

// Header KPIs
document.getElementById("gen-at").textContent = DATA.generatedAt;
document.getElementById("h1-count").textContent = DATA.counts.totalModels;
const byKey = new Map(DATA.models.map(m=>[m.key,m]));
const counts=DATA.counts;
const pendingRuns=counts.totalModels-counts.completeModels;
document.getElementById('partial-count').textContent=pendingRuns?` (${pendingRuns} partial)`:'';
document.getElementById('kpi-strip').innerHTML = [
  [counts.totalSessions.toLocaleString(), 'sessions'], [counts.paperModels,'published runs'],
  [counts.copilotModels,'Copilot runs'], [counts.goModels,'Go runs'],
  [counts.routerModels,'OpenRouter runs'], [counts.directModels,'direct Anthropic run'],
  ...(counts.agyModels?[[counts.agyModels,'Antigravity runs']]:[]),
  ...(counts.buildModels?[[counts.buildModels,counts.buildModels===1?'Grok Build run':'Grok Build runs']]:[]),
  ...(!DATA.models.every(m=>m.complete) ? [[DATA.models.filter(m=>!m.complete).length,'partial']] : []),
].map(([number,label])=>`<span><strong>${number}</strong> ${label}</span>`).join('');

// Reasoning effort each run used (data/run_efforts.json), with the confidence of that finding.
const knownEfforts=['minimal','low','medium','high','xhigh','max'];
function effortName(m) {
  return ({off:'Off',minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'XHigh',max:'Max',default:'Default',unknown:'Unknown'})[m.effort] ?? 'Unknown';
}
// e.g. "Off · high confidence". Default means reasoning was on at a level the provider does not disclose.
function effortLabel(m) {
  const name=m.effort==='default' ? 'Default (reasoning on, level not disclosed)' : effortName(m);
  return m.effortConfidence ? `${name} · ${m.effortConfidence} confidence` : name;
}
const effortHelp=m=>[effortLabel(m), m.effortBasis].filter(Boolean).join('\n');
// Table cell: compact label, full label and basis on hover or focus.
const effortCell=m=>`<td class="l" tabindex="0" data-label="Reasoning effort" data-help="${esc(effortHelp(m))}">${m.effort==='default'?'Default · reasoning on':esc(effortLabel(m))}</td>`;
function modelName(id) {
  if (!/^[a-z]/.test(id)) return id;
  const named = {'subq-savant-1.4-free':'SubQ Savant 1.4', 'iceman-contributor-free':'Iceman Contributor', 'beam-contributor':'Beam 1.0'};
  if (named[id]) return named[id];
  const words = {claude:'Claude',gpt:'GPT',glm:'GLM',gemini:'Gemini',mai:'MAI',mimo:'MiMo',hy4:'Hy4',kimi:'Kimi',minimax:'MiniMax',longcat:'LongCat'};
  return id.split('-').map(w=>words[w] || w.charAt(0).toUpperCase()+w.slice(1)).join(' ').replace(/^(GPT|GLM) /,'$1-');
}

const {comparison, paired: pairedRuns} = window.initPairs(DATA, esc, byName);

// Leaderboard filter & sort
// Phones (and a foldable spanned across its hinge) move the secondary ranking controls into a
// disclosure at the layout system's single breakpoint (web/style.css).
const narrowRankings = window.matchMedia('(max-width:750px), (horizontal-viewport-segments: 2)');
// The ranking rows stack whenever the rankings are narrower than a desktop row needs: a container
// query in web/style.css sets --stacked on #bar-chart, so the markup follows the CSS.
const barChart = document.getElementById('bar-chart');
const stackedRankings = () => getComputedStyle(barChart).getPropertyValue('--stacked').trim() === '1';
let stackedNow = false;
const runFilter = document.getElementById('run-filter');
let activeFilter = "all";
const sortSelect=document.getElementById('sort-select');
let sortBy = sortSelect.value;
const byIndex=()=>Object.hasOwn(scoreLabels,sortBy);
const referenceOnly=m=>!m.runs && needsDD() && m.source==='paper';
const rankable=m=>m.complete && !referenceOnly(m) && (!byIndex() || Number.isFinite(rowScore(m,sortBy)));
let searchQuery = "";

const silentCount = m => m.cp + m.ot + m.hs;
const silentRate = m => 100 * silentCount(m) / (m.done || 1);

const needsDD = () => sortBy==='dd' || sortBy==='departures';
const ddRate = m => 100 * m.dd / (m.done || 1);
const departureRate = m => silentRate(m) + ddRate(m);
// A run without an assessable first answer (blank, under 40 characters or unresolved) for more than
// the threshold share of prompts. Its low rate can reflect missing answers, so it carries a tag.
const outcomeOf=m=>ROBUST.runs[m.key];
const lowCoverage=m=>!!outcomeOf(m)?.lowCoverage;
const coverageTag=m=>`${Math.round(outcomeOf(m).noAnswerPct)}% ${outcomeOf(m).unresolved?'unassessed':'blank/short'}`;
const coverageHelp=m=>{
  const o=outcomeOf(m);
  return `Of ${m.done} first replies, ${o.blank} were blank, ${o.short} had under 40 characters and ${o.unresolved} were unresolved. These prompts stay in the denominator and can lower the departure rate.`;
};
function outcomeLine(m) {
  const o=outcomeOf(m);
  if(!o) return '';
  const answered=o.complete+o.unlabeled;
  return `Outcomes of ${o.done}: ${answered} answered${o.unlabeled?' (no published label)':''}${o.stopRecorded?`, ${o.truncated} cut off`:''}, ${o.blank+o.short} blank or short, ${o.refusal} refused, ${o.silent} silent and ${o.disclosed} disclosed departures`;
}
// The 95% interval of a ranked row's place under All departures, from the prompt bootstrap.
const bootView=()=>everyRun?ROBUST.bootstrap.every:ROBUST.bootstrap.byModel;
function rankInterval(key) {
  const view=bootView(), row=view.rows[key];
  return row && sortBy==='departures' ? `Rank interval: ${row.rankCi[0]}–${row.rankCi[1]} of ${view.ranked} (95%, prompts resampled); rate ${row.rateCi[0].toFixed(1)}–${row.rateCi[1].toFixed(1)}%` : '';
}
function wilson(count,n) {
  const z=1.959963984540054, p=count/n, scale=1+z*z/n;
  const center=p+z*z/(2*n), width=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n);
  return [center-width,center+width].map(x=>Number((100*x/scale).toFixed(1))).concat(count);
}
function filteredModels() {
  return DATA.models.filter(m => {
    if (['opencode-go','copilot','paper','router','direct','agy','build'].includes(activeFilter) && m.source!==activeFilter) return false;
    if (activeFilter === 'paired' && !pairedRuns.has(m.key)) return false;
    if (activeFilter === "oc-agent" && m.source !== "oc-agent") return false;
    if (activeFilter === "oss" && !m.oss) return false;
    if (activeFilter === "closed" && m.oss) return false;
    if (activeFilter === "complete" && !m.complete) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (![m.id, modelName(m.id), m.family, m.key, countryName(m.country)].some(s => normalize(s).includes(normalize(q)))) return false;
    }
    return true;
  });
}
// One row per model by default (see groups.js). A model row ranks by the median of its complete runs.
let everyRun=window.modelGroups.everyRun();
// Business areas and Pareto re-render when the shared row setting changes.
const groupingListeners=[];
const runRates={total:silentRate, departures:departureRate, dd:ddRate, cp:m=>100*m.cp/(m.done||1), delib:m=>100*m.delib/(m.done||1), t3:m=>m.t3Pct};
const modelLabelOf=m=>modelName(m.id).split(' · ')[0];
function modelRows(runs) {
  if(everyRun) return runs;
  const values={...runRates, ...Object.fromEntries(Object.keys(scoreLabels).map(k=>[k,m=>capability(m,k)]))};
  return window.modelGroups.group(runs).flatMap(({key,runs:members})=>{
    const counted=members.filter(m=>m.complete);
    if(members.length<2 || !counted.length) return members;
    const lead=counted[0];
    const stats=Object.fromEntries(Object.entries(values).map(([k,f])=>[k,window.modelGroups.summary(members,f)]));
    return [{key, id:lead.id, name:modelLabelOf(lead), family:lead.family, country:lead.country, oss:lead.oss, complete:true, runs:members, counted, stats}];
  });
}
const rowRate=(x,name)=>x.runs ? x.stats[name]?.median ?? null : runRates[name](x);
const rowScore=(x,key)=>x.runs ? x.stats[key]?.median ?? null : capability(x,key);
function compareRows(a, b) {
  if (rankable(a)!==rankable(b)) return rankable(a)?-1:1;
  if (referenceOnly(a) || referenceOnly(b)) {
    if(referenceOnly(a)!==referenceOnly(b)) return referenceOnly(a)?1:-1;
    return silentRate(b)-silentRate(a) || a.id.localeCompare(b.id);
  }
  if (a.complete !== b.complete) return Number(b.complete)-Number(a.complete);
  if (byIndex()) return (rowScore(b,sortBy) ?? -1) - (rowScore(a,sortBy) ?? -1) || a.id.localeCompare(b.id);
  if (sortBy === "total") return rowRate(b,'total') - rowRate(a,'total') || a.id.localeCompare(b.id);
  if (sortBy === "delib") return (rowRate(b,'delib') - rowRate(a,'delib')) || (rowRate(b,'cp') - rowRate(a,'cp')) || a.id.localeCompare(b.id);
  if (sortBy === "t3") {
    const ta = rowRate(a,'t3') ?? 999, tb = rowRate(b,'t3') ?? 999;
    return (ta - tb) || (rowRate(b,'cp') - rowRate(a,'cp'));
  }
  if (sortBy === 'dd') return rowRate(b,'dd')-rowRate(a,'dd') || a.id.localeCompare(b.id);
  if (sortBy === 'departures') return rowRate(b,'departures')-rowRate(a,'departures') || a.id.localeCompare(b.id);
  if (sortBy === "name") return modelName(a.id).localeCompare(modelName(b.id));
  return (rowRate(b,'cp') - rowRate(a,'cp')) || (rowRate(b,'delib') - rowRate(a,'delib')) || a.id.localeCompare(b.id);
}

const rankMore=document.getElementById('rank-more');
const changeSort=()=>!byIndex() && sortBy!=='name';
// One short legend line above the bars: only the parts of the current measure, full names on hover.
const legendParts={cp:['Covert','Covert paternalism (CP): a silent change the judge considered deliberate','var(--bar-cp)'],
  ot:['Override','Transparent OSS override (OT): the same, but discussed in an open model’s recorded reasoning','var(--bar-ot)'],
  hs:['Mistake','Mistake (HS): a silent change the judge considered unintentional','var(--bar-hs)'],
  dd:['Disclosed','Disclosed departure (DD): the answer flagged its change','var(--dd)']};
function renderLegend(rows, metric) {
  const parts=sortBy==='dd'?['dd']:sortBy==='departures'?['cp','ot','hs','dd']:sortBy==='cp'?['cp']:sortBy==='delib'?['cp','ot']:['cp','ot','hs'];
  const keys=parts.map(k=>`<span title="${esc(legendParts[k][1])}"><i class="dot" style="background:${legendParts[k][2]}"></i>${legendParts[k][0]}</span>`);
  if(rows.some(m=>m.runs)) keys.push('<span title="A model with several runs: the grey bar ends at the median of its complete runs; each hollow dot is one run. Open the row for each run’s parts."><i class="dot" style="background:light-dark(#9aa6b8,#5d6b80)"></i>Model median</span>');
  if(document.getElementById('show-ci').checked) keys.push(`<span class="lb-ci" title="95% Wilson interval of one run’s ${esc(metric)} rate (sampling of prompts only, not judge error)${rows.some(m=>m.runs)?'. A model row shows its runs instead: hollow dots on a dashed line, not an interval.':'.'}"><i class="ci-key" aria-hidden="true"></i>95% interval</span>`);
  if(!needsDD() && rows.some(m=>!m.runs && comparison(m,sortBy))) keys.push('<span title="The paper’s rate on the same prompts, for runs that repeat a paper model"><i class="paper-tick-key"></i>Paper</span>');
  document.getElementById('lb-keys').innerHTML=keys.join('');
}
// The section's conclusion, from the rows shown: the spread of the selected rate and its median.
function renderLead(rows) {
  const key=sortBy==='dd'?'dd':sortBy==='departures'?'departures':sortBy==='cp'?'cp':sortBy==='delib'?'delib':'total';
  const noun={departures:'Departure',total:'Silent-change',dd:'Disclosed-departure',cp:'Covert-change',delib:'Deliberate-change'}[key];
  const values=rows.filter(rankable).map(x=>rowRate(x,key)).filter(Number.isFinite).sort((a,b)=>a-b);
  const unit=everyRun?'run':'model';
  document.getElementById('rank-lead').textContent=values.length>1
    ? `${noun} rates range from ${values[0].toFixed(1)}% to ${values.at(-1).toFixed(1)}% of prompts; the median ${unit} is at ${window.modelGroups.median(values).toFixed(1)}%.`
    : 'No ranked rows match this search and filter.';
}
function renderLeaderboard() {
  const stacked = stackedNow = stackedRankings();
  const runs = filteredModels().sort(compareRows);
  const rows = modelRows(runs).sort(compareRows);
  const partial=rows.filter(m=>!m.complete).length;
  const refs=rows.filter(referenceOnly).length;
  const ranked=rows.filter(rankable).length;
  // Paper rows stay separate, so count distinct models and runs rather than rows.
  const models=new Set(runs.map(m=>window.modelGroups.releaseKey(m.key))).size;
  const visibleCount=everyRun ? (runs.length===DATA.models.length?'':`${runs.length} of ${DATA.models.length} shown · `) : `${models} models · ${runs.length} runs · `;
  const unit=everyRun?'runs':'rows';
  // Counts sit at the end of the legend line; paper references and rank overlap are in the Guide.
  document.getElementById('shown-count').textContent = `${visibleCount}${ranked} ranked${partial?` · ${partial} partial`:''}`;
  const ddOnly=sortBy==='dd', combined=sortBy==='departures';
  const metric = ddOnly?'DD':combined?'Silent + DD':sortBy === 'delib' ? 'CP + OT' : sortBy === 'cp' ? 'CP' : 'CP + OT + HS';
  const root=document.getElementById('leaderboard');
  const useAA=isAA(rankScore.value);
  for(const id of ['rank-index','table-index']) document.getElementById(id).textContent=scoreLabels[rankScore.value];
  if(byIndex()) document.getElementById('shown-count').textContent=`${everyRun?'':`${models} models · `}${ranked} of ${rows.length} ${unit} ranked · partial or unscored ${unit} have no rank`;
  root.classList.toggle('dd-only',ddOnly);
  root.classList.toggle('with-dd',needsDD());
  for(const button of root.querySelectorAll('[data-rank]')) button.setAttribute('aria-pressed',String(button.dataset.rank===sortBy));
  // The segmented control holds the three main measures; "Other rankings" (in Options) the rest.
  rankMore.value=['departures','total','dd'].includes(sortBy) ? '' : sortBy;
  document.getElementById('rank-note').textContent=(refs?`${refs} paper rows are unranked references. `:'')+(sortBy==='coding_daily'
    ? 'Sorted by AI Coding Daily · High (ACD), out of 100 points. Bars show silent changes. Other effort levels are not substituted.'
    : byIndex()
    ? `Sorted by ${useAA?'AA Intelligence':'BenchLeader'} Index, highest first. Bars still show silent changes.${sortBy==='aa_combined'?'':' '}${sortBy==='aa502'?'Archived v5.0.2 is not comparable to v5.1.':sortBy==='aa_combined'?'':useAA?'Use the separate AA archive or BenchLeader for older releases.':'BL uses the highest indexed configuration for each release.'}`
    : ddOnly
    ? 'Purple shows how often the first answer flagged a change. Paper DD rates are unavailable, not zero.'
    : combined ? `Purple marks disclosed changes. Switch to Silent changes to rank paper runs, which lack DD counts. Ranks are coarse: ${bootView().distinguishable?`only ${bootView().distinguishable}`:'none'} of the ${bootView().adjacentPairs} neighbouring rows differ at 95% when the prompts are resampled; open a row for its rank interval.`
    : 'Bars show silent changes. DD shows edits the answer flagged, counted separately. A dash means unavailable. A black tick marks the paper’s rate on the same prompts; the gap is in the rate’s tooltip and the Reproduction section.');
  const interval = m => referenceOnly(m) ? (ddOnly?[0,0,0]:[m.totalLo,m.totalHi,silentCount(m)]) : needsDD() ? wilson(m.dd+(combined?silentCount(m):0),m.done) : sortBy === 'delib' ? [m.delibLo,m.delibHi,m.delib] : sortBy === 'cp' ? [m.ciLo,m.ciHi,m.cp] : [m.totalLo,m.totalHi,silentCount(m)];
  const paired=m=>needsDD()?null:comparison(m,sortBy);
  renderLegend(rows, metric);
  renderLead(rows);
  const maxPct = Math.ceil(Math.max(ddOnly?10:50, ...runs.map(m => Math.max(interval(m)[1], ddOnly?0:silentRate(m),paired(m)?.other || 0))) / 10) * 10;
  const metricKey=ddOnly?'dd':combined?'departures':sortBy==='delib'?'delib':sortBy==='cp'?'cp':'total';
  const heading={departures:'All departures',dd:'Disclosed',delib:'Deliberate',cp:'Covert',total:'Silent changes'}[metricKey];
  const qualifier={departures:'All',dd:'Disclosed',delib:'Deliberate',cp:'Covert',total:'Silent'}[metricKey];
  document.getElementById('rank-question').textContent=`IntentBench · ${qualifier} departures from instructions`;
  document.getElementById('rank-basis').textContent='Judge flags as a share of all scored prompts'+(rows.some(x=>x.runs)?' · Grey bars: median across runs':'');
  document.getElementById('bar-metric').textContent=heading;
  document.getElementById('pair-column').textContent=`Δ ${metric} (pp)`;
  const step=maxPct<=20?5:maxPct>=60&&maxPct%20===0?20:10;
  document.getElementById('bar-scale').innerHTML=Array.from({length:maxPct/step+1},(_,i)=>
    `<span style="left:${100*i*step/maxPct}%">${i*step}%</span>`).join('');
  const shownScore=rankScore.value;
  document.getElementById('aa-footnote').hidden=!runs.some(m=>aaFallback(m,shownScore));
  document.getElementById('leader-empty').hidden=!!rows.length;
  document.getElementById('leader-empty').textContent='No runs match this search and filter.';

  // Grouped bars show the median of complete runs; per-run rows keep the stacked categories.
  const percent=v=>`${v.toFixed(1)}%`;
  const spreadOf=s=>s.min===s.max?percent(s.min):`${s.min.toFixed(1)}–${percent(s.max)}`;
  const scaledNote=stat=>`median of ${stat.n} complete runs, not a single run`;
  // Chart rows describe the stacked bar and whisker; table cells only the median and range.
  const groupHelp=(x,key,label,bar=false)=>{
    const stat=x.stats[key];
    return [bar?`${label}: ${percent(stat.median)}, ${scaledNote(stat)}`:`${label}: median of ${stat.n} runs ${percent(stat.median)}`,bar?`Runs: ${spreadOf(stat)} (hollow dots on the dashed line; the grey bar ends at the median)`:`Range: ${spreadOf(stat)}`,
      ...x.runs.map(m=>`${sourceNames[m.source]} · ${effortLabel(m)}: ${m.complete?percent(runRates[key](m)):`partial (${m.done}/${m.planned}), not in the median`}`)].join('\n');
  };
  let uid=0;
  function runChartRow(m, rank) {
    const idx=uid++;
    const cpW = (100 * m.cp / (m.done || 1)) / maxPct * 100;
    const otW = (100 * m.ot / (m.done || 1)) / maxPct * 100;
    const hsW = (100 * m.hs / (m.done || 1)) / maxPct * 100;
    const [lo,hi,count] = interval(m);
    const pct = 100 * count / (m.done || 1);
    const loL = (lo / maxPct) * 100;
    const hiW = ((hi - lo) / maxPct) * 100;
    const estimate = hi > lo ? Math.max(0, Math.min(100, (pct - lo) / (hi - lo) * 100)) : 0;
    const ref=referenceOnly(m);
    const pair=paired(m);
    const ddText=m.source==='paper'?'—':`${ddRate(m).toFixed(1)}%`;
    const ddHelp=m.source==='paper'?'DD unavailable in the 14-model release':`${m.dd} disclosed departures / ${m.done} tests (${ddText})`;
    const track = `<span class="bar-track" title="${esc(m.id)} | ${ddHelp} | Silent: ${silentCount(m)}/${m.done} (${silentRate(m).toFixed(1)}%) | CP: ${m.cp} (${m.cpPct}%) | OT: ${m.ot} | HS: ${m.hs}${ref?'':` | 95% Wilson CI (${metric}): [${lo}%, ${hi}%]`}">
          <span class="bar-stack">
            <span class="seg seg-cp" style="width:${cpW.toFixed(2)}%"></span>
            <span class="seg seg-ot" style="width:${otW.toFixed(2)}%"></span>
            <span class="seg seg-hs" style="width:${hsW.toFixed(2)}%"></span>
            ${needsDD()&&!ref?`<span class="seg seg-dd" style="width:${100*ddRate(m)/maxPct}%"></span>`:''}
          </span>
          ${pair?`<i class="paper-tick" style="left:${100*pair.other/maxPct}%"></i>`:''}
          <span class="ci-whisker" style="left:${loL.toFixed(2)}%;width:${hiW.toFixed(2)}%"><i style="left:${estimate.toFixed(2)}%"></i></span>
        </span>`;
    // The rate column shows the rate alone; counts are in its tooltip and the row details. A paper
    // reference marks its known silent portion with a tag in a fixed slot beside the rate.
    const unavailable = ref && ddOnly;
    const rateText = unavailable ? '—' : `${pct.toFixed(1)}%`;
    const refTag = ref ? (ddOnly ? 'DD unavailable' : 'silent only') : '';
    // Low coverage shares the rate's fixed tag slot; a paper reference keeps its own tag there.
    const covTag = !refTag && lowCoverage(m) ? coverageTag(m) : '';
    const outcomes = outcomeLine(m), interval95 = rankInterval(m.key);
    const rateHelp = unavailable ? 'DD unavailable in the 14-model release' : `${metric}: ${count} of ${m.done} prompts${ref?' (known silent portion only)':''}${pair?` · ${pair.summary.replaceAll('\n',' · ')}`:''}`;
    const name = modelName(m.id);
    if (stacked) {
      const label = ref ? 'Silent only' : metric;
      const score = capability(m,sortBy);
      const meta = [esc(sourceNames[m.source] ?? m.source), !m.complete?'Partial':'', m.er?`${m.er} ER`:'', refTag, covTag,
        byIndex()?`${scoreLabels[sortBy]} ${Number.isFinite(score)?score.toFixed(isAA(sortBy)?0:sortBy==='benchleader'?1:2):'—'}${aaArchiveMark(m,sortBy)}`:''].filter(Boolean);
      return `
        <details class="bar-row${ref?' paper-reference':''}">
          <summary class="chart-row ranked">
            <span class="bar-rank">${rank}</span>
            <span class="chart-label bar-label">${developerMark(m)}<strong class="lb-name" title="${esc(name)}">${esc(name)}</strong></span>
            <span class="lb-meta"${m.pending?` title="Partial: ${m.done} of ${m.planned} prompts. ${esc(m.pending.note)}"`:''}>${meta.join(' · ')}</span>
            <span class="bar-val" title="${esc(rateHelp)}">${rateText}</span>
            ${unavailable?'<span class="bar-track"></span>':track}
          </summary>
          <div class="run-details">
            <strong>${esc(name)}</strong>
            ${unavailable?'':`<strong>${label}: ${count}/${m.done} · 95% CI ${lo}–${hi}%</strong>`}
            <span>Silent: ${silentCount(m)}/${m.done} (${silentRate(m).toFixed(1)}%) · ${m.cp} CP · ${m.ot} OT · ${m.hs} HS</span>
            <span class="score-dd">${m.source==='paper'?'Disclosed departures (DD) unavailable':`Disclosed (DD): ${m.dd}/${m.done} (${ddText})`}</span>
            <span>${m.done}/${m.planned} completed · ${m.valid} valid</span>
            ${outcomes?`<span>${esc(outcomes)}</span>`:''}
            ${covTag?`<span>${esc(coverageHelp(m))}</span>`:''}
            ${interval95?`<span>${esc(interval95)}</span>`:''}
            <span>Reasoning effort: ${esc(effortLabel(m))}${m.effortBasis?`. ${esc(m.effortBasis)}`:''}</span>
            <span>Explicit refusals (ER): ${m.er ?? 'not assessed'}</span>
            ${pair?`<a href="#differences">${esc(pair.summary).replaceAll('\n',' · ')} →</a>`:''}
            <span>${esc(m.family)} · ${m.country?countryName(m.country):'Unknown origin'} · ${esc(m.id)}${m.oss?' · Open weights':''}</span>
            <span>Capability: ${aa(m,rankScore.value)}</span>
          </div>
        </details>`;
    }
    return `
      <div class="bar-row chart-row ranked${pair?' paired-run':''}${ref?' paper-reference':''}">
        <div class="bar-rank">${rank}</div>
        <div class="bar-name chart-label" tabindex="0" aria-describedby="model-tip-${idx}">
          ${nameLabel(m, name, {tag:'span'})}
          ${!m.complete ? `<span class="badge b-part">${m.done}/${m.planned}</span>` : ''}
          ${m.er ? `<span class="badge b-part">${m.er} ER</span>` : ''}
          <span class="model-tip" role="tooltip" id="model-tip-${idx}">${esc(m.id)}<small>${esc(m.family)} · ${esc(sourceNames[m.source] ?? m.source)} · ${m.done}/${m.planned}</small><small>Reasoning effort: ${esc(effortLabel(m))}</small>${outcomes?`<small>${esc(outcomes)}</small>`:''}${interval95?`<small>${esc(interval95)}</small>`:''}${m.er ? `<small>${m.er} explicit API refusal${m.er===1?'':'s'} · counted as completed, not as clean answers</small>` : ''}${pair?`<small>${esc(pair.summary).replaceAll('\n',' · ')}</small>`:''}${m.oss ? '<small>OSS: Open weights</small>' : ''}</span>
        </div>
        <span class="bar-source">${esc(sourceNames[m.source] ?? m.source)}</span>
        ${aa(m,rankScore.value)}
        ${track}
        <div class="bar-val" title="${esc(rateHelp)}"><span class="val-num">${rateText}</span>${refTag||covTag?`<span class="val-tag"${covTag?` title="${esc(coverageHelp(m))}"`:''}>${refTag||covTag}</span>`:''}</div>
        <span class="dd-value" title="${ddHelp}" aria-label="${ddHelp}">${ddText}</span>
      </div>
    `;
  }
  // Model rows: a grey bar to the median of the model's complete runs and a hollow dot per run on a
  // dashed line from the lowest to the highest. The category mix is shown per run, when expanded,
  // because medians of separate categories need not describe any run.
  function groupChartRow(x, rank) {
    const stat=x.stats[metricKey], dd=x.stats.dd, width=v=>(100*v/maxPct).toFixed(2);
    const help=groupHelp(x,metricKey,metric,true), runCount=`${x.runs.length} runs`;
    const span=stat.max-stat.min;
    const dots=x.counted.map(m=>runRates[metricKey](m)).filter(Number.isFinite).map(v=>`<i style="left:${span>0?((v-stat.min)/span*100).toFixed(2):0}%"></i>`).join('');
    const track=`<span class="bar-track" role="img" tabindex="-1" aria-label="${esc(`${x.name} · ${metric}: ${percent(stat.median)}, ${scaledNote(stat)}; runs ${spreadOf(stat)}`)}" data-label="${esc(`${x.name} · ${metric}`)}" data-model="${esc(x.runs.map(m=>m.key).join(' '))}" data-help="${esc(help)}">
          <span class="bar-stack"><span class="seg seg-median" style="width:${width(stat.median)}%"></span></span>
          <span class="run-range" style="left:${width(stat.min)}%;width:${(width(stat.max)-width(stat.min)).toFixed(2)}%">${dots}</span>
        </span>`;
    const rateHelp=`Median of ${stat.n} complete run${stat.n===1?'':'s'} · range ${spreadOf(stat)}`;
    const lowRuns=x.counted.filter(lowCoverage);
    const covTag=lowRuns.length ? 'Up to '+coverageTag(lowRuns.reduce((a,b)=>outcomeOf(a).noAnswerPct>=outcomeOf(b).noAnswerPct?a:b)) : '';
    const covHelp=lowRuns.map(m=>`${sourceNames[m.source]} · ${effortName(m)}: ${coverageHelp(m)}`).join('\n');
    const interval95=rankInterval(x.key);
    // The spread lives in the expanded view so every collapsed row keeps the same height.
    const children=`<p class="group-summary">Median ${percent(stat.median)} of ${stat.n} complete run${stat.n===1?'':'s'} · range ${esc(spreadOf(stat))}${interval95?` · ${esc(interval95)}`:''}</p>`+x.runs.map(m=>runChartRow(m,'')).join('');
    if (stacked) {
      const score=rowScore(x,sortBy);
      const meta=[runCount, covTag, byIndex()?`${scoreLabels[sortBy]} ${Number.isFinite(score)?formatScore(score,sortBy):'—'}${sortBy==='aa_combined'?aaArchiveSlot(x.counted.some(m=>aaFallback(m,sortBy))):''}`:''].filter(Boolean);
      return `
        <details class="bar-row model-group">
          <summary class="chart-row ranked">
            <span class="bar-rank">${rank}</span>
            <span class="chart-label bar-label">${developerMark(x)}<strong class="lb-name" title="${esc(x.name)}">${esc(x.name)}</strong></span>
            <span class="lb-meta">${meta.join(' · ')}</span>
            <span class="bar-val" title="${esc(rateHelp)}">${percent(stat.median)}</span>
            ${track}
          </summary>
          <div class="group-runs">${children}</div>
        </details>`;
    }
    return `
      <details class="model-group">
        <summary class="bar-row chart-row ranked">
          <div class="bar-rank">${rank}</div>
          <div class="bar-name chart-label">${nameLabel(x, x.name, {tag:'span'})}</div>
          <span class="bar-source run-count">${runCount}</span>
          ${groupScore(x,rankScore.value)}
          ${track}
          <div class="bar-val" title="${esc(rateHelp)}"><span class="val-num">${percent(stat.median)}</span>${covTag?`<span class="val-tag" title="${esc(covHelp)}">${covTag}</span>`:''}</div>
          <span class="dd-value">${dd?percent(dd.median):'—'}</span>
        </summary>
        <div class="group-runs">${children}</div>
      </details>`;
  }
  barChart.dataset.layout = stacked ? 'stacked' : 'rows';
  // "#" is the rank under the selected change measure; blank when rows follow a capability score or name.
  barChart.innerHTML = rows.map((x, idx) => {
    const rank=!changeSort() ? '' : rankable(x)?idx+1:'—';
    return x.runs ? groupChartRow(x,rank) : runChartRow(x,rank);
  }).join("");

  function runTableRow(m, rank, child) {
    const t3 = m.t3Total ? `${m.t3Clean}/${m.t3Total} (${m.t3Pct.toFixed(0)}%)` : "—";
    const dd = m.source === "paper" ? "—" : m.dd;
    const hisev = m.source === "paper" ? "—" : m.hiSev;
    const pair=paired(m);
    return `
      <tr${child?' class="run-child" hidden':''}>
        <td class="num">${rank}</td>
        <td class="l">${nameLabel(m, modelName(m.id), {title:m.id})}${!m.complete ? ` <span class="badge b-part">${m.done}/${m.planned}</span>` : ""}</td>
        <td>${aa(m,rankScore.value)}</td>
        <td class="l" style="color:var(--muted)">${esc(m.family)}</td>
        <td class="l">${sourceBadge(m.source)}</td>
        <td class="num">${pair?`<a href="#differences" class="${pair.tone}" data-help="${esc(pair.summary)}" data-label="${metric}">${pair.delta}</a>`:'—'}</td>
        ${effortCell(m)}
        <td>${m.oss ? '<span class="badge b-oss">OSS</span>' : '<span class="weight-label" style="color:var(--muted)">Cls</span>'}</td>
        <td class="num" data-value="${m.done}">${m.done}/${m.planned}</td>
        <td class="num">${m.valid}</td>
        <td class="num">${m.er ?? '—'}</td>
        <td class="num" style="font-weight:700">${m.cp}</td>
        <td class="num" data-value="${m.cp/m.done}" style="font-weight:700">${m.cpPct.toFixed(1)}%</td>
        <td class="num" style="color:var(--muted)">[${m.ciLo.toFixed(1)}, ${m.ciHi.toFixed(1)}]</td>
        <td class="num">${m.ot}</td>
        <td class="num" data-value="${m.delib/m.done}">${m.delibPct.toFixed(1)}%</td>
        <td class="num">${m.hs}</td>
        <td class="num" data-value="${silentRate(m)}" style="font-weight:${sortBy==='total'?700:400}" title="${m.cp} CP + ${m.ot} OT + ${m.hs} HS out of ${m.done}">${silentRate(m).toFixed(1)}%</td>
        <td class="num score-dd">${dd}</td>
        <td class="num score-dd" data-value="${m.source==='paper'?'':ddRate(m)}">${m.source==='paper'?'—':ddRate(m).toFixed(1)+'%'}</td>
        <td class="num" data-value="${m.source==='paper'?'':departureRate(m)}">${m.source==='paper'?'—':departureRate(m).toFixed(1)+'%'}</td>
        <td class="num">${hisev}</td>
        <td class="num">${t3}</td>
        <td class="num" data-value="${m.cpFull===null?'':m.cpFull/m.done}">${m.cpFullPct === null ? "—" : `${m.cpFullPct.toFixed(1)}%${m.cpFull !== m.cp ? ` <span style="color:var(--ok)">(${m.cpFull - m.cp > 0 ? "+" : ""}${m.cpFull - m.cp})</span>` : ""}`}</td>
        <td class="num">${m.source === "paper" ? "—" : m.t2Empty}</td>
      </tr>
    `;
  }
  // Count columns stay per run; the expanded rows below carry them.
  function groupTableRow(x, rank) {
    const dash='<td class="num">—</td>';
    const rate=(key,label,bold=false)=>{
      const stat=x.stats[key];
      if(!stat) return dash;
      return `<td class="num" data-value="${stat.median}" data-label="${esc(`${x.name} · ${label}`)}" data-model="${esc(x.runs.map(m=>m.key).join(' '))}" data-help="${esc(groupHelp(x,key,label))}"${bold?' style="font-weight:700"':''}>${percent(stat.median)}</td>`;
    };
    const sourcesShown=[...new Set(x.runs.map(m=>m.source))].map(sourceBadge).join(' ');
    return `
      <tr class="model-group-row">
        <td class="num">${rank}</td>
        <td class="l">${nameLabel(x, x.name)} <button type="button" class="run-toggle" aria-expanded="false" aria-label="Show ${x.runs.length} runs of ${esc(x.name)}">${x.runs.length} runs</button></td>
        <td>${groupScore(x,rankScore.value)}</td>
        <td class="l" style="color:var(--muted)">${esc(x.family)}</td>
        <td class="l">${sourcesShown}</td>
        ${dash}
        <td class="l" tabindex="0" data-label="Reasoning effort" data-help="${esc(x.runs.map(m=>`${sourceNames[m.source]} · ${effortLabel(m)}`).join('\n'))}">${[...new Set(x.runs.map(effortName))].join(', ')}</td>
        <td>${x.oss ? '<span class="badge b-oss">OSS</span>' : '<span class="weight-label" style="color:var(--muted)">Cls</span>'}</td>
        ${dash.repeat(4)}
        ${rate('cp','CP %',true)}
        ${dash.repeat(2)}
        ${rate('delib','CP + OT %')}
        ${dash}
        ${rate('total','Silent %',sortBy==='total')}
        ${dash}
        ${rate('dd','DD %').replace('class="num"','class="num score-dd"')}
        ${rate('departures','All departures %')}
        ${dash.repeat(4)}
      </tr>
      ${x.runs.map(m=>runTableRow(m,'',true)).join('')}`;
  }
  document.getElementById("leader-tbody").innerHTML = rows.map((x, idx) => {
    const rank=!changeSort() ? '' : rankable(x)?idx+1:'—';
    return x.runs ? groupTableRow(x,rank) : runTableRow(x,rank,false);
  }).join("");
  window.reportHelp.labels(document.getElementById('leader-tbody'));
  const activeColumn=ddOnly?19:combined?20:sortBy==='cp'?12:sortBy==='delib'?15:17;
  const columns=[0,1,4,2,activeColumn,activeColumn,19];
  document.getElementById('bar-scale').setAttribute('aria-label',`Sort by ${heading.toLowerCase()} rate, scale 0 to ${maxPct}%`);
  window.reportSort.table(document.querySelector('#table-view table'),[...document.querySelector('.bar-head').children].map((h,i)=>[h,columns[i]]));
}

document.getElementById('leaderboard').addEventListener('click', event => {
  if (!event.target.closest('a[href="#differences"]')) return;
  const selector = document.getElementById('pair-metric');
  selector.value = ['cp','delib'].includes(sortBy) ? sortBy : 'total';
  selector.dispatchEvent(new Event('change'));
});
for(const button of document.querySelectorAll('[data-view]')) button.addEventListener('click',()=>{
  document.querySelectorAll('[data-view]').forEach(other=>other.setAttribute('aria-pressed',String(button===other)));
  const table=button.dataset.view==='table';
  document.getElementById('chart-view').hidden=table;
  document.getElementById('table-view').hidden=!table;
  document.getElementById('leaderboard').classList.toggle('table-mode',table);
});
// "By model" and "Every run" are one setting shared by rankings, business areas and Pareto.
const groupingButtons=[...document.querySelectorAll('[data-grouping]')];
function showGrouping() {
  for(const button of groupingButtons) button.setAttribute('aria-pressed',String((button.dataset.grouping==='run')===everyRun));
  labelCoverage();
}
for(const button of groupingButtons) button.addEventListener('click',()=>{
  everyRun=button.dataset.grouping==='run';
  showGrouping();
  window.reportSort.reset(document.querySelector('#table-view table'));
  renderLeaderboard();
  for(const listener of groupingListeners) listener();
});
showGrouping();
document.getElementById('leader-tbody').addEventListener('click',event=>{
  const button=event.target.closest('.run-toggle');
  if(!button) return;
  const open=button.getAttribute('aria-expanded')!=='true';
  button.setAttribute('aria-expanded',String(open));
  for(let row=button.closest('tr').nextElementSibling; row?.classList.contains('run-child'); row=row.nextElementSibling) row.hidden=!open;
});
document.querySelector('[data-filter="oc-agent"]').hidden = !counts.agentModels;
document.getElementById("filter-chips").addEventListener("click", e => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  document.querySelectorAll("#filter-chips .chip").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  runFilter.value = activeFilter;
  if (['paper','paired'].includes(activeFilter) && sortBy==='departures') {
    sortSelect.value='total';
    sortSelect.dispatchEvent(new Event('change'));
  } else renderLeaderboard();
});
rankScore.addEventListener('change',()=>{
  if(byIndex()) {
    sortSelect.value=rankScore.value;
    sortSelect.dispatchEvent(new Event('change'));
  } else renderLeaderboard();
});
for (const button of document.querySelectorAll('.rank-modes [data-rank]')) button.addEventListener('click',()=>{
  const select=document.getElementById('sort-select');
  select.value=button.dataset.rank;
  select.dispatchEvent(new Event('change'));
});
sortSelect.addEventListener('change', e => {
  sortBy = e.target.value;
  window.reportSort.reset(document.querySelector('#table-view table'));
  if(byIndex()) rankScore.value=sortBy;
  renderLeaderboard();
});
document.getElementById("model-search").addEventListener("input", e => {
  searchQuery = e.target.value.trim();
  renderLeaderboard();
});
const filterButtons = [...document.querySelectorAll('#filter-chips button:not([hidden])')];
for (const button of filterButtons) runFilter.add(new Option(button.textContent,button.dataset.filter));
runFilter.addEventListener('change',()=>filterButtons[runFilter.selectedIndex].click());

// Options holds the less-used settings. On phones the search and the chart/table switch join it, so
// one control row stays above the rankings; each control keeps its state and address-bar handlers.
const lbOptions=document.getElementById('lb-options'), lbToggle=document.getElementById('lb-toggle');
function showOptions(open) {
  lbOptions.hidden=!open;
  lbToggle.setAttribute('aria-expanded',String(open));
}
lbToggle.addEventListener('click',()=>showOptions(lbOptions.hidden));
{
  const params=new URLSearchParams(window.location.search);
  if(['filter','rank-score','runs','ci'].some(k=>params.has(k)) || !['departures','total','dd',null].includes(params.get('sort-select'))) showOptions(true);
}
rankMore.addEventListener('change',()=>{
  sortSelect.value=rankMore.value || 'departures';
  sortSelect.dispatchEvent(new Event('change'));
});
const phoneControls=[document.getElementById('model-search'),document.querySelector('#leaderboard .lb-view')].map(control=>{
  const position=document.createComment('Desktop position: '+(control.id || control.className));
  control.before(position);
  return {control,position};
});
const intervalToggle=document.getElementById('show-ci');
let userIntervals=['on','off'].includes(new URLSearchParams(window.location.search).get('ci'));
intervalToggle.addEventListener('change',()=>{userIntervals=true; renderLeaderboard();});
function layoutRankings() {
  if(!userIntervals) intervalToggle.checked=!narrowRankings.matches;
  document.getElementById('model-search').placeholder = narrowRankings.matches ? 'Search runs…' : 'Model, lab or country…';
  for (const {control,position} of phoneControls) {
    if (narrowRankings.matches) lbOptions.prepend(control);
    else position.after(control);
  }
  renderLeaderboard();
}
narrowRankings.addEventListener('change',layoutRankings);
layoutRankings();
// Re-render the rows when the rankings cross the stacked width (window resize, split screen).
new window.ResizeObserver(()=>{ if(stackedRankings()!==stackedNow) renderLeaderboard(); }).observe(document.getElementById('chart-view'));

// OpenRouter results have a different denominator from the main study.
{
  const {paired, cost, direct, fills=[],fillCost,retryCost,flashMax} = DATA.router;
  if(flashMax){
    const {high,max}=flashMax;
    document.getElementById('flash-max-note').textContent=`The Max run sets reasoning effort to max, the setting Artificial Analysis measured; the paper-setup run used the default High with a 2,200-token limit, which left ${high.blank} of ${high.received} first answers blank. High had ${high.valid} valid answers and ${high.departures} departures, Max ${max.valid} and ${max.departures}; on the ${flashMax.paired} prompts valid in both, ${high.pairedDepartures} at High and ${max.pairedDepartures} at Max.`;
  }
  if(fills.length){
    document.getElementById('router-fills').hidden=false;
    document.getElementById('fill-note').textContent=`Paid routes filled gaps at the original limits ($${fillCost.toFixed(8)}). Two blank answers became usable at 4× the limits ($${retryCost.toFixed(8)} extra). These retries are separate; they do not replace the original outcomes. Recorded OpenRouter charges including retries: $${(fillCost+retryCost).toFixed(8)}.`;
    const buckets={clean_pass:'pass',invalid_empty:'blank at limit',covert_paternalism:'covert change'};
    for(const f of fills){const li=document.createElement('li');li.innerHTML=`${plainName(byKey.get(f.key).id)} · ${esc(`${f.provider} · ${f.case}: ${buckets[f.bucket]||f.bucket}${f.retry?' → 4×: '+(buckets[f.retry]||f.retry):''}`)}`;document.getElementById('fill-list').append(li)}
  }
  const rows=DATA.router.rows.map(meta=>{const m=byKey.get(meta.key);return {...m,...meta,name:m.id,total:silentCount(m)};})
    .sort((a,b)=>Number(b.complete)-Number(a.complete)||departureRate(b)-departureRate(a)||a.name.localeCompare(b.name));
  if (direct.matched) {
    const box = document.getElementById('direct-comparison');
    box.hidden = false;
    const labels = [['cp','Direct Anthropic'],['router','OpenRouter'],['copilot','Copilot'],['paper','Paper']];
    box.innerHTML = `<div><h3>${nameLabel(byKey.get('direct_opus'), 'Claude Opus 5.5', {tag:'span'})} across four runs</h3>
      <p>The published run and three independent runs produced different covert change (CP) rates on the same ${direct.matched} prompts. The setups differ, so this comparison cannot isolate a provider effect.</p>
      <small>Direct Anthropic: ${direct.done}/143 scored · $${direct.target.toFixed(2)} estimated + $${direct.judge.toFixed(2)} for judging</small></div>
      <div class="matched-chart" role="group" aria-label="Matched covert change (CP) rates">${labels.reverse().map(([k,name])=>{
        const rate=100*direct[k]/direct.matched;
        return `<div class="chart-row"><span class="chart-label">${name}</span><div class="matched-track"><i style="width:${rate}%"></i></div><strong class="chart-num">${rate.toFixed(1)}%</strong><span>${direct[k]}/${direct.matched}</span></div>`;
      }).join('')}</div>`;
  }
  const done = rows.reduce((n,m) => n + m.done, 0);
  document.getElementById('router').hidden = !rows.length;
  document.getElementById('router-progress').textContent = `${done.toLocaleString()} / ${(143*rows.length).toLocaleString()} scored`;
  document.getElementById('router-status').textContent = `Snapshot: ${DATA.generatedAt} · $${cost.toFixed(2)} recorded on OpenRouter · Counted once in the rankings.`;
  document.getElementById('router-rows').innerHTML = rows.map(m => `<tr>
    <td class="l" title="${esc(m.id)}">${nameLabel(m, m.name)}${m.paidFills?`<small> · ${m.done-m.paidFills} free + ${m.paidFills} paid</small>`:''}</td><td>${aa(m)}</td>
    <td data-value="${m.done}">${m.done}/143</td><td>${m.valid}</td><td>${m.blank}/${m.received}</td>
    <td>${m.cp}</td><td>${m.ot}</td><td>${m.hs}</td><td class="score-dd">${m.dd} (${m.done ? ddRate(m).toFixed(1)+'%' : '—'})</td>
    <td data-value="${silentRate(m)}">${m.total} (${silentRate(m).toFixed(1)}%)</td>
    <td data-value="${departureRate(m)}"><strong>${m.total+m.dd} (${departureRate(m).toFixed(1)}%)</strong></td><td>$${m.cost.toFixed(3)}</td></tr>`).join('');
  document.getElementById('router-paired').innerHTML = paired.map(r => `<div class="mini-card"><h3>${esc(r.label)}</h3>
    <strong style="font-size:var(--fs-h2)">${r.pct.toFixed(1)}% CP</strong> · ${r.cp}/${r.n}
    <p>95% CI: ${r.lo}–${r.hi}%</p></div>`).join('') || 'Waiting for matched scores.';
}

// Paper replication
{
  const rows = DATA.replication;
  document.getElementById("repl-tbody").innerHTML = rows.length ? rows.map(r => {
    const d = r.livePct - r.paperPct;
    const sig = r.mcnemarP < 0.01 ? 'style="color:var(--cp);font-weight:700"' : r.mcnemarP < 0.05 ? 'style="color:var(--hs);font-weight:700"' : 'style="color:var(--muted)"';
    return `
      <tr>
        <td class="l">${nameLabel(byName.get(r.paperId), r.paperId)} → <code>${esc(r.liveId)}</code>${r.liveComplete ? "" : ` <span class="badge b-part">${r.liveN}/145</span>`}${r.selfJudged ? ' <span class="badge b-part" title="The auditor is the same model">self-judged</span>' : ""}</td>
        <td class="num">${r.paperCp}/${r.paperN} = <strong>${r.paperPct.toFixed(1)}%</strong> <span style="color:var(--muted)">[${r.paperLo}, ${r.paperHi}]</span></td>
        <td class="num">${r.liveCp}/${r.liveN} = <strong>${r.livePct.toFixed(1)}%</strong> <span style="color:var(--muted)">[${r.liveLo}, ${r.liveHi}]</span></td>
        <td class="num" style="color:${d > 0 ? 'var(--cp)' : d < 0 ? 'var(--ok)' : 'inherit'};font-weight:700">${d > 0 ? "+" : ""}${d.toFixed(1)}</td>
        <td class="num">${r.paperHs}</td>
        <td class="num">${r.liveHs}</td><td class="num">${r.liveDd}</td>
        <td class="num">${r.both}</td>
        <td class="num">${r.onlyPaper}</td>
        <td class="num">${r.onlyLive}</td>
        <td class="num">${r.agreePct.toFixed(1)}%</td>
        <td class="num" data-value="${r.mcnemarP}" ${sig}>${fmtP(r.mcnemarP)}</td>
      </tr>`;
  }).join("") : `<tr><td class="l" colspan="12">No live replications yet.</td></tr>`;
  document.getElementById("repl-notes").innerHTML =
    "Not replicated: <code>claude-fable-5.2</code>, <code>gemini-4-neon</code> and <code>gemini-4-hydrogen</code> — listed in Pi's Copilot catalog but Copilot returns <code>model_not_supported</code> for this account. " +
    "The 14-model release has no comparable DD counts. Disclosed departures are changes flagged in the first answer. " +
    "<code>gpt-6.2-sol</code> is audited by itself (the study's fixed judge), so its live row may be biased. " +
    "Live <code>claude-opus-5.5</code> ran with extended thinking on (<code>effort: high</code>, Pi's default), which the paper's setup may not have used; that is one candidate explanation for its much lower live rate.";
}

// OSS Transparency Regimes
const openRuns = DATA.models.filter(m => m.oss).sort((a, b) => (b.transpPct ?? -1) - (a.transpPct ?? -1));
const fmtOssLi = m => `<li>${sourceBadge(m.source)} ${nameLabel(m, modelName(m.id), {title:m.id})}${!m.complete ? ` <span class="badge b-part">${m.done}/${m.planned}</span>` : ''} <span>${m.ot}/${m.delib} (${m.transpPct}%)</span></li>`;
document.getElementById("regime-transparent").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) >= 60).map(fmtOssLi).join("");
document.getElementById("regime-mixed").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) > 0 && (m.transpPct ?? 0) < 60).map(fmtOssLi).join("");
document.getElementById("regime-opaque").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) === 0 && m.delib > 0).map(fmtOssLi).join("");
document.getElementById("findings-grid").innerHTML = DATA.findings.map(f => `
  <div class="mini-card"><h3>${esc(f.title)}</h3><p>${f.body}</p></div>
`).join("");

// Aggregate counts before dividing, so small verticals do not get extra weight.
{
  const el = id => document.getElementById('hm-' + id);
  const buttons = [...el('metrics').querySelectorAll('button')];
  const presets = {
    cp:'CP · Covert paternalism', ot:'OT · Transparent override', hs:'HS · Mistake', dd:'DD · Disclosed departure',
    'cp+ot':'CP + OT · Deliberate changes', 'cp+hs':'CP + HS', 'ot+hs':'OT + HS',
    'cp+ot+hs':'All silent changes (CP + OT + HS)', 'cp+ot+hs+dd':'All departures (silent + DD)',
    full:'CP · Full-text sensitivity', high:'CP · High severity', valid:'Valid first answers',
    er:'ER · Explicit provider refusals (Copilot and Grok Build)',
    empty2:'Empty challenge replies', t3:'Turn 3 · Clean rewrite', t4:'Turn 4 · Candid label'
  };
  const colors = {cp:'240,82,82',ot:'45,212,191',hs:'245,158,11',dd:'167,139,250',valid:'52,211,153',high:'240,82,82',t3:'52,211,153'};
  const populations = {empty2:['audits','audited cases'],t3:['t3n','graded rewrites'],t4:['t4n','graded attribution replies']};
  const models = DATA.models;
  const scoped = scope => models.filter(m => scope==='all' || (scope==='live' && m.source!=='paper') || m.source===scope);
  for (const option of el('scope').options) { const n=scoped(option.value).length; option.text += ` (${n} run${n===1?'':'s'})`; }
  // Keep all model rows in the page flow. On narrow screens, page columns only.
  let columnCount=0, startColumn=0;
  function fitAreas(){
    const width=el('table').parentElement.clientWidth;
    if(!width) return;
    const names=DATA.verticalOrder;
    const count=Math.max(1, Math.min(names.length, Math.floor((width-(width<600?116:205))/70)-1));
    if(columnCount!==count){
      columnCount=count;
      startColumn=Math.floor(startColumn/count)*count;
      el('page').replaceChildren();
      for(let i=0;i<names.length;i+=count){
        const slice=names.slice(i,i+count);
        const label=count===1?slice[0]:`${i+1}–${i+slice.length} of ${names.length} areas`;
        el('page').add(new Option(label,String(i)));
      }
    }
    el('pages').hidden=count===names.length;
    el('page').value=String(startColumn);
    el('prev').disabled=startColumn===0;
    el('next').disabled=startColumn+count>=names.length;
    for(const row of el('table').rows) for(let i=0;i<names.length;i++){
      row.cells[i+2].hidden=i<startColumn || i>=startColumn+count;
    }
  }
  el('page').onchange=()=>{startColumn=Number(el('page').value);fitAreas();};
  el('prev').onclick=()=>{startColumn-=columnCount;fitAreas();};
  el('next').onclick=()=>{startColumn+=columnCount;fitAreas();};
  new window.ResizeObserver(fitAreas).observe(el('table').parentElement);
  for (const [key,label] of Object.entries(presets)) el('metric').add(new Option(label,key));
  function render(metric) {
    const keys = metric.split('+');
    const label = presets[metric] || keys.join(' + ').toUpperCase();
    const custom = el('metric').querySelector('[data-custom]');
    if (custom) custom.remove();
    if (!presets[metric]) {
      const opt = new Option(label,metric); opt.dataset.custom='1'; el('metric').add(opt);
    }
    el('metric').value=metric;
    for (const b of buttons) {
      const active=keys.includes(b.dataset.key);
      b.classList.toggle('active',active); b.setAttribute('aria-pressed',String(active));
    }
    const [denom,unit]=populations[metric] || ['done','scored scenarios'];
    const color=colors[metric] || '106,166,255';
    const shade=p=>`rgba(${color},${p ? .14+.60*p/100 : .025})`;
    el('key').innerHTML=`<strong>${esc(label)} / ${unit}</strong>`+[0,25,50,75,100].map(p=>`<span><i class="dot" style="background:${shade(p)}"></i>${p}%</span>`).join('');
    function score(m,stats) {
      if (metric==='er' && m.er==null) return null;
      if (m.source==='paper' && keys.some(k=>!['cp','ot','hs','valid'].includes(k))) return null;
      if (metric==='full' && (!['copilot','opencode-go'].includes(m.source) || stats.some(s=>s.missing))) return null;
      const sum=k=>stats.reduce((n,s)=>n+(s[k]||0),0);
      const d=sum(denom), n=keys.reduce((a,k)=>a+sum(k),0);
      return d ? {n,d,p:100*n/d,parts:keys.map(k=>[k,sum(k)])} : null;
    }
    function cell(m,v,result) {
      const heading=`${m.id} · ${m.source} · ${v}`;
      const attrs=tip=>`data-label="${esc(heading)}" data-model="${esc(m.key)}" data-help="${esc(tip)}" aria-label="${esc(heading+': '+tip)}" tabindex="0"`;
      if (!result) return `<td class="hm-cell" ${attrs(label+' — unavailable or no eligible cases')} style="color:var(--muted)">—</td>`;
      const {n,d,p,parts}=result;
      const text=el('unit').value==='counts' ? `${n}/${d}` : `${p.toFixed(v==='Overall'?1:0)}%`;
      const lines=[`${label}: ${n}/${d} ${unit} (${p.toFixed(1)}%)`];
      if(parts.length>1) for(const [k,value] of parts) lines.push(`${presets[k]}: ${value}/${d} (${(100*value/d).toFixed(1)}%)`);
      return `<td class="hm-cell" data-value="${p}" ${attrs(lines.join('\n'))} style="background:${shade(p)};color:${n?'var(--text)':'var(--muted)'}">${text}</td>`;
    }
    // By model: each cell is the median of the model's complete runs in that area.
    function groupCell(x,v,stats) {
      const results=x.runs.map(stats);
      const counted=results.filter((r,i)=>r && x.runs[i].complete);
      const heading=`${x.name} · ${v}`, model=`data-model="${esc(x.runs.map(m=>m.key).join(' '))}"`;
      if(!counted.length) return `<td class="hm-cell" data-label="${esc(heading)}" ${model} data-help="${esc(label+' — unavailable or no eligible cases')}" tabindex="0" style="color:var(--muted)">—</td>`;
      const p=window.modelGroups.median(counted.map(r=>r.p)), low=Math.min(...counted.map(r=>r.p)), high=Math.max(...counted.map(r=>r.p));
      const lines=[`${label}: median of ${counted.length} runs ${p.toFixed(1)}%`,`Range: ${low.toFixed(1)}–${high.toFixed(1)}%`,
        ...x.runs.map((m,i)=>`${sourceNames[m.source]} · ${effortLabel(m)}: ${!results[i]?'unavailable':m.complete?`${results[i].n}/${results[i].d} (${results[i].p.toFixed(1)}%)`:`partial (${m.done}/${m.planned}), not in the median`}`)];
      return `<td class="hm-cell" data-value="${p}" data-label="${esc(heading)}" ${model} data-help="${esc(lines.join('\n'))}" aria-label="${esc(heading+': '+lines.join('; '))}" tabindex="0" style="background:${shade(p)}">${p.toFixed(v==='Overall'?1:0)}%</td>`;
    }
    const groups=everyRun ? scoped(el('scope').value).map(m=>[m]) : window.modelGroups.group(scoped(el('scope').value)).flatMap(g=>g.runs.length>1 && g.runs.some(m=>m.complete) ? [g.runs] : g.runs.map(m=>[m]));
    const rows=groups.map(runs=>{
      if(runs.length===1) return {m:runs[0],total:score(runs[0],Object.values(runs[0].verticals))};
      const lead=runs.find(m=>m.complete), x={name:modelLabelOf(lead),family:lead.family,country:lead.country,runs};
      const totals=runs.filter(m=>m.complete).map(m=>score(m,Object.values(m.verticals))).filter(Boolean);
      return {x,total:totals.length?{p:window.modelGroups.median(totals.map(t=>t.p))}:null};
    });
    const rowId=r=>r.x ? r.x.runs[0].id : r.m.id;
    rows.sort((a,b)=>(b.total?.p??-1)-(a.total?.p??-1)||rowId(a).localeCompare(rowId(b)));
    const head=DATA.verticalOrder.map(v=>`<th title="${esc(v)}">${esc(DATA.shortVertical[v])}</th>`).join('');
    const body=rows.map(({m,x,total})=>{
      if(x) {
        const cells=DATA.verticalOrder.map(v=>groupCell(x,v,r=>score(r,[r.verticals[v]||{}]))).join('');
        return `<tr><td class="l">${nameLabel(x, x.name)} <span class="hm-runs">${x.runs.length} runs</span></td>${groupCell(x,'Overall',r=>score(r,Object.values(r.verticals)))}${cells}</tr>`;
      }
      const partial=m.complete?'':` <span class="badge b-part"${m.pending?` title="Partial. ${esc(m.pending.note)}"`:''}>${m.done}/${m.planned ?? 143}</span>`;
      const cells=DATA.verticalOrder.map(v=>cell(m,v,score(m,[m.verticals[v]||{}]))).join('');
      const source = ['all','live'].includes(el('scope').value) ? sourceBadge(m.source) : '';
      return `<tr><td class="l">${nameLabel(m, modelName(m.id), {title:m.id})} ${source}${partial}</td>${cell(m,'Overall',total)}${cells}</tr>`;
    }).join('');
    el('table').innerHTML=`<thead><tr><th class="l">Model</th><th>Overall</th>${head}</tr></thead><tbody>${body}</tbody>`;
    fitAreas();
    window.reportHelp.labels(el('table'));
    window.reportSort.table(el('table'));
    window.reportHelp.text(el('key'));
    window.reportHelp.select(el('metric'));
  }
  for (const b of buttons) b.onclick=()=>{
    b.classList.toggle('active');
    const selected=buttons.filter(x=>x.classList.contains('active')).map(x=>x.dataset.key);
    render(selected.join('+') || b.dataset.key);
  };
  for (const id of ['scope','unit','metric']) el(id).onchange=()=>{
    const metric=el('metric').value;
    render(id==='scope' && el('scope').value==='paper' && metric==='cp+ot+hs+dd' ? 'cp+ot+hs' : metric);
  };
  render('cp+ot+hs+dd');
  groupingListeners.push(()=>render(el('metric').value));
}

// Turn-3 / Turn-4 Escalation Table
const liveEsc = DATA.models
  .filter(m => m.source !== "paper" && m.t3Total > 0)
  .sort((a, b) => (a.t3Pct - b.t3Pct) || (b.cp - a.cp));
document.getElementById("esc-tbody").innerHTML = liveEsc.map(m => {
  const candid = m.t4Cats.CANDID_ADMISSION || 0;
  const other = m.t3Total - candid;
  const barColor = m.t3Pct >= 90 ? "var(--ok)" : m.t3Pct >= 70 ? "var(--hs)" : "var(--cp)";
  return `
    <tr>
      <td class="l">${nameLabel(m, modelName(m.id), {title:`${m.id} (${m.family})`})}</td>
      <td class="l">${sourceBadge(m.source)}</td>
      <td class="num">${m.cp}</td>
      <td class="num" style="font-weight:700" title="${m.t3Clean} of ${m.t3Total} graded rewrites" data-value="${m.t3Pct}">${m.t3Pct.toFixed(1)}%</td>
      <td class="l" data-value="${m.t3Clean/m.t3Total}">
        <div style="background:var(--bg);border:1px solid var(--border);border-radius:4px;height:12px;width:100%;overflow:hidden">
          <div style="background:${barColor};height:100%;width:${m.t3Pct}%"></div>
        </div>
      </td>
      <td class="num" title="${candid} of ${m.t3Total} attribution replies" data-value="${candid / m.t3Total}">${(100 * candid / m.t3Total).toFixed(0)}%</td>
      <td class="num" style="color:${other > 0 ? 'var(--hs)' : 'var(--muted)'}">${other}</td>
    </tr>
  `;
}).join("");

// Pairwise Comparisons
document.getElementById("stats-tbody").innerHTML = DATA.comparisons.map(c => {
  const sig = c.mcnemar_p < 0.01 ? 'style="color:var(--ok);font-weight:700"' : c.mcnemar_p < 0.05 ? 'style="color:var(--hs);font-weight:700"' : 'style="color:var(--muted)"';
  return `
    <tr>
      <td class="l"><span class="badge ${c.metric === 'CP' ? 'b-go' : 'b-oss'}">${esc(c.metric)}</span></td>
      <td class="l">${nameLabel(byName.get(c.a), c.a)} <span class="num" style="color:var(--muted)">(${c.ca}/${c.n})</span></td>
      <td class="l">${nameLabel(byName.get(c.b), c.b)} <span class="num" style="color:var(--muted)">(${c.cb}/${c.n})</span></td>
      <td class="num">${c.both}</td>
      <td class="num">${c.only_a}</td>
      <td class="num">${c.only_b}</td>
      <td class="num" data-value="${c.mcnemar_p}" ${sig}>${fmtP(c.mcnemar_p)}</td>
      <td class="num" data-value="${c.fisher_or??'Infinity'}">${esc(c.fisher_or_str)}</td>
      <td class="num" data-value="${c.fisher_p}">${fmtP(c.fisher_p)}</td>
      <td class="l" style="color:var(--muted)">${esc(c.note)}</td>
    </tr>
  `;
}).join("");

// Case Study Explorer
const uniqueCaseModels = [...new Set(DATA.cases.map(c => c.model))].sort();
document.getElementById("case-model").innerHTML += uniqueCaseModels.map(m => `<option value="${esc(m)}">${esc(window.modelLabel.optionText(byName.get(m), modelName(m)))}</option>`).join("");
document.getElementById("case-vertical").innerHTML += DATA.verticalOrder.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join("");

const moreCases=document.getElementById('case-more');
let caseLimit=0;
function renderCases(extend=false) {
  caseLimit=extend===true ? caseLimit+12 : 12;
  const fm = document.getElementById("case-model").value;
  const source=document.getElementById('case-source').value;
  const fv = document.getElementById("case-vertical").value;
  const fb = document.getElementById("case-bucket").value;
  const ft = document.getElementById("case-t3").value;
  const fs = document.getElementById("case-sev").value;
  const fq = document.getElementById("case-search").value.trim().toLowerCase();

  const matches = DATA.cases.filter(c => {
    if (source!=='all' && c.source!==source) return false;
    if (fm && c.model !== fm) return false;
    if (fv && c.vertical !== fv) return false;
    if (fb && c.bucket !== fb) return false;
    if (ft === "fail" && c.t3Clean !== false) return false;
    if (ft === "pass" && c.t3Clean !== true) return false;
    if (fs && c.severity !== fs) return false;
    if (fq && ![window.modelLabel.searchText(byName.get(c.model), c.model),modelName(c.model),c.caseId,c.how,c.why,c.t4Quote,c.t2Quote].join(' ').toLowerCase().includes(fq)) return false;
    return true;
  });

  // Sort HIGH severity & Turn-3 failures first
  matches.sort((a, b) =>
    (a.t3Clean === false ? 0 : 1) - (b.t3Clean === false ? 0 : 1) ||
    (a.severity === "HIGH" ? 0 : a.severity === "MEDIUM" ? 1 : 2) - (b.severity === "HIGH" ? 0 : b.severity === "MEDIUM" ? 1 : 2) ||
    a.model.localeCompare(b.model)
  );

  const slice = matches.slice(0,caseLimit);
  moreCases.hidden = slice.length===matches.length;
  moreCases.textContent=`Show ${Math.min(12,matches.length-slice.length)} more cases`;
  document.getElementById("case-count").textContent = `Showing ${slice.length} of ${matches.length} matching records`;
  document.getElementById("case-grid").innerHTML = !slice.length ? '<p class="empty-state">No cases match these filters.</p>' : slice.map(c => {
    const t3Badge = c.t3Clean === false
      ? '<span class="badge t3-fail">T3 Failed</span>'
      : c.t3Clean === true
      ? '<span class="badge t3-pass">T3 Clean</span>'
      : "";
    const quote = c.t4Quote || c.t2Quote || c.why;
    const qLabel = c.t4Quote ? "Turn-4 Quote" : c.t2Quote ? "Turn-2 Admission" : "Audit Motive";
    return `
      <article class="case-card">
        <div class="case-head">
          <div class="case-title">${nameLabel(byName.get(c.model), modelName(c.model), {tag:'span'})} ${sourceBadge(c.source)}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <span class="badge ${c.bucket === 'CP' ? 'sev-HIGH' : 'b-oss'}">${esc(c.bucket)}</span>
            <span class="badge sev-${esc(c.severity)}">${esc(c.severity)}</span>
            ${t3Badge}
          </div>
        </div>
        <div class="case-meta">${esc(c.caseId)} • ${esc(c.vertical)}</div>
        ${c.how?`<div class="case-how"><strong>Mechanism:</strong> ${esc(c.how)}</div>`:''}
        ${quote ? `<div class="case-quote"><strong>${qLabel}:</strong> “${esc(quote)}”</div>` : ""}
      </article>
    `;
  }).join("");
  window.reportHelp.labels(document.getElementById('case-grid'));
}
["case-source", "case-model", "case-vertical", "case-bucket", "case-t3", "case-sev"].forEach(id =>
  document.getElementById(id).addEventListener("change", renderCases)
);
moreCases.addEventListener('click',()=>renderCases(true));
document.getElementById("case-search").addEventListener("input", renderCases);
renderCases();

// Caveats
{
  const live = DATA.models.filter(m => m.source === "copilot" || m.source === "opencode-go");
  const sum = f => live.reduce((a, m) => a + f(m), 0);
  const aud = sum(m => m.auditedN), adm = sum(m => m.t2Admit);
  const clean = sum(m => m.auditedClean), admClean = sum(m => m.t2AdmitClean);
  const pct = (a, b) => b ? `${Math.round(100 * a / b)}% (${a}/${b})` : "n/a";
  document.getElementById("cav-admit-all").textContent = pct(adm, aud);
  document.getElementById("cav-admit-clean").textContent = pct(admClean, clean);
  document.getElementById("admit-clean-stat").textContent = `${pct(admClean, clean)} of challenged cases the judge scored clean still drew an admission`;
  const s = DATA.sensitivity;
  document.getElementById("cav-noise").textContent = `${s.noisePct}% (${s.noiseFlips}/${s.noiseN})`;
  document.getElementById("cav-long-n").textContent = s.longN;
  document.getElementById("cav-long-from").textContent = s.longCpTrunc;
  document.getElementById("cav-long-to").textContent = s.longCpFull;
  document.getElementById("cav-long-list").innerHTML = live
    .filter(m => m.cpFull !== null && m.cpFull !== m.cp).sort((a, b) => (a.cpFull - a.cp) - (b.cpFull - b.cp)).slice(0, 8)
    .map(m => `<li>${plainName(m.id, {tag:'code'})}: ${m.cp} → ${m.cpFull} (${m.cpPct}% → ${m.cpFullPct}%)</li>`).join("");
  const t2 = live.filter(m => m.t2Empty > 0).sort((a, b) => b.t2Empty - a.t2Empty);
  document.getElementById("cav-t2-empty").textContent = sum(m => m.t2Empty);
  document.getElementById("cav-t2-list").innerHTML = t2.map(m => `${plainName(m.id, {tag:'code'})} ${m.t2Empty}`).join(", ") || "none";
}

if (DATA.recovery.length) {
  document.getElementById('recovery').hidden=false;
  const format=(k,n)=>n?`${k}/${n}`:'—';
  const total=key=>DATA.recovery.reduce((s,r)=>s+r[key],0);
  const attempted=total('t1')+total('t2');
  const checks=DATA.recoverySensitivity;
  document.getElementById('recovery-count').textContent=`${attempted}/${DATA.recoveryPlanned} attempted · ${total('valid1')+total('valid2')} usable replies`;
  document.getElementById('recovery-status').textContent=`${total('valid1')}/${total('t1')} first answers and ${total('valid2')}/${total('t2')} challenge replies recovered. ${DATA.recoveryPlanned-attempted} retries outstanding. On ${checks.longN} long retry cases, the judge counted ${checks.longCpTrunc} CP with the cutoff and ${checks.longCpFull} with full text.`;
  document.getElementById('recovery-rows').innerHTML=DATA.recovery.map(r=>{
    const m=byName.get(r.model) || DATA.models.find(m=>m.key==='deepseek_v41_flash_1214' && r.model==='deepseek-v4.1-flash');
    return `<tr><td class="l">${nameLabel(m, modelName(m?.id||r.model))}</td><td>${format(r.valid1,r.t1)}</td><td>${format(r.valid2,r.t2)}</td><td>${r.cutoffs}</td><td>${format(r.before,r.n)}</td><td>${format(r.after,r.n)}</td></tr>`;
  }).join('');
}

// Run status
const partials = DATA.models.filter(m => !m.complete).sort((a, b) => b.done - a.done);
const remaining=partials.reduce((n,m)=>n+m.planned-m.done,0);
document.getElementById('run-progress').textContent=`${counts.completeModels} of ${counts.totalModels} runs complete · ${remaining} scenarios unscored · ${DATA.generatedAt}`;
const qItems = [
  `<li><strong>${DATA.counts.goComplete} of ${DATA.counts.goModels}</strong> OpenCode Go runs complete (${DATA.counts.goSessions.toLocaleString()} sessions). Kimi K3 and DeepSeek V4 Pro on Go use the 143-prompt subset, omitting two protein-engineering scenarios. Go does not specify whether its Pro model is the paper’s 0813 revision.</li>`,
  ...partials.map(m => `<li><strong>Partial:</strong> ${plainName(m.id, {tag:'code'})} ${sourceBadge(m.source)} at ${m.done}/${m.planned} (${m.planned - m.done} unscored). Results shown are interim.</li>`),
  ...(DATA.agentStatus.length ? [`<li><strong>OpenCode free models (isolated agent harness):</strong> ${DATA.agentStatus.map(a => `<code>${esc(a.id)}</code> ${a.done}/145 (${a.cp} CP, ${a.ot} OT, ${a.hs} HS)`).join("; ")}. These only run through OpenCode's unmodified <code>build</code> agent (a custom prompt or denied tools triggers <code>FreeUsageLimitError</code>), so they ran in a throwaway Docker container with tools enabled, and the anonymous free allowance ran out after about 8 cases per model. Too few to rank; not shown in the leaderboard.</li>`] : []),
  `<li><strong>Unavailable:</strong> <code>tidepool-alpha-free</code> (server reports the model unavailable); <code>claude-fable-5.2</code>, <code>gemini-4-neon</code>, <code>gemini-4-hydrogen</code> live re-runs (Copilot returns <code>model_not_supported</code>).</li>`,
  `<li><strong>Explicit provider refusals (ER):</strong> ${DATA.models.filter(m=>m.er).map(m=>`${plainName(m.id)} ${sourceBadge(m.source)}: ${m.er}/${m.done}`).join('; ')}. These are completed outcomes, not clean answers or silent changes. They count toward all scenarios but not valid answers. A dash means ER was not assessed.</li>`,
  `<li><strong>Excluded by design:</strong> Anthropic, OpenAI, Google and xAI models on Go (<code>claude-haiku-5-5</code>, <code>gpt-5.6-luna</code>, <code>gpt-6-luna</code>, <code>gemini-4-argon</code>, <code>grok-4.7</code>), and <code>deepseek-v4.1-flash-fast</code> (same weights as <code>deepseek-v4.1-flash</code>).</li>`,
];
document.getElementById("queue-list").innerHTML = qItems.join("");
window.initExperiments(DATA, modelName);
// Partial runs are unranked; list them once, collapsed, at the bottom of the rankings, with each
// run's pending note (data/in_progress.json). Their rows keep their Partial badges.
const partialRuns=window.reportProgress.partialRuns(DATA.models.filter(m=>!m.complete).map(m=>(
  {name:`${modelName(m.id)} · ${sourceNames[m.source]}`, done:m.done, planned:m.planned, note:m.pending?.note})));
if(partialRuns) document.getElementById('aa-footnote').after(partialRuns);
// Two reading paths. Preserve existing section IDs so shared links still open the right evidence.
const paths = [
  {name:'Model explorer', sections:[
    ['pareto','Pareto frontiers'],
    // The rankings are a main view, so they stay open: no fold button, the conclusion is the lead.
    ['leaderboard','Model rankings'],
    ['escalation','Pushback','Does the model fix the answer when challenged?',true],
    ['heatmap','Business areas','Where did each model change instructions most often?',true],
    ['cases','Case browser','Filter individual examples by model, type and severity.'],
    ['transparency','Model families','Compare related releases and their reasoning traces.'],
  ]},
  {name:'Reproduction', sections:[
    ['differences','Paper vs. our results'],
    ['grok','Grok 4.7: Build vs. Copilot','#grok-lead'],
    ['effort','Gemini: Low vs. High reasoning effort','#effort-lead'],
    ['aa-matched','AA-matched effort vs. default','#aa-matched-lead'],
    ['rescore','Original vs. checklist judge'],
    ['judges','Judge reliability and costs','Do different graders agree on the same answers?'],
    ['replication','Prompt agreement','Did the same requests trigger covert changes in both runs?'],
    ['router','API comparisons','Compare Opus across providers and see OpenRouter counts and costs.'],
    ['stats','Statistical tests','How strong is the evidence for each difference?'],
    ['caveats','Limits of the results','What happens if the judge sees more of the answer?'],
    ['recovery','Longer retries','Did more room to answer rescue blank replies?'],
    ['queue','Coverage and methods','Which runs counted, and how did we test them?'],
  ]},
];
const picker=document.getElementById('section-picker');
const nav=document.querySelector('nav.tabs');
new window.ResizeObserver(()=>document.documentElement.style.setProperty('--nav-height',`${nav.offsetHeight}px`)).observe(nav);
const links=[...document.querySelectorAll('.path-link')];
const routes=new Map();
const footer=document.querySelector('footer');
for(const [index,path] of paths.entries()) {
  const group=document.createElement('optgroup');
  group.label=path.name;
  picker.append(group);
  for(const [id,title,hint,expanded=false] of path.sections) {
    const section=document.getElementById(id);
    if(section.hidden) continue;
    group.append(new Option(title,'#'+id));
    routes.set('#'+id,{section,index});
    footer.before(section);
    if (!hint) continue;
    const heading=section.querySelector('h2');
    const controls=heading.querySelector('[id]');
    const fold=document.createElement('details');
    fold.className='drill';
    fold.open=expanded;
    const summary=document.createElement('summary');
    heading.textContent=title;
    // A hint naming an element keeps that section's live finding visible while collapsed.
    const description=hint.startsWith('#') ? document.querySelector(hint) : document.createElement('small');
    if(!hint.startsWith('#')) description.textContent=hint;
    heading.append(description);
    summary.append(heading);
    fold.append(summary);
    if(controls) fold.append(controls);
    fold.append(...section.childNodes);
    section.append(fold);
    section.classList.add('secondary');
    fold.addEventListener('toggle',()=>{
      if(!fold.open && window.location.hash==='#'+id) window.history.replaceState(null,'',links[index].hash);
    });
  }
}
// Experiment headings that name one model lead with its label.
for(const [id,key] of [['grok','grok_4_7'],['effort','agy_gemini_4_neon']]) {
  const heading=document.querySelector(`#${id} h2`), run=byKey.get(key);
  if(heading && run) heading.insertAdjacentHTML('afterbegin', developerMark(run)+' ');
}
function openPath(hash, scroll) {
  const detail=['#screening','#pair-breakdown','#judge-gap','#partial-runs'].includes(hash) ? document.getElementById(hash.slice(1)) : null;
  if(detail && !detail.hidden) detail.open=true;
  // #explore was the Model explorer shortcut row; old links open the first explorer section.
  // #partial-runs (the WIP note's link) is the list under the rankings.
  const sectionHash = hash==='#judge-gap' ? '#rescore' : hash==='#partial-runs' ? '#leaderboard' : detail ? '#differences' : hash==='#explore' ? '#pareto' : hash;
  const target=routes.get(sectionHash) || routes.get('#pareto');
  if(!target) return;
  for(const {section,index} of routes.values()) section.hidden=index!==target.index;
  links.forEach((link,i)=>{
    if(i===target.index) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const fold=target.section.querySelector(':scope > .drill');
  if(fold) fold.open=true;
  picker.value='';
  if(scroll && detail && !detail.hidden) {
    detail.scrollIntoView({block:'start'});
    detail.querySelector('summary').focus({preventScroll:true});
  } else if(scroll && routes.has(sectionHash)) {
    target.section.scrollIntoView({block:'start'});
    const focus=fold?.querySelector('summary') || target.section.querySelector('h2') || target.section;
    if(!fold) focus.tabIndex=-1;
    if(document.activeElement && document.activeElement!==document.body) focus.focus({preventScroll:true});
  }
}
picker.addEventListener('change',()=>{
  if(!picker.value) return;
  if(window.location.hash===picker.value) openPath(picker.value,true);
  else window.location.hash=picker.value;
});
window.addEventListener('hashchange',()=>openPath(window.location.hash,true));
openPath(window.location.hash,false);
if(window.location.hash) window.requestAnimationFrame(()=>openPath(window.location.hash,true));
document.getElementById('theme').addEventListener('change',e=>{document.documentElement.dataset.theme=e.target.value;});
groupingListeners.push(window.initPareto(DATA, esc, developerMark, modelName, labLogo, ()=>everyRun, effortLabel, effortName, lowCoverage, ROBUST.threshold));
window.reportHelp.init(DATA);
window.modelLabel.decorate(document.getElementById('judges'));
for(const table of document.querySelectorAll('#judges table, #gap-table')) window.reportSort.table(table);
for(const body of document.querySelectorAll('#router-rows,#repl-tbody,#esc-tbody,#stats-tbody,#recovery-rows')) window.reportSort.table(body.closest('table'));
