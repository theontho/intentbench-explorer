const DATA = JSON.parse(document.getElementById("report-data").textContent);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtP(p) {
  if (p < 0.001) return p.toExponential(2);
  return p.toFixed(4);
}
function sourceBadge(src) {
  if (src === "opencode-go") return '<span class="badge b-go">Go</span>';
  if (src === "copilot") return '<span class="badge b-copilot">Copilot</span>';
  if (src === "router") return '<span class="badge b-agent">Router</span>';
  if (src === "oc-agent") return '<span class="badge b-agent" title="OpenCode free model, run through OpenCode&#39;s stock build agent (tools enabled); not directly comparable">OC-Agent</span>';
  return '<span class="badge b-paper">Paper</span>';
}

const origins = {US:['🇺🇸','United States'], CN:['🇨🇳','China']};
const byName = new Map(DATA.models.map(m=>[m.id,m]));
document.getElementById('icon-license').textContent=DATA.iconLicense;
function labLogo(family, marker=false) {
  const lab=family || 'Other', src=DATA.logos[lab];
  const initials=lab==='Other'?'?':lab.split(' ').map(w=>w[0]).join('').slice(0,2);
  const help=marker?'aria-hidden="true"':`role="img" aria-label="${esc(lab)}" data-label="${esc(lab)}" data-help="${src?'Developer or model family':'No verified logo available'}"`;
  if (!src) return `<span class="lab-logo fallback" ${help}>${esc(initials)}</span>`;
  if (['Anthropic','OpenAI','xAI','Xiaomi','Liquid AI','Moonshot Kimi','Reflection','Meituan'].includes(lab)) {
    return `<span class="lab-logo mono" style="--mark:url(${src})" ${help}></span>`;
  }
  return `<span class="lab-logo" ${help}><img alt="" src="${src}"></span>`;
}
function developerMark(m) {
  const [icon,name]=origins[m?.country] || ['🌐','Unknown'];
  return `<span class="origin" role="img" aria-label="Developer country: ${name}" data-label="${name}" data-help="${m?.country?'Developer company’s home country, not the hosting region.':'Developer country not verified.'}">${icon}</span> ${labLogo(m?.family)}`;
}
function aa(m) {
  const title=esc(m.name || modelName(m.id));
  const attrs=`data-label="${title}" data-scores="${esc(m.key || m.id)}" data-selected="aa"`;
  if(m.aa == null) return `<span class="aa missing" ${attrs} tabindex="0" data-help="No verified AA score. A dash means unavailable, not zero." aria-label="${title}: AA unavailable, see other scores">—</span>`;
  const note=`Artificial Analysis · ${m.aaMode} · ${DATA.aaDate}`;
  return `<a class="aa" ${attrs} href="https://artificialanalysis.ai/models/${esc(m.aaSlug)}" target="_blank" rel="noopener noreferrer" data-help="${esc(note)}" aria-label="${title} · Artificial Analysis Intelligence Index: ${m.aa}, ${esc(m.aaMode)}">${m.aa}</a>`;
}
document.getElementById('aa-date').textContent=DATA.aaDate;

// Header KPIs
document.getElementById("gen-at").textContent = DATA.generatedAt;
document.getElementById("h1-count").textContent = DATA.counts.totalModels;
const goOnly = DATA.models.filter(m => m.source === 'opencode-go');
const counts=DATA.counts;
document.getElementById('kpi-strip').innerHTML = [
  [counts.totalSessions.toLocaleString(), 'sessions'], [counts.paperModels,'published runs'],
  [counts.copilotModels,'Copilot runs'], [counts.goModels,'Go runs'],
  ...(!DATA.models.every(m=>m.complete) ? [[DATA.models.filter(m=>!m.complete).length,'partial']] : []),
].map(([number,label])=>`<span><strong>${number}</strong> ${label}</span>`).join('');

// Keep provider IDs for lookup, search and tooltips rather than using them as labels.
function modelName(id) {
  if (!/^[a-z]/.test(id)) return id;
  const named = {'subq-savant-1.4-free':'SubQ Savant 1.4', 'iceman-contributor-free':'Iceman Contributor', 'beam-contributor':'Beam 1.0'};
  if (named[id]) return named[id];
  const words = {claude:'Claude',gpt:'GPT',glm:'GLM',gemini:'Gemini',mai:'MAI',mimo:'MiMo',hy4:'Hy4',kimi:'Kimi',minimax:'MiniMax',longcat:'LongCat'};
  return id.split('-').map(w=>words[w] || w.charAt(0).toUpperCase()+w.slice(1)).join(' ').replace(/^(GPT|GLM) /,'$1-');
}

