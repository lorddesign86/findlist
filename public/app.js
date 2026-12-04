const $ = id => document.getElementById(id)
const labels = {home:'홈',channels:'유튜브 크리에이터',ads:'광고 콘텐츠 라이브러리'}
const choices = ['경제·재테크','생활정보','문화·엔터테인먼트','분류 보류','맛집·외식','IT·테크','뷰티','일상·브이로그','식품·요리','패션','생활·리빙','여행·숙박','육아·가족','운동·건강','반려동물','자동차','게임','앱·서비스']
for (const name of choices) $('category').add(new Option(name,name))
const escapeText = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const num = n => n == null ? '—' : Number(n).toLocaleString('ko-KR')
function shortCount(value,unit=''){
 if(value==null||value===''||!Number.isFinite(Number(value)))return '—'
 const n=Number(value)
 for(const [scale,label] of [[1e12,'조'],[1e8,'억'],[1e4,'만'],[1e3,'천']]){
  if(n>=scale || (scale>=1e8&&n>=scale-5*scale/1e6) || (scale===1e4&&n>=9950)){
   const shown=Math.round(n*10/scale)/10
   return shown.toLocaleString('ko-KR',{maximumFractionDigits:1})+label+unit
  }
 }
 return num(Math.round(n))+unit
}
const date = value => value ? new Date(value).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}) : '—'
const image = url => /^https:\/\/[a-z0-9.-]+\.(ytimg\.com|ggpht\.com|googleusercontent\.com)\//i.test(url) ? escapeText(url) : ''
const stats = entries => '<div class="stats">'+entries.map(([label,val])=>'<div><small>'+label+'</small><b>'+escapeText(val)+'</b></div>').join('')+'</div>'
function categories(p){
  if(/^삼프로TV( +3PROTV)?$/i.test(p.name.trim()))return '경제·재테크'
  if(p.name.trim()==='1분미만')return '생활정보'
  return (p.classified?'':'발견 주제 · ')+escapeText((p.categories||[]).join(' · ')||'분류 보류')
}
function profile(p, clickable=false){
  const tag = clickable ? 'button' : 'div'
  return '<'+tag+' class="person" '+(clickable?'data-channel="'+escapeText(p.id)+'"':'')+'><img alt="" src="'+image(p.image)+'"><div><strong>'+escapeText(p.name)+'</strong><small><em>'+categories(p)+'</em> '+escapeText(p.handle||'')+'</small></div></'+tag+'>'
}
function thumbs(p){
  return '<div class="thumbs">'+p.videos.map(v=>'<button class="tile" data-channel="'+escapeText(p.id)+'" data-video="'+escapeText(v.id)+'" aria-label="영상 상세 '+date(v.date)+'"><img loading="lazy" alt="" src="'+image(v.image)+'"><span>조회 '+shortCount(v.views,'회')+'<br>'+date(v.date)+'</span></button>').join('')+'</div>'
}
function cards(rows){
  return rows.map(p=>'<section class="panel"><div class="person yprofile">'+pickButton(p)+profile(p,true)+'<div class="yactions">'+(p.contact?'<small>공개 메일 있음</small>':'')+saveButton(p)+'<button class="primary" data-channel="'+escapeText(p.id)+'">채널 상세</button></div></div>'+
    stats([['구독자',shortCount(p.subscribers,'명')],['누적 조회수',shortCount(p.views,'회')],...(p.average!==undefined?[['평균 조회수',shortCount(p.average,'회')]]:[['공개 영상',shortCount(p.total,'편')]]),['최근 게시일',date(p.latest)],...(p.sample!=null?[['광고 표시 영상',num(p.paidCount)+'편']]:[])])+thumbs(p)+'</section>').join('')
}
function table(rows, offset){
  return '<div class="scroll panel"><table><thead><tr><th>'+(active.section==='home'?'#':'비교')+'</th><th>크리에이터</th><th>구독자</th><th>누적 조회수</th><th>공개 영상</th><th>최근 게시일</th></tr></thead><tbody>'+
    rows.map((p,i)=>'<tr><td>'+(active.section==='home'?offset+i+1:pickButton(p))+'</td><td><div class="tableperson">'+profile(p,true)+saveButton(p)+'</div></td><td>'+shortCount(p.subscribers,'명')+'</td><td>'+shortCount(p.views,'회')+'</td><td>'+shortCount(p.total,'편')+'</td><td>'+date(p.latest)+'</td></tr>').join('')+'</tbody></table></div>'
}
function ads(rows){
  return '<div class="ads">'+rows.map(v=>'<button class="ad" data-channel="'+escapeText(v.channel_id)+'" data-video="'+escapeText(v.id)+'"><span class="admark">광고 표시</span><img loading="lazy" src="'+image(v.image)+'" alt=""><div><strong>'+escapeText(v.name)+'</strong><small>'+escapeText(v.author)+' · 조회 '+shortCount(v.views,'회')+' · '+date(v.date)+'</small></div></button>').join('')+'</div>'
}
let active, requestId=0, currentDetail, detailId=0
async function read(params){
  if(location.protocol==='file:') throw new Error('실시간 조회는 Vercel에 배포된 주소에서 사용할 수 있습니다.')
  const response=await fetch('/api/findlist?'+new URLSearchParams({...params,preview:params.section==='channels'&&previewTier()?(FLPolicy.settings().full[FLPolicy.tiers.indexOf(previewTier())]?'standard':'free'):params.section==='detail'&&previewTier()==='free'&&['fees','budget','pressure'].some(f=>FLPolicy.cap(f))?'standard':previewTier()}),{cache:'no-store'})
  const result=await response.json()
  if(!response.ok) throw new Error(result.error || '조회에 실패했습니다.')
  return result
}
function change(values){
  const params=new URLSearchParams({...active,...values})
  const section=params.get('section')
  params.delete('section')
  const hash='#'+section+'?'+params
  if($('report')){location.href='/'+hash;return}
  if(hash===location.hash) render()
  else location.hash=hash
}
const advancedKeys=['max','low','high','paid','contact','exclude']
const fields=['category','min','days',...advancedKeys]
function caption(k,v){
 const names={min:'구독자 '+num(v)+'명 이상',max:'구독자 '+num(v)+'명 이하',low:'평균 조회 '+num(v)+'회 이상',high:'평균 조회 '+num(v)+'회 이하',days:'최근 '+v+'일',contact:'공개 문의 메일 있음',paid:v==='yes'?'광고 표시 있음':'광고 표시 없음',exclude:'제외 · '+v}
 return names[k]||v
}
function filters(){
 const data={}
 for(const k of fields)data[k]=$(k)?.value.trim()||''
 if((data.max&&+data.max<+data.min)||(data.high&&+data.high<+data.low)){
  extra(true);tell('최댓값을 최솟값 이상으로 입력해 주세요.');return null
 }
 return data
}
function previewTier(){
 try{const v=sessionStorage.getItem('fl.preview');return ['free','standard','pro','professional'].includes(v)?v:''}catch{return ''}
}
function paidTier(){return ['standard','pro','professional'].includes(previewTier())}
function canDownload(){return FLPolicy.allow('pdf')}
function previewButtons(){
 const bar=document.createElement('div')
 bar.className='tierSwitch'
 bar.setAttribute('aria-label','회원 등급 테스트')
 bar.title='선택한 버튼을 다시 누르면 비회원 화면으로 돌아갑니다.'
 bar.innerHTML=[['free','무료'],['standard','스탠다드'],['pro','프로'],['professional','프로페셔널']].map(([id,name])=>'<button type="button" data-tier="'+id+'" aria-pressed="'+(previewTier()===id)+'">'+name+'</button>').join('')
 bar.onclick=async e=>{
  const tier=e.target.dataset.tier
  if(!tier||bar.ariaBusy==='true')return
  try{if(previewTier()===tier)sessionStorage.removeItem('fl.preview');else sessionStorage.setItem('fl.preview',tier)}catch{return tell('브라우저 저장을 허용해 주세요.')}
  bar.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tier===previewTier()))
  bar.ariaBusy='true'
  try{
   if($('report'))await window.refreshTier?.()
   else if(['channels','ads','budget'].includes(active?.section))await render(true)
  }finally{bar.ariaBusy='false'}
 }
 document.querySelector('main header').insertBefore(bar,$('quickSaved'))
}
function recommend(items){
 if(!items.length)return ''
 return '<section class="suggestBlock"><h2>함께 살펴볼 크리에이터</h2><div class="suggestRail">'+items.map(p=>'<article><div class="row">'+profile(p,true)+saveButton(p)+'</div><small>구독자 '+shortCount(p.subscribers,'명')+'</small><button class="suggestImages" data-channel="'+escapeText(p.id)+'" aria-label="'+escapeText(p.name)+' 상세">'+(p.videos||[]).filter(v=>image(v.image)).map(v=>'<img loading="lazy" alt="" src="'+image(v.image)+'">').join('')+'</button></article>').join('')+'</div></section>'
}
function searchGate(){

 return '<section class="searchGate"><div aria-hidden="true">'+('<div class="ghostRow"><i></i><span></span><span></span><span></span></div>').repeat(3)+'</div><article><small>FINDLIST　MEMBERSHIP</small><h2>더 많은 크리에이터를 확인하세요</h2><a href="/studio.html#pricing">유료 요금제 보기 →</a></article></section>'
}
function searchList(data,page){
 const limit=data.limited
 const rows=limit?data.rows.slice(0,4):data.rows
 const draw=(a,i)=>!a.length?'':active.view==='table'?table(a,(limit?0:page-1)*12+i):cards(a)
 const rec=data.suggestions||[]
 return draw(rows.slice(0,3),0)+(page===1||limit?recommend(rec):'')+draw(rows.slice(3),3)+(limit&&data.count>4?searchGate():'')
}
async function render(switching=false){
  const serial=++requestId
  if($('popup').open) $('popup').close()
  const [part,query]=location.hash.slice(1).split('?')
  drawTray()
  const work=Object.hasOwn(workPages,part)
  $('workspace').hidden=!work
  document.querySelector('main>.page:not(#workspace)').hidden=work
  document.querySelectorAll('nav .active').forEach(x=>x.classList.remove('active'))
  if(work){
    $(workPages[part][1]).classList.add('active')
    return workPage(part,new URLSearchParams(query),serial)
  }
  $('workspace').innerHTML=''
  document.title='파인리스트 · 유튜브 크리에이터 검색'
  const section=Object.hasOwn(labels,part)?part:'home'
  const home=section==='home', library=section==='ads'
  const params=new URLSearchParams(query)
  const page=home?1:Math.min(10000,Math.max(1,parseInt(params.get('page'))||1))
  active={section,page,order:home?'subs':params.get('order')||(library?'recent':'subs'),view:params.get('view')==='table'?'table':'cards'}
  for(const id of [...fields,'keyword']){
    const name=id==='keyword'?'q':id
    if(switching!==true)$(id).value=home||(library&&advancedKeys.includes(name))?'':params.get(name)||''
    active[name]=switching===true?(params.get(name)||''):$(id).value
  }
  document.body.classList.toggle('library',library)
  extra(fields.slice(1).some(k=>active[k]))
  document.body.classList.toggle('home',home)
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')===(['#ads?order=views','#channels?order=subs&view=table'].includes(location.hash)?location.hash:'#'+section)))
  $('title').textContent=home?'크리에이터 검색':labels[section]
  $('crumb').textContent='파인리스트　/　'+labels[section]
  $('keyword').placeholder=library?'광고 영상 제목 또는 채널명':'채널명, 핸들, 영상 제목 또는 키워드'
  $('chips').innerHTML=['q',...fields].filter(k=>active[k]).map(k=>'<button data-clear="'+k+'">'+escapeText(caption(k,active[k]))+' ×</button>').join('')
  if(switching!==true)$('result').innerHTML='<div class="panel">채널 데이터를 불러오는 중입니다…</div>'
  try{
    const metered=section==='channels'&&previewTier()
    const token=JSON.stringify(Object.keys(active).sort().filter(k=>!['view','page'].includes(k)&&active[k]).map(k=>[k,active[k]]))
    if(metered&&!FLPolicy.allow('search',token)){$('result').innerHTML='<p class="panel">검색 권한 또는 이용 한도를 확인해 주세요. <a href="/studio.html#pricing">요금 안내</a></p>';return}
    const data=await read(active),{rows,count,classified}=data
    if(serial!==requestId)return
    if(metered&&rows?.length)FLPolicy.take('search',token)
    for(const x of $('search').querySelectorAll('input,select,button')){
      if(data.guest&&!x.disabled){x.disabled=true;x.dataset.guestDisabled='1'}
      else if(!data.guest&&x.dataset.guestDisabled){x.disabled=false;delete x.dataset.guestDisabled}
    }
    if(data.paidOnly){$('result').innerHTML=searchGate();return}
    if(data.guest){
      $('result').innerHTML='<section class="searchGate"><div class="guestSpace"></div><article><small>FINDLIST　MEMBERS</small><h2>회원 전용 검색입니다</h2><p>상단에서 회원 등급을 선택해 미리보세요.</p></article></section>'
      return
    }
    for(const p of rows)p.classified=classified
    $('category').options[0].text=classified?'전체 분야':'전체 발견 주제'
    for(const option of Array.from($('category').options).slice(1,5))option.disabled=!classified
    const size=library?24:12
    const pages=Math.ceil(count/size)
    const options=library?[['recent','최신순'],['views','조회수순']]:[['subs','구독자순'],['recent','최근 게시순'],['views','누적 조회수순'],['average','평균 조회수순'],['paid','광고 표시 많은 순']]
    const control='<select class="right" id="sort" aria-label="정렬">'+options.map(([k,v])=>'<option value="'+k+'" '+(active.order===k?'selected':'')+'>'+v+'</option>').join('')+'</select>'
    const title=home?'<h2>인기 크리에이터</h2><small>구독자 기준 상위 5개</small><a class="right link" href="#channels">전체 '+num(count)+'개 보기 →</a>':
      '<h2>'+num(count)+(library?'개 광고 표시 영상':'개 채널')+'</h2>'+control+(library?'':'<div class="views"><button data-view="cards" aria-pressed="'+(active.view==='cards')+'">▦ 카드</button><button data-view="table" aria-pressed="'+(active.view==='table')+'">☷ 표</button></div>')
    const body=rows.length?(library?ads(rows):home?table(rows,0):searchList(data,page)):'<div class="panel">조건에 맞는 결과가 없습니다.</div>'
    const pager=home||pages<=1||(!library&&(data.limited))?'':'<div class="pager"><button data-page="'+(page-1)+'" '+(page<=1?'disabled':'')+'>이전</button>'+page+' / '+pages+'<button data-page="'+(page+1)+'" '+(page>=pages?'disabled':'')+'>다음</button></div>'
    $('result').innerHTML='<div class="row">'+title+'</div>'+body+pager
    try{
      const prev=JSON.parse(sessionStorage.getItem('fl.return'))
      if(prev?.url===location.href){
        sessionStorage.removeItem('fl.return')
        requestAnimationFrame(()=>window.scrollTo(0,prev.y))
      }
    }catch{}
    if($('sort')) $('sort').onchange=e=>change({order:e.target.value,page:1})
    document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>change({view:b.dataset.view}))
  }catch(e){
    if(serial===requestId)$('result').innerHTML='<section class="panel">'+escapeText(e.message)+' <button id="retry">다시 시도</button></section>'
  }
}
function analysisPanel(p){
  const recent=p.videos.slice(0,12).reverse()
  const known=recent.filter(x=>x.views!=null)
  const peak=Math.max(1,...known.map(x=>x.views))
  const bars=recent.map(x=>'<button data-channel="'+escapeText(p.id)+'" data-video="'+escapeText(x.id)+'" aria-label="'+date(x.date)+' 조회 '+num(x.views)+'" title="'+date(x.date)+' · 조회 '+num(x.views)+'"><i style="height:'+(x.views?Math.max(2,100*x.views/peak):0)+'%"></i></button>').join('')
  return (known.length?'<section class="chart"><b>영상별 조회수</b><small>최근 '+recent.length+'편 · 최고 '+shortCount(Math.max(...recent.map(x=>x.views||0)),'회')+'</small><div>'+bars+'</div><footer>'+date(recent[0].date)+'<span>'+date(recent.at(-1).date)+'</span></footer></section>':'')+
    '<div class="row"><h2>채널 영상</h2><button id="reportView">표 보기</button><small id="matches"></small><label class="right"><input type="checkbox" id="paidOnly"> 광고 표시만 ('+p.videos.filter(x=>x.paid===true).length+')</label><select id="videoSort" aria-label="영상 정렬"><option>최신순</option><option value="views">조회수순</option></select></div><input id="within" type="search" aria-label="채널 내 영상 검색" placeholder="영상 제목 검색"><div id="gallery"></div>'
}
function displayDetail(p,video){
  const v=p.videos.find(item=>item.id===video)
  const email=p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) ? '<a class="link" href="mailto:'+encodeURIComponent(p.email)+'">광고 문의</a>':''
  const summary=v?'<img class="cover" alt="" src="'+image(v.image)+'"><h2>'+escapeText(v.name)+'</h2>'+
    stats([['게시일',date(v.date)],['조회수',shortCount(v.views,'회')],['좋아요',shortCount(v.likes,'개')],['댓글',shortCount(v.comments,'개')],['유료 광고 표시',v.paid===true?'표시됨':v.paid===false?'표시 없음':'미확인']])+'<button data-channel="'+escapeText(p.id)+'">채널 상세 보기</button>':
    stats([['구독자',shortCount(p.subscribers,'명')],['누적 조회수',shortCount(p.views,'회')],['공개 영상',shortCount(p.total,'편')],['개설일',date(p.created)]])
  $('content').innerHTML='<div class="reportHead"><div><small>YOUTUBE　 /　'+(v?'영상 분석':'채널 리포트')+'</small>'+profile(p)+'</div><div class="yactions">'+saveButton(p)+email+'</div></div>'+summary+analysisPanel(p)
  let listing=false
  $('reportView').onclick=()=>{listing=!listing;$('reportView').textContent=listing?'이미지 보기':'표 보기';refresh()}
  const refresh=()=>{
    const items=p.videos.filter(x=>(!$('paidOnly').checked||x.paid===true)&&String(x.name||'').toLowerCase().includes($('within').value.trim().toLowerCase()))
    if($('videoSort').value==='views')items.sort((a,b)=>(b.views??-1)-(a.views??-1))
    $('matches').textContent=items.length+'건'
    $('gallery').innerHTML=items.length?(listing?reportRows(p,items):thumbs({...p,videos:items})):'<small>조건에 맞는 영상이 없습니다.</small>'
  }
  $('paidOnly').parentElement.hidden=!FLPolicy.allow('clips',p.id)
  $('paidOnly').onchange=()=>{if($('paidOnly').checked&&!FLPolicy.take('clips',p.id))$('paidOnly').checked=false;refresh()}
  for(const key of ['within','paidOnly','videoSort'])$(key).oninput=refresh
  refresh()
  $('popup').scrollTop=0
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.id==='retry')return render()
  if(b.dataset.page){change({page:b.dataset.page});window.scrollTo(0,0);return}
  if(!b.dataset.channel)return
  if(!b.dataset.video){
    if($('report')&&new URLSearchParams(location.search).get('target')===b.dataset.channel){
      if($('popup').open)$('popup').close()
      window.scrollTo(0,0)
      return
    }
    if(!$('report'))try{sessionStorage.setItem('fl.return',JSON.stringify({url:location.href,y:window.scrollY}))}catch{}
    location.href='/channel.html?target='+encodeURIComponent(b.dataset.channel)
    return
  }
  const id=++detailId
  if(!$('popup').open)$('popup').showModal()
  $('content').textContent='불러오는 중…'
  try{
    const p=currentDetail?.id===b.dataset.channel?currentDetail:await read({section:'detail',target:b.dataset.channel})
    if(id!==detailId)return
    currentDetail=p
    visit(p)
    displayDetail(p,b.dataset.video)
  }catch(err){if(id===detailId)$('content').textContent=err.message}
})
$('popup').onclose=()=>{detailId++;currentDetail=null}
document.querySelector('.close').onclick=()=>$('popup').close()
$('search').onsubmit=e=>{
  e.preventDefault()
  const data=filters()
  if(data)change({section:active.section==='ads'?'ads':'channels',page:1,q:$('keyword').value.trim(),...data})
}
$('search').onreset=()=>{extra(false);if(active.section!=='home')location.hash=active.section}
const picks=new Map()
try{for(const [id,name] of JSON.parse(sessionStorage.getItem('fl.compare')||'[]').slice(0,4))picks.set(id,name)}catch{}
function stored(key){
  try{const val=JSON.parse(localStorage.getItem('fl.v1.'+key));return Array.isArray(val)?val:[]}catch{return []}
}
const saved=stored('channels'), queries=stored('queries')
let toastTimer
function tell(msg){
  clearTimeout(toastTimer)
  const t=$('toast')
  ;($('popup').open?$('popup'):document.body).append(t)
  t.textContent=msg
  toastTimer=setTimeout(()=>t.textContent='',2300)
}
function persistList(key,data){
  try{localStorage.setItem('fl.v1.'+key,JSON.stringify(data))}
  catch{tell('브라우저 저장이 차단되어 현재 탭에만 유지됩니다.')}
}
function saveButton(p){
  const on=saved.some(i=>i.id===p.id)
  return '<button class="star" data-star="'+escapeText(p.id)+'" data-name="'+escapeText(p.name)+'" aria-pressed="'+on+'" aria-label="'+escapeText(p.name)+' 즐겨찾기">'+(on?'★':'☆')+'</button>'
}
function pickButton(p){
  return '<input type="checkbox" data-pick="'+escapeText(p.id)+'" data-name="'+escapeText(p.name)+'" aria-label="'+escapeText(p.name)+' 비교 선택" '+(picks.has(p.id)?'checked':'')+'>'
}
function drawTray(){
  try{sessionStorage.setItem('fl.compare',JSON.stringify([...picks]))}catch{}
  $('tray').hidden=!picks.size||location.hash.startsWith('#calculator')||location.hash.startsWith('#compare?ids=')
  $('tray').innerHTML='<b>채널 비교 '+picks.size+' / 4</b>'+Array.from(picks,([id,name])=>'<button data-drop="'+escapeText(id)+'">'+escapeText(name)+' ×</button>').join('')+'<button id="projectPick">즐겨찾기 담기</button><button class="primary" id="compare" '+(picks.size<2?'disabled':'')+'>비교하기</button>'
  document.querySelectorAll('[data-pick]').forEach(el=>el.checked=picks.has(el.dataset.pick))
}
function showBox(html){
  $('content').dataset.list=''
  detailId++
  currentDetail=null
  $('content').innerHTML=html
  if(!$('popup').open)$('popup').showModal()
  $('popup').scrollTop=0
}
function bookmarks(){goPage('favorites')}
function searches(){
  showBox('<h2>저장한 검색</h2><p class="hint">이 브라우저에 최근 저장한 조건 20개까지 유지됩니다.</p>'+(queries.map((q,i)=>'<div class="entry"><button data-query="'+i+'">'+escapeText(q.label)+'</button><button data-remove="'+i+'">삭제</button></div>').join('')||'검색창 아래 조건 저장을 눌러 자주 쓰는 필터를 보관하세요.'))
}
$('savedCount').textContent=saved.length
$('saved').onclick=bookmarks
$('historyBtn').onclick=searches
$('remember').onclick=()=>{
  const section=active.section==='ads'?'ads':'channels'
  const data={section,q:$('keyword').value.trim(),page:1,order:active.order,view:active.view}
  let parts=[labels[section],data.q]
  const f=filters()
  if(!f)return
  Object.assign(data,f)
  for(const key of fields)if(data[key])parts.push(caption(key,data[key]))
  if(!parts.slice(1).some(Boolean))return tell('검색어나 필터를 먼저 선택해 주세요.')
  const label=parts.filter(Boolean).join('  ·  ')
  const idx=queries.findIndex(x=>x.label===label)
  if(idx>=0)queries.splice(idx,1)
  queries.unshift({label,data})
  queries.splice(20)
  tell('저장한 검색에 추가했습니다.')
  persistList('queries',queries)
}
function extra(open){
  $('extra').hidden=!open
  $('more').setAttribute('aria-expanded',open)
  $('more').textContent=open?'상세검색 −':'상세검색 ＋'
}
$('more').onclick=()=>extra($('extra').hidden)
document.addEventListener('change',e=>{
  const d=e.target.dataset
  if(!d.pick)return
  if(!e.target.checked)picks.delete(d.pick)
  else if(picks.size<4)picks.set(d.pick,d.name)
  else tell('최대 4개까지 비교할 수 있어요.')
  drawTray()
})
document.addEventListener('click',async e=>{
  const b=e.target.closest('button')
  if(!b)return
  const d=b.dataset
  if(d.star){
    const i=saved.findIndex(x=>x.id===d.star)
    if(i<0)saved.unshift({id:d.star,name:d.name})
    else {
      if(folders.some(f=>f.rows.some(x=>x.id===d.star))){
        if(!confirm('모든 즐겨찾기 폴더에서도 이 채널을 해제할까요?'))return
        folders.forEach(f=>f.rows=f.rows.filter(x=>x.id!==d.star))
        persistList('folders',folders)
      }
      saved.splice(i,1)
    }
    $('savedCount').textContent=saved.length
    document.querySelectorAll('[data-star]').forEach(x=>{
      if(x.dataset.star===d.star){x.setAttribute('aria-pressed',i<0);x.textContent=i<0?'★':'☆'}
    })
    persistList('channels',saved)
    if(active.section==='favorites')render()
    else if(i<0)tell('즐겨찾기에 저장했습니다.')
  }
  if(d.remove!=null){queries.splice(+d.remove,1);searches();persistList('queries',queries)}
  if(d.query!=null){$('popup').close();change({...Object.fromEntries(advancedKeys.map(k=>[k,''])),...queries[+d.query].data})}
  if(d.drop){picks.delete(d.drop);drawTray()}
  if(b.id==='compare')reviewPicks()
})

