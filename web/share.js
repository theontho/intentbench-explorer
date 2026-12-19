// Public links only carry known filter choices; never serialize search text or local paths.
(() => {
  const root = document.querySelector('link[rel="canonical"]').href;
  const dialog = document.getElementById('share-dialog');
  const link = document.getElementById('share-link');
  const status = document.getElementById('share-status');
  const native = document.getElementById('share-native');
  const ids = ['effort-metric','rescore-base','rescore-source','pair-metric','screen-run','rank-score','pf-score','pf-metric','pf-scope','pf-base','pf-color','pf-marker','pf-labels','pf-axes',
    'sort-select','hm-scope','hm-metric','hm-unit','case-source','case-model','case-vertical','case-bucket','case-t3','case-sev'];
  const controls = ids.map(id=>document.getElementById(id));
  const defaults = new Map(controls.map(c=>[c.id,c.value]));
  const filters = [...document.querySelectorAll('#filter-chips [data-filter]')];
  const params = new URLSearchParams(window.location.search);
  // Older links used 'aa' to sort whichever index was displayed.
  if(params.get('sort-select')==='aa' && params.get('rank-score')==='benchleader') params.set('sort-select','benchleader');
  const sections = [...document.querySelectorAll('section.card')];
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
  if (['pf-base','pf-labels','pf-axes','pf-color','pf-marker'].some(id=>params.has(id))) document.getElementById('pf-toggle').click();
  const breakdown = document.getElementById('pair-breakdown');
  if(params.get('areas')==='show') breakdown.open=true;
  const screening = document.getElementById('screening');
  if(params.get('screen')==='show') screening.open=true;
  const routes=document.getElementById('route-deltas');
  if(params.get('routes')==='show') routes.open=true;
  const ci = document.getElementById('show-ci');
  if(params.get('ci')==='off') ci.checked=false;
  if(params.get('ci')==='on') ci.checked=true;
  function currentLink() {
    const url = new URL(root);
    for(const c of controls) if(c.value!==defaults.get(c.id)) url.searchParams.set(c.id,c.value);
    const filter=filters.find(b=>b.classList.contains('active'))?.dataset.filter;
    if(filter && filter!=='all') url.searchParams.set('filter',filter);
    url.searchParams.set('ci',ci.checked?'on':'off');
    if(breakdown.open) url.searchParams.set('areas','show');
    if(screening.open) url.searchParams.set('screen','show');
    if(routes.open) url.searchParams.set('routes','show');
    if (!document.getElementById('table-view').hidden) url.searchParams.set('view','table');
    // By model is the default, so only the per-run view needs a parameter.
    if (document.querySelector('[data-grouping="run"]').getAttribute('aria-pressed')==='true') url.searchParams.set('runs','every');
    // Prefer the section occupying the largest part of the viewport, even
    // if its top is still below the sticky navigation.
    let largest=0;
    for(const section of sections) {
      if(section.hidden || section.querySelector(':scope > .drill:not([open])')) continue;
      const rect=section.getBoundingClientRect();
      const visible=Math.min(window.innerHeight,rect.bottom)-Math.max(46,rect.top);
      if(visible>largest){largest=visible;url.hash=section.id;}
    }
    if(!url.hash) url.hash=document.querySelector('.path-link[aria-current]').hash;
    if(url.hash==='#rescore' && document.getElementById('judge-gap').open)url.hash='#judge-gap';
    if(url.hash==='#differences') for(const detail of [screening,breakdown]) {
      const rect=detail.getBoundingClientRect();
      if(detail.open && rect.top<window.innerHeight/2 && rect.bottom>100) url.hash=detail.id;
    }
    return url.href;
  }
  native.hidden = !navigator.share;
  document.getElementById('share-open').addEventListener('click',()=>{
    link.value=currentLink();
    status.textContent='';
    const encoded=encodeURIComponent(link.value);
    document.getElementById('share-x').href=`https://twitter.com/intent/tweet?url=${encoded}&text=${encodeURIComponent(document.title)}`;
    document.getElementById('share-linkedin').href=`https://www.linkedin.com/sharing/share-offsite/?url=${encoded}`;
    dialog.showModal();
  });
  document.getElementById('share-copy').addEventListener('click',async()=>{
    try { await navigator.clipboard.writeText(link.value); status.textContent='Link copied.'; }
    catch { link.focus();link.select();status.textContent='Link selected. Copy it with your device’s copy command.'; }
  });
  native.addEventListener('click',async()=>{
    try { await navigator.share({title:document.title,url:link.value}); }
    catch(e) { if(e.name!=='AbortError') status.textContent='Use Copy link instead.'; }
  });
})();
