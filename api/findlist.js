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
    res.status(200).json(result)
  } catch {
    res.status(502).json({error:'데이터베이스 연결이 지연되고 있습니다. 다시 시도해 주세요.'})
  }
}