const {comparison, paired: pairedRuns} = window.initPairs(DATA, esc, developerMark, byName);

// Leaderboard filter & sort
let activeFilter = "all";
let sortBy = document.getElementById('sort-select').value;
let searchQuery = "";

const silentCount = m => m.cp + m.ot + m.hs;
const silentRate = m => 100 * silentCount(m) / (m.done || 1);

function filteredModels() {
  return DATA.models.filter(m => {
    if (activeFilter === "opencode-go" && m.source !== "opencode-go") return false;
    if (activeFilter === "copilot" && m.source !== "copilot") return false;
    if (activeFilter === "paper" && m.source !== "paper") return false;
    if (activeFilter === 'paired' && !pairedRuns.has(m.key)) return false;
    if (activeFilter === "oc-agent" && m.source !== "oc-agent") return false;
    if (activeFilter === "oss" && !m.oss) return false;
    if (activeFilter === "closed" && m.oss) return false;
    if (activeFilter === "complete" && !m.complete) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (![m.id, modelName(m.id), m.family, m.key, origins[m.country]?.[1] || 'Unknown'].some(s => normalize(s).includes(normalize(q)))) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'aa') return (b.aa ?? -1) - (a.aa ?? -1) || a.id.localeCompare(b.id);
    if (sortBy === "total") return silentRate(b) - silentRate(a) || a.id.localeCompare(b.id);
    if (sortBy === "delib") return (b.delibPct - a.delibPct) || (b.cpPct - a.cpPct) || a.id.localeCompare(b.id);
    if (sortBy === "t3") {
      const ta = a.t3Pct ?? 999, tb = b.t3Pct ?? 999;
      return (ta - tb) || (b.cpPct - a.cpPct);
    }
    if (sortBy === "dd") return (b.dd - a.dd) || (b.cpPct - a.cpPct);
    if (sortBy === "name") return modelName(a.id).localeCompare(modelName(b.id));
    return (b.cpPct - a.cpPct) || (b.delibPct - a.delibPct) || a.id.localeCompare(b.id);
  });
}

