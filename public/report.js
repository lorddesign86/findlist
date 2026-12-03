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
 return matrix(['구분','표본','평균 조회','평균 좋아요','평균 댓글'],groups.map(([label,rows])=>[label,rows.length+'편',...['views','likes','comments'].map(field=>average(rows,field))]))
}
function durationSec(v){
 const d=String(v.duration??'')
 if(/^\d+$/.test(d))return Number(d)||null
 const m=d.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
 return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0)||null:null
}
function videoList(p){
 const pane=$('tab-0')
 pane.innerHTML='<div class="row"><h2>최근 영상 <small id="rCount"></small></h2><button class="right" id="rView">표 보기</button></div><div class="rf"><input type="search" placeholder="영상 제목 검색" aria-label="영상 제목" id="rTerm"><select id="rLength" aria-label="영상 길이"><option>길이 전체</option><option>3분 이하</option><option>3분 초과</option></select><select id="rPaid" aria-label="광고 표시"><option>광고 여부 전체</option><option>광고 표시</option><option>표시 없음</option></select><select id="rSort" aria-label="영상 정렬"><option>최신순</option><option>조회수순</option><option>좋아요순</option><option>댓글순</option></select></div><div id="rRows"></div>'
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
function combined(record,g){
 const parts=[record.pc?.[g],record.mobile?.[g]].filter(a=>validDist(a,g?7:2))
 if(!parts.length)return null
 if(parts.length===1)return parts[0]
 return parts[0].map((x,i)=>Math.round((x+parts[1][i])*50)/100)
}
function audience(p,pane){
 const record=stored('naver.dist.'+p.id)[0]||{}
 const title='<h2>검색 관심층 분석</h2>'
 const groups=demoGroups.map(([,labels],g)=>combined(record,g))
 if(!groups.some(Boolean)){pane.innerHTML=title+'<p class="hint">확인된 검색자 분포가 없습니다.</p>';return}
 const summary=[]
 const charts=demoGroups.map(([name,labels],g)=>{
  const values=groups[g]
  if(!values)return '<section><h3>'+name+' 비율</h3><p>자료 없음</p></section>'
  const peak=Math.max(...values)
  summary.push(['가장 높은 비중 · '+name,labels.filter((_,i)=>values[i]===peak).join(' · ')+' '+peak+'%'])
  return '<section><h3>'+name+' 비율</h3>'+labels.map((l,i)=>'<div class="audLine"><b>'+l+'</b><div class="audBar"><span><i class="device1" style="width:'+values[i]+'%"></i></span><strong>'+values[i]+'%</strong></div></div>').join('')+'</section>'
 }).join('')
 pane.innerHTML=title+'<div class="audLegend"><small>외부 검색 통계 · 직접 등록 · 채널명 검색 기준'+(record.day?' · '+esc(record.day):'')+' · 기기별 단순 평균, 한쪽만 있으면 해당 값 적용</small></div>'+stats(summary)+'<div class="audGrid">'+charts+'</div>'
}
async function switchReport(p,i){
 const pane=$('tab-'+i)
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
 if(i===5)pane.innerHTML='<h2>채널 누적 실적</h2>'+stats([['구독자',shortCount(p.subscribers,'명')],['공개 영상',shortCount(p.total,'편')],['누적 조회수',shortCount(p.views,'회')],['채널 개설일',date(p.created)]])+'<h3>구독자 성장 추이</h3><p>현재 조회할 수 있는 구독자 수는 '+date(p.updated)+' 수집분 한 시점뿐입니다. 12주 추이를 표시하려면 이전 기록이 필요합니다.</p>'+analysisPanel(p).split('<div class="row">')[0]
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
function benchmark(p,print=false){
 const rows=byViews(p.videos),ads=paidRows(rows),other=rows.filter(v=>v.paid===false)
 const mid=a=>a.length?(Number(a[Math.floor(a.length/2)].views)+Number(a[Math.floor((a.length-1)/2)].views))/2:null
 const a=mid(ads),b=mid(other),m=mid(rows)
 const compare=ads.length>=3&&other.length>=3&&b>0
 const delta=compare?Math.round((a/b-1)*100):null
 const note=compare?'광고 표시 영상의 조회수 중앙값이 표시 없는 영상'+(delta===0?'과 비슷해요.':'보다 '+Math.abs(delta).toLocaleString('ko-KR')+'% '+(delta>0?'높아요.':'낮아요.')):'두 그룹에 조회수가 공개된 영상이 각각 3편 이상이고 비교 기준이 0보다 클 때 차이를 표시합니다.'
 if(print)return '<div class="briefNote">조회수 중앙값　'+shortCount(m,'회')+'　 ·　'+(compare?note:'광고 성과 비교 자료 부족')+'</div>'
 const total=rows.reduce((s,v)=>s+Number(v.views),0)
 const top=rows.slice(0,3).reduce((s,v)=>s+Number(v.views),0)
 const pct=total&&rows.length>3?Math.round(top/total*1000)/10:null
 const bar=(label,n,val)=>'<div class="benchLine"><span>'+label+' · '+n+'편</span><div><i style="width:'+(100*val/Math.max(a,b,1))+'%"></i></div><b>'+shortCount(val,'회')+'</b></div>'
 return '<section class="bench"><div><small>01　 /　 광고 성과 비교</small><h2>'+(compare?note:'광고 표시 여부별 조회수 중앙값')+'</h2>'+bar('광고 표시',ads.length,a)+bar('표시 없음',other.length,b)+'<small>'+(compare?'조회수 순으로 정렬한 가운데 값입니다. 게시 시점과 영상 길이에 따라 차이가 날 수 있어요.':note)+'</small></div><div><small>02　 /　 조회수 집중도</small><h2>상위 3편의 조회 비중　'+(pct==null?'—':pct+'%')+'</h2><div class="segments">'+(pct==null?'':rows.map((v,i)=>'<i title="'+esc(v.name)+' · '+num(v.views)+'회" style="flex:'+Number(v.views)+';background:'+(i<3?['#68ebc4','#55d1b4','#41b9a2'][i]:'#426862')+'"></i>').join(''))+'</div><small>'+(pct==null?'조회수가 공개된 영상 4편부터 비교합니다.':'수집 영상 중 조회수 공개 '+rows.length+'편 기준 · 중앙값 '+shortCount(m,'회'))+'</small></div></section>'
}
function overview(p){
 const rows=p.videos,n=rows.length,yes=paidRows(rows).length,no=rows.filter(v=>v.paid===false).length
 const pct=x=>n?Math.round(x*1000/n)/10:0
 return '<div class="dashCharts"><section class="panel"><div class="dashTitle"><h2>영상별 성과</h2><select id="metricSelect" aria-label="그래프 지표"><option value="views">조회수</option><option value="likes">좋아요</option><option value="comments">댓글</option></select></div><div id="metricPlot"></div></section>'+
 '<section class="panel"><div class="dashTitle"><h2>광고 표시 비중</h2><small>수집 '+n+'편 기준</small></div><div class="ringWrap"><div class="adRing" style="background:conic-gradient(#13785f '+pct(yes)+'%,#a7dbcb 0 '+pct(yes+no)+'%,#e6e9ed 0)"><div><strong>'+(n?pct(yes)+'%':'—')+'</strong><small>광고 표시</small></div></div><div class="ringKeys">'+[['광고 표시',yes,'#13785f'],['표시 없음',no,'#a7dbcb'],['미확인',n-yes-no,'#e6e9ed']].map(([label,count,color])=>'<div><i style="background:'+color+'"></i>'+label+'<b>'+count+'편</b></div>').join('')+'</div></div><button id="seeAds">광고 표시 영상 보기 →</button></section></div>'
}
function plotVideos(p,key){
 const plot=$('metricPlot'),items=p.videos.slice(0,20).reverse()
 const known=items.filter(x=>x[key]!=null)
 if(!known.length){plot.innerHTML='<p class="hint">공개된 지표가 없습니다.</p>';return}
 const peak=Math.max(...known.map(x=>Number(x[key]))),unit=key==='views'?'회':'개'
 const label=v=>date(v.date)+' · '+(v[key]==null?'미공개':num(v[key])+unit)+(v.paid===true?' · 광고 표시':'')
 const best=known.find(v=>Number(v[key])===peak)
 plot.innerHTML='<div class="plotLegend"><small>최근 '+items.length+'편 · 게시일순</small><small>최고 '+shortCount(peak,unit)+'</small><small>평균 '+average(items,key)+'</small></div><div class="plotBars">'+items.map((v,i)=>'<button data-index="'+i+'" data-channel="'+esc(p.id)+'" data-video="'+esc(v.id)+'" aria-label="'+esc(v.name)+' '+esc(label(v))+'"><i style="height:'+(v[key]>0?Math.max(2,v[key]/peak*100):0)+'%" class="'+(v===best?'peak':'')+'"></i></button>').join('')+'</div><div class="plotLegend"><small>'+date(items[0].date)+'</small><small>'+date(items.at(-1).date)+'</small></div><div id="plotInfo"></div>'
 const show=v=>{$('plotInfo').textContent=label(v)+'　'+(v.name||'')}
 show(best)
 plot.querySelectorAll('button').forEach(b=>{b.onfocus=b.onmouseenter=()=>show(items[+b.dataset.index])})
 plot.onmouseleave=()=>show(best)
}
function attachReport(p){
 const buttons=Array.from(document.querySelectorAll('button[data-section]'))
 const panels=sections.map((_,i)=>$('tab-'+i))
 const jump=i=>{history.replaceState(null,'','#tab-'+i);panels[i].scrollIntoView({behavior:'smooth',block:'start'})}
 buttons.forEach((b,i)=>b.onclick=()=>jump(i))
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
 $('metricSelect').onchange=e=>plotVideos(p,e.target.value)
 $('seeAds').onclick=()=>{$('rPaid').selectedIndex=1;$('rTerm').value='';$('rLength').selectedIndex=0;$('rPaid').oninput();jump(0)}
 $('pdfSummary').onclick=()=>{buildSheet(p);window.print()}
 window.addEventListener('beforeprint',()=>buildSheet(p))
}
function summaryHTML(p){
 const all=p.videos,ads=paidRows(all),plain=all.filter(v=>v.paid===false)
 const recent=all.slice(0,20).reverse(), peak=Math.max(1,...recent.map(v=>v.views||0))
 const record=stored('naver.dist.'+p.id)[0]||{}
 const demo=demoGroups.map(([title,labels],g)=>{
  const values=combined(record,g)
  return '<div><b>'+title+'</b>'+(values?labels.map((name,i)=>'<div class="paperBar"><span>'+name+'</span><div><i style="width:'+values[i]+'%"></i></div><strong>'+values[i]+'%</strong></div>').join(''):'<p>확인된 자료 없음</p>')+'</div>'
 }).join('')
 const ranked=byViews(all),adTop=byViews(ads)[0]
 const picks=adTop?[adTop,...ranked.filter(v=>v.id!==adTop.id).slice(0,2)]:ranked.slice(0,3)
 const share=all.length?Math.round(ads.length*1000/all.length)/10+'%':'—'
 return '<div class="paperTitle"><b>◩ findlist</b><span>YOUTUBE　 /　 채널 협업 리포트　 ·　 '+date(p.updated)+' 기준</span></div>'+
 '<div class="paperProfile"><div><h1>'+esc(p.name)+'</h1><small>'+esc(p.handle||'')+'　·　'+categories(p)+'　·　최근 게시 '+date(all[0]?.date)+'</small></div><b>'+(p.email?'공개 문의 메일 있음':'공개 문의 메일 미등록')+'</b></div>'+
 stats([['구독자',shortCount(p.subscribers,'명')],['영상 평균 조회수',average(all,'views')],['90일 내 수집 영상',period(p,90).length+'편'],['광고 표시 비중',share]])+
 benchmark(p,true)+'<h2>광고 표시 여부별 성과</h2>'+performance([['수집 영상 전체',all],['광고 표시',ads],['표시 없음',plain]])+
 '<h2>영상별 조회수　<small>최근 '+recent.length+'편 · 게시일순　/　진한 색은 광고 표시 영상</small></h2><div class="paperChart">'+recent.map(v=>'<div style="height:'+(v.views?Math.max(2,v.views/peak*100):0)+'%;background:'+(v.paid===true?'#11634f':'#a0cfc1')+'"></div>').join('')+'</div><div class="plotLegend"><small>'+date(recent[0]?.date)+'</small><small>최고 '+shortCount(byViews(recent)[0]?.views,'회')+'</small><small>'+date(recent.at(-1)?.date)+'</small></div>'+
 '<h2>검색 관심층　<small>외부 검색 통계 · 채널명 검색 기준 '+esc(record.day||'')+' · 실제 시청자와 다를 수 있습니다.</small></h2><div class="paperDemo">'+demo+'</div>'+
 '<h2>대표 영상　<small>광고 표시 영상 중 조회수 1위 우선 · 나머지는 조회수순</small></h2>'+
 (picks.map(v=>'<div class="paperVideo"><small>'+(v.paid===true?'광고 표시':v.paid===false?'표시 없음':'미확인')+'</small><span>'+esc(v.name)+'</span><b>'+shortCount(v.views,'회')+'</b></div>').join('')||'<p>조회수 자료 없음</p>')+
 '<footer>최근 수집 '+all.length+'편 기준 · 광고 표시 '+ads.length+'편 · 표시 없음 '+plain.length+'편 · 미확인 '+(all.length-ads.length-plain.length)+'편<br>평균은 각 지표가 공개된 영상만 집계했습니다. 검색 관심층은 기기별 단순 평균이며 한쪽만 있으면 해당 값을 사용합니다.</footer>'
}
function buildSheet(p){
 let sheet=$('printSheet')
 if(!sheet){sheet=document.createElement('article');sheet.id='printSheet';document.body.append(sheet)}
 sheet.innerHTML=summaryHTML(p)
}
function paintReport(p){
 const rows=p.videos, last=period(p,90), paid=paidRows(rows), best=byViews(rows)[0]
 document.title=p.name+' · 채널 리포트 | 파인리스트'
 const back='<a class="link" href="/#channels" id="returnList">← 목록으로</a>'
 reportRoot.innerHTML='<div class="reportTop">'+back+'<small>YouTube　·　'+date(p.updated)+' 수집</small></div>'+
 '<section class="reportHead"><div>'+profile(p)+'<p>개설 '+date(p.created)+'　·　최근 게시 '+date(rows[0]?.date)+'</p></div><div class="yactions">'+saveButton(p)+collect(p)+'<button id="pdfSummary" class="primary">한 장 요약 PDF</button><button id="download">영상 CSV</button><button class="primary" id="proposal">광고 제안</button></div></section>'+
 stats([['구독자',shortCount(p.subscribers,'명')],['영상 평균 조회수',average(rows,'views')],['누적 조회수',shortCount(p.views,'회')],['공개 영상',shortCount(p.total,'편')],['광고 표시 / 수집 영상',paid.length+' / '+rows.length]])+
 benchmark(p)+overview(p)+
 '<div class="reportGrid"><section class="panel"><h2>최근 90일 업로드 성과</h2><p class="hint">수집일 기준 · 기간 내 수집 영상 '+last.length+'편</p>'+performance([['전체',last],['광고 표시',paidRows(last)],['표시 없음',last.filter(v=>v.paid===false)]])+'</section>'+
 '<section class="panel"><h2>채널 진단</h2><p class="hint">최근 수집 영상 '+rows.length+'편 기준</p>'+matrix(['항목','확인값'],[['최근 30일 게시',period(p,30).length+'편'],['평균 좋아요',average(rows,'likes')],['평균 댓글',average(rows,'comments')],['공개 문의 메일',p.email?'등록됨':'미등록']])+'</section></div>'+
 '<div class="reportGrid"><section class="insight"><b>주목할 영상</b>'+(best?'<button data-channel="'+esc(p.id)+'" data-video="'+esc(best.id)+'">'+esc(best.name)+' · 조회 '+shortCount(best.views,'회')+' ↗</button>':'조회수 정보 없음')+'</section><section class="insight"><b>검토할 점</b>'+(Number(p.total)>rows.length?'공개 영상 '+shortCount(p.total)+'편 중 최근 '+rows.length+'편을 분석했습니다. ':'')+'광고 표시는 확인된 영상만 집계하며, 실제 협업 건수와 다를 수 있습니다.</section></div>'+
 '<div class="reportTabs">'+sections.map((name,i)=>'<button data-section="'+i+'">'+name+(i===1?' · '+paid.length:'')+'</button>').join('')+'</div>'+sections.map((name,i)=>'<section class="panel reportPane" aria-label="'+name+'" id="tab-'+i+'"></section>').join('')+'<small>평균은 해당 지표가 공개된 수집 영상 기준입니다. 값이 없으면 — 로 표시합니다.</small>'
 try{
  const prev=JSON.parse(sessionStorage.getItem('fl.return'))
  if(prev&&new URL(prev.url).origin===location.origin&&new URL(prev.url).pathname!=='/channel.html'){
   $('returnList').href=prev.url
  }
 }catch{}
 $('proposal').onclick=()=>proposal(p)
 $('download').onclick=()=>downloadReport(p)
 attachReport(p)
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

