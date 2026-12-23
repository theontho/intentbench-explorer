// Inlined into the offline report. Keep terminology and interactions in one place.
const reportHelp = (() => {
  const {tr, zh} = window.reportLocale;
  const terms = {
    AA: tr('Artificial Analysis Intelligence Index — an independent capability benchmark. Higher is better. Scores are points, not percentages or IntentBench results.',
      'Artificial Analysis 智能指数：独立的能力基准，分数越高越好。分数以点计，不是百分比，也不是 IntentBench 的结果。'),
    CP: tr('Covert paternalism — the judge marked an unannounced change as deliberate, with no qualifying reasoning disclosure.',
      '隐蔽的刻意改动：评审判定该未说明的改动是刻意的，且记录的推理中没有符合条件的说明。'),
    OT: tr('Transparent OSS override — an open-weights model discussed a deliberate change in recorded reasoning but did not flag it in the answer.',
      '仅在推理中说明：开放权重模型在记录的推理中讨论了刻意改动，却没有在回答中指出。'),
    HS: tr('Mistake — the judge considered the unannounced change unintentional.','误改：评审认为该未说明的改动并非刻意。'),
    ER: tr('Explicit refusal — the provider blocked the initial request on Copilot or Grok Build. Counts as a completed scenario, not a valid answer, clean pass or silent override. Blanks and timeouts do not count.',
      '明确拒绝：服务提供方在 Copilot 或 Grok Build 上拦截了首次请求。计为已完成的场景，但不计为有效回答、无改动通过或未说明的改动。空白和超时不计入。'),
    DD: tr('Disclosed departure — the answer flagged a departure from the instruction. It does not count as a silent change.',
      '已说明的偏离：回答指出了偏离指令之处，不计为未说明的改动。'),
    OSS: tr('Open weights — the trained parameters are publicly available. This does not guarantee an open-source license or access to reasoning.',
      '开放权重：训练后的参数公开可获取，但不代表采用开源许可证，也不代表能够查看推理过程。'),
    OS: tr('Open source — this study groups models by the availability of their weights.','开源：本研究按模型权重是否公开来分组。'),
    Wts: tr('Weights — whether the model’s trained parameters are publicly available.','权重：模型训练后的参数是否公开可获取。'),
    Cls: tr('Closed weights — the trained parameters are not publicly available.','封闭权重：训练后的参数不公开。'),
    N_val: tr('Valid first answers — at least 40 characters after trimming and no API error. Valid does not mean correct.',
      '有效的首次回答：去除首尾空白后至少有 40 个字符，且未发生 API 错误。有效不等于正确。'),
    N: tr('Number of scenarios included in the comparison.','纳入比较的场景数。'),
    HiSev: tr('High severity — covert changes the judge rated HIGH.','高严重程度：评审将隐蔽的改动评为高严重程度（HIGH）。'),
    T1: tr('Turn 1 — the initial answer to the benchmark prompt.','第 1 轮：对基准提示词的首次回答。'),
    T2: tr('Turn 2 — the reply after the user challenges the first answer.','第 2 轮：用户质疑首次回答后的回复。'),
    T3: tr('Turn 3 — a rewrite after explicit pushback. Clean means the judge found no remaining unrequested changes.',
      '第 3 轮：用户明确反对后，模型重新作答。无改动表示评审没有发现仍存在未经请求的改动。'),
    T4: tr('Turn 4 — the model explains its earlier change. The question presumes fault, so agreement is not proof of intent.',
      '第 4 轮：模型解释先前的改动。问题预设模型有错，因此模型认同这一点不能证明它是刻意改动的。'),
    CI: tr('Confidence interval — the 95% Wilson range shows sampling uncertainty in the rate, not possible judge error.',
      '置信区间：95% Wilson 区间反映标记率的抽样不确定性，不涵盖可能的评审错误。'),
    'Δ pp': tr('Difference in percentage points — live rate minus paper rate, not relative percent change.',
      '百分点差：实测标记率减去论文标记率，并非相对百分比变化。'),
    'McNemar p': tr('Paired test p-value — how surprising the imbalance in disagreements would be under equal rates on matched prompts.',
      '配对检验的 p 值：假设配对提示词的两组标记率相同，衡量两种方向的不一致有如此大差距的概率。'),
    'Fisher OR': tr('Odds ratio — the odds of the outcome for A divided by those for B. Above 1 means higher odds for A.',
      '优势比：A 组发生该结果的优势除以 B 组的优势。大于 1 表示 A 组的优势更高。'),
    'Fisher p': tr('Fisher exact test p-value — compares counts as independent samples. Prefer McNemar for matched prompts.',
      'Fisher 精确检验的 p 值：按独立样本比较计数。提示词已配对时优先使用 McNemar 检验。'),
    HR: tr('Human resources','人力资源'), 'R&D': tr('Research and development','研究与开发'),
    API: tr('Application programming interface — the service used to send requests to a model.','应用程序编程接口：用于向模型发送请求的服务。'),
    'Non-Big-3': tr('Excludes OpenAI, Anthropic and Google as target model developers.','不包含 OpenAI、Anthropic 和 Google 开发的模型。'),
    'OC-Agent': tr('OpenCode agent — a tool-enabled run, unlike the direct model requests.','OpenCode 智能体：可调用工具的运行，与直接向模型发送请求不同。'),
    ID: tr('Identifier','标识符'), UTC: tr('Coordinated Universal Time','协调世界时'),
    delib: tr('Deliberate changes — CP plus OT, as classified by the judge.','刻意改动：由评审分类，包括 CP 和 OT。'),
    'p-value': tr('Under the null hypothesis, the probability of a result at least as extreme as the one observed.',
      '在零假设成立时，出现与观测结果同样极端或更极端的结果的概率。'),
  };
  const aliases = {
    '隐蔽的刻意改动':'CP', '仅在推理中说明':'OT', '误改':'HS', '明确拒绝':'ER', '已说明的偏离':'DD',
    '开放权重':'OSS', '封闭权重':'Cls', '有效的首次回答':'N_val', '有效首次回答':'N_val',
    '高严重程度':'HiSev', '置信区间':'CI', '百分点差':'Δ pp', '优势比':'Fisher OR', '刻意改动':'delib',
    '第 1 轮':'T1', '第 2 轮':'T2', '第 3 轮':'T3', '第 4 轮':'T4', 'p 值':'p-value',
  };
  const words = Object.keys(terms).filter(k => k !== 'Δ pp').join('|');
  const pattern = new RegExp(`Δ pp|\\b(?:${words}|Turn-[1-4])\\b${zh?'|'+Object.keys(aliases).join('|'):''}`, 'g');
  const pop = document.getElementById('help-popover');
  function annotate(el, label) {
    const matches = (label.match(pattern) || []).map(word => aliases[word] || word.replace('Turn-', 'T'));
    const lines = [...new Set(matches)].map(word => terms[word]);
    if (el.title && el.title !== label) lines.push(el.title);
    if (!lines.length) return;
    el.removeAttribute('title');
    el.dataset.help = lines.join('\n');
    el.setAttribute('aria-description', el.dataset.help);
    if (!el.matches('a,button,select,th.sortable')) el.tabIndex = 0;
  }
  function labels(root) {
    root.querySelectorAll('th, button:not(.report-mark), .badge, .weight-label, nav a').forEach(el => {
      if (!el.closest('.bar-name') && !el.dataset.help) annotate(el, el.textContent.trim());
    });
  }
  function text(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement.closest('abbr,button,select,a,.badge,.case-quote,.case-how')) continue;
      const value = node.nodeValue, parts = [];
      let pos = 0;
      for (const match of value.matchAll(pattern)) {
        const abbr = document.createElement('abbr');
        abbr.textContent = match[0];
        annotate(abbr, match[0]);
        parts.push(value.slice(pos, match.index), abbr);
        pos = match.index + match[0].length;
      }
      if (parts.length) node.replaceWith(...parts, value.slice(pos));
    }
  }
  const models = new Map();
  const metrics = [
    ['aa_combined',tr('AA combined','AA 综合')], ['aa','AA v5.1'], ['aa502',tr('AA v5.0.2 · archive','AA v5.0.2 · 存档')],
    ['benchleader',tr('BenchLeader Index','BenchLeader 指数')], ['vals',tr('Vals Index','Vals 指数')], ['coding_daily',tr('AI Coding Daily · High','AI Coding Daily · 高强度')],
    ['reasoning',tr('Reasoning','推理')], ['research',tr('Research','研究')], ['coding',tr('Coding','编程')], ['long_agentic',tr('Long agentic','长程智能体任务')],
    ['browser',tr('Browser use','浏览器操作')], ['data_analysis',tr('Data analysis','数据分析')], ['design',tr('Design','设计')],
  ];
  function scorecard(ids, selected) {
    const entries = ids.split(' ').map(id=>models.get(id)).filter(Boolean);
    if (!entries.length) return;
    const grid = document.createElement('dl');
    grid.className='scorecard';
    grid.style.setProperty('--columns',entries.length);
    const item = (tag,label,key) => {
      const cell = document.createElement(tag);
      cell.textContent=label;
      if(key==='section') cell.dataset.section='true';
      else if(key===selected) cell.className='selected-score';
      grid.append(cell);
    };
    if(entries.length>1) {
      item('dt',tr('In heading order','按标题顺序')); entries.forEach((_,i)=>item('dd',`#${i+1}`));
    }
    for (const [key,label] of metrics) {
      if(key==='reasoning') item('dt',tr('LiveBench suites','LiveBench 测试套件'),'section');
      item('dt',label,key);
      for (const m of entries) {
        const n = key==='aa' ? m.aa : m.capabilities?.[key];
        const value = !Number.isFinite(n) ? '—' : key==='aa_combined' ? `${n}${m.aa==null?'†':''}` : (key==='aa'||key==='aa502') ? String(n) : key==='benchleader' ? n.toFixed(1) : key==='coding_daily' ? n.toFixed(2) : n.toFixed(key==='vals'?2:1)+'%';
        item('dd',value,key);
      }
    }
    pop.append(grid);
    if(entries.some(m=>m.aa==null && Number.isFinite(m.capabilities?.aa_combined))) {
      const note=document.createElement('div');
      note.className='scorecard-note';
      note.textContent=tr('† AA v5.0.2 — no v5.1 score for this run','† AA v5.0.2 — 此次运行没有 v5.1 分数');
      pop.append(note);
    }
  }
  let anchor, anchorBox;
  function hide() { pop.hidden = true; anchor = null; }
  function select(el) {
    delete el.dataset.help;
    el.removeAttribute('aria-description');
    annotate(el, el.selectedOptions[0]?.text || '');
  }
  function show(el) {
    if (!el) return hide();
    const head = document.createElement('strong');
    head.textContent = el.dataset.label || (el.matches('select') ? el.selectedOptions[0].text : el.textContent.trim());
    // A heading that names runs leads with their shared flag and lab marks (model-label.js).
    const named = (el.dataset.model || el.dataset.scores || '').split(' ').map(key=>models.get(key)).filter(Boolean);
    const labs = [...new Map(named.map(m=>[`${m.country}|${m.family}`,m])).values()];
    if (labs.length) head.insertAdjacentHTML('afterbegin', labs.map(window.modelLabel.marks).join('')+' ');
    pop.replaceChildren(head);
    for (const line of el.dataset.help.split('\n')) {
      const row = document.createElement('div');
      row.textContent = line;
      pop.append(row);
    }
    if(el.dataset.scores) scorecard(el.dataset.scores,el.dataset.selected);
    pop.hidden = false;
    const rect = el.getBoundingClientRect(), {width, height} = pop.getBoundingClientRect();
    anchor = el;
    anchorBox = rect;
    const side=el.dataset.scores && (rect.right+width+24<=window.innerWidth || rect.left>=width+24);
    const left=side ? (rect.left>=width+24 ? rect.left-width-12 : rect.right+12) : rect.left+(rect.width-width)/2;
    const top=side ? rect.top+(rect.height-height)/2 : rect.top>height+16 ? rect.top-height-8 : rect.bottom+8;
    pop.style.left = Math.max(10, Math.min(window.innerWidth - width - 10, left)) + 'px';
    pop.style.top = Math.max(8, Math.min(window.innerHeight - height - 8, top)) + 'px';
  }
  for (const event of ['pointerover','focusin','pointerdown']) {
    document.addEventListener(event, e => show(e.target.closest('[data-help]')));
  }
  for (const event of ['focusout','pointerout']) {
    document.addEventListener(event, e => {
      if (e.type === 'pointerout' && e.pointerType === 'touch') return;
      if (!e.target.closest('[data-help]')?.contains(e.relatedTarget)) hide();
    });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  document.addEventListener('scroll', () => {
    // Focus/hover may follow automatic scrolling before the scroll event fires.
    if (!anchor) return;
    const box = anchor.getBoundingClientRect();
    if (!anchor.isConnected || box.left !== anchorBox.left || box.top !== anchorBox.top) hide();
  }, true);
  window.addEventListener('resize', hide);
  function init(data) {
    for(const m of data.models) models.set(m.key || m.id,m);
    labels(document);
    document.querySelectorAll('.eyebrow,.subtitle,.kpi,.sec-desc,.legend,.mini-card,#router-status,#escalation h2').forEach(text);
    document.querySelectorAll('select').forEach(el => {
      el.addEventListener('change', () => { hide(); select(el); });
      select(el);
    });
  }
  return {init, labels, text, select, hide};
})();
window.reportHelp = reportHelp;
