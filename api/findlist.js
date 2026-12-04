module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).end()
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '')
  const key = (process.env.SUPABASE_SECRET_KEY || '').trim()
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) || !key) {
    return res.status(503).json({error:'Vercel의 SUPABASE_URL과 SUPABASE_SECRET_KEY 설정을 확인해 주세요.'})
  }
  const q = req.query
  const section = q.section || 'home'
  if (!['home','channels','ads','detail'].includes(section) ||
      (section === 'detail' && !/^UC[\w-]{22}$/.test(q.target))) {
    return res.status(400).json({error:'조회 조건을 확인하세요.'})
  }
  const bound = (v, max) => Math.min(max, Math.max(0, parseInt(v,10) || 0))
  const body = {
    section, query_text:String(q.q || '').slice(0,100), category:String(q.category || '').slice(0,40),
    minimum:bound(q.min,1000000000), days:bound(q.days,3650),
    ordering:['views','recent'].includes(q.order) ? q.order : 'subs',
    page_no:bound(q.page,10000) || 1, target:String(q.target || '').slice(0,24)
  }
  let rpc='findlist_read_v1'
  if(section==='channels'){
    const more={
      upper_subs:bound(q.max,1000000000),low_views:bound(q.low,100000000000),
      high_views:bound(q.high,100000000000),paid_filter:['yes','none'].includes(q.paid)?q.paid:'',
      contact_only:q.contact==='yes',excluded:String(q.exclude||'').trim().slice(0,80)
    }
    if((more.upper_subs&&more.upper_subs<body.minimum)||(more.high_views&&more.high_views<more.low_views))
      return res.status(400).json({error:'최대값을 최솟값 이상으로 입력하세요.'})
    if(Object.values(more).some(Boolean)||['average','paid'].includes(q.order)){
      rpc='findlist_search_v2'
      delete body.section
      delete body.target
      Object.assign(body,more)
      if(['average','paid'].includes(q.order))body.ordering=q.order
    }
  }
  try {
    const access={premium:false,signedIn:false}
    const get=async(path,bearer)=>{
      const r=await fetch(url+path,{headers:{apikey:key,...(bearer?{Authorization:'Bearer '+bearer}:{})},redirect:'error',signal:AbortSignal.timeout(5000)})
      if(!r.ok)throw Error()
      return r.json()
    }
    const token=req.cookies?.fl_member
    if(token&&(section==='channels'||section==='detail')){
      try{
        const user=await get('/auth/v1/user',token)
        if(/^[a-f0-9-]{36}$/i.test(user.id)){
          access.signedIn=true
          const [member]=await get('/rest/v1/findlist_members?select=premium_until&user_id=eq.'+user.id)
          access.premium=Date.parse(member?.premium_until)>Date.now()
        }
      }catch{}
    }
    const preview=['free','standard','pro','professional'].includes(q.preview)?q.preview:''
    const full=preview?preview!=='free':access.premium
    if((section==='channels'||section==='ads')&&!preview&&!access.signedIn)
      return res.status(200).json({guest:true,count:0,rows:[]})
    if(section==='ads'&&!full)return res.status(200).json({paidOnly:true,rows:[],count:0})
    if(section==='channels'&&!full)body.page_no=1
    if(section==='home'){body.page_no=1;body.query_text='';body.category='';body.minimum=0;body.days=0;body.ordering='subs'}
    const response = await fetch(url + '/rest/v1/rpc/'+rpc, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    if(response.status===404&&rpc==='findlist_search_v2')return res.status(503).json({error:'상세검색을 준비 중입니다. 기본 조건으로 검색해 주세요.'})
    if (!response.ok) {
      const error = response.status === 404 ? 'Supabase에서 사이트용 supabase.sql을 실행하세요.' :
        [401,403].includes(response.status) ? 'Supabase 프로젝트와 서버 키를 확인하세요.' : '데이터 조회 실패 · HTTP '+response.status
      return res.status(502).json({error})
    }
    const result = await response.json()
    if (!result) return res.status(404).json({error:'채널 데이터를 찾을 수 없습니다.'})
    if(section==='detail'&&Array.isArray(result.videos)){
      result.insights=[0,1,2].map(m=>insights(result,m))
      if(!full)result.insights.forEach(x=>delete x.pressure)
      result.ratings=[0,1,2].map(mode=>scoreData(result,mode))
      delete result.previewFees
      if(preview&&full&&!access.premium)result.previewFees=estimateFees(result)
      delete result.fees
      delete result.audience
      result.premium=access.premium
      result.signedIn=access.signedIn
      if(access.premium){
        result.fees=estimateFees(result)
        try{
          const [demo]=await get('/rest/v1/findlist_audience?select=distribution&channel_id=eq.'+q.target)
          result.audience=demo?.distribution||null
        }catch{}
      }
    }
    if(section==='channels'){
      const rows=result.rows||[]
      const limited=!full
      const seen=new Set(rows.slice(0,4).map(p=>p.id))
      const suggestions=rows.slice(4).filter(p=>!seen.has(p.id)&&seen.add(p.id))
        .sort((a,b)=>(b.paidCount||0)-(a.paidCount||0)||Number(b.average||0)-Number(a.average||0))
        .slice(0,Math.max(0,Math.min(3,result.count-5)))
        .map(({id,name,image,subscribers,categories,videos})=>({id,name,image,subscribers,categories,videos:(videos||[]).slice(0,3).map(({image})=>({image}))}))
      return res.status(200).json({count:result.count,classified:result.classified,rows:limited?rows.slice(0,4):rows,
        suggestions:limited?suggestions:[],limited,locked:limited&&result.count>4})
    }
    res.status(200).json(result)
  } catch {
    res.status(502).json({error:'데이터베이스 연결이 지연되고 있습니다. 다시 시도해 주세요.'})
  }
}

