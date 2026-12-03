'use strict'
const reportRoot=$('report')
const sections=['최근 영상','협업 브랜드','영상 성과','검색자 분포','광고 단가','채널 분석','유사 채널']
const targetId=new URLSearchParams(location.search).get('target')
const esc=escapeText
const paidRows=arr=>arr.filter(v=>v.paid===true)
const average=(rows,field)=>{
 const counts=rows.map(v=>v[field]).filter(n=>n!=null&&Number.isFinite(Number(n)))
 return counts.length?num(Math.round(counts.reduce((a,n)=>a+Number(n),0)/counts.length)):'—'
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
 return matrix(['구분','표본','평균 조회','평균 좋아요','평균 댓글'],groups.map(([label,rows])=>[label,rows.length+'편',...['views','likes','comments'].map(field=>average(rows,field))]))
}
function durationSec(v){
 const d=String(v.duration??'')
 if(/^\d+$/.test(d))return Number(d)||null
 const m=d.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
 return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0)||null:null
}
function videoList(p){
 const pane=$('reportPane')
 pane.innerHTML='<div class="row"><h2>최근 영상 <small id="rCount"></small></h2><button class="right" id="rView">표 보기</button></div><div class="rf"><input type="search" placeholder="영상 제목 검색" aria-label="영상 제목" id="rTerm"><select id="rLength" aria-label="영상 길이"><option>길이 전체</option><option>3분 이하</option><option>3분 초과</option></select><select id="rPaid" aria-label="광고 표시"><option>광고 여부 전체</option><option>광고 표시</option><option>표시 없음</option></select><select id="rSort" aria-label="영상 정렬"><option>최신순</option><option>조회수순</option><option>좋아요순</option><option>댓글순</option></select></div><div id="rRows"></div>'
 let tableMode=false
 function refresh(){
  const q=$('rTerm').value.trim().toLowerCase(), len=$('rLength').selectedIndex, ad=$('rPaid').selectedIndex, key=['date','views','likes','comments'][$('rSort').selectedIndex]
  const rows=p.videos.filter(v=>String(v.name||'').toLowerCase().includes(q)&&(!ad||v.paid===(ad===1))&&(!len||(durationSec(v)!=null&&(durationSec(v)<=180)===(len===1))))
  rows.sort((a,b)=>key==='date'?Date.parse(b.date)-Date.parse(a.date):(b[key]??-1)-(a[key]??-1))
  $('rCount').textContent=rows.length+'편'
  $('rRows').innerHTML=!rows.length?'<p>조건에 맞는 영상이 없습니다.</p>':tableMode?reportRows(p,rows):thumbs({...p,videos:rows})
 }
 $('rView').onclick=()=>{tableMode=!tableMode;$('rView').textContent=tableMode?'이미지 보기':'표 보기';refresh()}
 for(const id of ['rTerm','rLength','rPaid','rSort'])$(id).oninput=refresh
 refresh()
}
function downloadReport(p){
 const safe=v=>{const s=String(v??'');return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'}
 const data=[['채널','영상','게시일','조회수','좋아요','댓글','광고 표시'],...p.videos.map(v=>[p.name,v.name,date(v.date),v.views,v.likes,v.comments,v.paid==null?'미확인':v.paid?'표시됨':'표시 없음'])]
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(['\ufeff'+data.map(r=>r.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 link.download='findlist-'+p.id+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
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
function quotes(p,pane){
 const key='quotes.'+p.id, values=stored(key)
 pane.innerHTML='<h2>광고 단가</h2><p class="hint">직접 받은 견적과 예상 조회수를 입력하면 조회당 비용을 계산합니다. 입력값은 이 브라우저에만 저장됩니다.</p>'+['브랜디드','PPL','Shorts'].map((name,i)=>'<div class="quote"><b>'+name+'</b><label>견적(원) <input type="number" min="0" id="fee'+i+'"></label><label>예상 조회수 <input type="number" min="1" id="reach'+i+'"></label><b id="cpv'+i+'"></b></div>').join('')+'<h3>광고 표시 여부별 성과</h3>'+performance([['광고 표시',paidRows(p.videos)],['표시 없음',p.videos.filter(v=>v.paid===false)]])
 for(let i=0;i<3;i++){
  const a=$('fee'+i),b=$('reach'+i)
  a.value=values[i]?.[0]??'';b.value=values[i]?.[1]??''
  const calc=()=>{$('cpv'+i).textContent=a.value!==''&&+a.value>=0&&+b.value>0?'조회당 '+(+a.value/+b.value).toFixed(2)+'원':'조회당 —'}
  a.oninput=b.oninput=()=>{values[i]=[a.value,b.value];calc();persistList(key,values)}
  calc()
 }
}
const demoGroups=[['성별',['남성','여성']],['연령대',['0–12세','13–19세','20–24세','25–29세','30–39세','40–49세','50세 이상']]]
function validDist(a,n){
 return Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100)&&Math.abs(a.reduce((s,x)=>s+x,0)-100)<=1.01
}
function drawAudience(record){
 return '<div class="audGrid">'+demoGroups.map(([name,labels],g)=>{
 const sets=[record.pc?.[g],record.mobile?.[g]]
 const has=sets.some(a=>validDist(a,labels.length))
 return '<section><h3>'+name+' 비율</h3>'+(has?labels.map((l,i)=>'<div class="audLine"><b>'+l+'</b><div>'+sets.map((a,j)=>validDist(a,labels.length)?'<div class="audBar"><span><i class="device'+j+'" style="width:'+a[i]+'%"></i></span><strong aria-label="'+(j?'모바일':'PC')+' '+a[i]+'%">'+a[i]+'%</strong></div>':'').join('')+'</div></div>').join(''):'<p class="hint">등록된 비율이 없습니다.</p>')+'</section>'
 }).join('')+'</div>'
}
function audience(p,pane){
 const key='naver.dist.'+p.id
 const record=stored(key)[0]||{}
 const form=['pc','mobile'].map((d,j)=>'<fieldset><legend>'+(j?'모바일':'PC')+'</legend>'+demoGroups.map(([name,labels],g)=>'<div class="audInputs">'+labels.map((label,i)=>'<label>'+label+'<input type="number" step="any" min="0" max="100" id="'+d+g+i+'" value="'+esc(record[d]?.[g]?.[i]??'')+'"></label>').join('')+'</div>').join('')+'</fieldset>').join('')
 pane.innerHTML='<h2>네이버 검색자 분포</h2><p class="hint">네이버에서 해당 키워드를 검색한 이용자 기준입니다. 유튜브 시청자 구성과 다를 수 있습니다.</p>'+
 (record.keyword?'<div class="audLegend"><b>'+esc(record.keyword)+'</b><small>확인일 '+esc(record.day)+' · 직접 입력</small>'+(record.pc?.some(Boolean)?'<span><i class="device0"></i>PC</span>':'')+(record.mobile?.some(Boolean)?'<span><i class="device1"></i>모바일</span>':'')+'</div>':'')+drawAudience(record)+
 '<details class="audEdit"><summary>검색자 비율 '+(record.keyword?'수정':'입력')+'</summary><p class="hint">네이버 검색광고 키워드 도구에서 확인한 값만 입력하세요. 기기별로 성별 또는 연령대 한 묶음을 모두 입력하고, 모르는 묶음은 비워 두세요. 이 브라우저에만 저장됩니다.</p><form id="audForm"><div class="rf"><label>확인한 키워드 <input id="audKeyword" required maxlength="100" value="'+esc(record.keyword||p.name)+'"></label><label>확인일 <input id="audDay" required type="date" value="'+esc(record.day||new Date(Date.now()+32400000).toISOString().slice(0,10))+'"></label></div>'+form+'<div class="row"><button class="primary">비율 저장</button><small id="audErr" role="alert"></small></div></form></details>'
 $('audForm').onsubmit=e=>{
  e.preventDefault()
  const item={keyword:$('audKeyword').value.trim(),day:$('audDay').value,pc:[],mobile:[]}
  let any=false
  for(const d of ['pc','mobile'])for(const [g,[label,labels]] of demoGroups.entries()){
   const values=labels.map((_,i)=>$(d+g+i).value)
   if(values.every(x=>x===''))continue
   if(values.includes('')||!validDist(values.map(Number),labels.length)){
    $('audErr').textContent=(d==='pc'?'PC':'모바일')+' '+label+' 항목을 모두 입력하고 합계가 100%인지 확인하세요.'
    return
   }
   item[d][g]=values.map(Number);any=true
  }
  if(!any||!item.keyword){$('audErr').textContent='키워드와 비율을 한 묶음 이상 입력하세요.';return}
  try{localStorage.setItem('fl.v1.'+key,JSON.stringify([item]))}catch{$('audErr').textContent='브라우저에 저장할 수 없습니다.';return}
  audience(p,pane)
 }
}
async function switchReport(p,i){
 const pane=$('reportPane')
 document.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.section===i))
 pane.dataset.section=i
 const all=p.videos
 if(i===0)return videoList(p)
 if(i===1)return brands(p,pane)
 if(i===2){
  const top=byViews(all).slice(0,5)
  pane.innerHTML='<h2>조회수 상위 영상</h2>'+(top.length?reportRows(p,top):'<p>조회수 정보가 없습니다.</p>')+'<h3>영상 길이별 반응</h3>'+performance([['3분 이하',all.filter(v=>durationSec(v)&&durationSec(v)<=180)],['3분 초과',all.filter(v=>durationSec(v)>180)]])+'<small>길이가 확인된 영상만 포함합니다. 길이만으로 Shorts 여부를 판단하지 않습니다.</small>'
 }
 if(i===3)return audience(p,pane)
 if(i===4)return quotes(p,pane)
 if(i===5)pane.innerHTML='<h2>채널 누적 실적</h2>'+stats([['구독자',num(p.subscribers)],['공개 영상',num(p.total)],['누적 조회수',num(p.views)],['채널 개설일',date(p.created)]])+'<h3>구독자 성장 추이</h3><p>현재 조회할 수 있는 구독자 수는 '+date(p.updated)+' 수집분 한 시점뿐입니다. 12주 추이를 표시하려면 이전 기록이 필요합니다.</p>'+analysisPanel(p).split('<div class="row">')[0]
 if(i===6){
  const category=p.categories?.[0]
  if(!category||category==='분류 보류'){pane.innerHTML='채널 분야가 확정되면 같은 분야의 후보를 표시합니다.';return}
  pane.innerHTML='같은 분야의 채널을 찾는 중입니다…'
  try{
   const r=await read({section:'channels',category,order:'subs',page:1})
   if(+pane.dataset.section!==6)return
   const rows=r.rows.filter(x=>x.id!==p.id).slice(0,6)
   rows.forEach(x=>x.classified=r.classified)
   pane.innerHTML='<h2>같은 분야의 채널</h2><p class="hint">'+esc(category)+' · 구독자순 최대 6개</p>'+(rows.length?table(rows,0):'다른 채널이 없습니다.')
   drawTray()
  }catch(e){if(+pane.dataset.section===6)pane.textContent=e.message}
 }
}
function paintReport(p){
 const rows=p.videos, last=period(p,90), paid=paidRows(rows), best=byViews(rows)[0]
 document.title=p.name+' · 채널 리포트 | 파인리스트'
 const back='<a class="link" href="/#channels" id="returnList">← 목록으로</a>'
 reportRoot.innerHTML='<div class="reportTop">'+back+'<small>YouTube　·　'+date(p.updated)+' 수집</small></div>'+
 '<section class="reportHead"><div>'+profile(p)+'<p>개설 '+date(p.created)+'　·　최근 게시 '+date(rows[0]?.date)+'</p></div><div class="yactions">'+saveButton(p)+collect(p)+'<button id="download">CSV 다운로드</button><button class="primary" id="proposal">광고 제안</button></div></section>'+
 stats([['구독자',num(p.subscribers)],['영상 평균 조회수',average(rows,'views')],['누적 조회수',num(p.views)],['공개 영상',num(p.total)],['광고 표시 / 수집 영상',paid.length+' / '+rows.length]])+
 '<div class="reportGrid"><section class="panel"><h2>최근 90일 업로드 성과</h2><p class="hint">수집일 기준 · 기간 내 수집 영상 '+last.length+'편</p>'+performance([['전체',last],['광고 표시',paidRows(last)],['표시 없음',last.filter(v=>v.paid===false)]])+'</section>'+
 '<section class="panel"><h2>채널 진단</h2><p class="hint">최근 수집 영상 '+rows.length+'편 기준</p>'+matrix(['항목','확인값'],[['최근 30일 게시',period(p,30).length+'편'],['평균 좋아요',average(rows,'likes')],['평균 댓글',average(rows,'comments')],['공개 문의 메일',p.email?'등록됨':'미등록']])+'</section></div>'+
 '<div class="reportGrid"><section class="insight"><b>주목할 영상</b>'+(best?'<button data-channel="'+esc(p.id)+'" data-video="'+esc(best.id)+'">'+esc(best.name)+' · 조회 '+num(best.views)+'회 ↗</button>':'조회수 정보 없음')+'</section><section class="insight"><b>검토할 점</b>'+(Number(p.total)>rows.length?'공개 영상 '+num(p.total)+'편 중 최근 '+rows.length+'편을 분석했습니다. ':'')+'광고 표시는 확인된 영상만 집계하며, 실제 협업 건수와 다를 수 있습니다.</section></div>'+
 '<div class="reportTabs">'+sections.map((name,i)=>'<button data-section="'+i+'">'+name+(i===1?' · '+paid.length:'')+'</button>').join('')+'</div><section class="panel" id="reportPane"></section><small>평균은 해당 지표가 공개된 수집 영상 기준입니다. 값이 없으면 — 로 표시합니다.</small>'
 try{
  const prev=JSON.parse(sessionStorage.getItem('fl.return'))
  if(prev&&new URL(prev.url).origin===location.origin&&new URL(prev.url).pathname!=='/channel.html'){
   $('returnList').href=prev.url
  }
 }catch{}
 $('proposal').onclick=()=>proposal(p)
 $('download').onclick=()=>downloadReport(p)
 document.querySelectorAll('button[data-section]').forEach(b=>b.onclick=()=>{
  history.replaceState(null,'','#tab-'+b.dataset.section)
  switchReport(p,+b.dataset.section)
 })
 switchReport(p,Number(location.hash.match(/^#tab-([0-6])$/)?.[1]||0))
}
async function loadReport(){
 try{
  if(!/^UC[\w-]{22}$/.test(targetId))throw Error('채널 주소를 확인해 주세요.')
  const p=await read({section:'detail',target:targetId})
  visit(p)
  paintReport(p)
 }catch(e){reportRoot.innerHTML='<a href="/#channels">← 유튜브 검색</a><p class="panel">'+esc(e.message)+'</p><button id="retryReport">다시 시도</button>';$('retryReport').onclick=loadReport}
}
loadReport()
