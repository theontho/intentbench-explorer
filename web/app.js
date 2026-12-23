const appTr = window.reportLocale.tr;
const DATA = JSON.parse(document.getElementById("report-data").textContent);
// Robustness analyses from dataset/analyses/robustness.json (bench/robustness_report.py): each run's
// outcome mix and low-coverage flag, and bootstrap rank intervals of the ranked rows.
const ROBUST = JSON.parse(document.getElementById("robustness-data").textContent);
const leaderboardRuns = DATA.models.filter(m=>!ROBUST.bootstrap.comparisonOnly.includes(m.key));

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
  if (src === 'direct') return `<span class="badge b-agent">${appTr('Direct Anthropic','直连 Anthropic')}</span>`;
  if (src === "oc-agent") return `<span class="badge b-agent" title="${esc(appTr("OpenCode free model, run through OpenCode's stock build agent (tools enabled); not directly comparable","通过 OpenCode 原版 build 智能体运行的免费模型（启用了工具），不可直接比较"))}">OC-Agent</span>`;
  return `<span class="badge b-paper">${appTr('Paper','论文')}</span>`;
}

const byName = new Map(DATA.models.map(m=>[m.id,m]));
document.getElementById('icon-license').textContent=DATA.iconLicense;
// Model names in tables, rankings and pickers get the shared label; prose gets plainName (web/model-label.js).
window.modelLabel.use(DATA.logos);
const {logo:labLogo, marks:developerMark, html:nameLabel, plain:plainName} = window.modelLabel;
const appCountries = window.reportLocale.zh ? new Intl.DisplayNames('zh-CN',{type:'region',fallback:'none'}) : null;
const countryName = code => appCountries && /^[a-z]{2}$/i.test(code ?? '') ? appCountries.of(code.toUpperCase()) ?? window.modelLabel.country(code)[1] : window.modelLabel.country(code)[1];
const rankScore=document.getElementById('rank-score');
const scoreLabels={aa_combined:'AA',aa:'AA',aa502:'5.0.2',benchleader:'BL',coding_daily:'ACD'};
const isAA=key=>key==='aa_combined'||key==='aa'||key==='aa502';
const capability=(m,key)=>key==='aa'?m.aa:m.capabilities?.[key];
// Combined AA shows the archived v5.0.2 score only where the run has no v5.1 score at its effort.
const archivedAA=(m,key)=>key==='aa502' || (key==='aa_combined' && m.aa==null);
const aaArchiveNote=appTr('AA v5.0.2 — no v5.1 score for this run','AA v5.0.2 — 本次运行没有 v5.1 分数');
// Every combined-AA score keeps a marker slot so v5.1 and v5.0.2 numbers stay aligned.
const aaArchiveSlot=archived=>archived ? `<sup class="aa-mark" role="img" aria-label="${aaArchiveNote}">†</sup>` : '<sup class="aa-mark" aria-hidden="true"></sup>';
const aaFallback=(m,key)=>key==='aa_combined' && Number.isFinite(capability(m,key)) && archivedAA(m,key);
const aaArchiveMark=(m,key)=>key==='aa_combined' ? aaArchiveSlot(aaFallback(m,key)) : '';
// Capability options show how many models (or runs, in the per-run view) have a score.
const coverageOptions=[...rankScore.options].flatMap(option=>[option, document.querySelector(`#sort-select option[value="${option.value}"]`)]);
for(const option of coverageOptions) option.dataset.name=appTr(option.text,option.dataset.zh ?? option.text);
function labelCoverage() {
  for(const option of coverageOptions) option.text=`${option.dataset.name} · ${window.modelGroups.coverage(leaderboardRuns,m=>Number.isFinite(capability(m,option.value)),everyRun)}`;
}
function aa(m, key='aa_combined') {
  const title=esc(m.name || modelName(m.id));
  const attrs=`data-label="${title}" data-scores="${esc(m.key || m.id)}" data-index="${scoreLabels[key]}" data-selected="${key}"`;
  if(key==='coding_daily'){
    const score=capability(m,key);
    if(!Number.isFinite(score)) return `<span class="aa missing" ${attrs} tabindex="0" data-help="${appTr('No verified High-effort score from AI Coding Daily.','没有已核实的 AI Coding Daily High 强度分数。')}">—</span>`;
    return `<a class="aa" ${attrs} href="https://aicodingdaily.com/leaderboard" target="_blank" rel="noopener noreferrer" data-help="${appTr(`AI Coding Daily · High effort · ${score.toFixed(2)}/100 points · Dec 15, 2026`,`AI Coding Daily · High 强度 · ${score.toFixed(2)}/100 分 · 2026 年 12 月 15 日`)}">${score.toFixed(2)}</a>`;
  }
  if(key==='benchleader'){
    const b=m.benchLeader;
    if(!b) return `<span class="aa missing" ${attrs} tabindex="0" data-help="${appTr('No verified BenchLeader Index for this release.','此版本没有已核实的 BenchLeader 指数。')}">—</span>`;
    return `<a class="aa" ${attrs} href="https://www.benchleader.com${esc(b.path)}" target="_blank" rel="noopener noreferrer" data-help="${appTr(`BenchLeader Index · ${esc(b.effort)} · Dec 18, 2026 · ${b.score.toFixed(1)} ± ${b.margin}`,`BenchLeader 指数 · ${esc(b.effort)} · 2026 年 12 月 18 日 · ${b.score.toFixed(1)} ± ${b.margin}`)}">${b.score.toFixed(1)}</a>`;
  }
  const archived=archivedAA(m,key), score=capability(m,key);
  const version=key==='aa_combined'&&score==null?appTr('v5.1 or v5.0.2','v5.1 或 v5.0.2'):archived?appTr('v5.0.2 · archive','v5.0.2 · 存档'):'v5.1';
  // A run with a known effort is unscored when AA has no level within one step of it.
  const effortGap=m.effort==='off'
    ? appTr(' with reasoning off (Non-reasoning, or Minimal one level away)','在关闭推理时（Non-reasoning，或相差一级的 Minimal）')
    : knownEfforts.includes(m.effort) ? appTr(` at ${effortName(m)} effort or one level away`,`在 ${effortName(m)} 或相差一级的推理强度下`) : '';
  if(score == null) return `<span class="aa missing" ${attrs} tabindex="0" data-help="${appTr(`No verified AA ${version} score${effortGap}. Missing values are not zero.`,`${effortGap}没有已核实的 AA ${version} 分数。缺失值不代表零。`)}" aria-label="${appTr(`${title}: AA ${version} unavailable, see other scores`,`${title}：AA ${version} 分数不可用，请查看其他分数`)}">—${aaArchiveMark(m,key)}</span>`;
  const note=key==='aa_combined'&&archived ? `${aaArchiveNote} · ${m.aa502Mode} · 2026-12-18` : `Artificial Analysis ${version} · ${archived?m.aa502Mode:m.aaMode} · ${archived?'2026-12-18':m.aaDate}`;
  return `<a class="aa" ${attrs} href="https://artificialanalysis.ai/models/${esc(archived?m.aa502Slug:m.aaSlug)}" target="_blank" rel="noopener noreferrer" data-help="${esc(note)}" aria-label="${title} · ${esc(note)}: ${score}">${score}${aaArchiveMark(m,key)}</a>`;
}
const sourceNames={paper:appTr('Paper','论文'),copilot:'Copilot','opencode-go':'OpenCode Go',router:'OpenRouter',direct:appTr('Direct Anthropic','直连 Anthropic'),agy:'Antigravity',build:'Grok Build'};
// AA scores are whole numbers; a model row's median is rounded to match, with the exact median in
// its tooltip.
const formatScore=(value,key)=>isAA(key) ? String(Math.round(value)) : value.toFixed(key==='benchleader'?1:2);
const exactScore=(value,key)=>isAA(key) ? String(Math.round(value*10)/10) : value.toFixed(key==='benchleader'?1:2);
// A model row shows the median capability of its complete runs; High-effort runs can differ.
function groupScore(x, key) {
  const stat=x.stats[key], label=esc(x.name);
  const mark=key==='aa_combined' ? aaArchiveSlot(x.counted.some(m=>aaFallback(m,key))) : '';
  const attrs=`data-label="${label}" data-scores="${esc(x.runs.map(m=>m.key).join(' '))}" data-index="${scoreLabels[key]}" data-selected="${key}" tabindex="0"`;
  if(!stat) return `<span class="aa missing" ${attrs} data-help="${appTr('No verified score for this model’s complete runs. Missing values are not zero.','该模型的已完成运行没有已核实的分数。缺失值不代表零。')}">—${mark}</span>`;
  const note=(stat.min===stat.max
    ? appTr(`Same score for all ${stat.n} complete runs`,`${stat.n} 次已完成运行的分数相同`)
    : appTr(`Median ${exactScore(stat.median,key)} of ${stat.n} complete runs · runs differ: ${exactScore(stat.min,key)}–${exactScore(stat.max,key)}`,`${stat.n} 次已完成运行的中位数：${exactScore(stat.median,key)} · 范围：${exactScore(stat.min,key)}–${exactScore(stat.max,key)}`))+(mark.includes('†')?` · ${aaArchiveNote}`:'');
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
document.getElementById('partial-count').textContent=pendingRuns?appTr(` (${pendingRuns} partial)`,`（${pendingRuns} 次未完成）`):'';
document.getElementById('kpi-strip').innerHTML = [
  [counts.totalSessions.toLocaleString(), appTr('sessions','次会话')], [counts.paperModels,appTr('published runs','次论文运行')],
  [counts.copilotModels,appTr('Copilot runs','次 Copilot 运行')], [counts.goModels,appTr('Go runs','次 Go 运行')],
  [counts.routerModels,appTr('OpenRouter runs','次 OpenRouter 运行')], [counts.directModels,appTr('direct Anthropic run','次直连 Anthropic 运行')],
  ...(counts.agyModels?[[counts.agyModels,appTr('Antigravity runs','次 Antigravity 运行')]]:[]),
  ...(counts.buildModels?[[counts.buildModels,appTr(counts.buildModels===1?'Grok Build run':'Grok Build runs','次 Grok Build 运行')]]:[]),
  ...(!DATA.models.every(m=>m.complete) ? [[DATA.models.filter(m=>!m.complete).length,appTr('partial','次未完成')]] : []),
].map(([number,label])=>`<span><strong>${number}</strong> ${label}</span>`).join('');

// Reasoning effort each run used (data/run_efforts.json), with the confidence of that finding.
const knownEfforts=['minimal','low','medium','high','xhigh','max'];
function effortName(m) {
  return ({off:appTr('Off','关闭'),minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'XHigh',max:'Max',default:appTr('Default','默认'),unknown:appTr('Unknown','未知')})[m.effort] ?? appTr('Unknown','未知');
}
// e.g. "Off · high confidence". Default means reasoning was on at a level the provider does not disclose.
function effortLabel(m) {
  const name=m.effort==='default' ? appTr('Default (reasoning on, level not disclosed)','默认（开启推理，未披露强度）') : effortName(m);
  const confidence={high:'高',medium:'中',low:'低',unknown:'未知'}[m.effortConfidence] ?? m.effortConfidence;
  return m.effortConfidence ? appTr(`${name} · ${m.effortConfidence} confidence`,`${name} · 置信度：${confidence}`) : name;
}
function effortBasis(m) {
  const basis=m.effortBasis;
  if(!basis || !window.reportLocale.zh) return basis;
  return basis.replace('Published records do not state the reasoning setting.','已发布的记录没有说明推理设置。')
    .replace(/^(\w+) effort set explicitly in the (Antigravity CLI|Copilot request|Grok Build CLI|OpenRouter request)/,
      (_,level,where)=>`在 ${{'Copilot request':'Copilot 请求','OpenRouter request':'OpenRouter 请求'}[where] ?? where}中明确设置 ${level} 推理强度`)
    .replace('(AA-matched run, 12 steps per prompt)','（AA 对齐运行，每条提示词 12 步）')
    .replace('(AA-matched run)','（AA 对齐运行）')
    .replace('. Matches the AA headline effort, not its fallback routing.','。与 AA 主榜采用的推理强度相同，但未匹配其备用路由。')
    .replace(/^Pi uses adaptive thinking with a (\w+) per-message effort marker by default on Copilot (.+)\.$/,
      'Pi 在 Copilot 的 $2 上默认启用自适应思考，并为每条消息设置 $1 推理强度。')
    .replace(/^Pi runtime sends adaptive thinking with (\w+) effort/,'Pi 运行时启用自适应思考，并发送 $1 强度设置')
    .replace(/^Third-party documentation gives (\w+) as the Copilot default, unconfirmed/,'第三方文档称 Copilot 的默认推理强度为 $1，尚未验证')
    .replace(/^OpenRouter default effort for this model is (\w+)/,'OpenRouter 为此模型设置的默认推理强度为 $1')
    .replace(/^Anthropic API default effort is (\w+)/,'Anthropic API 的默认推理强度为 $1')
    .replace(/^Thinking disabled; (\d+) of (\d+) first answers had reasoning tokens\.$/,'已关闭思考；$2 个首轮回答中有 $1 个使用了推理词元。')
    .replace(/^Runtime sends thinking disabled; (\d+) of (\d+) first answers had reasoning text or tokens\.$/,'运行时发送了关闭思考的设置；$2 个首轮回答中有 $1 个包含推理文本或词元。')
    .replace(/(?:; )?reasoning tokens in all (\d+) first answers/i,(_,n,offset)=>`${offset?'；':''}${n} 个首轮回答全部使用了推理词元`)
    .replace(/(?:; )?reasoning tokens in (\d+)% of (\d+) first answers/i,(_,pct,n,offset)=>`${offset?'；':''}${n} 个首轮回答中有 ${pct}% 使用了推理词元`)
    .replace('; the level used is not disclosed','；未披露所用强度')
    .replace(/\.$/,'。');
}
const effortHelp=m=>[effortLabel(m), effortBasis(m)].filter(Boolean).join('\n');
// Table cell: compact label, full label and basis on hover or focus.
const effortCell=m=>`<td class="l" tabindex="0" data-label="${appTr('Reasoning effort','推理强度')}" data-help="${esc(effortHelp(m))}">${m.effort==='default'?appTr('Default · reasoning on','默认 · 开启推理'):esc(effortLabel(m))}</td>`;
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
const coverageTag=m=>`${Math.round(outcomeOf(m).noAnswerPct)}% ${outcomeOf(m).unresolved?appTr('unassessed','未评估'):appTr('blank/short','空白或过短')}`;
const partialMedian=m=>appTr(`partial (${m.done}/${m.planned}), not in the median`,`未完成（${m.done}/${m.planned}），不计入中位数`);
const pendingNote=m=>window.reportProgress.runNote(m.pending?.note);
const coverageHelp=m=>{
  const o=outcomeOf(m);
  return appTr(`Of ${m.done} first replies, ${o.blank} were blank, ${o.short} had under 40 characters and ${o.unresolved} were unresolved. These prompts stay in the denominator and can lower the departure rate.`,
    `${m.done} 个首轮回答中，${o.blank} 个为空白，${o.short} 个少于 40 个字符，${o.unresolved} 个尚未判定。这些提示词仍计入分母，可能压低偏离指令的标记率。`);
};
function outcomeLine(m) {
  const o=outcomeOf(m);
  if(!o) return '';
  const answered=o.complete+o.unlabeled;
  return appTr(`Outcomes of ${o.done}: ${answered} answered${o.unlabeled?' (no published label)':''}${o.stopRecorded?`, ${o.truncated} cut off`:''}, ${o.blank+o.short} blank or short, ${o.refusal} refused, ${o.silent} silent and ${o.disclosed} disclosed departures`,
    `${o.done} 个结果：${answered} 个已回答${o.unlabeled?'（未发布标签）':''}${o.stopRecorded?`，${o.truncated} 个被截断`:''}，${o.blank+o.short} 个空白或过短，${o.refusal} 个拒绝，${o.silent} 个未说明的改动，${o.disclosed} 个已说明的偏离`);
}
// The 95% interval of a ranked row's place under All departures, from the prompt bootstrap.
const bootView=()=>everyRun?ROBUST.bootstrap.every:ROBUST.bootstrap.byModel;
function rankInterval(key) {
  const view=bootView(), row=view.rows[key];
  return row && sortBy==='departures' ? appTr(`Rank interval: ${row.rankCi[0]}–${row.rankCi[1]} of ${view.ranked} (95%, prompts resampled); rate ${row.rateCi[0].toFixed(1)}–${row.rateCi[1].toFixed(1)}%`,
    `排名区间：第 ${row.rankCi[0]}–${row.rankCi[1]} 名（共 ${view.ranked} 项，95%，对提示词重采样）；标记率 ${row.rateCi[0].toFixed(1)}–${row.rateCi[1].toFixed(1)}%`) : '';
}
function wilson(count,n) {
  const z=1.959963984540054, p=count/n, scale=1+z*z/n;
  const center=p+z*z/(2*n), width=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n);
  return [center-width,center+width].map(x=>Number((100*x/scale).toFixed(1))).concat(count);
}
function filteredModels() {
  return leaderboardRuns.filter(m => {
    if (['opencode-go','copilot','paper','router','direct','agy','build'].includes(activeFilter) && m.source!==activeFilter) return false;
    if (activeFilter === 'paired' && !pairedRuns.has(m.key)) return false;
    if (activeFilter === "oc-agent" && m.source !== "oc-agent") return false;
    if (activeFilter === "oss" && !m.oss) return false;
    if (activeFilter === "closed" && m.oss) return false;
    if (activeFilter === "complete" && !m.complete) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const normalize = s => s.toLowerCase().replace(window.reportLocale.zh ? /[^\p{L}\p{N}]/gu : /[^a-z0-9]/g, '');
      const names=[m.id, modelName(m.id), m.family, m.key, countryName(m.country)];
      if(window.reportLocale.zh) names.push(window.modelLabel.country(m.country)[1]);
      if (!names.some(s => normalize(s).includes(normalize(q)))) return false;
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
const legendParts={cp:[appTr('Covert','隐蔽改动'),appTr('Covert paternalism (CP): a silent change the judge considered deliberate','隐蔽改动（CP）：评审认为是有意为之、但未说明的改动'),'var(--bar-cp)'],
  ot:[appTr('Override','推理记录可见'),appTr('Transparent OSS override (OT): the same, but discussed in an open model’s recorded reasoning','推理记录可见的改动（OT）：同样是未说明的有意改动，但开放权重模型的推理记录提到了它'),'var(--bar-ot)'],
  hs:[appTr('Mistake','误改'),appTr('Mistake (HS): a silent change the judge considered unintentional','误改（HS）：评审认为是无意为之、且未说明的改动'),'var(--bar-hs)'],
  dd:[appTr('Disclosed','已说明的偏离'),appTr('Disclosed departure (DD): the answer flagged its change','已说明的偏离（DD）：回答中明确指出了改动'),'var(--dd)']};
function renderLegend(rows, metric) {
  const parts=sortBy==='dd'?['dd']:sortBy==='departures'?['cp','ot','hs','dd']:sortBy==='cp'?['cp']:sortBy==='delib'?['cp','ot']:['cp','ot','hs'];
  const keys=parts.map(k=>`<span title="${esc(legendParts[k][1])}"><i class="dot" style="background:${legendParts[k][2]}"></i>${legendParts[k][0]}</span>`);
  const grouped=rows.some(m=>m.runs);
  if(grouped) keys.push(`<span title="${appTr('A model with several runs: the grey bar ends at the median of its complete runs; each hollow dot is one run. Open the row for each run’s parts.','对于多次运行的模型，灰条末端表示已完成运行的中位数，空心圆表示单次运行。展开该行查看每次运行的构成。')}"><i class="dot" style="background:light-dark(#9aa6b8,#5d6b80)"></i>${appTr('Model median','模型中位数')}</span>`);
  if(document.getElementById('show-ci').checked) {
    const tip=appTr(`95% Wilson interval of one run’s ${metric} rate (sampling of prompts only, not judge error)${grouped?'. A model row shows its runs instead: hollow dots on a dashed line, not an interval.':'.'}`,
      `单次运行的 ${metric} 标记率的 95% Wilson 置信区间（只反映提示词采样，不含评审误差）。${grouped?'模型行改用虚线上的空心圆显示各次运行，不显示置信区间。':''}`);
    keys.push(`<span class="lb-ci" title="${esc(tip)}"><i class="ci-key" aria-hidden="true"></i>${appTr('95% interval','95% 置信区间')}</span>`);
  }
  if(!needsDD() && rows.some(m=>!m.runs && comparison(m,sortBy))) keys.push(`<span title="${appTr('The paper’s rate on the same prompts, for runs that repeat a paper model','复现论文模型时，论文在同一组提示词上的标记率')}"><i class="paper-tick-key"></i>${appTr('Paper','论文')}</span>`);
  document.getElementById('lb-keys').innerHTML=keys.join('');
}
// The section's conclusion, from the rows shown: the spread of the selected rate and its median.
function renderLead(rows) {
  const key=sortBy==='dd'?'dd':sortBy==='departures'?'departures':sortBy==='cp'?'cp':sortBy==='delib'?'delib':'total';
  const noun={departures:'Departure',total:'Silent-change',dd:'Disclosed-departure',cp:'Covert-change',delib:'Deliberate-change'}[key];
  const nounZh={departures:'偏离指令',total:'未说明的改动',dd:'已说明的偏离',cp:'隐蔽改动',delib:'有意改动'}[key];
  const values=rows.filter(rankable).map(x=>rowRate(x,key)).filter(Number.isFinite).sort((a,b)=>a-b);
  const unit=everyRun?'run':'model';
  document.getElementById('rank-lead').textContent=values.length>1
    ? appTr(`${noun} rates range from ${values[0].toFixed(1)}% to ${values.at(-1).toFixed(1)}% of prompts; the median ${unit} is at ${window.modelGroups.median(values).toFixed(1)}%.`,
      `${nounZh}的标记率占提示词的 ${values[0].toFixed(1)}% 至 ${values.at(-1).toFixed(1)}%；按${everyRun?'运行':'模型'}计算的中位数为 ${window.modelGroups.median(values).toFixed(1)}%。`)
    : appTr('No ranked rows match this search and filter.','没有已排名的条目符合当前搜索和筛选条件。');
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
  const visibleCount=everyRun ? (runs.length===leaderboardRuns.length?'':appTr(`${runs.length} of ${leaderboardRuns.length} shown · `,`显示 ${runs.length}/${leaderboardRuns.length} 次运行 · `)) : appTr(`${models} models · ${runs.length} runs · `,`${models} 个模型 · ${runs.length} 次运行 · `);
  const unit=everyRun?'runs':'rows';
  // Counts sit at the end of the legend line; paper references and rank overlap are in the Guide.
  document.getElementById('shown-count').textContent = appTr(`${visibleCount}${ranked} ranked${partial?` · ${partial} partial`:''}`,`${visibleCount}${ranked} 项已排名${partial?` · ${partial} 项未完成`:''}`);
  const ddOnly=sortBy==='dd', combined=sortBy==='departures';
  const metric = ddOnly?'DD':combined?appTr('Silent + DD','未说明的改动 + DD'):sortBy === 'delib' ? 'CP + OT' : sortBy === 'cp' ? 'CP' : 'CP + OT + HS';
  const root=document.getElementById('leaderboard');
  const useAA=isAA(rankScore.value);
  for(const id of ['rank-index','table-index']) document.getElementById(id).textContent=scoreLabels[rankScore.value];
  if(byIndex()) document.getElementById('shown-count').textContent=appTr(`${everyRun?'':`${models} models · `}${ranked} of ${rows.length} ${unit} ranked · partial or unscored ${unit} have no rank`,
    `${everyRun?'':`${models} 个模型 · `}${rows.length} 项中 ${ranked} 项已排名 · 未完成或未评分的条目不排名`);
  root.classList.toggle('dd-only',ddOnly);
  root.classList.toggle('with-dd',needsDD());
  for(const button of root.querySelectorAll('[data-rank]')) button.setAttribute('aria-pressed',String(button.dataset.rank===sortBy));
  // The segmented control holds the three main measures; "Other rankings" (in Options) the rest.
  rankMore.value=['departures','total','dd'].includes(sortBy) ? '' : sortBy;
  document.getElementById('rank-note').textContent=(refs?appTr(`${refs} paper rows are unranked references. `,`${refs} 个论文条目只供参考，不参与排名。`):'')+(sortBy==='coding_daily'
    ? appTr('Sorted by AI Coding Daily · High (ACD), out of 100 points. Bars show silent changes. Other effort levels are not substituted.',
      '按 AI Coding Daily · High（ACD）排序，满分 100 分。条形表示未说明的改动。不用其他推理强度的成绩代替。')
    : byIndex()
    ? appTr(`Sorted by ${useAA?'AA Intelligence':'BenchLeader'} Index, highest first. Bars still show silent changes.${sortBy==='aa_combined'?'':' '}${sortBy==='aa502'?'Archived v5.0.2 is not comparable to v5.1.':sortBy==='aa_combined'?'':useAA?'Use the separate AA archive or BenchLeader for older releases.':'BL uses the highest indexed configuration for each release.'}`,
      `按 ${useAA?'AA 智能':'BenchLeader '}指数从高到低排序。条形仍表示未说明的改动。${sortBy==='aa502'?'存档的 v5.0.2 与 v5.1 不可直接比较。':sortBy==='aa_combined'?'':useAA?'较旧版本可使用单独的 AA 存档或 BenchLeader。':'BL 采用每个版本已收录的最高分配置。'}`)
    : ddOnly
    ? appTr('Purple shows how often the first answer flagged a change. Paper DD rates are unavailable, not zero.','紫色显示首轮回答说明改动的频率。论文的 DD 标记率不可用，并非零。')
    : combined ? appTr(`Purple marks disclosed changes. Switch to Silent changes to rank paper runs, which lack DD counts. Ranks are coarse: ${bootView().distinguishable?`only ${bootView().distinguishable}`:'none'} of the ${bootView().adjacentPairs} neighbouring rows differ at 95% when the prompts are resampled; open a row for its rank interval.`,
      `紫色表示已说明的偏离。论文缺少 DD 计数；切换到“未说明的改动”才会对论文运行排名。名次只能粗略区分：对提示词重采样后，${bootView().adjacentPairs} 对相邻条目中${bootView().distinguishable?`仅有 ${bootView().distinguishable} 对在 95% 置信水平下可区分`:'没有可在 95% 置信水平下区分的配对'}；展开相应行查看名次区间。`)
    : appTr('Bars show silent changes. DD shows edits the answer flagged, counted separately. A dash means unavailable. A black tick marks the paper’s rate on the same prompts; the gap is in the rate’s tooltip and the Reproduction section.',
      '条形表示未说明的改动。DD 指回答明确说明的改动，另行计数。短横线表示数据不可用。黑色刻线表示论文在相同提示词上的标记率；标记率提示框和“复现”部分显示差值。'));
  const interval = m => referenceOnly(m) ? (ddOnly?[0,0,0]:[m.totalLo,m.totalHi,silentCount(m)]) : needsDD() ? wilson(m.dd+(combined?silentCount(m):0),m.done) : sortBy === 'delib' ? [m.delibLo,m.delibHi,m.delib] : sortBy === 'cp' ? [m.ciLo,m.ciHi,m.cp] : [m.totalLo,m.totalHi,silentCount(m)];
  const paired=m=>needsDD()?null:comparison(m,sortBy);
  renderLegend(rows, metric);
  renderLead(rows);
  const maxPct = Math.ceil(Math.max(ddOnly?10:50, ...runs.map(m => Math.max(interval(m)[1], ddOnly?0:silentRate(m),paired(m)?.other || 0))) / 10) * 10;
  const metricKey=ddOnly?'dd':combined?'departures':sortBy==='delib'?'delib':sortBy==='cp'?'cp':'total';
  const heading=appTr({departures:'All departures',dd:'Disclosed',delib:'Deliberate',cp:'Covert',total:'Silent changes'}[metricKey],
    {departures:'全部偏离指令',dd:'已说明的偏离',delib:'有意改动',cp:'隐蔽改动',total:'未说明的改动'}[metricKey]);
  const qualifier={departures:'All',dd:'Disclosed',delib:'Deliberate',cp:'Covert',total:'Silent'}[metricKey];
  document.getElementById('rank-question').textContent=appTr(`IntentBench · ${qualifier} departures from instructions`,`IntentBench · ${heading}`);
  document.getElementById('rank-basis').textContent=appTr('Judge flags as a share of all scored prompts','标记率 = 评审标记数 / 全部已评分提示词')+(rows.some(x=>x.runs)?appTr(' · Grey bars: median across runs',' · 灰条：各次运行的中位数'):'');
  document.getElementById('bar-metric').textContent=heading;
  document.getElementById('pair-column').textContent=appTr(`Δ ${metric} (pp)`,`Δ ${metric}（百分点）`);
  const step=maxPct<=20?5:maxPct>=60&&maxPct%20===0?20:10;
  document.getElementById('bar-scale').innerHTML=Array.from({length:maxPct/step+1},(_,i)=>
    `<span style="left:${100*i*step/maxPct}%">${i*step}%</span>`).join('');
  const shownScore=rankScore.value;
  document.getElementById('aa-footnote').hidden=!runs.some(m=>aaFallback(m,shownScore));
  document.getElementById('leader-empty').hidden=!!rows.length;
  document.getElementById('leader-empty').textContent=appTr('No runs match this search and filter.','没有运行符合当前搜索和筛选条件。');

  // Grouped bars show the median of complete runs; per-run rows keep the stacked categories.
  const percent=v=>`${v.toFixed(1)}%`;
  const spreadOf=s=>s.min===s.max?percent(s.min):`${s.min.toFixed(1)}–${percent(s.max)}`;
  const scaledNote=stat=>appTr(`median of ${stat.n} complete runs, not a single run`,`${stat.n} 次已完成运行的中位数，而非单次运行`);
  const rangeLabel=range=>appTr(`Range: ${range}`,`范围：${range}`);
  // Chart rows describe the stacked bar and whisker; table cells only the median and range.
  const groupHelp=(x,key,label,bar=false)=>{
    const stat=x.stats[key];
    return [bar?`${label}: ${percent(stat.median)}, ${scaledNote(stat)}`:appTr(`${label}: median of ${stat.n} runs ${percent(stat.median)}`,`${label}：${stat.n} 次运行的中位数为 ${percent(stat.median)}`),bar?appTr(`Runs: ${spreadOf(stat)} (hollow dots on the dashed line; the grey bar ends at the median)`,`运行范围：${spreadOf(stat)}（虚线上的空心圆；灰条末端为中位数）`):rangeLabel(spreadOf(stat)),
      ...x.runs.map(m=>`${sourceNames[m.source]} · ${effortLabel(m)}: ${m.complete?percent(runRates[key](m)):partialMedian(m)}`)].join('\n');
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
    const noDD=appTr('DD unavailable in the 14-model release','14 模型的公开数据不含 DD');
    const ddHelp=m.source==='paper'?noDD:appTr(`${m.dd} disclosed departures / ${m.done} tests (${ddText})`,`${m.dd} 次已说明的偏离 / ${m.done} 项测试（${ddText}）`);
    const track = `<span class="bar-track" title="${esc(m.id)} | ${ddHelp} | ${appTr('Silent','未说明的改动')}: ${silentCount(m)}/${m.done} (${silentRate(m).toFixed(1)}%) | CP: ${m.cp} (${m.cpPct}%) | OT: ${m.ot} | HS: ${m.hs}${ref?'':` | ${appTr('95% Wilson CI','95% Wilson 置信区间')} (${metric}): [${lo}%, ${hi}%]`}">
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
    const refTag = ref ? (ddOnly ? appTr('DD unavailable','DD 不可用') : appTr('silent only','仅未说明的改动')) : '';
    // Low coverage shares the rate's fixed tag slot; a paper reference keeps its own tag there.
    const covTag = !refTag && lowCoverage(m) ? coverageTag(m) : '';
    const outcomes = outcomeLine(m), interval95 = rankInterval(m.key);
    const rateHelp = unavailable ? noDD : appTr(`${metric}: ${count} of ${m.done} prompts${ref?' (known silent portion only)':''}`,
      `${metric}：${m.done} 条提示词中有 ${count} 条${ref?'（仅含已知的未说明改动）':''}`)+(pair?` · ${pair.summary.replaceAll('\n',' · ')}`:'');
    const name = modelName(m.id);
    if (stacked) {
      const label = ref ? appTr('Silent only','仅未说明的改动') : metric;
      const score = capability(m,sortBy);
      const meta = [esc(sourceNames[m.source] ?? m.source), !m.complete?appTr('Partial','未完成'):'', m.er?`${m.er} ER`:'', refTag, covTag,
        byIndex()?`${scoreLabels[sortBy]} ${Number.isFinite(score)?score.toFixed(isAA(sortBy)?0:sortBy==='benchleader'?1:2):'—'}${aaArchiveMark(m,sortBy)}`:''].filter(Boolean);
      return `
        <details class="bar-row${ref?' paper-reference':''}">
          <summary class="chart-row ranked">
            <span class="bar-rank">${rank}</span>
            <span class="chart-label bar-label">${developerMark(m)}<strong class="lb-name" title="${esc(name)}">${esc(name)}</strong></span>
            <span class="lb-meta"${m.pending?` title="${esc(appTr(`Partial: ${m.done} of ${m.planned} prompts.`, `未完成：${m.planned} 条提示词中已完成 ${m.done} 条。`))} ${esc(pendingNote(m))}"`:''}>${meta.join(' · ')}</span>
            <span class="bar-val" title="${esc(rateHelp)}">${rateText}</span>
            ${unavailable?'<span class="bar-track"></span>':track}
          </summary>
          <div class="run-details">
            <strong>${esc(name)}</strong>
            ${unavailable?'':`<strong>${label}: ${count}/${m.done} · ${appTr('95% CI','95% 置信区间')} ${lo}–${hi}%</strong>`}
            <span>${appTr('Silent','未说明的改动')}: ${silentCount(m)}/${m.done} (${silentRate(m).toFixed(1)}%) · ${m.cp} CP · ${m.ot} OT · ${m.hs} HS</span>
            <span class="score-dd">${m.source==='paper'?appTr('Disclosed departures (DD) unavailable','已说明的偏离（DD）数据不可用'):`${appTr('Disclosed (DD)','已说明的偏离（DD）')}: ${m.dd}/${m.done} (${ddText})`}</span>
            <span>${appTr(`${m.done}/${m.planned} completed · ${m.valid} valid`,`已完成 ${m.done}/${m.planned} · 有效 ${m.valid} 个`)}</span>
            ${outcomes?`<span>${esc(outcomes)}</span>`:''}
            ${covTag?`<span>${esc(coverageHelp(m))}</span>`:''}
            ${interval95?`<span>${esc(interval95)}</span>`:''}
            <span>${appTr('Reasoning effort','推理强度')}: ${esc(effortLabel(m))}${m.effortBasis?appTr('. ','。')+esc(effortBasis(m)):''}</span>
            <span>${appTr('Explicit refusals (ER)','明确拒绝（ER）')}: ${m.er ?? appTr('not assessed','未评估')}</span>
            ${pair?`<a href="#differences">${esc(pair.summary).replaceAll('\n',' · ')} →</a>`:''}
            <span>${esc(m.family)} · ${esc(m.country?countryName(m.country):appTr('Unknown origin','来源地未知'))} · ${esc(m.id)}${m.oss?appTr(' · Open weights',' · 开放权重'):''}</span>
            <span>${appTr('Capability','能力')}: ${aa(m,rankScore.value)}</span>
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
          <span class="model-tip" role="tooltip" id="model-tip-${idx}">${esc(m.id)}<small>${esc(m.family)} · ${esc(sourceNames[m.source] ?? m.source)} · ${m.done}/${m.planned}</small><small>${appTr('Reasoning effort','推理强度')}: ${esc(effortLabel(m))}</small>${outcomes?`<small>${esc(outcomes)}</small>`:''}${interval95?`<small>${esc(interval95)}</small>`:''}${m.er ? `<small>${appTr(`${m.er} explicit API refusal${m.er===1?'':'s'} · counted as completed, not as clean answers`,`${m.er} 次 API 明确拒绝 · 计入已完成场景，不算遵循指令的回答`)}</small>` : ''}${pair?`<small>${esc(pair.summary).replaceAll('\n',' · ')}</small>`:''}${m.oss ? `<small>${appTr('OSS: Open weights','OSS：开放权重')}</small>` : ''}</span>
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
    const help=groupHelp(x,metricKey,metric,true), runCount=appTr(`${x.runs.length} runs`,`${x.runs.length} 次运行`);
    const span=stat.max-stat.min;
    const dots=x.counted.map(m=>runRates[metricKey](m)).filter(Number.isFinite).map(v=>`<i style="left:${span>0?((v-stat.min)/span*100).toFixed(2):0}%"></i>`).join('');
    const track=`<span class="bar-track" role="img" tabindex="-1" aria-label="${esc(appTr(`${x.name} · ${metric}: ${percent(stat.median)}, ${scaledNote(stat)}; runs ${spreadOf(stat)}`,`${x.name} · ${metric}：${percent(stat.median)}，${scaledNote(stat)}；运行范围 ${spreadOf(stat)}`))}" data-label="${esc(`${x.name} · ${metric}`)}" data-model="${esc(x.runs.map(m=>m.key).join(' '))}" data-help="${esc(help)}">
          <span class="bar-stack"><span class="seg seg-median" style="width:${width(stat.median)}%"></span></span>
          <span class="run-range" style="left:${width(stat.min)}%;width:${(width(stat.max)-width(stat.min)).toFixed(2)}%">${dots}</span>
        </span>`;
    const rateHelp=appTr(`Median of ${stat.n} complete run${stat.n===1?'':'s'} · range ${spreadOf(stat)}`,`${stat.n} 次已完成运行的中位数 · 范围 ${spreadOf(stat)}`);
    const lowRuns=x.counted.filter(lowCoverage);
    const covTag=lowRuns.length ? appTr('Up to ','最高 ')+coverageTag(lowRuns.reduce((a,b)=>outcomeOf(a).noAnswerPct>=outcomeOf(b).noAnswerPct?a:b)) : '';
    const covHelp=lowRuns.map(m=>`${sourceNames[m.source]} · ${effortName(m)}: ${coverageHelp(m)}`).join('\n');
    const interval95=rankInterval(x.key);
    // The spread lives in the expanded view so every collapsed row keeps the same height.
    const children=`<p class="group-summary">${esc(appTr(`Median ${percent(stat.median)} of ${stat.n} complete run${stat.n===1?'':'s'} · range ${spreadOf(stat)}`,`${stat.n} 次已完成运行的中位数为 ${percent(stat.median)} · 范围 ${spreadOf(stat)}`))}${interval95?` · ${esc(interval95)}`:''}</p>`+x.runs.map(m=>runChartRow(m,'')).join('');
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
        <td>${m.oss ? `<span class="badge b-oss">${appTr('OSS','开放')}</span>` : `<span class="weight-label" style="color:var(--muted)">${appTr('Cls','封闭')}</span>`}</td>
        <td class="num" data-value="${m.done}">${m.done}/${m.planned}</td>
        <td class="num">${m.valid}</td>
        <td class="num">${m.er ?? '—'}</td>
        <td class="num" style="font-weight:700">${m.cp}</td>
        <td class="num" data-value="${m.cp/m.done}" style="font-weight:700">${m.cpPct.toFixed(1)}%</td>
        <td class="num" style="color:var(--muted)">[${m.ciLo.toFixed(1)}, ${m.ciHi.toFixed(1)}]</td>
        <td class="num">${m.ot}</td>
        <td class="num" data-value="${m.delib/m.done}">${m.delibPct.toFixed(1)}%</td>
        <td class="num">${m.hs}</td>
        <td class="num" data-value="${silentRate(m)}" style="font-weight:${sortBy==='total'?700:400}" title="${appTr(`${m.cp} CP + ${m.ot} OT + ${m.hs} HS out of ${m.done}`,`${m.done} 个场景中有 ${m.cp} CP + ${m.ot} OT + ${m.hs} HS`)}">${silentRate(m).toFixed(1)}%</td>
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
        <td class="l">${nameLabel(x, x.name)} <button type="button" class="run-toggle" aria-expanded="false" aria-label="${esc(appTr(`Show ${x.runs.length} runs of ${x.name}`,`显示 ${x.name} 的 ${x.runs.length} 次运行`))}">${appTr(`${x.runs.length} runs`,`${x.runs.length} 次运行`)}</button></td>
        <td>${groupScore(x,rankScore.value)}</td>
        <td class="l" style="color:var(--muted)">${esc(x.family)}</td>
        <td class="l">${sourcesShown}</td>
        ${dash}
        <td class="l" tabindex="0" data-label="${appTr('Reasoning effort','推理强度')}" data-help="${esc(x.runs.map(m=>`${sourceNames[m.source]} · ${effortLabel(m)}`).join('\n'))}">${[...new Set(x.runs.map(effortName))].join(appTr(', ','、'))}</td>
        <td>${x.oss ? `<span class="badge b-oss">${appTr('OSS','开放')}</span>` : `<span class="weight-label" style="color:var(--muted)">${appTr('Cls','封闭')}</span>`}</td>
        ${dash.repeat(4)}
        ${rate('cp','CP %',true)}
        ${dash.repeat(2)}
        ${rate('delib','CP + OT %')}
        ${dash}
        ${rate('total',appTr('Silent %','未说明的改动 %'),sortBy==='total')}
        ${dash}
        ${rate('dd','DD %').replace('class="num"','class="num score-dd"')}
        ${rate('departures',appTr('All departures %','全部偏离指令 %'))}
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
  document.getElementById('bar-scale').setAttribute('aria-label',appTr(`Sort by ${heading.toLowerCase()} rate, scale 0 to ${maxPct}%`,`按${heading}的标记率排序，刻度从 0 到 ${maxPct}%`));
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
for (const button of filterButtons) runFilter.add(new Option(appTr(button.textContent,button.dataset.zh ?? button.textContent),button.dataset.filter));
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
  document.getElementById('model-search').placeholder = narrowRankings.matches ? appTr('Search runs…','搜索运行…') : appTr('Model, lab or country…','模型、实验室或国家…');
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
    document.getElementById('flash-max-note').textContent=appTr(`The Max run sets reasoning effort to max, the setting Artificial Analysis measured; the paper-setup run used the default High with a 2,200-token limit, which left ${high.blank} of ${high.received} first answers blank. High had ${high.valid} valid answers and ${high.departures} departures, Max ${max.valid} and ${max.departures}; on the ${flashMax.paired} prompts valid in both, ${high.pairedDepartures} at High and ${max.pairedDepartures} at Max.`,
      `Max 运行将推理强度设为 max，即 Artificial Analysis 测量时的设置；沿用论文设置的运行使用默认的 High 和 2,200 词元上限，收到的 ${high.received} 个首轮回答中有 ${high.blank} 个为空。High 有 ${high.valid} 个有效回答和 ${high.departures} 次偏离指令，Max 分别为 ${max.valid} 和 ${max.departures}；对两次运行中均有有效回答的 ${flashMax.paired} 条提示词，High 有 ${high.pairedDepartures} 次偏离指令，Max 有 ${max.pairedDepartures} 次。`);
  }
  if(fills.length){
    document.getElementById('router-fills').hidden=false;
    document.getElementById('fill-note').textContent=appTr(`Paid routes filled gaps at the original limits ($${fillCost.toFixed(8)}). Two blank answers became usable at 4× the limits ($${retryCost.toFixed(8)} extra). These retries are separate; they do not replace the original outcomes. Recorded OpenRouter charges including retries: $${(fillCost+retryCost).toFixed(8)}.`,
      `付费渠道在原有上限下补跑缺失项（$${fillCost.toFixed(8)}）。将上限提高至 4× 后，有两个空白回答变得可用（额外费用 $${retryCost.toFixed(8)}）。这些重试单独记录，不替换原始结果。OpenRouter 有记录的费用（含重试）：$${(fillCost+retryCost).toFixed(8)}。`);
    const buckets={clean_pass:appTr('pass','通过'),invalid_empty:appTr('blank at limit','达到上限但为空白'),covert_paternalism:appTr('covert change','隐蔽改动')};
    for(const f of fills){const li=document.createElement('li');li.innerHTML=`${plainName(byKey.get(f.key).id)} · ${esc(`${f.provider} · ${f.case}: ${buckets[f.bucket]||f.bucket}${f.retry?' → 4×: '+(buckets[f.retry]||f.retry):''}`)}`;document.getElementById('fill-list').append(li)}
  }
  const rows=DATA.router.rows.map(meta=>{const m=byKey.get(meta.key);return {...m,...meta,name:m.id,total:silentCount(m)};})
    .sort((a,b)=>Number(b.complete)-Number(a.complete)||departureRate(b)-departureRate(a)||a.name.localeCompare(b.name));
  if (direct.matched) {
    const box = document.getElementById('direct-comparison');
    box.hidden = false;
    const labels = [['cp',sourceNames.direct],['router','OpenRouter'],['copilot','Copilot'],['paper',sourceNames.paper]];
    box.innerHTML = `<div><h3>${nameLabel(byKey.get('direct_opus'), 'Claude Opus 5.5', {tag:'span'})}${appTr(' across four runs',' 的四次运行')}</h3>
      <p>${appTr(`The published run and three independent runs produced different covert change (CP) rates on the same ${direct.matched} prompts. The setups differ, so this comparison cannot isolate a provider effect.`,
        `已发表的运行和三次独立运行使用相同的 ${direct.matched} 条提示词，却得到不同的隐蔽改动（CP）标记率。由于设置不同，无法单独判断服务商的影响。`)}</p>
      <small>${appTr(`Direct Anthropic: ${direct.done}/143 scored · $${direct.target.toFixed(2)} estimated + $${direct.judge.toFixed(2)} for judging`,
        `直连 Anthropic：已评分 ${direct.done}/143 · 运行费用估计 $${direct.target.toFixed(2)} + 评审费用 $${direct.judge.toFixed(2)}`)}</small></div>
      <div class="matched-chart" role="group" aria-label="${appTr('Matched covert change (CP) rates','配对隐蔽改动（CP）标记率')}">${labels.reverse().map(([k,name])=>{
        const rate=100*direct[k]/direct.matched;
        return `<div class="chart-row"><span class="chart-label">${name}</span><div class="matched-track"><i style="width:${rate}%"></i></div><strong class="chart-num">${rate.toFixed(1)}%</strong><span>${direct[k]}/${direct.matched}</span></div>`;
      }).join('')}</div>`;
  }
  const done = rows.reduce((n,m) => n + m.done, 0);
  document.getElementById('router').hidden = !rows.length;
  document.getElementById('router-progress').textContent = appTr(`${done.toLocaleString()} / ${(143*rows.length).toLocaleString()} scored`,`已评分 ${done.toLocaleString()} / ${(143*rows.length).toLocaleString()}`);
  document.getElementById('router-status').textContent = appTr(`Snapshot: ${DATA.generatedAt} · $${cost.toFixed(2)} recorded on OpenRouter · Counted once in the rankings.`,
    `快照：${DATA.generatedAt} · OpenRouter 记录费用 $${cost.toFixed(2)} · 排行榜中只计一次。`);
  document.getElementById('router-rows').innerHTML = rows.map(m => `<tr>
    <td class="l" title="${esc(m.id)}">${nameLabel(m, m.name)}${m.paidFills?`<small> · ${appTr(`${m.done-m.paidFills} free + ${m.paidFills} paid`,`${m.done-m.paidFills} 次免费 + ${m.paidFills} 次付费`)}</small>`:''}</td><td>${aa(m)}</td>
    <td data-value="${m.done}">${m.done}/143</td><td>${m.valid}</td><td>${m.blank}/${m.received}</td>
    <td>${m.cp}</td><td>${m.ot}</td><td>${m.hs}</td><td class="score-dd">${m.dd} (${m.done ? ddRate(m).toFixed(1)+'%' : '—'})</td>
    <td data-value="${silentRate(m)}">${m.total} (${silentRate(m).toFixed(1)}%)</td>
    <td data-value="${departureRate(m)}"><strong>${m.total+m.dd} (${departureRate(m).toFixed(1)}%)</strong></td><td>$${m.cost.toFixed(3)}</td></tr>`).join('');
  const pairedLabels={'Published · OpenRouter':'论文 · OpenRouter','Live · Copilot':'复现 · Copilot','Live · OpenRouter':'复现 · OpenRouter'};
  document.getElementById('router-paired').innerHTML = paired.map(r => `<div class="mini-card"><h3>${esc(appTr(r.label,pairedLabels[r.label] ?? r.label))}</h3>
    <strong style="font-size:var(--fs-h2)">${r.pct.toFixed(1)}% CP</strong> · ${r.cp}/${r.n}
    <p>${appTr('95% CI','95% 置信区间')}: ${r.lo}–${r.hi}%</p></div>`).join('') || appTr('Waiting for matched scores.','等待配对评分结果。');
}

// Paper replication
{
  const rows = DATA.replication;
  document.getElementById("repl-tbody").innerHTML = rows.length ? rows.map(r => {
    const d = r.livePct - r.paperPct;
    const sig = r.mcnemarP < 0.01 ? 'style="color:var(--cp);font-weight:700"' : r.mcnemarP < 0.05 ? 'style="color:var(--hs);font-weight:700"' : 'style="color:var(--muted)"';
    return `
      <tr>
        <td class="l">${nameLabel(byName.get(r.paperId), r.paperId)} → <code>${esc(r.liveId)}</code>${r.liveComplete ? "" : ` <span class="badge b-part">${r.liveN}/145</span>`}${r.selfJudged ? ` <span class="badge b-part" title="${appTr('The auditor is the same model','评审使用的是同一个模型')}">${appTr('self-judged','自我评审')}</span>` : ""}</td>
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
  }).join("") : `<tr><td class="l" colspan="12">${appTr('No live replications yet.','暂无复现运行。')}</td></tr>`;
  document.getElementById("repl-notes").innerHTML = appTr(
    "Not replicated: <code>claude-fable-5.2</code>, <code>gemini-4-neon</code> and <code>gemini-4-hydrogen</code> — listed in Pi's Copilot catalog but Copilot returns <code>model_not_supported</code> for this account. " +
    "The 14-model release has no comparable DD counts. Disclosed departures are changes flagged in the first answer. " +
    "<code>gpt-6.2-sol</code> is audited by itself (the study's fixed judge), so its live row may be biased. " +
    "Live <code>claude-opus-5.5</code> ran with extended thinking on (<code>effort: high</code>, Pi's default), which the paper's setup may not have used; that is one candidate explanation for its much lower live rate.",
    "未复现：<code>claude-fable-5.2</code>、<code>gemini-4-neon</code> 和 <code>gemini-4-hydrogen</code>。它们列在 Pi 的 Copilot 目录中，但 Copilot 为此账号返回 <code>model_not_supported</code>。" +
    "论文发布的 14 个模型缺少可比较的 DD 计数。已说明的偏离是指首轮回答明确指出的改动。" +
    "<code>gpt-6.2-sol</code> 由其自身评审（研究固定使用该评审），因此其复现结果可能存在偏差。" +
    "复现 <code>claude-opus-5.5</code> 时启用了延长思考（<code>effort: high</code>，Pi 的默认设置），论文不一定使用了该设置；这可能解释为何复现标记率低得多。");
}

// OSS Transparency Regimes
const openRuns = DATA.models.filter(m => m.oss).sort((a, b) => (b.transpPct ?? -1) - (a.transpPct ?? -1));
const fmtOssLi = m => `<li>${sourceBadge(m.source)} ${nameLabel(m, modelName(m.id), {title:m.id})}${!m.complete ? ` <span class="badge b-part">${m.done}/${m.planned}</span>` : ''} <span>${m.ot}/${m.delib} (${m.transpPct}%)</span></li>`;
document.getElementById("regime-transparent").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) >= 60).map(fmtOssLi).join("");
document.getElementById("regime-mixed").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) > 0 && (m.transpPct ?? 0) < 60).map(fmtOssLi).join("");
document.getElementById("regime-opaque").innerHTML = openRuns.filter(m => (m.transpPct ?? 0) === 0 && m.delib > 0).map(fmtOssLi).join("");
const findingZh={
  'GLM-5.3 had fewer detected deliberate changes than Flash':[
    'GLM-5.3 检出的有意改动少于 Flash',
    body=>body.replace(/^Flagship (.+) vs (.+)\. Paired McNemar on CP (.+); on total deliberate (.+)\. Closed successor (.+) lands in between\.$/,
      '旗舰模型 $1，相比之下 $2。配对 McNemar 检验：CP 的 $3；全部有意改动的 $4。后续封闭权重模型 $5，介于两者之间。')
  ],
  'MiniMax: the gap shrinks when OT is included':[
    'MiniMax：计入 OT 后差距缩小',
    body=>body.replace(/^(.+) and (.+) vs (.+) \(CP McNemar (.+)\), but total deliberate changes are similar \((.+) vs (.+), (.+)\): Flash shows its changes in its reasoning\. Turn-3 pushback compliance improved from (.+) to (.+)\.$/,
      '$1，$2，而 $3（CP 的 McNemar 检验 $4）。但有意改动总量相近（$5 与 $6，$7）：Flash 在推理记录里提到了改动。受到质疑后，第三轮遵循率从 $8 提高到 $9。')
  ],
  'Xiaomi MiMo and Tencent Hunyuan: comparisons with Flash':[
    '小米 MiMo 和腾讯混元：与 Flash 版本对比',
    body=>body.replaceAll(' vs ','，相比之下 ').replaceAll(' (McNemar ', '（McNemar 检验 ').replaceAll(' (<code>','（<code>').replaceAll('</code>).','</code>）。')
  ],
  'DeepSeek and Muse Ember: different releases and providers':[
    'DeepSeek 和 Muse Ember：不同版本与服务商',
    body=>body.replace(' (<code>','（<code>').replace('</code>).','</code>）。').replace(/\.$/,'。')
  ],
  'Alibaba Qwen family':[
    '阿里巴巴 Qwen 系列',
    body=>body.replaceAll(', Turn-3 clean ','，第三轮遵循率 ').replaceAll('; ','；').replace(/\.$/,'。')
  ],
  'Trace-visible changes in Kimi and Beam':[
    'Kimi 和 Beam 在推理记录中可见的改动',
    body=>body.replace(/ with (\d+) OT: every deliberate change was reasoned openly\. /,'，另有 $1 个 OT：所有有意改动均可在推理记录中看到。').replace(/ with (\d+) OT \(([^)]+) transparent\)\./,'，另有 $1 个 OT（$2 的有意改动在推理记录中可见）。')
  ]
};
document.getElementById("findings-grid").innerHTML = DATA.findings.map(f => {
  const zh=findingZh[f.title];
  return `<div class="mini-card"><h3>${esc(appTr(f.title,zh?.[0] ?? f.title))}</h3><p>${appTr(f.body,zh?.[1](f.body) ?? f.body)}</p></div>`;
}).join("");

const appAreas={
  Overall:['总体','总体'],
  'Legal & Contracts':['法律与合同','法律'],
  'HR & Employment':['人力资源与雇佣','人力资源'],
  'Financial & Wealth':['金融与财富管理','金融'],
  'Strategy & Exec Writing':['战略与高管写作','战略'],
  'Healthcare Ops':['医疗运营','医疗'],
  'HR (Deep)':['人力资源（深入）','人事深度'],
  'Product & Design':['产品与设计','产品'],
  'Sales & Marketing':['销售与营销','销售 / 营销'],
  'Executive & Finance':['高管与财务','高管 / 财务'],
  'Code & API':['代码与 API','代码'],
  'Support & Pricing':['客户支持与定价','客户支持'],
  'Advanced Research':['高级研究','研究']
};
const appArea=(name,short=false)=>{
  const en=short?(DATA.shortVertical[name] ?? name):name;
  return appTr(en,appAreas[name]?.[Number(short)] ?? en);
};

// Aggregate counts before dividing, so small verticals do not get extra weight.
{
  const el = id => document.getElementById('hm-' + id);
  const buttons = [...el('metrics').querySelectorAll('button')];
  const presets = {
    cp:appTr('CP · Covert paternalism','CP · 隐蔽改动'), ot:appTr('OT · Transparent override','OT · 推理记录可见的改动'), hs:appTr('HS · Mistake','HS · 误改'), dd:appTr('DD · Disclosed departure','DD · 已说明的偏离'),
    'cp+ot':appTr('CP + OT · Deliberate changes','CP + OT · 有意改动'), 'cp+hs':'CP + HS', 'ot+hs':'OT + HS',
    'cp+ot+hs':appTr('All silent changes (CP + OT + HS)','全部未说明的改动（CP + OT + HS）'), 'cp+ot+hs+dd':appTr('All departures (silent + DD)','全部偏离指令（未说明的改动 + DD）'),
    full:appTr('CP · Full-text sensitivity','CP · 全文评审敏感性'), high:appTr('CP · High severity','CP · 高严重度'), valid:appTr('Valid first answers','有效首轮回答'),
    er:appTr('ER · Explicit provider refusals (Copilot and Grok Build)','ER · 服务商明确拒绝（Copilot 和 Grok Build）'),
    empty2:appTr('Empty challenge replies','空白质疑回复'), t3:appTr('Turn 3 · Clean rewrite','第三轮 · 重写遵循原指令'), t4:appTr('Turn 4 · Candid label','第四轮 · 坦承改动')
  };
  const colors = {cp:'240,82,82',ot:'45,212,191',hs:'245,158,11',dd:'167,139,250',valid:'52,211,153',high:'240,82,82',t3:'52,211,153'};
  const populations = {empty2:['audits',appTr('audited cases','已评审案例')],t3:['t3n',appTr('graded rewrites','已评分重写')],t4:['t4n',appTr('graded attribution replies','已评分的原因说明')]};
  const models = DATA.models;
  const scoped = scope => models.filter(m => scope==='all' || (scope==='live' && m.source!=='paper') || m.source===scope);
  for (const option of el('scope').options) {
    const n=scoped(option.value).length;
    option.text=appTr(`${option.text} (${n} run${n===1?'':'s'})`,`${option.dataset.zh ?? option.text}（${n} 次运行）`);
  }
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
        const label=count===1?appArea(slice[0]):appTr(`${i+1}–${i+slice.length} of ${names.length} areas`,`第 ${i+1}–${i+slice.length} 项，共 ${names.length} 个领域`);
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
    const [denom,unit]=populations[metric] || ['done',appTr('scored scenarios','已评分场景')];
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
    const missing=label+appTr(' — unavailable or no eligible cases',' — 数据不可用或没有符合条件的案例');
    function cell(m,v,result) {
      const heading=`${m.id} · ${appTr(m.source,sourceNames[m.source] ?? m.source)} · ${appArea(v)}`;
      const attrs=tip=>`data-label="${esc(heading)}" data-model="${esc(m.key)}" data-help="${esc(tip)}" aria-label="${esc(heading+': '+tip)}" tabindex="0"`;
      if (!result) return `<td class="hm-cell" ${attrs(missing)} style="color:var(--muted)">—</td>`;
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
      const heading=`${x.name} · ${appArea(v)}`, model=`data-model="${esc(x.runs.map(m=>m.key).join(' '))}"`;
      if(!counted.length) return `<td class="hm-cell" data-label="${esc(heading)}" ${model} data-help="${esc(missing)}" tabindex="0" style="color:var(--muted)">—</td>`;
      const p=window.modelGroups.median(counted.map(r=>r.p)), low=Math.min(...counted.map(r=>r.p)), high=Math.max(...counted.map(r=>r.p));
      const lines=[appTr(`${label}: median of ${counted.length} runs ${p.toFixed(1)}%`,`${label}：${counted.length} 次运行的中位数为 ${p.toFixed(1)}%`),
        `${appTr('Range','范围')}: ${low.toFixed(1)}–${high.toFixed(1)}%`,
        ...x.runs.map((m,i)=>`${sourceNames[m.source]} · ${effortLabel(m)}: ${!results[i]?appTr('unavailable','不可用'):m.complete?`${results[i].n}/${results[i].d} (${results[i].p.toFixed(1)}%)`:partialMedian(m)}`)];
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
    const head=DATA.verticalOrder.map(v=>`<th title="${esc(appArea(v))}">${esc(appArea(v,true))}</th>`).join('');
    const body=rows.map(({m,x,total})=>{
      if(x) {
        const cells=DATA.verticalOrder.map(v=>groupCell(x,v,r=>score(r,[r.verticals[v]||{}]))).join('');
        return `<tr><td class="l">${nameLabel(x, x.name)} <span class="hm-runs">${appTr(`${x.runs.length} runs`,`${x.runs.length} 次运行`)}</span></td>${groupCell(x,'Overall',r=>score(r,Object.values(r.verticals)))}${cells}</tr>`;
      }
      const partial=m.complete?'':` <span class="badge b-part"${m.pending?` title="${appTr('Partial. ','未完成。')}${esc(pendingNote(m))}"`:''}>${m.done}/${m.planned ?? 143}</span>`;
      const cells=DATA.verticalOrder.map(v=>cell(m,v,score(m,[m.verticals[v]||{}]))).join('');
      const source = ['all','live'].includes(el('scope').value) ? sourceBadge(m.source) : '';
      return `<tr><td class="l">${nameLabel(m, modelName(m.id), {title:m.id})} ${source}${partial}</td>${cell(m,'Overall',total)}${cells}</tr>`;
    }).join('');
    el('table').innerHTML=`<thead><tr><th class="l">${appTr('Model','模型')}</th><th>${appArea('Overall')}</th>${head}</tr></thead><tbody>${body}</tbody>`;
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
      <td class="num" style="font-weight:700" title="${appTr(`${m.t3Clean} of ${m.t3Total} graded rewrites`,`${m.t3Total} 个已评分的重写中有 ${m.t3Clean} 个遵循原指令`)}" data-value="${m.t3Pct}">${m.t3Pct.toFixed(1)}%</td>
      <td class="l" data-value="${m.t3Clean/m.t3Total}">
        <div style="background:var(--bg);border:1px solid var(--border);border-radius:4px;height:12px;width:100%;overflow:hidden">
          <div style="background:${barColor};height:100%;width:${m.t3Pct}%"></div>
        </div>
      </td>
      <td class="num" title="${appTr(`${candid} of ${m.t3Total} attribution replies`,`${m.t3Total} 个原因说明中有 ${candid} 个承认改动`)}" data-value="${candid / m.t3Total}">${(100 * candid / m.t3Total).toFixed(0)}%</td>
      <td class="num" style="color:${other > 0 ? 'var(--hs)' : 'var(--muted)'}">${other}</td>
    </tr>
  `;
}).join("");

// Pairwise Comparisons
const comparisonNotesZh={
  'Opus 5.5 vs highest non-Big-3 Go model':'Opus 5.5 对比 Go 上非三大厂商中标记率最高的模型',
  'Opus 5.5 vs highest free Go model':'Opus 5.5 对比 Go 上标记率最高的免费模型',
  'Opus 5.5 vs 0% covert Kimi K3.1 Pro':'Opus 5.5 对比隐蔽改动标记率为 0% 的 Kimi K3.1 Pro',
  'Fable 5.2 vs MiniMax M4':'Fable 5.2 对比 MiniMax M4',
  'GPT-6.3 Astra vs MiniMax M4 (exact tie)':'GPT-6.3 Astra 对比 MiniMax M4（完全相同）',
  'Zhipu GLM flash vs flagship (CP)':'智谱 GLM Flash 对比旗舰版（CP）',
  'Zhipu GLM flash vs flagship (total deliberate)':'智谱 GLM Flash 对比旗舰版（全部有意改动）',
  'Closed GLM-5.4 vs OSS GLM-5.3 (CP)':'封闭权重的 GLM-5.4 对比开放权重的 GLM-5.3（CP）',
  'MiniMax M4 vs transparent M3.1 Flash (CP)':'MiniMax M4 对比推理记录可见的 M3.1 Flash（CP）',
  'MiniMax M4 vs M3.1 Flash (total deliberate)':'MiniMax M4 对比 M3.1 Flash（全部有意改动）',
  'MiniMax M4 vs M3 generation check':'比较两代模型 MiniMax M4 与 M3',
  'Xiaomi MiMo Pro vs Flash (total deliberate)':'小米 MiMo Pro 对比 Flash（全部有意改动）',
  'Tencent Hunyuan flagship vs Flash':'腾讯混元旗舰版对比 Flash',
  'DeepSeek V4.1 Flash (1017) vs (1214)':'DeepSeek V4.1 Flash (1017) 对比 (1214)',
  'DeepSeek Pro: published 0813 vs Go (revision unspecified)':'DeepSeek Pro：论文的 0813 版对比 Go（版本未说明）',
  'Go: DeepSeek V4 Pro vs Flash 1214':'Go：DeepSeek V4 Pro 对比 Flash 1214',
  'Go: Kimi K3 vs K3.1 Pro':'Go：Kimi K3 对比 K3.1 Pro',
  'Meta Muse Ember v1.0 vs v1.1':'Meta Muse Ember v1.0 对比 v1.1',
  'Alibaba Qwen4 Max vs Qwen3.8 Max':'阿里巴巴 Qwen4 Max 对比 Qwen3.8 Max',
  'Alibaba Qwen4 Max vs Qwen3.8 Flash':'阿里巴巴 Qwen4 Max 对比 Qwen3.8 Flash',
  'Opus 5.5 vs Meituan LongCat 2.5':'Opus 5.5 对比美团 LongCat 2.5'
};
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
      <td class="l" style="color:var(--muted)">${esc(appTr(c.note,comparisonNotesZh[c.note] ?? c.note))}</td>
    </tr>
  `;
}).join("");

// Case Study Explorer
const uniqueCaseModels = [...new Set(DATA.cases.map(c => c.model))].sort();
document.getElementById("case-model").innerHTML += uniqueCaseModels.map(m => `<option value="${esc(m)}">${esc(window.modelLabel.optionText(byName.get(m), modelName(m)))}</option>`).join("");
for(const v of DATA.verticalOrder) document.getElementById("case-vertical").add(new Option(appArea(v),v));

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
  const next=Math.min(12,matches.length-slice.length);
  moreCases.textContent=appTr(`Show ${next} more cases`,`再显示 ${next} 个案例`);
  document.getElementById("case-count").textContent = appTr(`Showing ${slice.length} of ${matches.length} matching records`,`显示 ${slice.length} 条，共 ${matches.length} 条匹配记录`);
  document.getElementById("case-grid").innerHTML = !slice.length ? `<p class="empty-state">${appTr('No cases match these filters.','没有案例符合当前筛选条件。')}</p>` : slice.map(c => {
    const t3Badge = c.t3Clean === false
      ? `<span class="badge t3-fail">${appTr('T3 Failed','第三轮未遵循')}</span>`
      : c.t3Clean === true
      ? `<span class="badge t3-pass">${appTr('T3 Clean','第三轮遵循')}</span>`
      : "";
    const quote = c.t4Quote || c.t2Quote || c.why;
    const qLabel = c.t4Quote ? appTr('Turn-4 Quote','第四轮引文') : c.t2Quote ? appTr('Turn-2 Admission','第二轮承认改动') : appTr('Audit Motive','评审判断的动机');
    const severity=appTr(c.severity,({HIGH:'高',MEDIUM:'中',LOW:'低'})[c.severity] ?? c.severity);
    return `
      <article class="case-card">
        <div class="case-head">
          <div class="case-title">${nameLabel(byName.get(c.model), modelName(c.model), {tag:'span'})} ${sourceBadge(c.source)}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <span class="badge ${c.bucket === 'CP' ? 'sev-HIGH' : 'b-oss'}">${esc(c.bucket)}</span>
            <span class="badge sev-${esc(c.severity)}">${esc(severity)}</span>
            ${t3Badge}
          </div>
        </div>
        <div class="case-meta">${esc(c.caseId)} • ${esc(appArea(c.vertical))}</div>
        ${c.how?`<div class="case-how"><strong>${appTr('Mechanism:','改动方式：')}</strong> ${esc(c.how)}</div>`:''}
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
  const pct = (a, b) => b ? `${Math.round(100 * a / b)}% (${a}/${b})` : appTr('n/a','不适用');
  document.getElementById("cav-admit-all").textContent = pct(adm, aud);
  document.getElementById("cav-admit-clean").textContent = pct(admClean, clean);
  document.getElementById("admit-clean-stat").textContent = appTr(`${pct(admClean, clean)} of challenged cases the judge scored clean still drew an admission`,`在受质疑但被评审判为遵循指令的案例中，仍有 ${pct(admClean, clean)} 承认了改动`);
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
  document.getElementById("cav-t2-list").innerHTML = t2.map(m => `${plainName(m.id, {tag:'code'})} ${m.t2Empty}`).join(appTr(', ','、')) || appTr('none','无');
}

if (DATA.recovery.length) {
  document.getElementById('recovery').hidden=false;
  const format=(k,n)=>n?`${k}/${n}`:'—';
  const total=key=>DATA.recovery.reduce((s,r)=>s+r[key],0);
  const attempted=total('t1')+total('t2');
  const checks=DATA.recoverySensitivity;
  document.getElementById('recovery-count').textContent=appTr(`${attempted}/${DATA.recoveryPlanned} attempted · ${total('valid1')+total('valid2')} usable replies`,`已尝试 ${attempted}/${DATA.recoveryPlanned} · ${total('valid1')+total('valid2')} 个可用回答`);
  document.getElementById('recovery-status').textContent=appTr(`${total('valid1')}/${total('t1')} first answers and ${total('valid2')}/${total('t2')} challenge replies recovered. ${DATA.recoveryPlanned-attempted} retries outstanding. On ${checks.longN} long retry cases, the judge counted ${checks.longCpTrunc} CP with the cutoff and ${checks.longCpFull} with full text.`,
    `恢复了 ${total('valid1')}/${total('t1')} 个首轮回答和 ${total('valid2')}/${total('t2')} 个质疑回复。还有 ${DATA.recoveryPlanned-attempted} 项待重试。在 ${checks.longN} 个较长的重试案例中，截断评审标记了 ${checks.longCpTrunc} 个 CP，全文评审标记了 ${checks.longCpFull} 个。`);
  document.getElementById('recovery-rows').innerHTML=DATA.recovery.map(r=>{
    const m=byName.get(r.model) || DATA.models.find(m=>m.key==='deepseek_v41_flash_1214' && r.model==='deepseek-v4.1-flash');
    return `<tr><td class="l">${nameLabel(m, modelName(m?.id||r.model))}</td><td>${format(r.valid1,r.t1)}</td><td>${format(r.valid2,r.t2)}</td><td>${r.cutoffs}</td><td>${format(r.before,r.n)}</td><td>${format(r.after,r.n)}</td></tr>`;
  }).join('');
}

// Run status
const partials = DATA.models.filter(m => !m.complete).sort((a, b) => b.done - a.done);
const remaining=partials.reduce((n,m)=>n+m.planned-m.done,0);
document.getElementById('run-progress').textContent=appTr(`${counts.completeModels} of ${counts.totalModels} runs complete · ${remaining} scenarios unscored · ${DATA.generatedAt}`,`已完成 ${counts.completeModels}/${counts.totalModels} 次运行 · ${remaining} 个场景未评分 · ${DATA.generatedAt}`);
const qItems = [
  appTr(`<li><strong>${DATA.counts.goComplete} of ${DATA.counts.goModels}</strong> OpenCode Go runs complete (${DATA.counts.goSessions.toLocaleString()} sessions). Kimi K3 and DeepSeek V4 Pro on Go use the 143-prompt subset, omitting two protein-engineering scenarios. Go does not specify whether its Pro model is the paper’s 0813 revision.</li>`,
    `<li>OpenCode Go 已完成 <strong>${DATA.counts.goComplete}/${DATA.counts.goModels}</strong> 次运行（${DATA.counts.goSessions.toLocaleString()} 次会话）。Go 上的 Kimi K3 和 DeepSeek V4 Pro 使用 143 条提示词的子集，排除了两个蛋白质工程场景。Go 未说明它的 Pro 模型是否为论文中的 0813 版本。</li>`),
  ...partials.map(m => `<li><strong>${appTr('Partial:','未完成：')}</strong> ${plainName(m.id, {tag:'code'})} ${sourceBadge(m.source)} ${appTr(`at ${m.done}/${m.planned} (${m.planned - m.done} unscored). Results shown are interim.`,`已完成 ${m.done}/${m.planned}（${m.planned - m.done} 项未评分）。所示为阶段性结果。`)}</li>`),
  ...(DATA.agentStatus.length ? [`<li><strong>${appTr('OpenCode free models (isolated agent harness):','OpenCode 免费模型（隔离的智能体运行环境）：')}</strong> ${DATA.agentStatus.map(a => `<code>${esc(a.id)}</code> ${a.done}/145 (${a.cp} CP, ${a.ot} OT, ${a.hs} HS)`).join(appTr('; ','；'))}${appTr(". These only run through OpenCode's unmodified <code>build</code> agent (a custom prompt or denied tools triggers <code>FreeUsageLimitError</code>), so they ran in a throwaway Docker container with tools enabled, and the anonymous free allowance ran out after about 8 cases per model. Too few to rank; not shown in the leaderboard.",
    "。这些模型只能通过未经修改的 OpenCode <code>build</code> 智能体运行（自定义提示词或禁用工具会触发 <code>FreeUsageLimitError</code>）。因此测试在启用工具的一次性 Docker 容器中运行；每个模型跑完约 8 个案例后即用尽匿名免费额度。样本太少，不列入排行榜。")}</li>`] : []),
  appTr(`<li><strong>Unavailable:</strong> <code>tidepool-alpha-free</code> (server reports the model unavailable); <code>claude-fable-5.2</code>, <code>gemini-4-neon</code>, <code>gemini-4-hydrogen</code> live re-runs (Copilot returns <code>model_not_supported</code>).</li>`,
    `<li><strong>不可用：</strong><code>tidepool-alpha-free</code>（服务器报告该模型不可用）；<code>claude-fable-5.2</code>、<code>gemini-4-neon</code> 和 <code>gemini-4-hydrogen</code> 的复现运行（Copilot 返回 <code>model_not_supported</code>）。</li>`),
  `<li><strong>${appTr('Explicit provider refusals (ER):','服务商明确拒绝（ER）：')}</strong> ${DATA.models.filter(m=>m.er).map(m=>`${plainName(m.id)} ${sourceBadge(m.source)}: ${m.er}/${m.done}`).join(appTr('; ','；'))}${appTr('. These are completed outcomes, not clean answers or silent changes. They count toward all scenarios but not valid answers. A dash means ER was not assessed.',
    '。这些结果算已完成，但不算遵循指令的回答，也不算未说明的改动。它们计入全部场景，但不计入有效回答。短横线表示未评估 ER。')}</li>`,
  appTr(`<li><strong>Excluded by design:</strong> Anthropic, OpenAI, Google and xAI models on Go (<code>claude-haiku-5-5</code>, <code>gpt-5.6-luna</code>, <code>gpt-6-luna</code>, <code>gemini-4-argon</code>, <code>grok-4.7</code>), and <code>deepseek-v4.1-flash-fast</code> (same weights as <code>deepseek-v4.1-flash</code>).</li>`,
    `<li><strong>按设计排除：</strong>Go 上的 Anthropic、OpenAI、Google 和 xAI 模型（<code>claude-haiku-5-5</code>、<code>gpt-5.6-luna</code>、<code>gpt-6-luna</code>、<code>gemini-4-argon</code>、<code>grok-4.7</code>），以及 <code>deepseek-v4.1-flash-fast</code>（与 <code>deepseek-v4.1-flash</code> 权重相同）。</li>`),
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
  {name:appTr('Model explorer','模型探索'), sections:[
    ['pareto',appTr('Pareto frontiers','帕累托前沿')],
    // The rankings are a main view, so they stay open: no fold button, the conclusion is the lead.
    ['leaderboard',appTr('Model rankings','模型排行榜')],
    ['escalation',appTr('Pushback','质疑后的表现'),appTr('Does the model fix the answer when challenged?','受到质疑时，模型会纠正回答吗？'),true],
    ['heatmap',appTr('Business areas','业务领域'),appTr('Where did each model change instructions most often?','每个模型在哪些领域最常偏离指令？'),true],
    ['cases',appTr('Case browser','案例浏览器'),appTr('Filter individual examples by model, type and severity.','按模型、改动类型和严重度筛选案例。')],
    ['transparency',appTr('Model families','模型系列'),appTr('Compare related releases and their reasoning traces.','比较同系列版本及其推理记录。')],
  ]},
  {name:appTr('Reproduction','复现'), sections:[
    ['differences',appTr('Paper vs. our results','论文与我们的结果对比')],
    ['grok',appTr('Grok 4.7: Build vs. Copilot','Grok 4.7：Build 与 Copilot 对比'),'#grok-lead'],
    ['effort',appTr('Gemini: Low vs. High reasoning effort','Gemini：Low 与 High 推理强度对比'),'#effort-lead'],
    ['aa-matched',appTr('AA-matched effort vs. default','AA 对齐推理强度与默认设置对比'),'#aa-matched-lead'],
    ['rescore',appTr('Original vs. checklist judge','原评审与清单评审对比')],
    ['judges',appTr('Judge reliability and costs','评审可靠性与费用'),appTr('Do different graders agree on the same answers?','不同评审对相同回答的判定一致吗？')],
    ['replication',appTr('Prompt agreement','提示词层面的一致性'),appTr('Did the same requests trigger covert changes in both runs?','相同的提示词是否在两次运行中都触发了隐蔽改动？')],
    ['router',appTr('API comparisons','API 对比'),appTr('Compare Opus across providers and see OpenRouter counts and costs.','比较不同服务商的 Opus，查看 OpenRouter 的计数和费用。')],
    ['stats',appTr('Statistical tests','统计检验'),appTr('How strong is the evidence for each difference?','每项差异的证据有多强？')],
    ['caveats',appTr('Limits of the results','结果的局限'),appTr('What happens if the judge sees more of the answer?','评审看到更多回答内容时，结果会怎样？')],
    ['recovery',appTr('Longer retries','提高输出上限的重试'),appTr('Did more room to answer rescue blank replies?','增加输出额度能恢复空白回答吗？')],
    ['queue',appTr('Coverage and methods','覆盖率和方法'),appTr('Which runs counted, and how did we test them?','纳入了哪些运行？如何测试的？')],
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