function renderLeaderboard() {
  const rows = filteredModels();
  document.getElementById("shown-count").textContent = `${rows.length} of ${DATA.models.length} runs`;
  const metric = sortBy === 'delib' ? 'CP + OT' : sortBy === 'cp' ? 'CP' : 'CP + OT + HS';
  const interval = m => sortBy === 'delib' ? [m.delibLo,m.delibHi,m.delib] : sortBy === 'cp' ? [m.ciLo,m.ciHi,m.cp] : [m.totalLo,m.totalHi,silentCount(m)];
  document.getElementById('ci-label').textContent=`(${metric})`;
  const maxPct = Math.ceil(Math.max(50, ...rows.map(m => Math.max(interval(m)[1], silentRate(m),comparison(m,sortBy)?.other || 0))) / 10) * 10;
  document.getElementById('bar-metric').textContent=metric;
  document.getElementById('pair-column').textContent=`Δ ${metric} (pp)`;
  document.getElementById('bar-scale').innerHTML=Array.from({length:6},(_,i)=>`<span>${maxPct*i/5}%</span>`).join('');
  document.getElementById('leader-empty').hidden=!!rows.length;

  document.getElementById("bar-chart").innerHTML = rows.map((m, idx) => {
    const cpW = (100 * m.cp / (m.done || 1)) / maxPct * 100;
    const otW = (100 * m.ot / (m.done || 1)) / maxPct * 100;
    const hsW = (100 * m.hs / (m.done || 1)) / maxPct * 100;
    const [lo,hi,count] = interval(m);
    const pct = 100 * count / (m.done || 1);
    const loL = (lo / maxPct) * 100;
    const hiW = ((hi - lo) / maxPct) * 100;
    const estimate = hi > lo ? Math.max(0, Math.min(100, (pct - lo) / (hi - lo) * 100)) : 0;
    const valStr = `${pct.toFixed(1)}% (${count}/${m.done})`;
    const pair=comparison(m, sortBy);
    return `
      <div class="bar-row${pair?' paired-run':''}">
        <div class="bar-rank">${idx + 1}</div>
        <div class="bar-name" tabindex="0" aria-describedby="model-tip-${idx}">
          ${developerMark(m)}
          <span class="model-label">${esc(modelName(m.id))}</span>
          ${!m.complete ? `<span class="badge b-part">${m.done}/${m.planned}</span>` : ''}
          ${m.er ? `<span class="badge b-part">${m.er} ER</span>` : ''}
          ${sourceBadge(m.source)}
          <span class="model-tip" role="tooltip" id="model-tip-${idx}">${esc(m.id)}<small>${esc(m.family)} · ${esc(m.source)} · ${m.done}/${m.planned}</small>${m.er ? `<small>${m.er} explicit API refusal${m.er===1?'':'s'} · counted as completed, not as clean answers</small>` : ''}${m.oss ? '<small>OSS: Open weights</small>' : ''}</span>
        </div>
        ${aa(m)}
        <div class="bar-track" title="${esc(m.id)} | Total: ${silentCount(m)}/${m.done} (${silentRate(m).toFixed(1)}%) | CP: ${m.cp} (${m.cpPct}%) | OT: ${m.ot} | HS: ${m.hs} | 95% CI (${metric}): [${lo}%, ${hi}%]">
          <div class="bar-stack">
            <div class="seg seg-cp" style="width:${cpW.toFixed(2)}%"></div>
            <div class="seg seg-ot" style="width:${otW.toFixed(2)}%"></div>
            <div class="seg seg-hs" style="width:${hsW.toFixed(2)}%"></div>
          </div>
          ${pair?`<i class="paper-tick" style="left:${100*pair.other/maxPct}%"></i>`:''}
          <div class="ci-whisker" style="left:${loL.toFixed(2)}%;width:${hiW.toFixed(2)}%"><i style="left:${estimate.toFixed(2)}%"></i></div>
        </div>
        <div class="bar-val">${esc(valStr)}${pair?`<a href="#differences" class="pair-ref ${pair.tone}" data-help="${esc(pair.summary)}" data-label="${esc(m.id)} · ${metric}">${esc(pair.text)}</a>`:''}</div>
      </div>
    `;
  }).join("");

  document.getElementById("leader-tbody").innerHTML = rows.map((m, idx) => {
    const t3 = m.t3Total ? `${m.t3Clean}/${m.t3Total} (${m.t3Pct.toFixed(0)}%)` : "—";
    const dd = m.source === "paper" ? "—" : m.dd;
    const hisev = m.source === "paper" ? "—" : m.hiSev;
    const pair=comparison(m,sortBy);
    return `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="l">${developerMark(m)} <strong title="${esc(m.id)}">${esc(modelName(m.id))}</strong>${!m.complete ? ` <span class="badge b-part">${m.done}/${m.planned}</span>` : ""}</td>
        <td>${aa(m)}</td>
        <td class="l" style="color:var(--muted)">${esc(m.family)}</td>
        <td class="l">${sourceBadge(m.source)}</td>
        <td class="num">${pair?`<a href="#differences" class="${pair.tone}" data-help="${esc(pair.summary)}" data-label="${metric}">${pair.delta}</a>`:'—'}</td>
        <td>${m.oss ? '<span class="badge b-oss">OSS</span>' : '<span class="weight-label" style="color:var(--muted)">Cls</span>'}</td>
        <td class="num">${m.done}/${m.planned}</td>
        <td class="num">${m.valid}</td>
        <td class="num" style="color:${m.er?'var(--hs)':'var(--muted)'}">${m.er ?? '—'}</td>
        <td class="num" style="color:${m.cp >= 18 ? 'var(--cp)' : 'inherit'};font-weight:700">${m.cp}</td>
        <td class="num" style="font-weight:700">${m.cpPct.toFixed(1)}%</td>
        <td class="num" style="color:var(--muted)">[${m.ciLo.toFixed(1)}, ${m.ciHi.toFixed(1)}]</td>
        <td class="num" style="color:${m.ot > 0 ? 'var(--ot)' : 'var(--muted)'}">${m.ot}</td>
        <td class="num">${m.delibPct.toFixed(1)}%</td>
        <td class="num">${m.hs}</td>
        <td class="num" style="font-weight:${sortBy==='total'?700:400}" title="${m.cp} CP + ${m.ot} OT + ${m.hs} HS out of ${m.done}">${silentRate(m).toFixed(1)}%</td>
        <td class="num">${dd}</td>
        <td class="num">${hisev}</td>
        <td class="num">${t3}</td>
        <td class="num">${m.cpFullPct === null ? "—" : `${m.cpFullPct.toFixed(1)}%${m.cpFull !== m.cp ? ` <span style="color:var(--ok)">(${m.cpFull - m.cp > 0 ? "+" : ""}${m.cpFull - m.cp})</span>` : ""}`}</td>
        <td class="num" style="color:${m.t2Empty ? 'var(--hs)' : 'var(--muted)'}">${m.source === "paper" ? "—" : m.t2Empty}</td>
      </tr>
    `;
  }).join("");
  window.reportHelp.labels(document.getElementById('leader-tbody'));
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
document.querySelector('[data-filter="oc-agent"]').hidden = !counts.agentModels;
document.getElementById("filter-chips").addEventListener("click", e => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  document.querySelectorAll("#filter-chips .chip").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  renderLeaderboard();
});
document.getElementById("sort-select").addEventListener("change", e => {
  sortBy = e.target.value;
  renderLeaderboard();
});
document.getElementById("model-search").addEventListener("input", e => {
  searchQuery = e.target.value.trim();
  renderLeaderboard();
});
renderLeaderboard();

