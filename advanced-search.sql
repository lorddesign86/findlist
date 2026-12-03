begin;
create or replace function public.findlist_search_v2(
  query_text text, category text, minimum bigint, days integer, ordering text, page_no integer,
  upper_subs bigint, low_views bigint, high_views bigint, paid_filter text, contact_only boolean, excluded text
) returns jsonb language sql stable security definer set search_path='' as $$
with candidates as materialized (
 select c.channel_id as id,c.title as name,c.handle,c.thumbnail as image,c.subscribers,c.views,
        c.video_count as total,c.details as meta,
        exists(select 1 from findlist_yt.published_contacts e where e.channel_id=c.channel_id and nullif(trim(e.email),'') is not null) as contact
 from findlist_yt.channels c
 where c.fetched_at>now()-interval '29 days'
   and (minimum=0 or c.subscribers>=minimum)
   and (upper_subs=0 or c.subscribers<=upper_subs)
), metrics as materialized (
 select a.*,v.latest,v.sample,v.paid_count,v.mean_views
 from candidates a
 cross join lateral (
  select max(t.published_at) as latest,count(*) as sample,
         count(*) filter(where t.details->>'paid'='true') as paid_count,
         round(avg(t.views)) as mean_views,
         bool_or(strpos(lower(t.title),lower(trim(query_text)))>0) as term_hit,
         bool_or(excluded<>'' and strpos(lower(t.title),lower(trim(excluded)))>0) as blocked
  from findlist_yt.videos t where t.channel_id=a.id
 ) v
 where (not contact_only or a.contact)
   and (days=0 or v.latest>=now()-make_interval(days=>days))
   and (low_views=0 or v.mean_views>=low_views)
   and (high_views=0 or v.mean_views<=high_views)
   and (paid_filter='' or (paid_filter='yes' and v.paid_count>0)
     or (paid_filter='none' and v.sample>0 and v.paid_count=0))
   and (query_text='' or v.term_hit or strpos(lower(concat_ws(' ',a.name,a.handle,a.meta->>'keywords')),lower(trim(query_text)))>0)
   and (excluded='' or (not coalesce(v.blocked,false) and strpos(lower(concat_ws(' ',a.name,a.handle)),lower(trim(excluded)))=0))
   and (category='' or findlist_yt.channel_topic(a.id::text,a.name,a.meta)=category)
), page_rows as (
 select m.*,row_number() over(order by
    case when ordering='recent' then latest end desc nulls last,
    case when ordering='views' then views end desc nulls last,
    case when ordering='average' then mean_views end desc nulls last,
    case when ordering='paid' then paid_count end desc nulls last,
    subscribers desc nulls last,id) as rank_no
 from metrics m order by rank_no limit 12 offset (greatest(1,least(page_no,10000))-1)*12
)
select jsonb_build_object('classified',true,'count',(select count(*) from metrics),
 'rows',coalesce(jsonb_agg(jsonb_build_object(
 'id',p.id,'name',p.name,'handle',p.handle,'image',p.image,'subscribers',p.subscribers,
 'views',p.views,'total',p.total,'contact',p.contact,'latest',p.latest,'sample',p.sample,
 'paidCount',p.paid_count,'average',p.mean_views,
 'categories',jsonb_build_array(findlist_yt.channel_topic(p.id::text,p.name,p.meta)),
 'videos',(select coalesce(jsonb_agg(x order by x.date desc),'[]'::jsonb) from (
   select t.video_id as id,t.thumbnail as image,t.published_at as date,t.views
   from findlist_yt.videos t where t.channel_id=p.id order by t.published_at desc limit 4) x)
 ) order by p.rank_no),'[]'::jsonb)) from page_rows p;
$$;
revoke all on function public.findlist_search_v2(text,text,bigint,integer,text,integer,bigint,bigint,bigint,text,boolean,text) from public,anon,authenticated;
grant execute on function public.findlist_search_v2(text,text,bigint,integer,text,integer,bigint,bigint,bigint,text,boolean,text) to service_role;
select public.findlist_search_v2('','',0,0,'subs',1,0,0,0,'',false,'')->>'count' as "상세검색 가능 채널";
notify pgrst,'reload schema';
commit;