function period(p,days){
 const end=Date.parse(p.updated)
 return p.videos.filter(v=>Date.parse(v.date)<=end&&Date.parse(v.date)>=end-days*86400000)
}
function durationSec(v){
 const d=String(v.duration??'')
 if(/^\d+$/.test(d))return Number(d)||null
 const m=d.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
 return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0)||null:null
}
function scoreData(p,mode=0){
 const valid=x=>x!=null&&x!==''&&Number.isFinite(+x)&&+x>=0
 const rows=period(p,90).filter(v=>{
  const d=durationSec(v)
  return valid(v.views)&&(!mode||(d!=null&&(mode===1?d<=180:d>180)))
 })
 const quant=(a,q=.5)=>{
  if(!a.length)return null
  const s=a.slice().sort((a,b)=>a-b),i=(s.length-1)*q,k=Math.floor(i)
  return s[k]+(s[Math.ceil(i)]-s[k])*(i-k)
 }
 const views=a=>a.map(v=>+v.views)
 const vals=views(rows),med=quant(vals),lo=quant(vals,.25),hi=quant(vals,.75)
 const pct=x=>Number((100*x).toFixed(2)).toLocaleString('ko-KR')+'%'
 const pts=x=>Math.min(100,Math.round(x*100))
 const enough=rows.length>=5
 const reach=enough&&valid(p.subscribers)&&p.subscribers>0?med/p.subscribers:null
 const steady=p.insights[mode].stability==null?null:p.insights[mode].stability/100
 const rates=k=>rows.filter(v=>v.views>0&&valid(v[k])).map(v=>+v[k]/v.views)
 const likes=rates('likes'),comments=rates('comments')
 const like=likes.length>=5?quant(likes):null,comment=comments.length>=5?quant(comments):null
 const score=reach!=null&&steady!=null&&like!=null&&comment!=null?Math.round(.35*pts(reach)+.25*pts(like/.05)+.15*pts(comment/.005)+.25*pts(steady)):null
 return [score,like==null?null:pts(like/.05),comment==null?null:pts(comment/.005),reach==null?null:pts(reach),steady==null?null:pts(steady)].map((x,i)=>{
  if(x==null)return null
  return {value:i===0||i===4?x+'점':pct([null,like,comment,reach][i]),level:x>=90?4:x>=75?3:x>=50?2:x>=25?1:0,position:x}
 })
}