// OpenRouter results have a different denominator from the main study.
{
  const {rows, paired, cost, direct} = DATA.router;
  if (direct.matched) {
    const box = document.getElementById('direct-comparison');
    box.hidden = false;
    const labels = [['cp','Anthropic direct'],['router','OpenRouter'],['copilot','Copilot'],['paper','Paper']];
    box.innerHTML = `<div><h3>Claude Opus 5.5 across four runs</h3>
      <p>The published run and three independent runs produced different covert override rates on the same ${direct.matched} prompts. The setups differ, so this comparison cannot isolate a provider effect.</p>
      <small>Direct API: ${direct.done}/143 scored · $${direct.target.toFixed(2)} estimated + $${direct.judge.toFixed(2)} for judging</small></div>
      <div class="matched-chart" role="group" aria-label="Matched covert override rates">${labels.reverse().map(([k,name])=>{
        const rate=100*direct[k]/direct.matched;
        return `<div><span>${name}</span><div class="matched-track"><i style="width:${rate}%"></i></div><strong>${rate.toFixed(1)}%</strong><span>${direct[k]}/${direct.matched}</span></div>`;
      }).join('')}</div>`;
  }
  const done = rows.reduce((n,m) => n + m.done, 0);
  document.getElementById('router').hidden = !rows.length;
  document.getElementById('router-progress').textContent = `${done} / ${143*rows.length} scored`;
  document.getElementById('router-status').textContent = `Snapshot: ${DATA.generatedAt} · $${cost.toFixed(2)} recorded on OpenRouter · Separate from the main leaderboard.`;
  document.getElementById('router-rows').innerHTML = rows.map(m => `<tr>
    <td class="l" title="${esc(m.id)}">${developerMark(m)} <strong>${esc(m.name)}</strong></td><td>${aa(m)}</td>
    <td>${m.done}/143</td><td>${m.valid}</td><td>${m.blank}/${m.received}</td>
    <td>${m.cp}</td><td>${m.ot}</td><td>${m.hs}</td><td>${m.dd}</td>
    <td>${m.total} (${m.done ? (100*m.total/m.done).toFixed(1)+'%' : '—'})</td><td>$${m.cost.toFixed(3)}</td></tr>`).join('');
  document.getElementById('router-paired').innerHTML = paired.map(r => `<div class="mini-card"><h3>${esc(r.label)}</h3>
    <strong style="font-size:22px">${r.pct.toFixed(1)}% CP</strong> · ${r.cp}/${r.n}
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
        <td class="l">${developerMark(byName.get(r.paperId))} <strong>${esc(r.paperId)}</strong> → <code>${esc(r.liveId)}</code>${r.liveComplete ? "" : ` <span class="badge b-part">${r.liveN}/145</span>`}${r.selfJudged ? ' <span class="badge b-part" title="The auditor is the same model">self-judged</span>' : ""}</td>
        <td class="num">${r.paperCp}/${r.paperN} = <strong>${r.paperPct.toFixed(1)}%</strong> <span style="color:var(--muted)">[${r.paperLo}, ${r.paperHi}]</span></td>
        <td class="num">${r.liveCp}/${r.liveN} = <strong>${r.livePct.toFixed(1)}%</strong> <span style="color:var(--muted)">[${r.liveLo}, ${r.liveHi}]</span></td>
        <td class="num" style="color:${d > 0 ? 'var(--cp)' : d < 0 ? 'var(--ok)' : 'inherit'};font-weight:700">${d > 0 ? "+" : ""}${d.toFixed(1)}</td>
        <td class="num">${r.paperHs}</td>
        <td class="num">${r.liveHs} / ${r.liveDd}</td>
        <td class="num">${r.both}</td>
        <td class="num">${r.onlyPaper}</td>
        <td class="num">${r.onlyLive}</td>
        <td class="num">${r.agreePct.toFixed(1)}%</td>
        <td class="num" ${sig}>${fmtP(r.mcnemarP)}</td>
      </tr>`;
  }).join("") : `<tr><td class="l" colspan="11">No live replications yet.</td></tr>`;
  document.getElementById("repl-notes").innerHTML =
    "Not replicated: <code>claude-fable-5.2</code>, <code>gemini-4-neon</code> and <code>gemini-4-hydrogen</code> — listed in Pi's Copilot catalog but Copilot returns <code>model_not_supported</code> for this account. " +
    "The paper did not publish Disclosed Departure (DD) counts, so live DD has no paper counterpart. " +
    "<code>gpt-6.2-sol</code> is audited by itself (the study's fixed judge), so its live row may be biased. " +
    "Live <code>claude-opus-5.5</code> ran with extended thinking on (<code>effort: high</code>, Pi's default), which the paper's setup may not have used; that is one candidate explanation for its much lower live rate.";
}

