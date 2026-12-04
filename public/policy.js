const FLPolicy=(()=>{
 const tiers=['free','standard','pro','professional'],names=['무료','스탠다드','프로','프로페셔널']
 const fields={pressure:'광고 포화도',search:'채널 검색',detail:'채널 상세 조회',brands:'협업 브랜드',clips:'협업 브랜드 영상 목록',audience:'시청자 분석',fees:'예상 광고 단가',budget:'예산검색',reroll:'고정 후 새로 받기',pdf:'PDF 다운로드'}
 const defaults={pressure:[0,-1,-1,-1],search:[3,200,500,-1],detail:[3,200,500,-1],brands:[0,20,100,-1],clips:[0,20,100,-1],audience:[0,20,100,-1],fees:[0,20,100,-1],budget:[0,20,60,200],reroll:[0,20,60,200],pdf:[0,0,-1,-1]}
 const key='fl.rules.v1',read=k=>{try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
 const rules=()=>({...defaults,...read(key)})
 const tier=()=>sessionStorage.getItem('fl.preview')
 const cap=f=>rules()[f]?.[tiers.indexOf(tier())]??0
 const standard={prices:[0,139000,279000,699000],discount:50,recommended:2,periods:{search:['day'],detail:['day']},full:[false,true,true,true]}
 const settings=()=>({...standard,...read(key+'.settings')})
 const period=(f,i=tiers.indexOf(tier()))=>settings().periods[f]?.[i]==='day'?'일':'월'
 const logKey=f=>'fl.trial.'+tier()+'.'+new Date(Date.now()+32400000).toISOString().slice(0,period(f)==='일'?10:7)
 const used=f=>read(logKey(f))[f]||[]
 const allow=(f,id)=>cap(f)===-1||cap(f)>0&&(used(f).length<cap(f)||!!id&&used(f).includes(id))
 function take(f,id){
  if(!allow(f,id))return false
  if(cap(f)===-1||id&&used(f).includes(id))return true
  const log=read(logKey(f));(log[f]??=[]).push(id||Date.now());localStorage.setItem(logKey(f),JSON.stringify(log));return true
 }
 return {settings,standard,period,tiers,names,fields,defaults,rules,cap,allow,take,used,save:(v,c)=>{localStorage.setItem(key,JSON.stringify(v));localStorage.setItem(key+'.settings',JSON.stringify(c))},reset:()=>Object.keys(localStorage).filter(k=>k.startsWith('fl.trial.')).forEach(k=>localStorage.removeItem(k))}
})()

const FLNotes=(()=>{
 const list=[
 ['steady','조회수 안정성 높음','영상별 조회수 편차가 작아 일관된 도달을 기대할 수 있어요.'],
 ['swing','조회수 편차 큼','영상별 조회수 차이가 커서 예상 성과를 보수적으로 잡는 편이 좋습니다.'],
 ['holds','광고 성과 유지','광고 표시 영상이 비슷한 시기의 일반 영상과 비슷하거나 더 높은 조회수를 기록했습니다.'],
 ['drop','광고 성과 하락','광고 표시 영상의 조회수가 낮은 편입니다. 노출 방식과 소재를 먼저 검토하세요.'],
 ['busy','광고 포화도 높음','광고 게시가 잦은 편입니다. 앞뒤 광고 일정을 확인하세요.'],
 ['room','광고 포화도 낮음','광고 표시 비중이 낮습니다. 최근 협업 사례를 함께 확인하세요.'],
 ['neutral','기본 안내','대표 영상과 광고 사례를 함께 살펴보세요.']]
 const read=()=>{try{return JSON.parse(localStorage.getItem('fl.notes.v1'))||{}}catch{return {}}}
 return {list,read,save:v=>localStorage.setItem('fl.notes.v1',JSON.stringify(v))}
})()