function quantile(values,q=.5){
 if(!values.length)return null
 const a=values.slice().sort((a,b)=>a-b),i=(a.length-1)*q,j=Math.floor(i)
 return a[j]+(a[Math.ceil(i)]-a[j])*(i-j)
}
function insights(p,mode){
 const day=86400000,age=v=>(Date.parse(p.updated)-Date.parse(v.date))/day
 const format=v=>durationSec(v)>180?2:durationSec(v)>0?1:0
 const recent=period(p,90).filter(v=>!mode||format(v)===mode).sort((a,b)=>age(a)-age(b))
 const valid=recent.filter(v=>age(v)>=7&&v.views!=null&&v.views!==''&&Number.isFinite(+v.views)&&+v.views>=0)
 const values=valid.map(v=>+v.views),low=quantile(values,.25),high=quantile(values,.75)
 const plain=valid.filter(v=>v.paid===false&&v.views>0)
 const ratios=[]
 for(const ad of valid.filter(v=>v.paid===true&&format(v))){
  const gap=v=>Math.abs(age(v)-age(ad))
  const matches=plain.filter(v=>format(v)===format(ad)&&gap(v)<=Math.min(21,age(ad)*.5)).sort((a,b)=>gap(a)-gap(b)).slice(0,5)
  if(matches.length>=3)ratios.push(+ad.views/quantile(matches.map(v=>+v.views)))
 }
 const known=recent.filter(v=>typeof v.paid==='boolean'),ads=known.filter(v=>v.paid)
 const intervals=ads.slice(1).map((v,i)=>age(v)-age(ads[i]))
 let streak=0
 for(const v of recent){if(v.paid!==true)break;streak++}
 const share=known.length?Math.round(100*ads.length/known.length):null
 const score=values.length>=5&&high>0?Math.round(100*low/high):null
 return {count:recent.length,stability:score,low:score==null?null:low,high:score==null?null:high,
 retention:ratios.length>=3?Math.round(100*quantile(ratios)):null,
 pressure:{share,level:known.length<5||known.length<recent.length*.7?null:share>=40?'높음':share>=20?'보통':'낮음',streak:recent.length&&typeof recent[0].paid==='boolean'?streak:null,
 gap:intervals.length?Math.round(quantile(intervals)*10)/10:null,last:ads.length?Math.floor(age(ads[0])):null}}
}
function estimateFees(p){
 const rows=period(p,90).filter(v=>Date.parse(p.updated)-Date.parse(v.date)>=7*86400000&&v.views!=null&&v.views!==''&&Number.isFinite(+v.views)&&+v.views>=0)
 function typical(group,mode){
  if(group.length<5)return null
  const ads=group.filter(v=>v.paid===true),plain=group.filter(v=>v.paid===false)
  const mid=a=>quantile(a.map(v=>+v.views))
  if(ads.length>=5)return mid(ads)
  const retention=p.insights[mode].retention
  if(retention!=null&&plain.length>=5)return mid(plain)*retention/100
  return mid(group)
 }
 const long=typical(rows.filter(v=>durationSec(v)>180),2)
 const short=typical(rows.filter(v=>durationSec(v)>0&&durationSec(v)<=180),1)
 const band=(base,min,max)=>{
  if(!base)return null
  const step=base*min>=10000000?1000000:base*min>=1000000?100000:base*min>=100000?10000:1000
  if(base*min<step)return null
  return [Math.floor(base*min/step)*step,Math.ceil(base*max/step)*step]
 }
 return [band(long,20,50),band(long,10,25),band(short,6,15)]
}