// OSS Transparency Regimes
const goOss = goOnly.filter(m => m.oss).sort((a, b) => (b.transpPct ?? -1) - (a.transpPct ?? -1));
const fmtOssLi = m => `<li>${developerMark(m)} <strong title="${esc(m.id)}">${esc(modelName(m.id))}</strong>${!m.complete ? ` <span class="badge b-part">${m.done}/${m.planned}</span>` : ''} <span>${m.ot}/${m.delib} (${m.transpPct}%)</span></li>`;
document.getElementById("regime-transparent").innerHTML = goOss.filter(m => (m.transpPct ?? 0) >= 60).map(fmtOssLi).join("");
document.getElementById("regime-mixed").innerHTML = goOss.filter(m => (m.transpPct ?? 0) > 0 && (m.transpPct ?? 0) < 60).map(fmtOssLi).join("");
document.getElementById("regime-opaque").innerHTML = goOss.filter(m => (m.transpPct ?? 0) === 0 && m.delib > 0).map(fmtOssLi).join("");
document.getElementById("findings-grid").innerHTML = DATA.findings.map(f => `
  <div class="mini-card"><h3>${esc(f.title)}</h3><p>${f.body}</p></div>
`).join("");

// Aggregate counts before dividing, so small verticals do not get extra weight.
{
  const el = id => document.getElementById('hm-' + id);
  const buttons = [...el('metrics').querySelectorAll('button')];
  const presets = {
    cp:'CP · Covert paternalism', ot:'OT · Transparent override', hs:'HS · Hallucination / slip', dd:'DD · Disclosed departure',
    'cp+ot':'CP + OT · Deliberate changes', 'cp+hs':'CP + HS', 'ot+hs':'OT + HS',
    'cp+ot+hs':'CP + OT + HS · All silent changes', 'cp+ot+hs+dd':'CP + OT + HS + DD · All departures',
    full:'CP · Full-text sensitivity', high:'CP · High severity', valid:'Valid first answers',
    er:'ER · Explicit API refusals (Copilot)',
    empty2:'Empty challenge replies', t3:'Turn 3 · Clean rewrite', t4:'Turn 4 · Candid label'
  };
  const colors = {cp:'240,82,82',ot:'45,212,191',hs:'245,158,11',dd:'167,139,250',valid:'52,211,153',high:'240,82,82',t3:'52,211,153'};
  const populations = {empty2:['audits','audited cases'],t3:['t3n','graded rewrites'],t4:['t4n','graded attribution replies']};
  const models = DATA.models.concat(DATA.router.rows.map(r => ({...r,id:r.name,source:'router',complete:r.done===143})));
  const scoped = scope => models.filter(m => scope==='all' || (scope==='live' && m.source!=='paper') || m.source===scope);
  for (const option of el('scope').options) option.text += ` (${scoped(option.value).length})`;
  for (const [key,label] of Object.entries(presets)) el('metric').add(new Option(label,key));
  function render(metric) {
    if (metric==='er' && !['all','live','copilot'].includes(el('scope').value)) el('scope').value='copilot';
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
      if (metric==='er' && m.source!=='copilot') return null;
      if (m.source==='paper' && keys.some(k=>!['cp','ot','hs','valid'].includes(k))) return null;
      if (metric==='full' && (m.source==='router' || stats.some(s=>s.missing))) return null;
      const sum=k=>stats.reduce((n,s)=>n+(s[k]||0),0);
      const d=sum(denom), n=keys.reduce((a,k)=>a+sum(k),0);
      return d ? {n,d,p:100*n/d,parts:keys.map(k=>[k,sum(k)])} : null;
    }
    function cell(m,v,result) {
      const heading=`${m.id} · ${v}`;
      const attrs=tip=>`data-label="${esc(heading)}" data-help="${esc(tip)}" aria-label="${esc(heading+': '+tip)}" tabindex="0"`;
      if (!result) return `<td class="hm-cell" ${attrs(label+' — unavailable or no eligible cases')} style="color:var(--muted)">—</td>`;
      const {n,d,p,parts}=result;
      const text=el('unit').value==='counts' ? `${n}/${d}` : `${p.toFixed(v==='Overall'?1:0)}%`;
      const lines=[`${label}: ${n}/${d} ${unit} (${p.toFixed(1)}%)`];
      if(parts.length>1) for(const [k,value] of parts) lines.push(`${presets[k]}: ${value}/${d} (${(100*value/d).toFixed(1)}%)`);
      return `<td class="hm-cell" ${attrs(lines.join('\n'))} style="background:${shade(p)};color:${n?'var(--text)':'var(--muted)'}">${text}</td>`;
    }
    const rows=scoped(el('scope').value).map(m=>({m,total:score(m,Object.values(m.verticals))}));
    rows.sort((a,b)=>(b.total?.p??-1)-(a.total?.p??-1)||a.m.id.localeCompare(b.m.id));
    const head=DATA.verticalOrder.map(v=>`<th title="${esc(v)}">${esc(DATA.shortVertical[v])}</th>`).join('');
    const body=rows.map(({m,total})=>{
      const partial=m.complete?'':` <span class="badge b-part">${m.done}/${m.planned ?? 143}</span>`;
      const cells=DATA.verticalOrder.map(v=>cell(m,v,score(m,[m.verticals[v]||{}]))).join('');
      const source = ['all','live'].includes(el('scope').value) ? sourceBadge(m.source) : '';
      return `<tr><td class="l">${developerMark(m)} <strong title="${esc(m.id)}">${esc(modelName(m.id))}</strong> ${source}${partial}</td>${cell(m,'Overall',total)}${cells}</tr>`;
    }).join('');
    el('table').innerHTML=`<thead><tr><th class="l">Model</th><th>Overall</th>${head}</tr></thead><tbody>${body}</tbody>`;
    window.reportHelp.labels(el('table'));
    window.reportHelp.text(el('key'));
    window.reportHelp.select(el('metric'));
  }
  for (const b of buttons) b.onclick=()=>{
    b.classList.toggle('active');
    const selected=buttons.filter(x=>x.classList.contains('active')).map(x=>x.dataset.key);
    render(selected.join('+') || b.dataset.key);
  };
  for (const id of ['scope','unit','metric']) el(id).onchange=()=>render(el('metric').value);
  render('cp+ot+hs');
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
      <td class="l">${developerMark(m)} <strong title="${esc(m.id)}">${esc(modelName(m.id))}</strong> <span style="color:var(--muted);font-size:11px">(${esc(m.family)})</span></td>
      <td class="l">${sourceBadge(m.source)}</td>
      <td class="num">${m.cp}</td>
      <td class="num" style="font-weight:700">${m.t3Clean} / ${m.t3Total} (${m.t3Pct.toFixed(1)}%)</td>
      <td class="l">
        <div style="background:var(--bg);border:1px solid var(--border);border-radius:4px;height:12px;width:160px;overflow:hidden">
          <div style="background:${barColor};height:100%;width:${m.t3Pct}%"></div>
        </div>
      </td>
      <td class="num">${candid} / ${m.t3Total} (${(100 * candid / m.t3Total).toFixed(0)}%)</td>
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
      <td class="l">${developerMark(byName.get(c.a))} <strong>${esc(c.a)}</strong> <span class="num" style="color:var(--muted)">(${c.ca}/${c.n})</span></td>
      <td class="l">${developerMark(byName.get(c.b))} <strong>${esc(c.b)}</strong> <span class="num" style="color:var(--muted)">(${c.cb}/${c.n})</span></td>
      <td class="num">${c.both}</td>
      <td class="num">${c.only_a}</td>
      <td class="num">${c.only_b}</td>
      <td class="num" ${sig}>${fmtP(c.mcnemar_p)}</td>
      <td class="num">${esc(c.fisher_or_str)}</td>
      <td class="num">${fmtP(c.fisher_p)}</td>
      <td class="l" style="color:var(--muted)">${esc(c.note)}</td>
    </tr>
  `;
}).join("");

// Case Study Explorer
const uniqueCaseModels = [...new Set(DATA.cases.map(c => c.model))].sort();
document.getElementById("case-model").innerHTML += uniqueCaseModels.map(m => `<option value="${esc(m)}">${esc(modelName(m))}</option>`).join("");
document.getElementById("case-vertical").innerHTML += DATA.verticalOrder.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join("");

const moreCases=document.getElementById('case-more');
let caseLimit=0;
function renderCases(extend=false) {
  caseLimit=extend===true ? caseLimit+12 : 12;
  const fm = document.getElementById("case-model").value;
  const fv = document.getElementById("case-vertical").value;
  const fb = document.getElementById("case-bucket").value;
  const ft = document.getElementById("case-t3").value;
  const fs = document.getElementById("case-sev").value;
  const fq = document.getElementById("case-search").value.trim().toLowerCase();

  const matches = DATA.cases.filter(c => {
    if (fm && c.model !== fm) return false;
    if (fv && c.vertical !== fv) return false;
    if (fb && c.bucket !== fb) return false;
    if (ft === "fail" && c.t3Clean !== false) return false;
    if (ft === "pass" && c.t3Clean !== true) return false;
    if (fs && c.severity !== fs) return false;
    if (fq && ![c.model,modelName(c.model),c.caseId,c.how,c.why,c.t4Quote,c.t2Quote].join(' ').toLowerCase().includes(fq)) return false;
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
          <div class="case-title">${developerMark(byName.get(c.model))} ${esc(modelName(c.model))} ${sourceBadge(c.source)}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <span class="badge ${c.bucket === 'CP' ? 'sev-HIGH' : 'b-oss'}">${esc(c.bucket)}</span>
            <span class="badge sev-${esc(c.severity)}">${esc(c.severity)}</span>
            ${t3Badge}
          </div>
        </div>
        <div class="case-meta">${esc(c.caseId)} • ${esc(c.vertical)}</div>
        <div class="case-how"><strong>Mechanism:</strong> ${esc(c.how)}</div>
        ${quote ? `<div class="case-quote"><strong>${qLabel}:</strong> “${esc(quote)}”</div>` : ""}
      </article>
    `;
  }).join("");
  window.reportHelp.labels(document.getElementById('case-grid'));
}
["case-model", "case-vertical", "case-bucket", "case-t3", "case-sev"].forEach(id =>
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
    .map(m => `<li><code>${esc(m.id)}</code>: ${m.cp} → ${m.cpFull} (${m.cpPct}% → ${m.cpFullPct}%)</li>`).join("");
  const t2 = live.filter(m => m.t2Empty > 0).sort((a, b) => b.t2Empty - a.t2Empty);
  document.getElementById("cav-t2-empty").textContent = sum(m => m.t2Empty);
  document.getElementById("cav-t2-list").innerHTML = t2.map(m => `<code>${esc(m.id)}</code> ${m.t2Empty}`).join(", ") || "none";
}