const recentList=stored('recent'), folders=stored('folders')
function syncFavorites(){
 const ids=new Set(saved.map(x=>x.id))
 for(const f of folders)for(const x of f.rows)if(!ids.has(x.id)){saved.push({id:x.id,name:x.name});ids.add(x.id)}
 $('savedCount').textContent=saved.length
 document.querySelectorAll('[data-star]').forEach(b=>{const on=ids.has(b.dataset.star);b.setAttribute('aria-pressed',on);b.textContent=on?'★':'☆'})
 persistList('channels',saved)
}
syncFavorites()
function visit(p){
  const idx=recentList.findIndex(x=>x.id===p.id)
  if(idx>=0)recentList.splice(idx,1)
  recentList.unshift({id:p.id,name:p.name})
  recentList.splice(30)
  persistList('recent',recentList)
}
function candidateList(rows,folder=-1){
  return rows.map((x,i)=>'<div class="entry">'+pickButton(x)+'<button class="who" data-channel="'+escapeText(x.id)+'">'+escapeText(x.name)+'</button>'+saveButton(x)+(folder<0?'':'<button data-unlink="'+folder+'" data-index="'+i+'">제외</button>')+'</div>').join('')
}
const workPages={budget:['예산검색','budgetNav'],favorites:['즐겨찾기','saved'],recent:['최근 본 계정','recent'],compare:['인플루언서 비교','compareNav'],calculator:['유튜브 수익 계산기','calc']}
function goPage(hash){
 if($('report')){location.href='/#'+hash;return}
 if(location.hash==='#'+hash)render()
 else location.hash=hash
}
function pageBody(html){
 $('workBody').innerHTML=html
}
function workPage(part,params,serial){
 active={section:part}
 document.body.classList.remove('home','library')
 const name=workPages[part][0]
 document.title=name+' | 파인리스트'
 $('crumb').textContent='파인리스트　/　'+name
 $('workspace').innerHTML='<div class="workTitle"><h1>'+name+'</h1><a href="#channels">유튜브 검색 ↗</a></div><section class="panel" id="workBody"></section>'
 window.scrollTo(0,0)
 if(part==='budget')return budgetPage(serial)
 if(part==='favorites'){
  const i=folders.findIndex(f=>f.name===params.get('folder'))
  if(i>=0)return folderPage(i)
  return projects(params.has('add')?getPending():[])
 }
 if(part==='recent')return pageBody('<h2>최근 열람 순 · '+recentList.length+'개</h2>'+(candidateList(recentList)||emptyWork('최근 본 채널이 없습니다.')))
 if(part==='calculator')return revenuePage()
 if(params.has('ids'))return comparePage(params.get('ids'),serial)
 const rows=[...new Map([...Array.from(picks,([id,name])=>({id,name})),...saved,...recentList].map(p=>[p.id,p])).values()]
 pageBody('<div class="row"><h2>비교할 채널 선택</h2><small>2~4개</small></div>'+(candidateList(rows)||emptyWork('유튜브 검색에서 채널을 선택해 주세요.')))
}
function emptyWork(msg){return '<div class="workEmpty">'+msg+'<a href="#channels">채널 찾기 →</a></div>'}
function budgetPage(serial){
 if(!FLPolicy.cap('budget'))return pageBody('<h2>예산검색</h2><p>현재 등급에서는 이용할 수 없습니다.</p><a href="/studio.html#pricing">요금제 보기 →</a>')
 pageBody('<form class="row" id="budgetForm"><label>총예산(만원) <input type="number" id="budgetWon" min="1" max="10000000" value="500" required></label><label>인원 <input type="number" id="budgetSize" min="1" max="12" value="3" required></label><select id="budgetType" aria-label="광고 유형"><option>브랜디드</option><option>PPL</option><option>숏폼</option></select><select id="budgetCategory" aria-label="분야">'+$('category').innerHTML+'</select><button class="primary">후보 검색</button></form><div id="budgetRows"></div>')
 let rows=[],seen=new Set(),signature=''
 const left=f=>FLPolicy.cap(f)<0?'무제한':Math.max(0,FLPolicy.cap(f)-FLPolicy.used(f).length)+'회'
 const meter=document.createElement('p')
 meter.className='hint'
 $('budgetForm').after(meter)
 const count=()=>meter.textContent='테스트 · 검색 잔여 '+left('budget')+' · 새로 받기 잔여 '+left('reroll')
 count()
 const target=$('budgetRows')
 const paint=()=>{
  target.innerHTML='<h2>추천 후보 '+rows.length+'명</h2><p class="hint">구독자순 최대 36개 채널 · 1인당 예산 이내의 예상 단가</p>'+rows.map(({p,range},i)=>'<div class="entry"><label><input type="checkbox" data-pin="'+i+'"> 고정</label>'+profile(p,true)+'<b>'+num(range[0]/10000)+'~'+num(range[1]/10000)+'만원</b>'+saveButton(p)+'</div>').join('')+'<button id="refreshBudget" type="button">고정 제외 새로 받기 · 1회</button>'
  target.querySelectorAll('[data-pin]').forEach(b=>{b.checked=!!rows[b.dataset.pin].pin;b.onchange=()=>rows[b.dataset.pin].pin=b.checked})
  $('refreshBudget').onclick=()=>$('budgetForm').requestSubmit()
 }
 $('budgetForm').oninput=()=>{target.hidden=true}
 $('budgetForm').onsubmit=async e=>{
  e.preventDefault()
  const target=$('budgetRows'),size=+$('budgetSize').value,cap=+$('budgetWon').value*10000/size,type=$('budgetType').selectedIndex
  const category=$('budgetCategory').value
  const submit=e.target.querySelector('button')
  submit.disabled=true
  try{
   const sig=JSON.stringify([size,cap,type,category])
   target.hidden=false
   const action=sig===signature?'reroll':'budget'
   if(!FLPolicy.allow(action)){meter.textContent='이용 권한 또는 잔여 횟수를 확인하세요.';return}
   const same=sig===signature
   const found=same?rows.filter(r=>r.pin):[],keep=found.length
   if(keep===size){meter.textContent='새 후보를 받으려면 고정을 해제하세요.';return}
   e.target.querySelectorAll('input,select').forEach(el=>el.disabled=true)
   for(let page=1;page<=3&&found.length<size;page++){
    target.textContent='채널별 예상 광고 단가 확인 중…'
    const list=await read({section:'channels',category,page,order:'subs'})
    if(serial!==requestId)return
    for(let i=0;i<list.rows.length&&found.length<size;i+=4){
     if(serial!==requestId)return
     const group=await Promise.all(list.rows.slice(i,i+4).filter(x=>!same||!seen.has(x.id)).map(x=>read({section:'detail',target:x.id})))
     for(const p of group){
      const range=(p.previewFees||p.fees)?.[type]
      if(range&&range[1]<=cap&&found.length<size)found.push({p,range})
     }
    }
    if(page*12>=list.count)break
   }
   if(serial!==requestId)return
   if(found.length===keep){
    if(same)paint()
    else target.textContent='예산에 맞는 후보가 없습니다.'
    count();meter.textContent+=' · 새 후보 없음, 차감 없음';return
   }
   if(!same)seen.clear()
   rows=found;signature=sig
   rows.forEach(r=>seen.add(r.p.id))
   paint();FLPolicy.take(action);count()
  }catch{if(rows.length)paint();else target.textContent='';meter.textContent='조회 실패 · 다시 시도해 주세요.'}finally{submit.disabled=false;e.target.querySelectorAll('input,select').forEach(el=>el.disabled=false)}
 }
}
function revenuePage(){
 pageBody('<div class="incomeGrid"><div><h2>예상 수익 계산</h2><label>월 조회수<input id="monthly" type="number" min="0" max="1000000000000" value="100000"></label><label>조회수 1,000회당 수익 (원)<input id="rpm" type="number" min="0" max="10000000" value="2000"></label></div><div class="incomeResult"><span>예상 월 수익</span><strong id="estimate" aria-live="polite"></strong><div id="annual"></div></div></div><p class="hint">입력한 조회수와 수익이 매월 같다고 가정한 추정치입니다.</p>')
 const update=()=>{
  const inputs=[$('monthly'),$('rpm')]
  const valid=inputs.every(x=>x.value!==''&&x.validity.valid)
  const value=+$('monthly').value*+$('rpm').value/1000
  $('estimate').textContent=valid?num(Math.round(value))+'원':'입력값 확인'
  $('annual').textContent=valid?'연간 환산　'+num(Math.round(value*12))+'원':''
  if(valid)try{sessionStorage.setItem('fl.income',JSON.stringify(inputs.map(x=>x.value)))}catch{}
 }
 try{const data=JSON.parse(sessionStorage.getItem('fl.income'));if(data){$('monthly').value=data[0];$('rpm').value=data[1]}}catch{}
 $('monthly').oninput=$('rpm').oninput=update
 update()
}
function reviewPicks(){
 if(picks.size<2)return tell('채널을 2개 이상 선택해 주세요.')
 goPage('compare?ids='+[...picks.keys()].join(','))
}
async function comparePage(raw,serial){
 const ids=[...new Set(raw.split(','))].filter(id=>/^UC[\w-]{22}$/.test(id)).slice(0,4)
 const back='<a href="#compare">← 채널 다시 선택</a>'
 if(ids.length<2)return pageBody(back)
 pageBody('채널 비교표를 불러오는 중입니다…')
 try{
  const rows=await Promise.all(ids.map(target=>read({section:'detail',target})))
  if(serial!==requestId)return
  const fields=[['구독자',p=>shortCount(p.subscribers,'명')],['누적 조회수',p=>shortCount(p.views,'회')],['공개 영상',p=>shortCount(p.total,'편')],['최근 게시일',p=>date(p.videos[0]?.date)],['광고 표시 영상',p=>p.videos.filter(x=>x.paid===true).length+'편'],['협업 추천점수',p=>p.ratings?.[0]?.[0]?.value||'—']]
  for(const m of [0,2,1]){
   const label=['전체','숏폼','롱폼'][m]
   fields.push([label+' 조회수 안정성',p=>p.insights?.[m]?.stability==null?'—':p.insights[m].stability+'점'],[label+' 광고 유지율',p=>p.insights?.[m]?.retention==null?'—':p.insights[m].retention+'%'])
  }
  pageBody(back+'<div class="scroll"><table><thead><tr><th>항목</th>'+rows.map(p=>'<th>'+profile(p,true)+'</th>').join('')+'</tr></thead><tbody>'+fields.map(([label,fn])=>'<tr><td>'+label+'</td>'+rows.map(p=>'<td>'+escapeText(fn(p))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')
 }catch(err){if(serial===requestId)pageBody(back+'<p>'+escapeText(err.message)+'</p><button id="retry">다시 시도</button>')}
}
function getPending(){try{return JSON.parse(sessionStorage.getItem('fl.add'))||[]}catch{return []}}
function chooseFolder(rows){
 try{sessionStorage.setItem('fl.add',JSON.stringify(rows))}catch{return tell('폴더 선택을 위해 브라우저 저장을 허용해 주세요.')}
 goPage('favorites?add=1')
}
function openFolder(i){
 const f=folders[i]
 for(const x of pending)if(!f.rows.some(y=>y.id===x.id))f.rows.push(x)
 pending=[]
 persistList('folders',folders)
 syncFavorites()
 goPage('favorites?folder='+encodeURIComponent(f.name))
}
$('recent').onclick=()=>goPage('recent')
$('quickSaved').onclick=bookmarks
$('compareNav').onclick=()=>goPage('compare')
$('calc').onclick=()=>goPage('calculator')
$('guide').onclick=()=>showBox('<h2>이용 가이드</h2><p class="hint">유튜브 검색에서 분야와 구독자 조건을 선택하고 검색하세요.</p><p>① 썸네일을 누르면 영상별 실적을 확인할 수 있습니다.<br>② 채널 앞의 체크박스로 최대 4개를 비교하세요.<br>③ 폴더에 담아 캠페인별 후보와 메모를 관리하세요.</p>')
$('faq').onclick=()=>showBox('<h2>자주 묻는 질문</h2><h3>광고 표시는 무엇인가요?</h3><p>수집한 영상 중 유료 광고 표시가 확인된 건입니다. 채널 전체 협업 수와 다를 수 있습니다.</p><h3>저장한 정보는 어디에 있나요?</h3><p>즐겨찾기와 검색 조건은 현재 브라우저에 저장됩니다. 사이트 데이터를 삭제하면 함께 지워집니다.</p><h3>어떤 매체를 검색할 수 있나요?</h3><p>유튜브는 수집한 채널을 검색합니다. 예시 표시가 붙은 매체와 요금제는 체험용입니다.</p>')
let pending=[]
function projects(rows=[]){
 pending=rows
 pageBody('<h2>'+(rows.length?'폴더 선택':'폴더 관리')+'</h2><p class="hint">'+(rows.length?rows.length===1&&saved.some(x=>x.id===rows[0].id)?'채널을 담을 폴더를 선택하세요.':rows.length+'개 채널을 담을 폴더를 선택하세요.':'이 브라우저에 캠페인별 후보와 메모를 저장합니다.')+'</p><form class="row" id="createFolder"><input id="folderName" placeholder="폴더 이름" maxlength="50" required><button class="primary">새 폴더'+(rows.length?'에 담기':' 만들기')+'</button></form>'+folders.map((f,i)=>'<div class="entry"><button data-folder="'+i+'">'+escapeText(f.name)+'</button><small>'+f.rows.length+'개 채널</small><button data-folder="'+i+'">'+(rows.length?'담기':'열기')+'</button></div>').join(''))
 if(!rows.length){
  $('workBody').insertAdjacentHTML('beforeend','<h3>전체 즐겨찾기 · '+saved.length+'</h3>'+saved.map(x=>'<div class="entry">'+pickButton(x)+'<button class="who" data-channel="'+escapeText(x.id)+'">'+escapeText(x.name)+'</button><button data-collect="'+escapeText(x.id)+'" data-name="'+escapeText(x.name)+'">폴더 지정</button>'+saveButton(x)+'</div>').join(''))
 }
 $('createFolder').onsubmit=e=>{
   e.preventDefault()
   const name=$('folderName').value.trim()
   if(!name||folders.some(f=>f.name===name))return tell('다른 폴더 이름을 입력하세요.')
   folders.unshift({name,rows:[],note:''})
   openFolder(0)
 }
}
function folderPage(i){
 const f=folders[i]
 pending=[]
 pageBody('<button id="allFolders">← 폴더 목록</button><h2 class="folderTitle">'+escapeText(f.name)+'</h2><textarea id="memo" maxlength="3000" placeholder="캠페인 일정, 예산, 협의 사항을 기록하세요.">'+escapeText(f.note)+'</textarea><div class="row"><b>후보 '+f.rows.length+'명</b><button id="saveMemo" class="right">메모 저장</button><button id="groupCompare">선택 비교</button></div>'+(candidateList(f.rows,i)||'검색 결과에서 채널을 선택하고 폴더에 담으세요.'))
 $('allFolders').onclick=bookmarks
 $('memo').oninput=()=>{f.note=$('memo').value;persistList('folders',folders)}
 $('saveMemo').onclick=()=>{tell('메모를 저장했습니다.');$('memo').oninput()}
 $('groupCompare').onclick=()=>picks.size>=2?$('compare').click():tell('채널을 2개 이상 선택해 주세요.')
}

document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.clear)change({[d.clear]:'',page:1})
 if(d.folder!=null)openFolder(+d.folder)
 if(d.unlink!=null){folders[+d.unlink].rows.splice(+d.index,1);folderPage(+d.unlink)}
 if(b.id==='projectPick')chooseFolder([...picks].map(([id,name])=>({id,name})))
 if(d.collect)chooseFolder([{id:d.collect,name:d.name}])
})
function reportRows(p,items){
 return '<div class="scroll"><table><thead><tr><th>영상</th><th>게시일</th><th>조회수</th><th>좋아요</th><th>댓글</th><th>광고 표시</th></tr></thead><tbody>'+items.map(v=>'<tr><td><button class="videoRow" data-channel="'+escapeText(p.id)+'" data-video="'+escapeText(v.id)+'"><img loading="lazy" alt="" src="'+image(v.image)+'"><span>'+escapeText(v.name)+'</span></button></td><td>'+date(v.date)+'</td><td>'+shortCount(v.views,'회')+'</td><td>'+shortCount(v.likes,'개')+'</td><td>'+shortCount(v.comments,'개')+'</td><td>'+(v.paid===true?'표시됨':v.paid===false?'표시 없음':'미확인')+'</td></tr>').join('')+'</tbody></table></div>'
}

drawTray()
previewButtons()
if(!$('report')){
  window.onhashchange=render
  render()
}else active={section:'channels'}
