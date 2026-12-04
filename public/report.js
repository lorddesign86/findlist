'use strict'
const reportRoot=$('report')
const sections=['최근 영상','협업 브랜드','영상 성과','검색 관심층 분석','광고 단가','채널 분석','유사 채널']
const targetId=new URLSearchParams(location.search).get('target')
const esc=escapeText
const paidRows=arr=>arr.filter(v=>v.paid===true)
const average=(rows,field)=>{
 const counts=rows.map(v=>v[field]).filter(n=>n!=null&&Number.isFinite(Number(n)))
 return counts.length?shortCount(counts.reduce((a,n)=>a+Number(n),0)/counts.length,field==='views'?'회':'개'):'—'
}
function period(p,days){
 const end=Date.parse(p.updated)
 return p.videos.filter(v=>Date.parse(v.date)<=end&&Date.parse(v.date)>=end-days*86400000)
}
function byViews(rows){return rows.filter(v=>v.views!=null).sort((a,b)=>b.views-a.views)}
function matrix(head,rows){
 return '<div class="scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function performance(groups){
 return matrix(['구분','평균 조회','평균 좋아요','평균 댓글'],groups.map(([label,rows])=>[label,...['views','likes','comments'].map(field=>average(rows,field))]))
}
function durationSec(v){
 const d=String(v.duration??'')
 if(/^\d+$/.test(d))return Number(d)||null
 const m=d.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
 return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0)||null:null
}
function videoList(p){
 const pane=$('tab-0')
 pane.innerHTML='<div class="row"><h2>최근 영상 <small id="rCount"></small></h2><button class="right" id="rView">표 보기</button></div><div class="rf"><input type="search" placeholder="영상 제목 검색" aria-label="영상 제목" id="rTerm"><select id="rLength" aria-label="영상 형식"><option>길이 전체</option><option>숏폼 · 3분 이하</option><option>롱폼 · 3분 초과</option></select><select id="rPaid" aria-label="광고 표시"><option>광고 여부 전체</option><option>광고 표시</option><option>표시 없음</option></select><select id="rSort" aria-label="영상 정렬"><option>최신순</option><option>조회수순</option><option>좋아요순</option><option>댓글순</option></select></div><div id="rRows"></div>'
 const limit=8
 let tableMode=false,expanded=false
 const more=document.createElement('button')
 more.type='button'
 more.setAttribute('aria-controls','rRows')
 more.style.cssText='display:block;margin:18px auto 0;min-width:200px;font-weight:600'
 pane.append(more)
 more.onclick=()=>{
  expanded=!expanded
  refresh()
  if(!expanded)pane.scrollIntoView({block:'start'})
 }
 function refresh(){
  const q=$('rTerm').value.trim().toLowerCase(), len=$('rLength').selectedIndex, ad=$('rPaid').selectedIndex, key=['date','views','likes','comments'][$('rSort').selectedIndex]
  const rows=p.videos.filter(v=>String(v.name||'').toLowerCase().includes(q)&&(!ad||v.paid===(ad===1))&&(!len||(durationSec(v)!=null&&(durationSec(v)<=180)===(len===1))))
  rows.sort((a,b)=>key==='date'?Date.parse(b.date)-Date.parse(a.date):(b[key]??-1)-(a[key]??-1))
  const visible=expanded?rows:rows.slice(0,limit)
  $('rCount').textContent=visible.length===rows.length?rows.length+'편':visible.length+' / '+rows.length+'편'
  $('rRows').innerHTML=!rows.length?'<p>조건에 맞는 영상이 없습니다.</p>':tableMode?reportRows(p,visible):thumbs({...p,videos:visible})
  more.style.display=rows.length>limit?'block':'none'
  more.setAttribute('aria-expanded',String(expanded))
  more.textContent=expanded?'접기 ↑':'더보기 · '+(rows.length-visible.length)+'편 ↓'
 }
 $('rView').onclick=()=>{tableMode=!tableMode;$('rView').textContent=tableMode?'이미지 보기':'표 보기';refresh()}
 for(const id of ['rTerm','rLength','rPaid','rSort'])$(id).oninput=()=>{expanded=false;refresh()}
 refresh()
}
function proposal(p){
 const ok=/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(p.email||'')
 showBox('<h2>광고 제안 초안</h2><p class="hint">'+(ok?esc(p.email):'등록된 공개 문의 메일이 없습니다. 초안을 복사해 사용할 수 있어요.')+'</p><textarea id="memo" rows="8" aria-label="제안 내용"></textarea><div class="row"><button id="copyDraft">초안 복사</button>'+(ok?'<button id="openMail" class="primary">메일 앱에서 열기</button>':'')+'</div>')
 $('memo').value='안녕하세요, '+p.name+' 담당자님.\n\n[브랜드명]의 [제품명] 협업을 제안드립니다.\n희망 일정과 콘텐츠 형식은 [일정 / 형식]입니다.\n가능한 일정과 견적을 알려주시면 감사하겠습니다.'
 $('copyDraft').onclick=async()=>{try{await navigator.clipboard.writeText($('memo').value);tell('초안을 복사했습니다.')}catch{$('memo').select();tell('선택한 내용을 복사해 주세요.')}}
 if(ok)$('openMail').onclick=()=>{location.href='mailto:'+encodeURIComponent(p.email).replace('%40','@')+'?subject='+encodeURIComponent('광고 협업 제안')+'&body='+encodeURIComponent($('memo').value)}
}
function brands(p,pane){
 const ads=paidRows(p.videos),key='brands.'+p.id
 const data=new Map(stored(key))
 if(!showFeature(p,'clips')){
  pane.innerHTML='<h2>협업 브랜드</h2>'+([...new Set(ads.map(v=>data.get(v.id)).filter(Boolean))].map(esc).join(' · ')||'등록된 브랜드가 없습니다.')+'<p>협업 영상 목록 잠금</p>';return
 }
 if(!showFeature(p,'brands')){
  pane.innerHTML='<h2>협업 브랜드 영상 목록</h2>'+ads.map(v=>'<p><button data-channel="'+esc(p.id)+'" data-video="'+esc(v.id)+'">'+esc(v.name)+'</button></p>').join('');return
 }
 pane.innerHTML='<h2>협업 브랜드</h2><p class="hint">광고 표시 영상 '+ads.length+'편 · 브랜드 이름은 영상 확인 후 직접 기록하세요. 이 브라우저에만 저장됩니다.</p><div id="brandSummary"></div>'+ads.map((v,i)=>'<div class="brandEdit"><button data-channel="'+esc(p.id)+'" data-video="'+esc(v.id)+'">'+esc(v.name)+'</button><input aria-label="브랜드명 '+(i+1)+'" placeholder="브랜드명 입력" maxlength="60" id="brand'+i+'" value="'+esc(data.get(v.id)||'')+'"></div>').join('')
 function summarize(){
  const groups=new Map()
  ads.forEach((v,i)=>{
   const name=$('brand'+i).value.trim()
   if(!name){data.delete(v.id);return}
   data.set(v.id,name)
   if(!groups.has(name))groups.set(name,[])
   groups.get(name).push(v)
  })
  $('brandSummary').innerHTML=groups.size?matrix(['직접 기록한 브랜드','영상 수','평균 조회수','최근 게시일'],Array.from(groups,([name,rows])=>[name,rows.length,average(rows,'views'),date(rows[0].date)])):''
 }
 ads.forEach((v,i)=>$('brand'+i).oninput=()=>{summarize();persistList(key,[...data])})
 summarize()
}
function feeLabel(range){
 if(!range)return '추정 보류'
 const won=x=>(x/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})
 return won(range[0])+'~'+won(range[1])+'만원'
}
function quotes(p,pane){
 const fees=p.fees||[],peak=Math.max(1,...fees.map(a=>a?.[1]||0))
 pane.innerHTML='<h2>예상 광고 단가 <small>영상 1편</small></h2><div class="feeList">'+['브랜디드','PPL','숏폼 · 3분 이하'].map((title,i)=>{
  const a=fees[i]
  return '<div><b>'+title+'</b><div>'+(a?'<i style="left:'+100*a[0]/peak+'%;width:'+100*(a[1]-a[0])/peak+'%"></i>':'')+'</div><strong>'+feeLabel(a)+'</strong></div>'
 }).join('')+'</div><small>형식별 조회 성과 기반 추정치입니다. 실제 견적과 다를 수 있으며 2차 활용료는 별도입니다.</small>'
}
const demoGroups=[['성별',['남성','여성']],['연령대',['0–12세','13–19세','20–24세','25–29세','30–39세','40–49세','50세 이상']]]
function validDist(a,n){
 return Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100)&&Math.abs(a.reduce((s,x)=>s+x,0)-100)<=1.01
}
function combined(record,g){
 const parts=[record.pc?.[g],record.mobile?.[g]].filter(a=>validDist(a,g?7:2))
 if(!parts.length)return null
 if(parts.length===1)return parts[0]
 return parts[0].map((x,i)=>Math.round((x+parts[1][i])*50)/100)
}
function ageBand(record){
 const v=combined(record,1)
 if(!v)return {label:'자료 없음',detail:'연령 분포 미등록'}
 const values=[v[0],v[1],v[2]+v[3],v[4],v[5],v[6]]
 const labels=['0~12세','13~19세','20대','30대','40대','50세 이상']
 const [a,b]=values.map((x,i)=>i).sort((i,j)=>values[j]-values[i])
 const total=Math.round((values[a]+values[b])*100)/100
 const i=Math.min(a,b),j=Math.max(a,b)
 if(total<=50)return {label:'연령 분산',detail:'여러 연령대에 분포'}
 const label=j===i+1?['0~19세','13~29세','20~39세','30~49세','40세 이상'][i]:labels[i]+' · '+labels[j]
 return {label,detail:'검색 비중 '+total+'%'}
}
const lockIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3" fill="currentColor"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="2" fill="none"/></svg>'
const showFeature=(p,k)=>p.premium&&FLPolicy.allow(k,p.id)
function keyCards(p){
 const rows=p.videos,fee=p.fees?.find(Boolean)
 const entries=[
 ['구독자',shortCount(p.subscribers,'명'),5],
 ['평균 조회수',average(rows,'views'),2],
 ['광고 표시 영상',paidRows(rows).length+'편',1],
 ['주요 관심 연령',p.premium?ageBand(p.audience||{}).label:'',3],
 ['예상 광고 단가',fee?feeLabel(fee):'추정 보류',4]]
 return '<div class="stats keyCards">'+entries.map(([name,val,target],i)=>{
  const locked=i>=2&&!showFeature(p,['','','clips','audience','fees'][i])
  return '<button '+(locked?'data-upgrade':'data-jump="'+target+'"')+'><small>'+name+(locked?'':'<i aria-hidden="true">↘</i>')+'</small>'+(locked?'<b class="premiumPill">'+lockIcon+'확인하기</b>':'<b>'+esc(val)+'</b>')+'</button>'
 }).join('')+'</div>'
}
function lockedPane(i){
 return '<div class="premiumLine"><div><h2>'+(i===1?'협업 브랜드':i===3?'주요 관심층':'예상 광고 단가')+'</h2><small>'+(i===1?'브랜드별 협업 영상 목록':i===3?'성별 · 연령대별 검색 관심도':'브랜디드 · PPL · 숏폼')+'</small></div><button class="premiumPill" data-upgrade>'+lockIcon+'이용 조건 보기</button></div>'
}
async function memberRequest(data){
 const r=await fetch('/api/member',{method:'POST',headers:{'Content-Type':'application/json','X-Findlist':'member'},body:JSON.stringify(data)})
 if(!r.ok)throw Error()
 location.reload()
}
function applyTierControls(p){
 const b=$('pdfSummary')
 b.dataset.original=b.dataset.original||b.innerHTML
 b.innerHTML=canDownload()?b.dataset.original:lockIcon+'다운로드 · PRO'
 b.title=canDownload()?'한 페이지 PDF로 저장':'프로 이상 이용 가능'
 const ad=$('rPaid')
 ad.hidden=!showFeature(p,'clips')
 if(ad.hidden&&ad.selectedIndex){ad.selectedIndex=0;ad.oninput()}
 $('seeAds').innerHTML=showFeature(p,'clips')?'광고 표시 영상 보기 →':lockIcon+' 협업 영상 잠금'
 const tab=document.querySelector('button[data-section="1"]')
 if(tab)tab.textContent='협업 브랜드'+(p.premium?' · '+paidRows(p.videos).length:'')
}
function upgrade(p,download=false){
 showBox('<div class="premiumBox"><small>FINDLIST</small><h2>'+(download?'다운로드 권한을 확인해 주세요':'등급 또는 잔여 횟수를 확인해 주세요')+'</h2><p>'+(download?'프로 · 프로페셔널':'협업 브랜드 · 협업 영상 · 관심층 분석 · 광고 단가 · 예산검색')+'</p><a class="link" href="/studio.html#pricing">요금제 비교 →</a></div>')
}
function audience(p,pane){
 const record=showFeature(p,'audience')&&p.audience||{}
 const title='<h2>검색 관심층 분석</h2>'
 const groups=demoGroups.map(([,labels],g)=>combined(record,g))
 if(!groups.some(Boolean)){pane.innerHTML=title+'<p class="hint">확인된 검색자 분포가 없습니다.</p>';return}
 const band=ageBand(record)
 const summary=groups[1]?[['주요 관심 연령',band.label+' · '+band.detail]]:[]
 const charts=demoGroups.map(([name,labels],g)=>{
  const values=groups[g]
  if(!values)return '<section><h3>'+name+' 비율</h3><p>자료 없음</p></section>'
  const peak=Math.max(...values)
  if(g===0)summary.push(['가장 높은 비중 · '+name,labels.filter((_,i)=>values[i]===peak).join(' · ')+' '+peak+'%'])
  return '<section><h3>'+name+' 비율</h3>'+labels.map((l,i)=>'<div class="audLine"><b>'+l+'</b><div class="audBar"><span><i class="device1" style="width:'+values[i]+'%"></i></span><strong>'+values[i]+'%</strong></div></div>').join('')+'</section>'
 }).join('')
 pane.innerHTML=title+'<div class="audLegend"><small>채널명 검색 기준'+(record.day?' · '+esc(record.day):'')+' · 실제 시청자와 다를 수 있습니다.</small></div>'+stats(summary)+'<div class="audGrid">'+charts+'</div>'
}
async function switchReport(p,i){
 const pane=$('tab-'+i)
 pane.dataset.section=i
 const all=p.videos
 if(i===0)return videoList(p)
 if(i===1){if(!showFeature(p,'brands')&&!showFeature(p,'clips')){pane.innerHTML=lockedPane(i);return}return brands(p,pane)}
 if(i===2){
  const top=byViews(all).slice(0,5)
  pane.innerHTML='<h2>조회수 상위 영상</h2>'+(top.length?reportRows(p,top):'<p>조회수 정보가 없습니다.</p>')+'<h3>형식별 반응</h3>'+performance([['숏폼',all.filter(v=>durationSec(v)&&durationSec(v)<=180)],['롱폼',all.filter(v=>durationSec(v)>180)]])+'<small>길이가 확인된 영상만 포함합니다. 길이만으로 Shorts 여부를 판단하지 않습니다.</small>'
 }
 if((i===3||i===4)&&!showFeature(p,i===3?'audience':'fees')){pane.innerHTML=lockedPane(i);return}
 if(i===3)return audience(p,pane)
 if(i===4)return quotes(p,pane)
 if(i===5)pane.innerHTML='<h2>채널 누적 실적</h2>'+stats([['구독자',shortCount(p.subscribers,'명')],['공개 영상',shortCount(p.total,'편')],['누적 조회수',shortCount(p.views,'회')],['채널 개설일',date(p.created)]])+'<h3>구독자 성장 추이</h3><p>구독자 기록이 더 쌓이면 주별 변화를 확인할 수 있습니다.</p>'+analysisPanel(p).split('<div class="row">')[0]
 if(i===6){
  const category=p.categories?.[0]
  if(!category||category==='분류 보류'){pane.innerHTML='채널 분야가 확정되면 같은 분야의 후보를 표시합니다.';return}
  pane.innerHTML='같은 분야의 채널을 찾는 중입니다…'
  try{
   const r=await read({section:'channels',category,order:'subs',page:1});if(r.guest){pane.textContent='회원 전용 검색입니다.';return}
   if(+pane.dataset.section!==6)return
   const rows=r.rows.filter(x=>x.id!==p.id).slice(0,6)
   rows.forEach(x=>x.classified=r.classified)
   pane.innerHTML='<h2>같은 분야의 채널</h2><p class="hint">'+esc(category)+' · 구독자순 최대 6개</p>'+(rows.length?table(rows,0):'다른 채널이 없습니다.')
   drawTray()
  }catch(e){if(+pane.dataset.section===6)pane.textContent=e.message}
 }
}
const metricNames=['파인리스트 추천점수','조회수 대비 좋아요','조회수 대비 댓글','구독자 대비 최근 조회','조회 일관성']
function selectedVideos(p,m){
 return p.videos.filter(v=>!m||(durationSec(v)>0&&(m===1?durationSec(v)<=180:durationSec(v)>180)))
}
function reportNotes(p,x){
 const tags=[]
 if(x.stability>=60)tags.push('steady')
 else if(x.stability!=null&&x.stability<30)tags.push('swing')
 if(x.retention>=90)tags.push('holds')
 else if(x.retention!=null&&x.retention<70)tags.push('drop')
 if(showFeature(p,'pressure')&&x.pressure?.level==='높음')tags.push('busy')
 if(showFeature(p,'pressure')&&x.pressure?.level==='낮음')tags.push('room')
 const settings=FLNotes.read()
 const note=k=>{const line=FLNotes.list.find(t=>t[0]===k);return settings[k]?.on===false?'':(settings[k]?.text??line[2])}
 const lines=tags.map(note).filter(Boolean)
 if(!lines.length&&note('neutral'))lines.push(note('neutral'))
 return lines
}
function insightPanel(p,m){
 const x=p.insights?.[m]
 if(!x)return ''
 const visible=showFeature(p,'pressure'),ad=visible?x.pressure:null
 const item=(label,v,info,pct)=>'<div><small>'+label+'</small><strong>'+esc(v)+'</strong><div class="flTrack"><i style="width:'+Math.min(100,pct||0)+'%"></i></div><small>'+esc(info)+'</small></div>'
 const range=x.stability==null?'비교 자료 부족':shortCount(x.low,'회')+' ~ '+shortCount(x.high,'회')
 const notes=reportNotes(p,x)
 return '<div class="flInsight">'+item('광고 성과 유지율',x.retention==null?'—':x.retention+'%',x.retention==null?'비교 자료 부족':'같은 형식 · 유사 시점 대비',x.retention)+item('조회수 안정성',x.stability==null?'—':x.stability+'점',range,x.stability)+
 (visible?item('광고 포화도',ad?.level||'—',ad?.level?'광고 표시 '+ad.share+'%':'판단 자료 부족',ad?.level?ad.share:0):'<div><small>광고 포화도</small><button data-upgrade>잠금 · 이용 조건 보기</button></div>')+'</div>'+
 (ad?.level?'<div class="flMini">광고 간격 '+(ad.gap==null?'—':ad.gap+'일')+'　·　마지막 광고 '+(ad.last==null?'—':ad.last+'일 전')+'　·　최근 연속 광고 '+(ad.streak==null?'—':ad.streak+'편')+'</div>':'')+
 (notes.length?'<div class="flSummary"><b>협업 추천 리포트</b>'+notes.map(t=>'<div>'+esc(t)+'</div>').join('')+'</div>':'')
}
async function peerRank(p){
 const node=$('flRank'),category=p.categories?.[0],vs=byViews(p.videos)
 if(!node)return
 node.textContent='동일 분야 평균 조회수 · 비교 자료 부족'
 if(!category||category==='분류 보류'||vs.length<5||!previewTier())return
 const mean=Math.round(vs.reduce((n,v)=>n+Number(v.views),0)/vs.length)
 if(!mean||mean>=1e11)return
 const count=async low=>(await read({section:'channels',category,low,order:'average'})).count
 try{
  const [n,above]=await Promise.all([count(1),count(mean+1)])
  if(n>=10&&above>=0&&above<n)node.textContent=category+' · 전체 영상 평균 조회수 상위 '+Math.max(1,Math.ceil((above+1)*100/n))+'%　·　'+n+'개 채널 비교'
 }catch{node.textContent='동일 분야 순위를 불러오지 못했습니다.'}
}
function scorePanel(p,mode=0){
 const values=p.ratings?.[mode]||[]
 const labels=['매우 낮음','낮음','보통','높음','매우 높음']
 const colors=['#c95c43','#cf8024','#64768c','#167c71','#0962cb']
 const gauges=metricNames.slice(0,4).map((name,i)=>{
  const d=values[i],color=d?colors[d.level]:'#87938f'
  const arcs=colors.map((c,k)=>'<path d="M12 90 A78 78 0 0 1 168 90" pathLength="100" fill="none" stroke="'+(d?c:'#dbe3e5')+'" stroke-width="'+(d?.level===k?10:5)+'" stroke-dasharray="18.8 101" stroke-dashoffset="-'+(.6+k*20)+'"/>').join('')
  return '<article><h3>'+name+'</h3><svg viewBox="0 0 180 101" aria-hidden="true">'+arcs+(d?'<g transform="rotate('+(-90+1.8*d.position)+' 90 90)"><path fill="#30465a" d="M87 90L90 25L93 90Z"/><circle cx="90" cy="90" r="5" fill="#30465a"/></g>':'')+'</svg><strong>'+(d?esc(d.value):'—')+'</strong><span style="--tone:'+color+'">'+(d?labels[d.level]:'자료 부족')+'</span></article>'
 }).join('')
 const rows=values.slice(1).map((d,i)=>d?{...d,i:i+1}:null).filter(Boolean).sort((a,b)=>b.position-a.position)
 const line=(title,d)=>'<div><b>'+title+'</b><span>'+(d?metricNames[d.i]:'자료 부족')+'</span><strong>'+(d?esc(d.value):'—')+'</strong></div>'
 return '<div class="meterGrid">'+gauges+'</div><div class="meterTable">'+line('상대적 강점',rows.find(x=>x.i!==4))+line('안정성',values[4]&&{...values[4],i:4})+'</div>'+insightPanel(p,mode)
}
function scoreSummary(p){
 return metricNames.slice(0,4).map((name,i)=>name+' '+esc(p.ratings?.[0]?.[i]?.value||'—')).join('　 ·　')
}
function benchmark(p,print=false){
 const rows=byViews(p.videos),ads=paidRows(rows),other=rows.filter(v=>v.paid===false)
 const mid=a=>a.length?(Number(a[Math.floor(a.length/2)].views)+Number(a[Math.floor((a.length-1)/2)].views))/2:null
 const a=mid(ads),b=mid(other),m=mid(rows)
 const compare=ads.length>=3&&other.length>=3&&b>0
 const delta=compare?Math.round((a/b-1)*100):null
 const note=compare?'광고 표시 영상의 조회수 중앙값이 표시 없는 영상'+(delta===0?'과 비슷해요.':'보다 '+Math.abs(delta).toLocaleString('ko-KR')+'% '+(delta>0?'높아요.':'낮아요.')):'비교할 자료가 부족합니다.'
 if(print)return '<div class="briefNote">'+scoreSummary(p)+'<br>'+esc(reportNotes(p,p.insights?.[0]||{})[0]||(compare?note:'광고 성과 비교 자료 부족'))+'</div>'
 const total=rows.reduce((s,v)=>s+Number(v.views),0)
 const top=rows.slice(0,3).reduce((s,v)=>s+Number(v.views),0)
 const pct=total&&rows.length>3?Math.round(top/total*1000)/10:null
 const bar=(label,n,val)=>'<div class="benchLine"><span>'+label+'</span><div><i style="width:'+(100*val/Math.max(a,b,1))+'%"></i></div><b>'+shortCount(val,'회')+'</b></div>'
 return '<section class="bench"><div><small>01　 /　 광고 표시별 단순 비교</small><h2>'+(compare?note:'광고 표시 여부별 조회수 중앙값')+'</h2>'+bar('광고 표시',ads.length,a)+bar('표시 없음',other.length,b)+'<small>'+(compare?'조회수 순으로 정렬한 가운데 값입니다. 게시 시점과 영상 길이에 따라 차이가 날 수 있어요.':note)+'</small></div><div><small>02　 /　 조회수 집중도</small><h2>상위 3편의 조회 비중　'+(pct==null?'—':pct+'%')+'</h2><div class="segments">'+(pct==null?'':rows.map((v,i)=>'<i title="'+esc(v.name)+' · '+num(v.views)+'회" style="flex:'+Number(v.views)+';background:'+(i<3?['#68ebc4','#55d1b4','#41b9a2'][i]:'#426862')+'"></i>').join(''))+'</div><small>'+(pct==null?'비교 자료 부족':'조회수 중앙값 '+shortCount(m,'회'))+'</small></div></section>'
}
function overview(p){
 const rows=p.videos,n=rows.length,yes=paidRows(rows).length,no=rows.filter(v=>v.paid===false).length
 const pct=x=>n?Math.round(x*1000/n)/10:0
 return '<div class="dashCharts"><section class="panel"><div class="dashTitle"><h2>영상별 성과</h2><select id="metricSelect" aria-label="그래프 지표"><option value="views">조회수</option><option value="likes">좋아요</option><option value="comments">댓글</option></select></div><div id="metricPlot"></div></section>'+
 '<section class="panel"><div class="dashTitle"><h2>전체 영상 광고 표시 비중</h2></div><div class="ringWrap"><div class="adRing" style="background:conic-gradient(#13785f '+pct(yes)+'%,#a7dbcb 0 '+pct(yes+no)+'%,#e6e9ed 0)"><div><strong>'+(n?pct(yes)+'%':'—')+'</strong><small>광고 표시</small></div></div><div class="ringKeys">'+[['광고 표시',yes,'#13785f'],['표시 없음',no,'#a7dbcb'],['미확인',n-yes-no,'#e6e9ed']].map(([label,count,color])=>'<div><i style="background:'+color+'"></i>'+label+'<b>'+count+'편</b></div>').join('')+'</div></div><button id="seeAds">광고 표시 영상 보기 →</button></section></div>'
}
function plotVideos(p,key){
 const plot=$('metricPlot'),items=p.videos.slice(0,20).reverse()
 const known=items.filter(x=>x[key]!=null)
 if(!known.length){plot.onmouseleave=null;plot.innerHTML='<p class="hint">공개된 지표가 없습니다.</p>';return}
 const peak=Math.max(...known.map(x=>Number(x[key]))),unit=key==='views'?'회':'개'
 const label=v=>(durationSec(v)?durationSec(v)>180?'롱폼 · ':'숏폼 · ':'')+date(v.date)+' · '+(v[key]==null?'미공개':shortCount(v[key],unit))+(v.paid===true?' · 광고 표시':'')
 const best=known.find(v=>Number(v[key])===peak)
 plot.innerHTML='<div class="plotLegend"><small>최근 '+items.length+'편 · 게시일순</small><small>최고 '+shortCount(peak,unit)+'</small><small>평균 '+average(items,key)+'</small></div><div class="plotBars">'+items.map((v,i)=>'<button data-index="'+i+'" data-channel="'+esc(p.id)+'" data-video="'+esc(v.id)+'" aria-label="'+esc(v.name)+' '+esc(label(v))+'"><i style="height:'+(v[key]>0?Math.max(2,v[key]/peak*100):0)+'%" class="'+(v===best?'peak':'')+'"></i></button>').join('')+'</div><div class="plotLegend"><small>'+date(items[0].date)+'</small><small>'+date(items.at(-1).date)+'</small></div><div id="plotInfo"></div>'
 const show=v=>{$('plotInfo').textContent=label(v)+'　'+(v.name||'')}
 show(best)
 plot.querySelectorAll('button').forEach(b=>{b.onfocus=b.onmouseenter=()=>show(items[+b.dataset.index])})
 plot.onmouseleave=()=>show(best)
}
function attachReport(p){
 reportRoot.addEventListener('click',e=>{if(e.target.closest('[data-upgrade]'))upgrade(p)})
 if(p.signedIn){
  const out=document.createElement('button')
  out.textContent='로그아웃'
  out.onclick=()=>memberRequest({action:'logout'}).catch(()=>alert('로그아웃에 실패했습니다.'))
  document.querySelector('header').append(out)
 }
 const buttons=Array.from(document.querySelectorAll('button[data-section]'))
 const panels=sections.map((_,i)=>$('tab-'+i))
 const jump=i=>{history.replaceState(null,'','#tab-'+i);panels[i].scrollIntoView({behavior:'smooth',block:'start'})}
 buttons.forEach((b,i)=>b.onclick=()=>jump(i))
 reportRoot.addEventListener('click',e=>{const b=e.target.closest('[data-jump]');if(b)jump(+b.dataset.jump)})
 let last=-1
 function follow(){
  let i=0
  panels.forEach((el,k)=>{if(el.getBoundingClientRect().top<=85)i=k})
  if(window.scrollY+innerHeight>=document.documentElement.scrollHeight-3)i=6
  if(i===last)return
  last=i
  buttons.forEach((b,k)=>b.setAttribute('aria-pressed',k===i))
  const nav=buttons[i].parentElement
  nav.scrollLeft=buttons[i].offsetLeft-nav.offsetLeft-15
 }
 window.addEventListener('scroll',follow,{passive:true})
 Promise.all(sections.map((_,i)=>switchReport(p,i))).then(()=>{
  const m=location.hash.match(/^#tab-([0-6])$/)
  if(m)panels[+m[1]].scrollIntoView()
  follow()
 })
 plotVideos(p,'views')
 $('metricSelect').onchange=e=>plotVideos({...p,videos:selectedVideos(p,$('flMode').selectedIndex)},e.target.value)
 $('seeAds').onclick=()=>{if(!showFeature(p,'clips'))return upgrade(p);$('rPaid').selectedIndex=1;$('rTerm').value='';$('rLength').selectedIndex=0;$('rPaid').oninput();jump(0)}
 applyTierControls(p)
 $('pdfSummary').onclick=()=>{if(!canDownload())return upgrade(p,true);buildSheet(p);window.print();FLPolicy.take('pdf');applyTierControls(p)}
 window.addEventListener('beforeprint',()=>buildSheet(p))
}
function summaryHTML(p){
 const all=p.videos,ads=paidRows(all),plain=all.filter(v=>v.paid===false)
 const recent=all.slice(0,20).reverse(), peak=Math.max(1,...recent.map(v=>v.views||0))
 const record=showFeature(p,'audience')&&p.audience||{}
 const demo=demoGroups.map(([title,labels],g)=>{
  const values=combined(record,g)
  return '<div><b>'+title+'</b>'+(values?labels.map((name,i)=>'<div class="paperBar"><span>'+name+'</span><div><i style="width:'+values[i]+'%"></i></div><strong>'+values[i]+'%</strong></div>').join(''):'<p>확인된 자료 없음</p>')+'</div>'
 }).join('')
 const ranked=byViews(all),adTop=byViews(ads)[0]
 const picks=adTop?[adTop,...ranked.filter(v=>v.id!==adTop.id).slice(0,2)]:ranked.slice(0,3)
 const share=all.length?Math.round(ads.length*1000/all.length)/10+'%':'—'
 return '<div class="paperTitle"><b>◩ findlist</b><span>YOUTUBE　 /　 채널 협업 리포트</span></div>'+
 '<div class="paperProfile"><div><h1>'+esc(p.name)+'</h1><small>'+esc(p.handle||'')+'　·　'+categories(p)+'　·　최근 게시 '+date(all[0]?.date)+'</small></div><b>'+(p.email?'공개 문의 메일 있음':'공개 문의 메일 미등록')+'</b></div>'+
 stats([['구독자',shortCount(p.subscribers,'명')],['영상 평균 조회수',average(all,'views')],['누적 조회수',shortCount(p.views,'회')],['광고 표시 비중',share]])+
 benchmark(p,true)+'<h2>광고 표시 여부별 성과</h2>'+performance([['전체',all],['광고 표시',ads],['표시 없음',plain]])+
 '<h2>영상별 조회수　<small>최근 '+recent.length+'편 · 게시일순　/　진한 색은 광고 표시 영상</small></h2><div class="paperChart">'+recent.map(v=>'<div style="height:'+(v.views?Math.max(2,v.views/peak*100):0)+'%;background:'+(v.paid===true?'#11634f':'#a0cfc1')+'"></div>').join('')+'</div><div class="plotLegend"><small>'+date(recent[0]?.date)+'</small><small>최고 '+shortCount(byViews(recent)[0]?.views,'회')+'</small><small>'+date(recent.at(-1)?.date)+'</small></div>'+
 (showFeature(p,'audience')? '<h2>검색 관심층 · '+ageBand(record).label+'　<small>채널명 검색 기준 '+esc(record.day||'')+' · 실제 시청자와 다를 수 있습니다.</small></h2><div class="paperDemo">'+demo+'</div>':'')+
 '<h2>대표 영상　<small>광고 표시 영상 중 조회수 1위 우선 · 나머지는 조회수순</small></h2>'+
 (picks.map(v=>'<div class="paperVideo"><small>'+(v.paid===true?'광고 표시':v.paid===false?'표시 없음':'미확인')+'</small><span>'+esc(v.name)+'</span><b>'+shortCount(v.views,'회')+'</b></div>').join('')||'<p>조회수 자료 없음</p>')+
 (showFeature(p,'fees')? '<footer>예상 단가　'+['브랜디드','PPL','숏폼'].map((x,i)=>x+' '+feeLabel(p.fees?.[i])).join('　·　')+'</footer>':'<footer>파인리스트 · 채널 리포트</footer>')
}
function buildSheet(p){
 if(!canDownload()){$('printSheet')?.remove();return}
 let sheet=$('printSheet')
 if(!sheet){sheet=document.createElement('article');sheet.id='printSheet';document.body.append(sheet)}
 sheet.innerHTML=summaryHTML(p)
}
function paintReport(p){
 const rows=p.videos, last=period(p,90), paid=paidRows(rows), best=byViews(rows)[0]
 document.title=p.name+' · 채널 리포트 | 파인리스트'
 const back='<a class="link" href="/#channels" id="returnList">← 목록으로</a>'
 reportRoot.innerHTML='<div class="reportTop">'+back+'</div>'+
 '<section class="reportHead"><div>'+profile(p)+'<p>개설 '+date(p.created)+'　·　최근 게시 '+date(rows[0]?.date)+'</p></div><div class="yactions">'+saveButton(p)+'<button id="pdfSummary" title="한 페이지 PDF로 저장"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>다운로드</button><button class="primary" id="proposal"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3"/></svg>광고 제안</button></div></section>'+
 keyCards(p)+
 '<section class="panel flScores"><div class="dashTitle"><h2>협업 추천 분석</h2><select id="flMode" aria-label="추천 분석 영상 길이"><option>전체 영상</option><option>숏폼 · 3분 이하</option><option>롱폼 · 3분 초과</option></select></div><div id="flBody">'+scorePanel(p)+'</div></section>'+
 '<section class="panel"><div class="dashTitle"><h2>형식별 성과</h2><b id="flRank" style="font-size:12px;color:#117457"></b></div>'+matrix(['최근 90일','게시','평균 조회','평균 좋아요','평균 댓글','광고 유지율'],[2,1].map(m=>{const a=selectedVideos({videos:last},m),r=p.insights?.[m]?.retention;return [m===1?'숏폼':'롱폼',a.length+'편',average(a,'views'),average(a,'likes'),average(a,'comments'),r==null?'—':r+'%']}))+'<small>숏폼은 3분 이하, 롱폼은 3분 초과입니다. 길이 미확인 영상은 제외합니다.</small></section>'+
 '<div id="flBench">'+benchmark(p)+'</div>'+overview(p)+
 '<div class="reportGrid"><section class="panel"><h2>최근 90일 업로드 성과</h2>'+performance([['전체',last],['광고 표시',paidRows(last)],['표시 없음',last.filter(v=>v.paid===false)]])+'</section>'+
 '<section class="panel"><h2>채널 진단</h2>'+matrix(['항목','확인값'],[['최근 30일 게시',period(p,30).length+'편'],['평균 좋아요',average(rows,'likes')],['평균 댓글',average(rows,'comments')],['공개 문의 메일',p.email?'등록됨':'미등록']])+'</section></div>'+
 '<div class="reportTabs">'+sections.map((name,i)=>'<button data-section="'+i+'">'+name+(i===1?' · '+paid.length:'')+'</button>').join('')+'</div>'+sections.map((name,i)=>'<section class="panel reportPane" aria-label="'+name+'" id="tab-'+i+'"></section>').join('')+''
 try{
  const prev=JSON.parse(sessionStorage.getItem('fl.return'))
  if(prev&&new URL(prev.url).origin===location.origin&&new URL(prev.url).pathname!=='/channel.html'){
   $('returnList').href=prev.url
  }
 }catch{}
 $('proposal').onclick=()=>proposal(p)
 peerRank(p)
 $('flMode').onchange=e=>{
  const mode=e.target.selectedIndex,group={...p,videos:selectedVideos(p,mode)}
  $('flBody').innerHTML=scorePanel(p,mode)
  $('flBench').innerHTML=benchmark(group)
  plotVideos(group,$('metricSelect').value)
  if($('rLength')){$('rLength').selectedIndex=mode;$('rLength').oninput()}
 }
 attachReport(p)
}
async function loadReport(){
 try{
  if(!/^UC[\w-]{22}$/.test(targetId))throw Error('채널 주소를 확인해 주세요.')
  if(previewTier()&&!FLPolicy.allow('detail',targetId)){window.refreshTier=()=>location.reload();reportRoot.innerHTML='<p class="panel">상세 조회 권한 또는 이용 한도를 확인해 주세요. <a href="/studio.html#pricing">요금 안내</a></p>';return}
  const p=await read({section:'detail',target:targetId})
  const tier=previewTier()
  if(!tier){p.premium=false;delete p.audience;delete p.fees}
  if(tier)p.premium=true
  if(tier&&p.previewFees){
   p.premium=true
   p.fees=p.previewFees
  }
  if(p.premium){
   const local=stored('naver.dist.'+p.id)[0]
   if(local&&(!p.audience||(local.day||'')>=(p.audience.day||'')))p.audience=local
  }
  function recordUsage(){
   if(!p.premium)return
   FLPolicy.take('detail',p.id)
   if(p.insights?.some(x=>x.pressure?.level))FLPolicy.take('pressure',p.id)
   if(p.videos.some(v=>v.paid===true))FLPolicy.take('clips',p.id)
   if(stored('brands.'+p.id).length)FLPolicy.take('brands',p.id)
   if(p.audience)FLPolicy.take('audience',p.id)
   if(p.fees?.some(Boolean))FLPolicy.take('fees',p.id)
  }
  recordUsage()
  visit(p)
  paintReport(p)
  window.refreshTier=async()=>{
   const mode=previewTier()
   if(mode&&!FLPolicy.allow('detail',targetId)){location.reload();return}
   const update=()=>{
    $('flBody').innerHTML=scorePanel(p,$('flMode').selectedIndex)
    peerRank(p)
    reportRoot.querySelector('.keyCards').outerHTML=keyCards(p)
    switchReport(p,1)
    applyTierControls(p)
    switchReport(p,3)
    switchReport(p,4)
    $('printSheet')?.remove()
   }
   p.premium=false
   delete p.fees
   delete p.audience
   update()
   if(!mode)return
   try{
    const data=await read({section:'detail',target:targetId})
    if(mode!==previewTier())return
    p.premium=!!mode
    if(p.premium){
      p.insights=data.insights
      p.fees=data.fees||data.previewFees
      const local=stored('naver.dist.'+p.id)[0]
      p.audience=local&&(!data.audience||(local.day||'')>=(data.audience.day||''))?local:data.audience
    }
    recordUsage();update()
   }catch{tell('채널 정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.')}
  }
 }catch(e){reportRoot.innerHTML='<a href="/#channels">← 유튜브 검색</a><p class="panel">'+esc(e.message)+'</p><button id="retryReport">다시 시도</button>';$('retryReport').onclick=loadReport}
}
loadReport()