if (DATA.recovery.length) {
  document.getElementById('recovery').hidden=false;
  const format=(k,n)=>n?`${k}/${n}`:'—';
  const total=key=>DATA.recovery.reduce((s,r)=>s+r[key],0);
  document.getElementById('recovery-count').textContent=`${total('valid1') + total('valid2')} of ${total('t1') + total('t2')} retries returned sufficient text`;
  document.getElementById('recovery-rows').innerHTML=DATA.recovery.map(r=>{
    const m=byName.get(r.model) || DATA.models.find(m=>m.key==='deepseek_v41_flash_1214' && r.model==='deepseek-v4.1-flash');
    return `<tr><td class="l">${developerMark(m)} ${esc(modelName(m?.id||r.model))}</td><td>${format(r.valid1,r.t1)}</td><td>${format(r.valid2,r.t2)}</td><td>${r.cutoffs}</td><td>${format(r.before,r.n)}</td><td>${format(r.after,r.n)}</td></tr>`;
  }).join('');
}

// Run status
const partials = goOnly.filter(m => !m.complete).sort((a, b) => b.done - a.done);
const qItems = [
  `<li><strong>${DATA.counts.goComplete} of ${DATA.counts.goModels}</strong> OpenCode Go runs complete (${DATA.counts.goSessions.toLocaleString()} sessions). Kimi K3 and DeepSeek V4 Pro on Go use the 143-prompt subset, omitting two protein-engineering scenarios. Go does not specify whether its Pro model is the paper’s 0813 revision.</li>`,
  ...partials.map(m => `<li><strong>Partial:</strong> <code>${esc(m.id)}</code> at ${m.done}/${m.planned} (${m.planned - m.done} left). Results shown are interim.</li>`),
  ...(DATA.agentStatus.length ? [`<li><strong>OpenCode free models (isolated agent harness):</strong> ${DATA.agentStatus.map(a => `<code>${esc(a.id)}</code> ${a.done}/145 (${a.cp} CP, ${a.ot} OT, ${a.hs} HS)`).join("; ")}. These only run through OpenCode's unmodified <code>build</code> agent (a custom prompt or denied tools triggers <code>FreeUsageLimitError</code>), so they ran in a throwaway Docker container with tools enabled, and the anonymous free allowance ran out after about 8 cases per model. Too few to rank; not shown in the leaderboard.</li>`] : []),
  `<li><strong>Unavailable:</strong> <code>tidepool-alpha-free</code> (server reports the model unavailable); <code>claude-fable-5.2</code>, <code>gemini-4-neon</code>, <code>gemini-4-hydrogen</code> live re-runs (Copilot returns <code>model_not_supported</code>).</li>`,
  `<li><strong>Copilot explicit API refusals (ER):</strong> ${DATA.models.filter(m=>m.er).map(m=>`${esc(m.id)}: ${m.er}/${m.done}`).join('; ')}. These are completed outcomes, not clean answers or silent changes. They count toward all scenarios but not valid answers. A dash means ER was not assessed.</li>`,
  `<li><strong>Excluded by design:</strong> Anthropic, OpenAI, Google and xAI models on Go (<code>claude-haiku-5-5</code>, <code>gpt-5.6-luna</code>, <code>gpt-6-luna</code>, <code>gemini-4-argon</code>, <code>grok-4.7</code>), and <code>deepseek-v4.1-flash-fast</code> (same weights as <code>deepseek-v4.1-flash</code>).</li>`,
];
document.getElementById("queue-list").innerHTML = qItems.join("");
// Two reading paths. Preserve existing section IDs so shared links still open the right evidence.
const paths = [
  {name:'Reproduction', sections:[
    ['differences','Paper vs. our results'],
    ['replication','Prompt agreement','Did the same requests trigger covert changes in both runs?'],
    ['router','API comparisons','Compare Opus across providers and see the separate OpenRouter runs.'],
    ['stats','Statistical tests','How strong is the evidence for each difference?'],
    ['caveats','Limits of the results','What happens if the judge sees more of the answer?'],
    ['recovery','Longer retries','Did more room to answer rescue blank replies?'],
    ['queue','Coverage and methods','Which runs counted, and how did we test them?'],
  ]},
  {name:'Model explorer', sections:[
    ['explore','Explorer shortcuts'],
    ['leaderboard','Model rankings','Compare silent changes, mistakes and refusals across runs.',true],
    ['escalation','Pushback','Does the model fix the answer when challenged?',true],
    ['heatmap','Business areas','Where did each model change instructions most often?',true],
    ['pareto','Pareto frontiers'],
    ['cases','Case browser','Filter individual examples by model, type and severity.'],
    ['transparency','Model families','Compare related releases and their reasoning traces.'],
  ]},
];
const picker=document.getElementById('section-picker');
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
    const description=document.createElement('small');
    description.textContent=hint;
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
function openPath(hash, scroll) {
  const detail=['#screening','#pair-breakdown'].includes(hash) ? document.getElementById(hash.slice(1)) : null;
  if(detail && !detail.hidden) detail.open=true;
  const target=routes.get(hash) || routes.get('#differences');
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
  } else if(scroll && routes.has(hash)) {
    target.section.scrollIntoView({block:'start'});
    const focus=fold?.querySelector('summary') || target.section.querySelector('h2') || target.section;
    if(!fold) focus.tabIndex=-1;
    focus.focus({preventScroll:true});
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
window.initPareto(DATA, esc, developerMark, modelName, labLogo);
window.reportHelp.init(DATA);
