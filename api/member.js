module.exports=async function(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-findlist']!=='member')return res.status(403).end()
 const cookie=(token,ttl)=>res.setHeader('Set-Cookie','fl_member='+token+'; Path=/api; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Lax')
 const {action,email,password}=req.body||{}
 if(action==='logout'){cookie('',0);return res.json({ok:true})}
 if(typeof email!=='string'||typeof password!=='string'||!email||!password)return res.status(400).end()
 const url=(process.env.SUPABASE_URL||'').trim().replace(/\/$/,'')
 const key=(process.env.SUPABASE_SECRET_KEY||'').trim()
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!key)return res.status(503).end()
 try{
  const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password}),redirect:'error',signal:AbortSignal.timeout(9000)})
  if(!r.ok)return res.status(r.status===429?429:401).end()
  const data=await r.json()
  if(!data.access_token)return res.status(401).end()
  cookie(data.access_token,Math.min(3600,data.expires_in||3600))
  res.json({ok:true})
 }catch{res.status(503).end()}
}
