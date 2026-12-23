// The URL only carries known filter choices; never serialize search text or local paths.
(() => {
  const ids = ['effort-metric','rescore-base','rescore-source','pair-metric','screen-run','rank-score','pf-score','pf-metric','pf-scope','pf-base','pf-coverage','pf-color','pf-marker','pf-labels','pf-axes',
    'sort-select','hm-scope','hm-metric','hm-unit','case-source','case-model','case-vertical','case-bucket','case-t3','case-sev'];
  const controls = ids.map(id=>document.getElementById(id));
  const defaults = new Map(controls.map(c=>[c.id,c.value]));
  const filters = [...document.querySelectorAll('#filter-chips [data-filter]')];
  const params = new URLSearchParams(window.location.search);
  // Older links used 'aa' to sort whichever index was displayed.
  if(params.get('sort-select')==='aa' && params.get('rank-score')==='benchleader') params.set('sort-select','benchleader');
  const active = filters.find(b=>b.dataset.filter===params.get('filter') && !b.hidden);
  if(active) active.click();
  for(const control of controls) {
    const value=params.get(control.id);
    if(value===null) continue;
    // Custom heatmap combinations are built by the toggle buttons, not preset options.
    if(control.id==='hm-metric' && /^(cp|ot|hs|dd)(\+(cp|ot|hs|dd)){0,3}$/.test(value)) {
      const keys=new Set(value.split('+'));
      for(const pass of [true,false]) for(const b of document.querySelectorAll('#hm-metrics button')) {
        if(keys.has(b.dataset.key)===pass && b.classList.contains('active')!==pass) b.click();
      }
    } else if([...control.options].some(o=>o.value===value)) {
      control.value=value;
      control.dispatchEvent(new Event('change'));
    }
  }
  if (params.get('view')==='table') document.querySelector('[data-view="table"]').click();
  if (['pf-scope','pf-base','pf-coverage','pf-labels','pf-axes','pf-color','pf-marker'].some(id=>params.has(id))) document.getElementById('pf-toggle').click();
  const breakdown = document.getElementById('pair-breakdown');
  if(params.get('areas')==='show') breakdown.open=true;
  const screening = document.getElementById('screening');
  if(params.get('screen')==='show') screening.open=true;
  const routes=document.getElementById('route-deltas');
  if(params.get('routes')==='show') routes.open=true;
  const ci = document.getElementById('show-ci');
  if(params.get('ci')==='off') ci.checked=false;
  if(params.get('ci')==='on') ci.checked=true;
  // The address bar always holds the current view, so copying it shares these choices.
  const narrow = window.matchMedia('(max-width:750px)');
  function sync() {
    const url = new URL(window.location.href);
    url.search = '';
    if(window.reportLocale.zh) url.searchParams.set('lang','zh');
    for(const c of controls) if(c.value!==defaults.get(c.id)) url.searchParams.set(c.id,c.value);
    const filter=filters.find(b=>b.classList.contains('active'))?.dataset.filter;
    if(filter && filter!=='all') url.searchParams.set('filter',filter);
    // Intervals default to on for wide layouts and off for phones; keep only a deliberate choice.
    if(ci.checked===narrow.matches) url.searchParams.set('ci',ci.checked?'on':'off');
    if(breakdown.open) url.searchParams.set('areas','show');
    if(screening.open) url.searchParams.set('screen','show');
    if(routes.open) url.searchParams.set('routes','show');
    if (!document.getElementById('table-view').hidden) url.searchParams.set('view','table');
    // By model is the default, so only the per-run view needs a parameter.
    if (document.querySelector('[data-grouping="run"]').getAttribute('aria-pressed')==='true') url.searchParams.set('runs','every');
    if(url.href!==window.location.href) window.history.replaceState(null,'',url);
    window.reportLocale.syncLink();
  }
  // Controls, chips, view switches and disclosures all settle before the next frame.
  for(const event of ['change','click']) document.addEventListener(event,()=>window.requestAnimationFrame(sync));
  for(const detail of [breakdown,screening,routes]) detail.addEventListener('toggle',sync);
})();
