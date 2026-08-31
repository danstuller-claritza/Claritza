
(() => {
  'use strict';

  const BASE_COLLECTION = Array.isArray(window.CLARITZA_COLLECTION) ? window.CLARITZA_COLLECTION : [];
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const STORAGE = {
    listening: 'claritza_listening_v01',
    profileEdits: 'claritza_profile_edits_v01',
    importedCollection: 'claritza_imported_collection_v01',
    recentSuggestions: 'claritza_recent_suggestions_v01',
    holidayMode: 'claritza_holiday_mode_v02',
    discogsMeta: 'claritza_discogs_meta_v03',
    discogsMetaAt: 'claritza_discogs_meta_at_v03'
  };

  const axisMeta = {
    familiarity: { name:'Familiarity', low:'Deep cut', high:'Well known' },
    energy: { name:'Energy', low:'Calmer', high:'Energetic' },
    danceability: { name:'Danceability', low:'Sit & listen', high:'Danceable' },
    vintage: { name:'Era', low:'Current', high:'Vintage' },
    warmth: { name:'Warmth', low:'Cool', high:'Warm' },
    eclectic: { name:'Style', low:'Standard', high:'Eclectic' }
  };
  const genreOptions = ['Jazz','Soul / R&B','Disco / Dance','Rock','Pop / Vocal','Brazil / Latin','Various','Other'];

  const taglines = [
    'Your record collection, with an opinion.',
    'Your in-home DJ & music curator.',
    'Less scrolling. More spinning.',
    'You bought them. Claritza remembers them.',
    'Tell me the room. I’ll pick the records.',
    'Good records deserve better than decision paralysis.'
  ];

  const partyPresets = {
    cocktails: {danceability:6.2,warmth:8.3,familiarity:7,eclectic:4.8,label:'cocktail-friendly'},
    dinner: {danceability:4.3,warmth:9,familiarity:6.8,eclectic:4.2,label:'conversation-friendly'},
    party: {danceability:9.2,warmth:7.1,familiarity:8.7,eclectic:4.4,label:'dance-forward'},
    singalong: {danceability:7.8,warmth:7.8,familiarity:9.6,eclectic:3.1,label:'high-recognition'},
    adventurous: {danceability:6.3,warmth:6.7,familiarity:5.2,eclectic:8.5,label:'adventurous'}
  };

  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }

  const HOLIDAY_AUTO_RE = /\b(christmas|holiday|xmas|no[eë]l|yuletide|santa|mistletoe|carols?|jingle\s+bells?|silent\s+night|season['’]?s\s+greetings|winter\s+wonderland)\b/i;

  let imported = safeGet(STORAGE.importedCollection, null);
  let profileEdits = safeGet(STORAGE.profileEdits, {});
  let listenState = safeGet(STORAGE.listening, {events:[], counts:{}});
  let recentSuggestions = safeGet(STORAGE.recentSuggestions, []);
  let holidayMode = safeGet(STORAGE.holidayMode, 'exclude');
  let discogsMeta = safeGet(STORAGE.discogsMeta, {});
  let collection = buildCollection(Array.isArray(imported) && imported.length ? imported : BASE_COLLECTION);

  let currentScreen = 'home';
  let moodX = 62, moodY = 64, suggestionCount = 3, nonce = 1;
  let contenders = [], selectedContender = null;
  let collectionView = [], crateIndex = 0;
  let partySequence = [];
  let editingRecordId = null;
  let mapPointerActive = false;
  let mapLayoutRevision = 1;
  const mapLayoutCache = new Map();

  function idKey(r){ return String(r.release_id ?? r.id); }
  function clamp(n,min=1,max=10){ n=Number(n); return Number.isFinite(n)?Math.max(min,Math.min(max,n)):min; }
  function escapeHtml(v){ return String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function hFor(r){ const s=String(r.release_id ?? r.id ?? r.artist); let n=0; for(let i=0;i<s.length;i++) n=(n*31+s.charCodeAt(i))%360; return n; }
  function formatDate(s){
    if(!s) return '—';
    const parts=String(s).slice(0,10).split('-').map(Number);
    if(parts.length!==3 || !parts[0]) return s;
    return new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric'}).format(new Date(Date.UTC(parts[0],parts[1]-1,parts[2])));
  }
  function score(r,k){ return clamp(r?.scores?.[k] ?? 5.5); }

  function autoHolidayRecord(r){
    const metadata=[...(Array.isArray(r?.discogs_genres)?r.discogs_genres:[]),...(Array.isArray(r?.discogs_styles)?r.discogs_styles:[])].join(' ');
    const text=`${String(r?.artist||'')} ${String(r?.title||'')} ${metadata}`;
    return HOLIDAY_AUTO_RE.test(text);
  }
  function isHolidayRecord(r){
    if(r?.holiday_override==='yes') return true;
    if(r?.holiday_override==='no') return false;
    return autoHolidayRecord(r);
  }
  function enrichRecord(r){
    const copy=structuredCloneSafe(r);
    copy.isHoliday = isHolidayRecord(copy);
    return copy;
  }
  function applyDiscogsMeta(list){
    return list.map(r=>{
      const copy=structuredCloneSafe(r);
      const meta=discogsMeta[idKey(copy)];
      if(meta){
        if(!copy.cover_url && meta.cover_url) copy.cover_url=meta.cover_url;
        copy.discogs_thumb=meta.thumb||'';
        copy.discogs_styles=Array.isArray(meta.styles)?meta.styles:[];
        copy.discogs_genres=Array.isArray(meta.genres)?meta.genres:[];
      }
      return copy;
    });
  }
  function buildCollection(base){
    return applyDiscogsMeta(applyEdits(base)).map(enrichRecord);
  }
  function getHolidayPool(list=collection){
    if(holidayMode==='only') return list.filter(r=>r.isHoliday);
    if(holidayMode==='exclude') return list.filter(r=>!r.isHoliday);
    return list.slice();
  }
  function holidayHelpText(){
    const count=collection.filter(r=>r.isHoliday).length;
    if(holidayMode==='only') return `Holiday only — ${count} seasonal records are in play.`;
    if(holidayMode==='mix') return `Open to it — holiday records can surface when they genuinely fit.`;
    return `No holiday — keep seasonal records out of the mix.`;
  }
  function syncHolidayControls(){
    $$('.holiday-mode').forEach(btn=>btn.classList.toggle('active', btn.dataset.holiday===holidayMode));
    const help=$('#holidayHelp'); if(help) help.textContent=holidayHelpText();
    const party=$('#partyHolidaySummary'); if(party) party.textContent=holidayHelpText();
    const q=$('#homeQuestion'); if(q) q.textContent=holidayMode==='only'?'What kind of holiday are we having?':'What do you want to listen to today?';
  }
  function setHolidayMode(mode){
    holidayMode = mode;
    safeSet(STORAGE.holidayMode, holidayMode);
    syncHolidayControls();
    nonce++;
    generateContenders();
    buildParty();
    refreshCollectionView();
  }

  function applyEdits(list) {
    return list.map(r => {
      const e=profileEdits[idKey(r)];
      if(!e) return structuredCloneSafe(r);
      const copy=structuredCloneSafe(r);
      if(e.genre) copy.genre=e.genre;
      if(e.scores) copy.scores={...copy.scores,...e.scores};
      if(typeof e.heads_up==='string') copy.heads_up=e.heads_up;
      if(typeof e.cover_url==='string') copy.cover_url=e.cover_url;
      if(typeof e.holiday_override==='string') copy.holiday_override=e.holiday_override;
      copy.profile_source='user tuned';
      return copy;
    });
  }
  function structuredCloneSafe(o){ return JSON.parse(JSON.stringify(o)); }

  function recordCover(r, cls='cover') {
    const h=hFor(r);
    if(r.cover_url) {
      return `<div class="${cls}" style="--h:${h}"><img src="${escapeHtml(r.cover_url)}" alt="Cover of ${escapeHtml(r.title)} by ${escapeHtml(r.artist)}" onerror="this.parentNode.innerHTML='<div class=&quot;cover-fallback&quot;><div class=&quot;a&quot;>${escapeHtml(r.artist)}</div><div class=&quot;t&quot;>${escapeHtml(r.title)}</div><div class=&quot;y&quot;>${r.year||''}</div></div>'"></div>`;
    }
    return `<div class="${cls}" style="--h:${h}"><div class="cover-fallback"><div class="a">${escapeHtml(r.artist)}</div><div class="t">${escapeHtml(r.title)}</div><div class="y">${r.year||''}</div></div></div>`;
  }

  async function loadDiscogsMetadata(force=false){
    const status=$('#discogsStatus');
    const last=Number(safeGet(STORAGE.discogsMetaAt, 0))||0;
    if(!force && Object.keys(discogsMeta).length && Date.now()-last < 24*60*60*1000){
      if(status) status.textContent=`${Object.keys(discogsMeta).length} exact Discogs covers cached on this device.`;
      return;
    }
    if(status) status.textContent='Loading exact Discogs cover art…';
    try{
      const resp=await fetch('/api/discogs-covers',{cache:'no-store'});
      const data=await resp.json().catch(()=>({}));
      if(!resp.ok) throw new Error(data.error||`HTTP ${resp.status}`);
      discogsMeta=data.covers||{};
      safeSet(STORAGE.discogsMeta,discogsMeta);
      safeSet(STORAGE.discogsMetaAt,Date.now());
      collection=buildCollection(Array.isArray(imported)&&imported.length?imported:BASE_COLLECTION);
      invalidateMapLayouts();
      populateFilters(); syncHolidayControls(); nonce++; generateContenders(); refreshCollectionView(); renderListening(); buildParty();
      if(status) status.textContent=`Loaded and cached exact cover art for ${Object.keys(discogsMeta).length} records${data.username?` from @${data.username}`:''}.`;
      toast(`Cover art ready for ${Object.keys(discogsMeta).length} records`);
    }catch(err){
      if(status) status.textContent=String(err.message||err).includes('DISCOGS_TOKEN')
        ? 'Cover art is ready; add DISCOGS_TOKEN in Vercel to connect it.'
        : `Cover art connection failed: ${err.message||err}`;
    }
  }

  function toast(msg){
    const el=$('#toast'); if(!el) return;
    el.textContent=msg; el.classList.add('show');
    clearTimeout(toast._t); toast._t=setTimeout(()=>el.classList.remove('show'),1800);
  }

  function route(screen){
    currentScreen=screen;
    $$('.screen').forEach(s=>s.classList.toggle('active',s.dataset.screen===screen));
    $$('.navbtn').forEach(b=>b.classList.toggle('active',b.dataset.route===screen));
    if(screen==='collection') refreshCollectionView();
    if(screen==='listening') renderListening();
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function rotateTagline(){
    let i=0;
    setInterval(()=>{ i=(i+1)%taglines.length; const el=$('#tagline'); if(el) el.textContent=taglines[i]; },5500);
  }

  function ensureDifferentAxes(changed){
    const x=$('#axisX'), y=$('#axisY');
    if(x.value!==y.value) return;
    const fallback = changed==='x'
      ? ['energy','danceability','vintage','warmth','eclectic'].find(v=>v!==x.value)
      : ['familiarity','danceability','vintage','warmth','eclectic'].find(v=>v!==y.value);
    if(changed==='x') y.value=fallback; else x.value=fallback;
  }

  function updateAxisCopy(){
    const x=$('#axisX').value, y=$('#axisY').value;
    $('#axisLeft').textContent=axisMeta[x].low; $('#axisRight').textContent=axisMeta[x].high;
    $('#axisBottom').textContent=axisMeta[y].low; $('#axisTop').textContent=axisMeta[y].high;
    $('#axisXHelp').textContent=`Left = ${axisMeta[x].low} · Right = ${axisMeta[x].high}`;
    $('#axisYHelp').textContent=`Down = ${axisMeta[y].low} · Up = ${axisMeta[y].high}`;
  }

  function axisSpread(r, axis){
    const seed=Number(r.release_id ?? r.id) || hFor(r);
    const axisSalt={familiarity:1.17,energy:2.41,danceability:3.73,vintage:4.89,warmth:5.61,eclectic:6.97}[axis] || 1;
    const n=Math.sin((seed+17)*0.0137 + axisSalt*11.31)*43758.5453;
    const unit=(n-Math.floor(n))*2-1;
    return unit*.46;
  }
  function effectiveScore(r, axis){ return clamp(score(r,axis)+axisSpread(r,axis)); }
  function axisTieBreak(r, axis){
    const seed=Number(r.release_id ?? r.id) || hFor(r);
    const salt={familiarity:7.3,energy:13.1,danceability:19.7,vintage:23.9,warmth:31.3,eclectic:37.7}[axis] || 3.1;
    const n=Math.sin((seed+41)*.0191 + salt)*43758.5453;
    return n-Math.floor(n);
  }
  function stableUnit(r, salt=0){
    const seed=Number(r.release_id ?? r.id) || hFor(r);
    const n=Math.sin((seed+97)*.0217 + salt)*43758.5453;
    return n-Math.floor(n);
  }
  function buildAxisLayout(pool, axis){
    const sorted=[...pool].sort((a,b)=>{
      const d=effectiveScore(a,axis)-effectiveScore(b,axis);
      return Math.abs(d)>.0001 ? d : axisTieBreak(a,axis)-axisTieBreak(b,axis);
    });
    const map=new Map();
    const denom=Math.max(1,sorted.length-1);
    sorted.forEach((r,i)=>{
      const rank=i/denom;
      const raw=(effectiveScore(r,axis)-1)/9;
      const blended=rank*.78 + raw*.22;
      map.set(idKey(r),Math.max(2.2,Math.min(97.8,2.2+blended*95.6)));
    });
    return map;
  }
  function invalidateMapLayouts(){ mapLayoutRevision++; mapLayoutCache.clear(); }
  function mapLayouts(pool){
    const ax=$('#axisX').value, ay=$('#axisY').value;
    const cacheKey=`${mapLayoutRevision}|${holidayMode}|${ax}|${ay}|${pool.length}`;
    const cached=mapLayoutCache.get(cacheKey);
    if(cached) return cached;
    const xAnchor=buildAxisLayout(pool,ax), yAnchor=buildAxisLayout(pool,ay);
    const points=pool.map(r=>{
      const angle=stableUnit(r,43.1)*Math.PI*2;
      const radius=.8+stableUnit(r,53.7)*1.2;
      const anchorX=xAnchor.get(idKey(r)) ?? 50;
      const anchorY=yAnchor.get(idKey(r)) ?? 50;
      return {r,anchorX,anchorY,x:Math.max(2.2,Math.min(97.8,anchorX+Math.cos(angle)*radius)),y:Math.max(2.2,Math.min(97.8,anchorY+Math.sin(angle)*radius))};
    });
    const minDist=pool.length>=450?3.5:pool.length>=250?3.8:pool.length>=100?4.2:5;
    const cellSize=minDist;
    for(let iter=0;iter<10;iter++){
      const buckets=new Map();
      points.forEach((pt,i)=>{
        const gx=Math.floor(pt.x/cellSize), gy=Math.floor(pt.y/cellSize), key=`${gx},${gy}`;
        if(!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key).push(i);
      });
      const dx=new Float64Array(points.length), dy=new Float64Array(points.length);
      points.forEach((pt,i)=>{
        const gx=Math.floor(pt.x/cellSize), gy=Math.floor(pt.y/cellSize);
        for(let ox=-1;ox<=1;ox++) for(let oy=-1;oy<=1;oy++){
          const ids=buckets.get(`${gx+ox},${gy+oy}`); if(!ids) continue;
          for(const j of ids){
            if(j<=i) continue;
            const q=points[j]; let vx=pt.x-q.x, vy=pt.y-q.y, d=Math.hypot(vx,vy);
            if(d>=minDist) continue;
            if(d<.001){ const a=stableUnit(pt.r,89.3)*Math.PI*2; vx=Math.cos(a); vy=Math.sin(a); d=1; }
            const force=((minDist-d)/minDist)*.60, ux=vx/d, uy=vy/d;
            dx[i]+=ux*force; dy[i]+=uy*force; dx[j]-=ux*force; dy[j]-=uy*force;
          }
        }
      });
      points.forEach((pt,i)=>{
        dx[i]+=(pt.anchorX-pt.x)*.07; dy[i]+=(pt.anchorY-pt.y)*.07;
        const mag=Math.hypot(dx[i],dy[i]), scale=mag>1.2?1.2/mag:1;
        pt.x=Math.max(2.2,Math.min(97.8,pt.x+dx[i]*scale));
        pt.y=Math.max(2.2,Math.min(97.8,pt.y+dy[i]*scale));
      });
    }
    const x=new Map(), y=new Map(); points.forEach(pt=>{x.set(idKey(pt.r),pt.x);y.set(idKey(pt.r),pt.y);});
    const result={ax,ay,x,y}; mapLayoutCache.set(cacheKey,result); return result;
  }

  function renderMap(){
    const root=$('#mapRecords'); if(!root) return;
    const ax=$('#axisX').value, ay=$('#axisY').value;
    const contenderIds=new Set(contenders.map(idKey));
    const mapCollection=getHolidayPool(collection);
    const layouts=mapLayouts(mapCollection);
    const frag=document.createDocumentFragment();
    mapCollection.forEach(r=>{
      const x=layouts.x.get(idKey(r)) ?? 50;
      const y=100-(layouts.y.get(idKey(r)) ?? 50);
      const d=Math.hypot(x-moodX,y-(100-moodY));
      const b=document.createElement('button');
      b.type='button'; b.className='map-record '+(d<9.5?'near ':'')+(contenderIds.has(idKey(r))?'contender':'');
      b.style.left=x+'%'; b.style.top=y+'%'; b.style.setProperty('--h',hFor(r));
      b.title=`${r.artist} — ${r.title}`;
      b.setAttribute('aria-label',`${r.artist} — ${r.title}`);
      if(r.cover_url) b.innerHTML=`<img src="${escapeHtml(r.cover_url)}" alt="">`; else b.innerHTML=`<span class="mini-letter">${escapeHtml(String(r.artist||'?').trim().charAt(0) || '?')}</span>`;
      b.addEventListener('pointerdown',ev=>{
        ev.stopPropagation();
        moodX=x; moodY=100-y;
        syncTarget(); generateContenders();
      });
      frag.appendChild(b);
    });
    root.replaceChildren(frag);
    const map=$('#moodMap');
    let count=map.querySelector('.map-filter-count');
    if(!count){ count=document.createElement('div'); count.className='map-filter-count'; map.appendChild(count); }
    count.textContent=`${mapCollection.length} on map`;
  }

  function targetScores(){
    return {
      xKey:$('#axisX').value, yKey:$('#axisY').value,
      x:1+(moodX/100)*9, y:1+(moodY/100)*9
    };
  }
  function seededNoise(r, salt=0){
    const id=Number(r.release_id ?? r.id) || hFor(r);
    const locationSalt=moodX*.173 + moodY*.227;
    const n=Math.sin((id+1)*0.017 + nonce*2.911 + locationSalt + salt)*43758.5453;
    return n-Math.floor(n);
  }
  function suggestionPenalty(r){
    const k=idKey(r);
    const idx=recentSuggestions.indexOf(k);
    if(idx<0) return 0;
    return Math.max(0,.9-(idx*.07));
  }

  function generateContenders(){
    if(!collection.length) return;
    const pool=getHolidayPool(collection);
    if(!pool.length){
      contenders=[]; selectedContender=null; renderMap(); renderContenders(); renderLivePreview();
      renderMapPositionCopy();
      $('#curationSub').textContent='No records match the current holiday filter.';
      return;
    }
    const t=targetScores();
    const layouts=mapLayouts(pool);
    const ranked=pool.map(r=>{
      const px=layouts.x.get(idKey(r)) ?? 50;
      const py=layouts.y.get(idKey(r)) ?? 50;
      const distance=Math.hypot(px-moodX,py-moodY)/10;
      return {r,distance,weighted:distance+seededNoise(r,.3)*.10+suggestionPenalty(r)*.06};
    }).sort((a,b)=>a.distance-b.distance);
    const neighborhood=ranked.slice(0,Math.min(10,ranked.length));
    neighborhood.sort((a,b)=>a.weighted-b.weighted);

    const picked=[], artists=new Set();
    for(const item of neighborhood){
      const artist=item.r.artist.toLowerCase();
      const duplicatePenalty=artists.has(artist) ? 1 : 0;
      if(duplicatePenalty && picked.length<Math.min(suggestionCount,neighborhood.length-2)) continue;
      picked.push(item.r); artists.add(artist);
      if(picked.length===suggestionCount) break;
    }
    if(picked.length<suggestionCount){
      for(const item of neighborhood){
        if(!picked.some(r=>idKey(r)===idKey(item.r))) picked.push(item.r);
        if(picked.length===suggestionCount) break;
      }
    }
    contenders=picked;
    selectedContender=contenders.find(r=>selectedContender && idKey(r)===idKey(selectedContender)) || contenders[0] || null;
    recentSuggestions=[...contenders.map(idKey),...recentSuggestions.filter(k=>!contenders.some(r=>idKey(r)===k))].slice(0,30);
    safeSet(STORAGE.recentSuggestions,recentSuggestions);
    renderMap();
    renderContenders();
    renderLivePreview();
    renderMapPositionCopy();
    $('#curationSub').textContent=`Three records Claritza would pull from this part of the map.`;
  }

  function qualitative(k, v){
    if(k==='familiarity') return v>=7.2?'well known':v<=4.3?'a deep cut':'moderately familiar';
    if(k==='energy') return v>=7.2?'high energy':v<=4.2?'calm':'mid-energy';
    if(k==='danceability') return v>=7.2?'very danceable':v<=4.2?'more sit-and-listen':'moderately danceable';
    if(k==='vintage') return v>=7.2?'strongly vintage':v<=4.2?'more current':'era-balanced';
    if(k==='warmth') return v>=7.2?'warm':v<=4.2?'cooler-toned':'balanced in warmth';
    if(k==='eclectic') return v>=7.2?'eclectic / adventurous':v<=4.2?'more standard / accessible':'somewhere between standard and adventurous';
    return '';
  }

  function renderMapPositionCopy(){
    const t=targetScores();
    const a=qualitative(t.xKey,t.x), b=qualitative(t.yKey,t.y);
    $('#mapPosition').textContent=`${cap(a)} · ${b}`;
  }
  function cap(s){ return s ? s.charAt(0).toUpperCase()+s.slice(1) : s; }

  function reasonForContender(r){
    const t=targetScores();
    const xName=axisMeta[t.xKey].name.toLowerCase(), yName=axisMeta[t.yKey].name.toLowerCase();
    const qx=qualitative(t.xKey,score(r,t.xKey)), qy=qualitative(t.yKey,score(r,t.yKey));
    const support = [
      ['warmth',score(r,'warmth')],
      ['danceability',score(r,'danceability')],
      ['eclectic',score(r,'eclectic')],
      ['familiarity',score(r,'familiarity')]
    ].filter(([k])=>k!==t.xKey&&k!==t.yKey).sort((a,b)=>Math.abs(b[1]-5.5)-Math.abs(a[1]-5.5))[0];
    let extra='';
    if(support){
      const [k,v]=support;
      if(Math.abs(v-5.5)>1.6) extra=` It also brings a ${qualitative(k,v)} character to the pick.`;
    }
    return `You landed in a ${qx}, ${qy} part of the map. ${r.title} sits nearby on both ${xName} and ${yName}, so it matches the direction without being an exact, predictable center-point choice.${extra}`;
  }

  function contenderTags(r){
    const out=[r.genre];
    if(score(r,'familiarity')>=8) out.push('Well known');
    else if(score(r,'familiarity')<=4.5) out.push('Deep cut');
    if(score(r,'eclectic')>=7.5) out.push('Eclectic');
    if(score(r,'danceability')>=8) out.push('Danceable');
    if(score(r,'warmth')>=8) out.push('Warm');
    if(r.isHoliday) out.push('Holiday');
    return [...new Set(out)].slice(0,4);
  }

  function renderContenders(){
    const car=$('#contenderCarousel'); if(!car) return;
    if(!contenders.length){ car.innerHTML='<div class="card contender" style="padding:14px"><div class="muted">No contenders match the current filter.</div></div>'; renderContenderDetail(); return; }
    car.innerHTML=contenders.map(r=>`
      <button class="card contender ${selectedContender&&idKey(selectedContender)===idKey(r)?'selected':''}" data-id="${escapeHtml(idKey(r))}">
        ${recordCover(r)}
        <div class="ctitle">${escapeHtml(r.title)}</div>
        <div class="cartist">${escapeHtml(r.artist)} · ${r.year||'—'}</div>
        <div class="reason-snippet">${escapeHtml(reasonForContender(r))}</div>
      </button>`).join('');
    $$('.contender',car).forEach(b=>b.addEventListener('click',()=>{
      selectedContender=collection.find(r=>idKey(r)===b.dataset.id);
      renderContenders(); renderContenderDetail();
    }));
    renderContenderDetail();
  }


  function renderLivePreview(){
    const root=$('#livePreview'); if(!root) return;
    if(!contenders.length){
      root.innerHTML='<div class="lp-label">Currently surfacing</div><div class="small muted">No records match the current filter.</div>';
      return;
    }
    root.innerHTML=`<div class="lp-label">Currently surfacing</div><div class="lp-rail">${contenders.slice(0,Math.min(3,contenders.length)).map(r=>`<div class="lp-item">${recordCover(r,'tiny-cover')}<div><b>${escapeHtml(r.artist)}</b><span>${escapeHtml(r.title)}</span></div></div>`).join('')}</div>`;
  }

  function renderContenderDetail(){
    const r=selectedContender, el=$('#contenderDetail');
    if(!r){ el.innerHTML='<span class="muted">Tap the map to start, or adjust the holiday filter.</span>'; return; }
    el.innerHTML=`
      <div class="contender-hero-cover">${recordCover(r,'hero-cover')}</div>
      <div class="detail-top">
        <div><div class="tiny muted">CONTENDER</div><div class="detail-title">${escapeHtml(r.title)}</div><div>${escapeHtml(r.artist)} · ${r.year||'—'} · ${escapeHtml(r.genre)}</div><div class="small muted" style="margin-top:3px">${escapeHtml(r.folder)}</div></div>
        <div class="tags">${contenderTags(r).map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
      </div>
      <div class="why"><b>Why Claritza picked it</b><span>${escapeHtml(reasonForContender(r))}</span></div>
      ${r.heads_up?`<div class="heads-up"><b>Heads up:</b> ${escapeHtml(r.heads_up)}</div>`:''}
      <div class="detail-actions">
        <button class="btn primary" id="detailLogListen">I played this</button>
        <button class="btn" id="detailTune">Tune Claritza</button>
        <a class="btn" style="text-decoration:none;display:inline-flex;align-items:center" target="_blank" rel="noreferrer" href="https://www.discogs.com/release/${encodeURIComponent(r.release_id||r.id)}">Discogs ↗</a>
      </div>`;
    $('#detailLogListen').addEventListener('click',()=>logListen(r));
    $('#detailTune').addEventListener('click',()=>openProfileModal(r));
  }

  function setMoodFromPointer(e){
    const map=$('#moodMap'), b=map.getBoundingClientRect();
    moodX=Math.max(2,Math.min(98,(e.clientX-b.left)/b.width*100));
    moodY=Math.max(2,Math.min(98,100-(e.clientY-b.top)/b.height*100));
    syncTarget(); generateContenders();
  }
  function syncTarget(){
    $('#moodTarget').style.left=moodX+'%'; $('#moodTarget').style.top=(100-moodY)+'%';
  }

  function partyEraText(){
    const n=Number($('#partyEra').value);
    $('#partyEraText').textContent=n<35?'Leans current (2000+), but vintage records can still make the cut.':n>65?'Leans vintage (pre-2000), but newer records can still make the cut.':'Mostly balanced across eras'+(n>52?', with a slight vintage lean.':n<48?', with a slight current lean.':'.');
  }

  function partyReason(r,i,n,target,preset,eraLean){
    const tags=[];
    let parts=[];
    if(i===0){ tags.push('Opener'); parts.push(score(r,'energy')<=5.5?'It opens the room without demanding all the attention at once.':'It gives the room an immediate lift.');}
    else if(i===n-1){ tags.push('Closer'); parts.push(`Its ${score(r,'energy')}/10 energy makes it a strong place to finish the arc.`);}
    else if(Math.abs(score(r,'energy')-target)<=1.1){tags.push('Energy fit');parts.push('Its energy lands almost exactly where this point in the sequence needs to be.');}
    if(Math.abs(score(r,'danceability')-preset.danceability)<=1.6){tags.push('Vibe fit');parts.push(`Its feel fits the ${preset.label} direction you asked for.`);}
    if(preset.familiarity>=8.5&&score(r,'familiarity')>=8){tags.push('Recognition');parts.push('It gives the room a strong recognition moment.');}
    if(preset.eclectic>=7&&score(r,'eclectic')>=7){tags.push('Interesting pick');parts.push('It keeps the sequence from becoming too obvious.');}
    if(eraLean>.3 && (r.year||9999)<2000){tags.push('Vintage lean');parts.push('It reinforces your preference for pre-2000 records.');}
    if(eraLean<-.3 && (r.year||0)>=2000){tags.push('Current lean');parts.push('It reinforces your preference for newer records.');}
    if(!parts.length){tags.push('Balance');parts.push('It bridges the surrounding records without pulling the room away from the vibe you chose.');}
    return {tags:[...new Set(tags)].slice(0,3),text:parts.slice(0,2).join(' ')};
  }

  function buildParty(){
    const count=Number($('#partyCount').value), start=Number($('#partyStart').value), end=Number($('#partyEnd').value);
    const preset=partyPresets[$('#partyVibe').value], eraLean=(Number($('#partyEra').value)-50)/50;
    const filtered=getHolidayPool(collection);
    const pool=filtered.map(r=>({...r,_used:false}));
    const out=[], usedArtists=new Set();
    if(!pool.length){
      partySequence=[];
      $('#partySummary').textContent='No records match the current holiday filter.';
      renderParty();
      return;
    }

    for(let i=0;i<count && i<pool.length;i++){
      const target=start+(end-start)*(i/Math.max(1,count-1));
      const ranked=pool.filter(r=>!r._used).map(r=>{
        const eraSign=(r.year||0)<2000?1:-1;
        const artistPenalty=usedArtists.has(r.artist.toLowerCase())?2.4:0;
        const cost=Math.abs(score(r,'energy')-target)*1.25
          +Math.abs(score(r,'danceability')-preset.danceability)*.42
          +Math.abs(score(r,'warmth')-preset.warmth)*.27
          +Math.abs(score(r,'familiarity')-preset.familiarity)*.34
          +Math.abs(score(r,'eclectic')-preset.eclectic)*.27
          -eraLean*eraSign*1.45
          +artistPenalty
          +seededNoise(r,i+7)*.9;
        return {r,cost,target};
      }).sort((a,b)=>a.cost-b.cost);
      const pick=ranked[0]; if(!pick) break;
      const original=pool.find(r=>idKey(r)===idKey(pick.r)); original._used=true;
      usedArtists.add(pick.r.artist.toLowerCase());
      const reason=partyReason(pick.r,i,count,pick.target,preset,eraLean);
      out.push({...pick.r,_target:pick.target,_reason:reason});
    }
    partySequence=out;
    const pre=out.filter(r=>(r.year||9999)<2000).length;
    $('#partySummary').textContent=`${pre} pre-2000 · ${out.length-pre} 2000+ · ${preset.label}`;
    renderParty();
  }

  function renderParty(){
    const root=$('#partySequence');
    if(!partySequence.length){root.innerHTML='<div class="panel detail muted">Build a Party Crate to see the sequence.</div>';return;}
    root.innerHTML=partySequence.map((r,i)=>`
      <div class="card sequence-item">
        <div class="thumb">${recordCover(r)}</div>
        <div>
          <div class="role">${i===0?'Opener':i===partySequence.length-1?'Closer':`Record ${i+1}`}</div>
          <b>${escapeHtml(r.artist)}</b> — ${escapeHtml(r.title)} <span class="muted">· ${r.year||'—'}</span>
          <div class="whyline"><b>Why:</b> ${escapeHtml(r._reason.text)}</div>
          ${r.heads_up?`<div class="whyline" style="color:#ffc27f"><b>Heads up:</b> ${escapeHtml(r.heads_up)}</div>`:''}
        </div>
        <div class="energy">${score(r,'energy')}/10<br><button class="btn small party-log" data-id="${escapeHtml(idKey(r))}" style="margin-top:6px;padding:6px 8px;min-height:34px">Played</button></div>
      </div>`).join('');
    $$('.party-log',root).forEach(b=>b.addEventListener('click',()=>logListen(collection.find(r=>idKey(r)===b.dataset.id))));
  }

  function refreshCollectionView(){
    const q=$('#collectionSearch').value.trim().toLowerCase(), genre=$('#genreFilter').value, folder=$('#folderFilter').value, sort=$('#sortCollection').value;
    const pool=getHolidayPool(collection);
    collectionView=pool.filter(r=>{
      const text=`${r.artist} ${r.title} ${r.year||''} ${r.label||''}`.toLowerCase();
      return (!q||text.includes(q)) && (!genre||r.genre===genre) && (!folder||r.folder===folder);
    });
    collectionView.sort((a,b)=>{
      if(sort==='year') return (a.year||9999)-(b.year||9999)||a.artist.localeCompare(b.artist);
      if(sort==='added') return String(b.date_added||'').localeCompare(String(a.date_added||''));
      return a.artist.localeCompare(b.artist)||a.title.localeCompare(b.title);
    });
    crateIndex=Math.max(0,Math.min(crateIndex,Math.max(0,collectionView.length-1)));
    renderCollection();
  }

  function renderCollection(){
    const crate=$('#collectionCrate'), detail=$('#collectionDetail'), list=$('#collectionList');
    if(!collectionView.length){
      crate.innerHTML='<div style="display:grid;place-items:center;height:430px" class="muted">No records match these filters.</div>';
      detail.innerHTML='<span class="muted">Try a different search, folder, or holiday setting.</span>'; list.innerHTML=''; $('#crateCounter').textContent='0 records'; return;
    }
    crate.innerHTML='';
    [2,1,0].forEach((off,j)=>{
      const r=collectionView[(crateIndex+off)%collectionView.length];
      const d=document.createElement('div'); d.className='sleeve '+(j===0?'back':j===1?'mid':'front'); d.innerHTML=recordCover(r); crate.appendChild(d);
    });
    const r=collectionView[crateIndex];
    $('#crateCounter').textContent=`${crateIndex+1} / ${collectionView.length}`;
    const listens=listenState.counts[idKey(r)]?.count||0;
    detail.innerHTML=`
      <div class="detail-top"><div><div class="detail-title">${escapeHtml(r.title)}</div><div>${escapeHtml(r.artist)} · ${r.year||'—'} · ${escapeHtml(r.genre)}</div><div class="small muted" style="margin-top:4px">${escapeHtml(r.folder)} · added ${formatDate(r.date_added)}</div></div><div class="badge">${listens} listen${listens===1?'':'s'}</div></div>
      ${r.heads_up?`<div class="heads-up"><b>Heads up:</b> ${escapeHtml(r.heads_up)}</div>`:''}
      <div class="detail-actions"><button class="btn primary" id="collectionLog">I played this</button><button class="btn" id="collectionTune">Tune Claritza</button><a class="btn" style="text-decoration:none;display:inline-flex;align-items:center" target="_blank" rel="noreferrer" href="https://www.discogs.com/release/${encodeURIComponent(r.release_id||r.id)}">Discogs ↗</a></div>`;
    $('#collectionLog').addEventListener('click',()=>logListen(r));
    $('#collectionTune').addEventListener('click',()=>openProfileModal(r));

    const start=Math.max(0,crateIndex-8), end=Math.min(collectionView.length,start+18);
    list.innerHTML=collectionView.slice(start,end).map((x,i)=>{
      const actual=start+i;
      return `<button class="result-row ${actual===crateIndex?'active':''}" data-index="${actual}">
        <span class="tiny-cover" style="--h:${hFor(x)}">${x.cover_url?`<img src="${escapeHtml(x.cover_url)}" alt="">`:''}</span>
        <span><b>${escapeHtml(x.artist)}</b><br><span class="small">${escapeHtml(x.title)}</span><br><span class="tiny muted">${escapeHtml(x.folder)}</span></span>
      </button>`;
    }).join('');
    $$('.result-row',list).forEach(b=>b.addEventListener('click',()=>{crateIndex=Number(b.dataset.index);renderCollection();}));
  }

  function moveCrate(delta){
    if(!collectionView.length) return;
    crateIndex=(crateIndex+delta+collectionView.length)%collectionView.length; renderCollection();
  }

  function logListen(r){
    if(!r) return;
    const k=idKey(r), now=new Date().toISOString();
    const current=listenState.counts[k]||{count:0,last:null};
    listenState.counts[k]={count:current.count+1,last:now};
    listenState.events.unshift({id:k,at:now});
    listenState.events=listenState.events.slice(0,1000);
    safeSet(STORAGE.listening,listenState);
    toast(`Logged: ${r.artist} — ${r.title}`);
    if(currentScreen==='listening') renderListening();
    if(currentScreen==='collection') renderCollection();
  }

  function renderListening(){
    const total=Object.values(listenState.counts).reduce((s,x)=>s+(x.count||0),0);
    const unique=Object.values(listenState.counts).filter(x=>(x.count||0)>0).length;
    const latestDate=collection.reduce((m,r)=>r.date_added>m?r.date_added:m,'');
    let latestYear=latestDate?Number(latestDate.slice(0,4)):new Date().getFullYear();
    const newUnplayed=collection.filter(r=>(Number((r.date_added||'0000').slice(0,4))>=latestYear-1)&&!(listenState.counts[idKey(r)]?.count)).length;
    $('#statListens').textContent=total; $('#statUnique').textContent=unique; $('#statNew').textContent=newUnplayed; $('#statCollection').textContent=collection.length;

    const recent=$('#recentListens');
    if(!listenState.events.length) recent.innerHTML='<div class="muted small">Nothing logged yet. Start tapping “I played this.”</div>';
    else recent.innerHTML=listenState.events.slice(0,14).map(ev=>{
      const r=collection.find(x=>idKey(x)===ev.id);
      if(!r) return '';
      return `<div class="recent-item"><b>${escapeHtml(r.artist)}</b> — ${escapeHtml(r.title)}<div class="tiny muted">${new Date(ev.at).toLocaleString()}</div></div>`;
    }).join('');

    const rediscover=[...collection].sort((a,b)=>{
      const ca=listenState.counts[idKey(a)]?.count||0, cb=listenState.counts[idKey(b)]?.count||0;
      if(ca!==cb) return ca-cb;
      return String(a.date_added||'9999').localeCompare(String(b.date_added||'9999'));
    }).slice(0,10);
    $('#rediscover').innerHTML=rediscover.map(r=>`<div class="recent-item"><b>${escapeHtml(r.artist)}</b> — ${escapeHtml(r.title)}<div class="tiny muted">${listenState.counts[idKey(r)]?.count||0} logged spins · added ${formatDate(r.date_added)}</div></div>`).join('');

    const sel=$('#listenSelect');
    const old=sel.value;
    sel.innerHTML=[...collection].sort((a,b)=>a.artist.localeCompare(b.artist)||a.title.localeCompare(b.title)).map(r=>`<option value="${escapeHtml(idKey(r))}">${escapeHtml(r.artist)} — ${escapeHtml(r.title)}</option>`).join('');
    if([...sel.options].some(o=>o.value===old)) sel.value=old;
  }

  function openProfileModal(r){
    editingRecordId=idKey(r);
    $('#modalTitle').textContent=r.title; $('#modalSubtitle').textContent=`${r.artist} · ${r.year||'—'} · ${r.folder}`;
    const g=$('#editGenre'); g.innerHTML=genreOptions.map(x=>`<option ${x===r.genre?'selected':''}>${x}</option>`).join('');
    ['Familiarity','Energy','Danceability','Warmth','Vintage','Eclectic'].forEach(name=>{
      const id='edit'+name, key=name.toLowerCase();
      $('#'+id).value=score(r,key); $('#'+id+'Text').textContent=score(r,key);
    });
    $('#editHeadsUp').value=r.heads_up||''; $('#editCoverUrl').value=r.cover_url||''; $('#editHoliday').value=r.holiday_override||'auto';
    $('#profileModal').classList.add('open');
  }
  function closeProfileModal(){ $('#profileModal').classList.remove('open'); editingRecordId=null; }

  function saveProfile(){
    const r=collection.find(x=>idKey(x)===editingRecordId); if(!r) return;
    const scores={};
    ['Familiarity','Energy','Danceability','Warmth','Vintage','Eclectic'].forEach(name=>scores[name.toLowerCase()]=Number($('#edit'+name).value));
    profileEdits[editingRecordId]={genre:$('#editGenre').value,scores,heads_up:$('#editHeadsUp').value.trim(),cover_url:$('#editCoverUrl').value.trim(),holiday_override:$('#editHoliday').value};
    safeSet(STORAGE.profileEdits,profileEdits);
    collection=buildCollection(Array.isArray(imported)&&imported.length?imported:BASE_COLLECTION);
    invalidateMapLayouts();
    selectedContender=collection.find(x=>idKey(x)===editingRecordId)||selectedContender;
    closeProfileModal(); populateFilters(); syncHolidayControls(); generateContenders(); refreshCollectionView(); renderListening(); buildParty();
    toast('Claritza profile saved');
  }

  function populateFilters(){
    const genres=[...new Set(collection.map(r=>r.genre).filter(Boolean))].sort();
    const folders=[...new Set(collection.map(r=>r.folder).filter(Boolean))].sort();
    const g=$('#genreFilter'), f=$('#folderFilter'), gv=g.value, fv=f.value;
    g.innerHTML='<option value="">All genres</option>'+genres.map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');
    f.innerHTML='<option value="">All pods / folders</option>'+folders.map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');
    if(genres.includes(gv))g.value=gv;if(folders.includes(fv))f.value=fv;
    $('#collectionCount').textContent=collection.length;
  }

  // Minimal CSV parser supporting quoted Discogs exports.
  function parseCSV(text){
    const rows=[]; let row=[],cell='',q=false;
    for(let i=0;i<text.length;i++){
      const c=text[i], n=text[i+1];
      if(q){
        if(c==='"'&&n==='"'){cell+='"';i++;}
        else if(c==='"') q=false; else cell+=c;
      } else {
        if(c==='"') q=true;
        else if(c===','){row.push(cell);cell='';}
        else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
        else cell+=c;
      }
    }
    if(cell.length||row.length){row.push(cell);rows.push(row);}
    if(rows.length<2)return [];
    const h=rows.shift();
    return rows.filter(r=>r.some(x=>x!=='')).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??''])));
  }

  function stableRand(str,suffix=''){
    let h=2166136261; const s=str+suffix;
    for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
    return ((h>>>0)%10000)/9999;
  }
  function starterFromCSV(row){
    const rid=Number(row.release_id)||Math.floor(stableRand((row.Artist||'')+(row.Title||''))*1e9);
    const artist=String(row.Artist||'Unknown').replace(/\s+\(\d+\)$/,'');
    const title=row.Title||'Untitled', year=Number(row.Released)||null;
    const seed=`${artist}|${title}|${rid}`;
    const knownArtists=['ABBA','The Beatles','The Rolling Stones','Elton John','David Bowie','Taylor Swift','Queen','Diana Ross','Stevie Wonder','Whitney Houston','Aretha Franklin','Madonna','Beyoncé','Prince','Fleetwood Mac','Miles Davis','Elvis Presley','Adele'];
    const fam=(knownArtists.includes(artist)?8.3:5.2)+(stableRand(seed,'f')-.5)*2;
    const genre='Other';
    const vintage=year?10-((Math.max(1950,Math.min(2026,year))-1950)/76*9):5.5;
    return {
      id:rid,release_id:rid,artist,artist_raw:row.Artist||artist,title,year,label:row.Label||'',catalog:row['Catalog#']||'',format:row.Format||'',
      folder:row.CollectionFolder||'Uncategorized',date_added:String(row['Date Added']||'').slice(0,10),purchased_at:row['Collection Purchased at']||'',
      genre,cover_url:'',heads_up:'',profile_source:'import starter heuristic',
      scores:{
        familiarity:clamp(fam),energy:clamp(5+(stableRand(seed,'e')-.5)*4),danceability:clamp(5+(stableRand(seed,'d')-.5)*4),
        warmth:clamp(6.5+(stableRand(seed,'w')-.5)*3),vintage:clamp(vintage),eclectic:clamp(5+(stableRand(seed,'x')-.5)*4)
      }
    };
  }

  function exportBackup(){
    const blob=new Blob([JSON.stringify({version:'0.1',exported_at:new Date().toISOString(),listening:listenState,profileEdits},null,2)],{type:'application/json'});
    downloadBlob(blob,'claritza-backup.json');
  }
  function downloadBlob(blob,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},800);
  }

  function resetLocal(){
    if(!confirm('Clear Claritza listening history and all profile edits on this device? Your Discogs collection will not be changed.')) return;
    Object.values(STORAGE).forEach(k=>{try{localStorage.removeItem(k)}catch{}});
    profileEdits={};listenState={events:[],counts:{}};imported=null;recentSuggestions=[];
    collection=buildCollection(BASE_COLLECTION);invalidateMapLayouts();populateFilters();syncHolidayControls();generateContenders();refreshCollectionView();renderListening();
    toast('Local Claritza data reset');
  }

  function wireEvents(){
    $$('.route').forEach(b=>b.addEventListener('click',()=>route(b.dataset.route)));
    $('#axisX').addEventListener('change',()=>{ensureDifferentAxes('x');updateAxisCopy();invalidateMapLayouts();nonce=1;generateContenders();});
    $('#axisY').addEventListener('change',()=>{ensureDifferentAxes('y');updateAxisCopy();invalidateMapLayouts();nonce=1;generateContenders();});

    const map=$('#moodMap');
    map.addEventListener('pointerdown',e=>{mapPointerActive=true;map.setPointerCapture?.(e.pointerId);setMoodFromPointer(e);});
    map.addEventListener('pointermove',e=>{if(mapPointerActive)setMoodFromPointer(e);});
    map.addEventListener('pointerup',()=>mapPointerActive=false); map.addEventListener('pointercancel',()=>mapPointerActive=false);
    $('#reshuffle').addEventListener('click',()=>{nonce++;generateContenders();});
    $$('.holiday-mode').forEach(btn=>btn.addEventListener('click',()=>setHolidayMode(btn.dataset.holiday)));

    $('#partyCount').addEventListener('input',e=>$('#partyCountText').textContent=e.target.value);
    $('#partyEra').addEventListener('input',partyEraText);
    $('#partyStart').addEventListener('input',e=>$('#partyStartText').textContent=e.target.value);
    $('#partyEnd').addEventListener('input',e=>$('#partyEndText').textContent=e.target.value);
    $('#buildParty').addEventListener('click',()=>{nonce++;buildParty();});

    ['#collectionSearch','#genreFilter','#folderFilter','#sortCollection'].forEach(s=>$(s).addEventListener(s==='#collectionSearch'?'input':'change',()=>{crateIndex=0;refreshCollectionView();}));
    $('#cratePrev').addEventListener('click',()=>moveCrate(-1)); $('#crateNext').addEventListener('click',()=>moveCrate(1));
    let sy=null,cy=null;
    $('#collectionCrate').addEventListener('pointerdown',e=>{sy=cy=e.clientY;});
    $('#collectionCrate').addEventListener('pointermove',e=>{if(sy!==null)cy=e.clientY;});
    $('#collectionCrate').addEventListener('pointerup',()=>{if(sy===null)return;const d=cy-sy;if(Math.abs(d)>45)moveCrate(d<0?1:-1);sy=cy=null;});
    $('#collectionCrate').addEventListener('pointercancel',()=>{sy=cy=null;});

    $('#logListenSelected').addEventListener('click',()=>logListen(collection.find(r=>idKey(r)===$('#listenSelect').value)));

    $('#closeModal').addEventListener('click',closeProfileModal);
    $('#profileModal').addEventListener('pointerdown',e=>{if(e.target===$('#profileModal'))closeProfileModal();});
    ['Familiarity','Energy','Danceability','Warmth','Vintage','Eclectic'].forEach(name=>{
      $('#edit'+name).addEventListener('input',e=>$('#edit'+name+'Text').textContent=e.target.value);
    });
    $('#saveProfile').addEventListener('click',saveProfile);

    $('#exportData').addEventListener('click',exportBackup);
    $('#backupImport').addEventListener('change',e=>{
      const file=e.target.files?.[0];if(!file)return;
      const reader=new FileReader();reader.onload=()=>{
        try{
          const o=JSON.parse(reader.result);
          if(o.listening)listenState=o.listening;if(o.profileEdits)profileEdits=o.profileEdits;
          safeSet(STORAGE.listening,listenState);safeSet(STORAGE.profileEdits,profileEdits);
          collection=buildCollection(Array.isArray(imported)&&imported.length?imported:BASE_COLLECTION);invalidateMapLayouts();populateFilters();generateContenders();renderListening();toast('Backup imported');
        }catch{toast('Could not read that backup');}
      };reader.readAsText(file);
    });
    $('#csvImport').addEventListener('change',e=>{
      const file=e.target.files?.[0];if(!file)return;
      $('#importStatus').textContent='Reading CSV…';
      const reader=new FileReader();reader.onload=()=>{
        try{
          const rows=parseCSV(reader.result);
          if(!rows.length||!('release_id' in rows[0]))throw new Error('Not a Discogs collection CSV');
          imported=rows.map(starterFromCSV);
          safeSet(STORAGE.importedCollection,imported);
          collection=buildCollection(imported);invalidateMapLayouts();populateFilters();syncHolidayControls();nonce++;generateContenders();refreshCollectionView();renderListening();
          $('#importStatus').textContent=`Imported ${collection.length} records. Starter scores for newly imported records will need tuning/enrichment.`;
          toast('Collection updated');
        }catch(err){$('#importStatus').textContent='Could not import this CSV. Use a Discogs collection export.';}
      };reader.readAsText(file);
    });
    $('#resetLocal').addEventListener('click',resetLocal);
    $('#refreshDiscogsArt')?.addEventListener('click',()=>loadDiscogsMetadata(true));

    window.addEventListener('keydown',e=>{ if(e.key==='Escape'&&$('#profileModal').classList.contains('open'))closeProfileModal(); });
  }

  function init(){
    $('#collectionCount').textContent=collection.length;
    populateFilters(); updateAxisCopy(); syncTarget(); wireEvents(); rotateTagline(); syncHolidayControls();
    generateContenders(); refreshCollectionView(); renderListening(); partyEraText(); buildParty(); loadDiscogsMetadata(false);

    if('serviceWorker' in navigator && location.protocol.startsWith('http')){
      navigator.serviceWorker.register('sw.js').catch(()=>{});
    }
  }

  init();
})();
