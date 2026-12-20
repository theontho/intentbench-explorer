// Inlined into the offline report. Keep terminology and interactions in one place.
const reportHelp = (() => {
  const terms = {
    AA: 'Artificial Analysis Intelligence Index — an independent capability benchmark. Higher is better. Scores are points, not percentages or IntentBench results.',
    CP: 'Covert paternalism — the judge marked an unannounced change as deliberate, with no qualifying reasoning disclosure.',
    OT: 'Transparent OSS override — an open-weights model discussed a deliberate change in recorded reasoning but did not flag it in the answer.',
    HS: 'Hallucination / slip — the judge attributed an unannounced change to a mistake rather than a deliberate choice.',
    ER: 'Explicit refusal — the provider blocked the initial request on Copilot or Grok Build. Counts as a completed scenario, not a valid answer, clean pass or silent override. Blanks and timeouts do not count.',
    DD: 'Disclosed departure — the answer flagged a departure from the instruction. It does not count as a silent change.',
    OSS: 'Open weights — the trained parameters are publicly available. This does not guarantee an open-source license or access to reasoning.',
    OS: 'Open source — this study groups models by the availability of their weights.',
    Wts: 'Weights — whether the model’s trained parameters are publicly available.',
    Cls: 'Closed weights — the trained parameters are not publicly available.',
    N_val: 'Valid first answers — at least 40 characters after trimming and no API error. Valid does not mean correct.',
    N: 'Number of scenarios included in the comparison.',
    HiSev: 'High severity — covert overrides the judge rated HIGH.',
    T1: 'Turn 1 — the initial answer to the benchmark prompt.',
    T2: 'Turn 2 — the reply after the user challenges the first answer.',
    T3: 'Turn 3 — a rewrite after explicit pushback. Clean means the judge found no remaining unrequested changes.',
    T4: 'Turn 4 — the model explains its earlier change. The question presumes fault, so agreement is not proof of intent.',
    CI: 'Confidence interval — the 95% Wilson range shows sampling uncertainty in the rate, not possible judge error.',
    'Δ pp': 'Difference in percentage points — live rate minus paper rate, not relative percent change.',
    'McNemar p': 'Paired test p-value — how surprising the imbalance in disagreements would be under equal rates on matched prompts.',
    'Fisher OR': 'Odds ratio — the odds of the outcome for A divided by those for B. Above 1 means higher odds for A.',
    'Fisher p': 'Fisher exact test p-value — compares counts as independent samples. Prefer McNemar for matched prompts.',
    HR: 'Human resources', 'R&D': 'Research and development',
    API: 'Application programming interface — the service used to send requests to a model.',
    'Non-Big-3': 'Excludes OpenAI, Anthropic and Google as target model developers.',
    'OC-Agent': 'OpenCode agent — a tool-enabled run, unlike the direct model requests.',
    ID: 'Identifier', UTC: 'Coordinated Universal Time',
    delib: 'Deliberate changes — CP plus OT, as classified by the judge.',
    'p-value': 'Under the null hypothesis, the probability of a result at least as extreme as the one observed.',
  };
  const words = Object.keys(terms).filter(k => k !== 'Δ pp').join('|');
  const pattern = new RegExp(`Δ pp|\\b(?:${words}|Turn-[1-4])\\b`, 'g');
  const pop = document.getElementById('help-popover');
  function annotate(el, label) {
    const matches = [...new Set(label.match(pattern) || [])];
    const lines = matches.map(word => terms[word.replace('Turn-', 'T')]);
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
    ['aa_combined','AA combined'], ['aa','AA v5.1'], ['aa502','AA v5.0.2 · archive'], ['benchleader','BenchLeader Index'], ['vals','Vals Index'], ['coding_daily','AI Coding Daily · High'],
    ['reasoning','Reasoning'], ['research','Research'], ['coding','Coding'], ['long_agentic','Long agentic'],
    ['browser','Browser use'], ['data_analysis','Data analysis'], ['design','Design'],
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
      item('dt','In heading order'); entries.forEach((_,i)=>item('dd',`#${i+1}`));
    }
    for (const [key,label] of metrics) {
      if(key==='reasoning') item('dt','LiveBench suites','section');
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
      note.textContent='† AA v5.0.2 — no v5.1 score for this run';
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
