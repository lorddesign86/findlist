const FLPolicy=(()=>{
 const tiers=['free','standard','pro','professional'],names=['무료','스탠다드','프로','프로페셔널']
 const fields={brands:'협업 브랜드',clips:'협업 브랜드 영상 목록',audience:'시청자 분석',fees:'예상 광고 단가',budget:'예산검색',reroll:'고정 후 새로 받기',pdf:'PDF 다운로드'}
 const defaults={brands:[0,20,100,-1],clips:[0,20,100,-1],audience:[0,20,100,-1],fees:[0,20,100,-1],budget:[0,20,60,200],reroll:[0,20,60,200],pdf:[0,0,-1,-1]}
 const key='fl.rules.v1',read=k=>{try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
 const rules=()=>({...defaults,...read(key)})
 const tier=()=>sessionStorage.getItem('fl.preview')
 const cap=f=>rules()[f]?.[tiers.indexOf(tier())]??0
 const logKey=()=>'fl.trial.'+tier()+'.'+new Date(Date.now()+32400000).toISOString().slice(0,7)
 const used=f=>read(logKey())[f]||[]
 const allow=(f,id)=>cap(f)===-1||cap(f)>0&&(used(f).length<cap(f)||!!id&&used(f).includes(id))
 function take(f,id){
  if(!allow(f,id))return false
  if(cap(f)===-1||id&&used(f).includes(id))return true
  const log=read(logKey());(log[f]??=[]).push(id||Date.now());localStorage.setItem(logKey(),JSON.stringify(log));return true
 }
 return {tiers,names,fields,defaults,rules,cap,allow,take,used,save:v=>localStorage.setItem(key,JSON.stringify(v)),reset:()=>tiers.forEach(t=>localStorage.removeItem('fl.trial.'+t+'.'+new Date(Date.now()+32400000).toISOString().slice(0,7)))}
})()
