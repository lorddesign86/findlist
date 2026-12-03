const $ = id => document.getElementById(id)
const labels = {home:'홈',channels:'유튜브 크리에이터',ads:'광고 라이브러리'}
const choices = ['경제·재테크','생활정보','문화·엔터테인먼트','분류 보류','맛집·외식','IT·테크','뷰티','일상·브이로그','식품·요리','패션','생활·리빙','여행·숙박','육아·가족','운동·건강','반려동물','자동차','게임','앱·서비스']
for (const name of choices) $('category').add(new Option(name,name))
const escapeText = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const num = n => n == null ? '—' : Number(n).toLocaleString('ko-KR')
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
  return '<div class="thumbs">'+p.videos.map(v=>'<button class="tile" data-channel="'+escapeText(p.id)+'" data-video="'+escapeText(v.id)+'" aria-label="영상 상세 '+date(v.date)+'"><img loading="lazy" alt="" src="'+image(v.image)+'"><span>조회 '+num(v.views)+'<br>'+date(v.date)+'</span></button>').join('')+'</div>'
}
function cards(rows){
  return rows.map(p=>'<section class="panel"><div class="person">'+profile(p,true)+'<button class="right" data-channel="'+escapeText(p.id)+'">채널 상세</button></div>'+
    stats([['구독자',num(p.subscribers)],['누적 조회수',num(p.views)],['공개 영상',num(p.total)],['최근 게시일',date(p.latest)],...(p.sample!=null?[['광고 표시 / 수집 영상',num(p.paidCount)+' / '+num(p.sample)]]:[])])+thumbs(p)+'</section>').join('')
}
function table(rows, offset){
  return '<div class="scroll panel"><table><thead><tr><th>#</th><th>크리에이터</th><th>구독자</th><th>누적 조회수</th><th>공개 영상</th><th>최근 게시일</th></tr></thead><tbody>'+
    rows.map((p,i)=>'<tr><td>'+(offset+i+1)+'</td><td>'+profile(p,true)+'</td><td>'+num(p.subscribers)+'</td><td>'+num(p.views)+'</td><td>'+num(p.total)+'</td><td>'+date(p.latest)+'</td></tr>').join('')+'</tbody></table></div>'
}
function ads(rows){
  return '<div class="ads">'+rows.map(v=>'<button class="ad" data-channel="'+escapeText(v.channel_id)+'" data-video="'+escapeText(v.id)+'"><img loading="lazy" src="'+image(v.image)+'" alt=""><div><strong>'+escapeText(v.name)+'</strong><small>'+escapeText(v.author)+' · 조회 '+num(v.views)+' · '+date(v.date)+'</small></div></button>').join('')+'</div>'
}
let active, requestId=0, currentDetail, detailId=0
async function read(params){
  if(location.protocol==='file:') throw new Error('실시간 조회는 Vercel에 배포된 주소에서 사용할 수 있습니다.')
  const response=await fetch('/api/findlist?'+new URLSearchParams(params))
  const result=await response.json()
  if(!response.ok) throw new Error(result.error || '조회에 실패했습니다.')
  return result
}
function change(values){
  const params=new URLSearchParams({...active,...values})
  const section=params.get('section')
  params.delete('section')
  const hash='#'+section+'?'+params
  if(hash===location.hash) render()
  else location.hash=hash
}
async function render(){
  const serial=++requestId
  if($('popup').open) $('popup').close()
  const [part,query]=location.hash.slice(1).split('?')
  const section=Object.hasOwn(labels,part)?part:'home'
  const home=section==='home', library=section==='ads'
  const params=new URLSearchParams(query)
  const page=home?1:Math.min(10000,Math.max(1,parseInt(params.get('page'))||1))
  active={section,page,order:home?'subs':params.get('order')||(library?'recent':'subs'),view:params.get('view')==='table'?'table':'cards'}
  for(const id of ['category','min','days','keyword']){
    const name=id==='keyword'?'q':id
    $(id).value=home?'':params.get(name)||''
    active[name]=$(id).value
  }
  document.body.classList.toggle('home',home)
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+section))
  $('title').textContent=home?'크리에이터 검색':labels[section]
  $('crumb').textContent='파인리스트　/　'+labels[section]
  $('keyword').placeholder=library?'광고 영상 제목 또는 채널명':'채널명, 핸들, 영상 제목 또는 키워드'
  $('result').innerHTML='<div class="panel">채널 데이터를 불러오는 중입니다…</div>'
  try{
    const {rows,count,classified}=await read(active)
    if(serial!==requestId)return
    for(const p of rows)p.classified=classified
    $('category').options[0].text=classified?'전체 분야':'전체 발견 주제'
    for(const option of Array.from($('category').options).slice(1,5))option.disabled=!classified
    const size=library?24:12
    const pages=Math.ceil(count/size)
    const options=library?[['recent','최신순'],['views','조회수순']]:[['subs','구독자순'],['recent','최근 게시순'],['views','누적 조회수순']]
    const control='<select class="right" id="sort" aria-label="정렬">'+options.map(([k,v])=>'<option value="'+k+'" '+(active.order===k?'selected':'')+'>'+v+'</option>').join('')+'</select>'
    const title=home?'<h2>인기 크리에이터</h2><small>구독자 기준 상위 5개</small><a class="right link" href="#channels">전체 '+num(count)+'개 보기 →</a>':
      '<h2>'+num(count)+(library?'개 광고 표시 영상':'개 채널')+'</h2>'+control+(library?'':'<button id="toggle">'+(active.view==='table'?'카드 보기':'표 보기')+'</button>')
    const body=rows.length?(library?ads(rows):home||active.view==='table'?table(rows,home?0:(page-1)*size):cards(rows)):'<div class="panel">조건에 맞는 결과가 없습니다.</div>'
    const pager=home||pages<=1?'':'<div class="pager"><button data-page="'+(page-1)+'" '+(page<=1?'disabled':'')+'>이전</button>'+page+' / '+pages+'<button data-page="'+(page+1)+'" '+(page>=pages?'disabled':'')+'>다음</button></div>'
    $('result').innerHTML='<div class="row">'+title+'</div>'+body+pager
    if($('sort')) $('sort').onchange=e=>change({order:e.target.value,page:1})
    if($('toggle')) $('toggle').onclick=()=>change({view:active.view==='table'?'cards':'table'})
  }catch(e){
    if(serial===requestId)$('result').innerHTML='<section class="panel">'+escapeText(e.message)+' <button id="retry">다시 시도</button></section>'
  }
}
function analysisPanel(p){
  const recent=p.videos.slice(0,12).reverse()
  const known=recent.filter(x=>x.views!=null)
  const peak=Math.max(1,...known.map(x=>x.views))
  const bars=recent.map(x=>'<button data-channel="'+escapeText(p.id)+'" data-video="'+escapeText(x.id)+'" aria-label="'+date(x.date)+' 조회 '+num(x.views)+'" title="'+date(x.date)+' · 조회 '+num(x.views)+'"><i style="height:'+(x.views?Math.max(2,100*x.views/peak):0)+'%"></i></button>').join('')
  return (known.length?'<section class="chart"><b>영상별 조회수</b><small>최근 '+recent.length+'편 · 최고 '+num(Math.max(...recent.map(x=>x.views||0)))+'회</small><div>'+bars+'</div><footer>'+date(recent[0].date)+'<span>'+date(recent.at(-1).date)+'</span></footer></section>':'')+
    '<div class="row"><h2>채널 영상</h2><small id="matches"></small><label class="right"><input type="checkbox" id="paidOnly"> 광고 표시만 ('+p.videos.filter(x=>x.paid===true).length+')</label><select id="videoSort" aria-label="영상 정렬"><option>최신순</option><option value="views">조회수순</option></select></div><input id="within" type="search" aria-label="채널 내 영상 검색" placeholder="영상 제목 검색"><div id="gallery"></div>'
}
function displayDetail(p,video){
  const v=p.videos.find(item=>item.id===video)
  const email=p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) ? '<a class="link" href="mailto:'+encodeURIComponent(p.email)+'">광고 문의</a>':''
  const summary=v?'<img class="cover" alt="" src="'+image(v.image)+'"><h2>'+escapeText(v.name)+'</h2>'+
    stats([['게시일',date(v.date)],['조회수',num(v.views)],['좋아요',num(v.likes)],['댓글',num(v.comments)],['유료 광고 표시',v.paid===true?'표시됨':v.paid===false?'표시 없음':'미확인']])+'<button data-channel="'+escapeText(p.id)+'">채널 상세 보기</button>':
    stats([['구독자',num(p.subscribers)],['누적 조회수',num(p.views)],['공개 영상',num(p.total)],['개설일',date(p.created)]])+'<small>최근 수집 '+date(p.updated)+'</small>'
  $('content').innerHTML=profile(p)+'<div class="row">'+email+'</div>'+summary+analysisPanel(p)
  const refresh=()=>{
    const items=p.videos.filter(x=>(!$('paidOnly').checked||x.paid===true)&&String(x.name||'').toLowerCase().includes($('within').value.trim().toLowerCase()))
    if($('videoSort').value==='views')items.sort((a,b)=>(b.views??-1)-(a.views??-1))
    $('matches').textContent=items.length+'건'
    $('gallery').innerHTML=items.length?thumbs({...p,videos:items}):'<small>조건에 맞는 영상이 없습니다.</small>'
  }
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
  const id=++detailId
  if(!$('popup').open)$('popup').showModal()
  $('content').textContent='불러오는 중…'
  try{
    const p=currentDetail?.id===b.dataset.channel?currentDetail:await read({section:'detail',target:b.dataset.channel})
    if(id!==detailId)return
    currentDetail=p
    displayDetail(p,b.dataset.video)
  }catch(err){if(id===detailId)$('content').textContent=err.message}
})
$('popup').onclose=()=>{detailId++;currentDetail=null}
document.querySelector('.close').onclick=()=>$('popup').close()
$('search').onsubmit=e=>{
  e.preventDefault()
  change({section:active.section==='ads'?'ads':'channels',page:1,q:$('keyword').value.trim(),category:$('category').value,min:$('min').value,days:$('days').value})
}
$('search').onreset=()=>{if(active.section!=='home')location.hash=active.section}
window.onhashchange=render
render()
