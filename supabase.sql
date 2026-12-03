begin;
create index if not exists findlist_yt_channel_recent on findlist_yt.videos(channel_id, published_at desc);
create index if not exists findlist_yt_paid_recent on findlist_yt.videos(published_at desc) where details->>'paid'='true';

create or replace function public.findlist_read_v1(
  section text, query_text text default '', category text default '',
  minimum bigint default 0, days integer default 0, ordering text default 'subs',
  page_no integer default 1, target text default ''
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
  page_size integer := case when section='home' then 5 when section='ads' then 24 else 12 end;
  start_row integer := (greatest(1,least(page_no,10000))-1)*page_size;
  term text := lower(trim(left(query_text,100)));
begin
  if section not in ('home','channels','ads','detail') then raise exception 'Unknown section'; end if;
  if section='detail' then
    select jsonb_build_object('id',c.channel_id,'name',c.title,'handle',c.handle,'image',c.thumbnail,
      'categories',c.details->'search_categories','subscribers',c.subscribers,'views',c.views,
      'total',c.video_count,'created',c.details->>'created','updated',c.fetched_at,
      'email',(select email from findlist_yt.published_contacts where channel_id=c.channel_id),
      'videos',coalesce((select jsonb_agg(jsonb_build_object('id',v.video_id,'name',v.title,
        'image',v.thumbnail,'date',v.published_at,'views',v.views,'likes',v.likes,'comments',v.comments,
        'paid',v.details->'paid','duration',v.duration) order by v.published_at desc)
        from findlist_yt.videos v where v.channel_id=c.channel_id),'[]'::jsonb))
    into result from findlist_yt.channels c where c.channel_id=target and c.fetched_at>now()-interval '29 days';
    return result;
  end if;
  if section='ads' then
    with matched as materialized (
      select v.video_id,v.title,v.thumbnail,v.views,v.published_at,c.title as author,c.channel_id
      from findlist_yt.videos v join findlist_yt.channels c using(channel_id)
      where v.details->>'paid'='true' and c.fetched_at>now()-interval '29 days'
        and (term='' or strpos(lower(concat_ws(' ',c.title,c.handle,v.title)),term)>0)
        and (category='' or (c.details->'search_categories') ? category)
        and (minimum=0 or c.subscribers>=minimum)
        and (days=0 or v.published_at>=now()-make_interval(days=>days))
    ), slice as (
      select video_id as id,title as name,thumbnail as image,views,published_at as date,author,channel_id
      from matched order by case when ordering='views' then views end desc nulls last,
        published_at desc,video_id limit page_size offset start_row
    ) select jsonb_build_object('count',(select count(*) from matched),'rows',coalesce(jsonb_agg(slice),'[]'::jsonb))
      into result from slice;
    return result;
  end if;
  with matched as materialized (
    select c.channel_id as id,c.title as name,c.handle,c.thumbnail as image,c.subscribers,c.views,
      c.video_count as total,c.details->'search_categories' as categories,
      (select max(v.published_at) from findlist_yt.videos v where v.channel_id=c.channel_id) as latest
    from findlist_yt.channels c
    where c.fetched_at>now()-interval '29 days'
      and (category='' or (c.details->'search_categories') ? category)
      and (minimum=0 or c.subscribers>=minimum)
      and (term='' or strpos(lower(concat_ws(' ',c.title,c.handle,c.details->>'search_terms',
        c.details->>'search_categories',c.details->>'keywords')),term)>0 or exists (
        select 1 from findlist_yt.videos v where v.channel_id=c.channel_id and strpos(lower(v.title),term)>0))
  ), filtered as (
    select * from matched where days=0 or latest>=now()-make_interval(days=>days)
  ), slice as (
    select * from filtered order by case when ordering='recent' then latest end desc nulls last,
      case when ordering='views' then views end desc nulls last,subscribers desc nulls last,id
      limit page_size offset start_row
  )
  select jsonb_build_object('count',(select count(*) from filtered),'rows',
    coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('videos',(
      select coalesce(jsonb_agg(x order by x.date desc),'[]'::jsonb) from (
        select v.video_id as id,v.thumbnail as image,v.published_at as date,v.views
        from findlist_yt.videos v where v.channel_id=s.id order by v.published_at desc limit 4
      ) x))), '[]'::jsonb)) into result from slice s;
  return result;
end $$;
revoke all on function public.findlist_read_v1(text,text,text,bigint,integer,text,integer,text) from public,anon,authenticated;
grant execute on function public.findlist_read_v1(text,text,text,bigint,integer,text,integer,text) to service_role;
notify pgrst,'reload schema';
commit;
select public.findlist_read_v1('home')->>'count' as "조회 가능 채널",
       public.findlist_read_v1('ads')->>'count' as "광고 표시 영상";

