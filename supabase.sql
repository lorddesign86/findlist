begin;
create index if not exists findlist_yt_channel_recent on findlist_yt.videos(channel_id, published_at desc);
create index if not exists findlist_yt_paid_recent on findlist_yt.videos(published_at desc) where details->>'paid'='true';

create or replace function findlist_yt.channel_topic(cid text, cname text, meta jsonb)
returns text language plpgsql stable set search_path='' as $$
declare
  titles text[];
  topic text;
begin
  if trim(cname) ~* '^삼프로TV( +3PROTV)?$' then return '경제·재테크'; end if;
  if trim(cname)='1분미만' then return '생활정보'; end if;
  select array_agg(t.title) into titles from
    (select v.title from findlist_yt.videos v where v.channel_id=cid order by v.published_at desc limit 30) t;
  with rules(label,pattern) as (values
    ('경제·재테크','주식|증시|재테크|금리|경제|증권|부동산|코스피|나스닥'),
    ('생활정보','생활정보|생활 꿀팁|생활꿀팁|살림팁|생활팁'),
    ('맛집·외식','맛집|먹방|식당|노포|맛투어'),
    ('IT·테크','스마트폰|테크|아이폰|갤럭시|노트북|그래픽카드|전자기기'),
    ('뷰티','메이크업|뷰티|스킨케어|화장품|올리브영'),
    ('일상·브이로그','브이로그|vlog|일상기록'),
    ('식품·요리','레시피|요리|집밥|베이킹|반찬'),
    ('패션','패션|코디|룩북|데일리룩'),
    ('생활·리빙','인테리어|살림|정리수납|주방용품|집꾸미기'),
    ('여행·숙박','여행|호텔|숙소|호캉스|캠핑'),
    ('육아·가족','육아|육아템|아기용품|육아일기'),
    ('운동·건강','운동|건강|헬스|근력|다이어트|홈트'),
    ('반려동물','반려동물|강아지|고양이|반려견'),
    ('자동차','자동차|시승|전기차|신차|중고차'),
    ('게임','게임|마인크래프트|로블록스|롤토체스|발로란트'),
    ('앱·서비스','앱 추천|어플 추천|생산성 앱|앱 사용법'),
    ('문화·엔터테인먼트','영화|드라마|예능|코미디|연예인|뮤직비디오')
  ), scores as (
    select label, (case when cname ~* pattern then 5 else 0 end)
      + (case when concat_ws(' ',left(meta->>'description',600),meta->>'keywords') ~* pattern then 2 else 0 end)
      + (select count(*) from unnest(titles) as x(line) where line ~* pattern) as score
    from rules
  ), ranked as (select label,score,lead(score) over(order by score desc,label) as runner from scores order by score desc,label limit 1)
  select label into topic from ranked where score>=3 and score>coalesce(runner,0) order by score desc,label limit 1;
  return coalesce(topic,'분류 보류');
end $$;
revoke all on function findlist_yt.channel_topic(text,text,jsonb) from public,anon,authenticated;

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
    select jsonb_build_object('classified',true,'id',c.channel_id,'name',c.title,'handle',c.handle,'image',c.thumbnail,
      'categories',jsonb_build_array(findlist_yt.channel_topic(c.channel_id::text,c.title,c.details)),'subscribers',c.subscribers,'views',c.views,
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
    with eligible as materialized (
      select channel_id,title,handle from findlist_yt.channels c
      where c.fetched_at>now()-interval '29 days' and (minimum=0 or c.subscribers>=minimum)
        and (category='' or findlist_yt.channel_topic(c.channel_id::text,c.title,c.details)=category)
    ), matched as materialized (
      select v.video_id,v.title,v.thumbnail,v.views,v.published_at,c.title as author,c.channel_id
      from findlist_yt.videos v join eligible c using(channel_id)
      where v.details->>'paid'='true'  
        and (term='' or strpos(lower(concat_ws(' ',c.title,c.handle,v.title)),term)>0)
        and (days=0 or v.published_at>=now()-make_interval(days=>days))
    ), slice as (
      select video_id as id,title as name,thumbnail as image,views,published_at as date,author,channel_id
      from matched order by case when ordering='views' then views end desc nulls last,
        published_at desc,video_id limit page_size offset start_row
    ) select jsonb_build_object('classified',true,'count',(select count(*) from matched),'rows',coalesce(jsonb_agg(slice),'[]'::jsonb))
      into result from slice;
    return result;
  end if;
  with matched as materialized (
    select c.channel_id as id,c.title as name,c.handle,c.thumbnail as image,c.subscribers,c.views,
      c.video_count as total,c.details as meta,
      (select max(v.published_at) from findlist_yt.videos v where v.channel_id=c.channel_id) as latest
    from findlist_yt.channels c
    where c.fetched_at>now()-interval '29 days'
      and (category='' or findlist_yt.channel_topic(c.channel_id::text,c.title,c.details)=category)
      and (minimum=0 or c.subscribers>=minimum)
      and (term='' or strpos(lower(concat_ws(' ',c.title,c.handle,c.details->>'keywords')),term)>0 or exists (
        select 1 from findlist_yt.videos v where v.channel_id=c.channel_id and strpos(lower(v.title),term)>0))
  ), filtered as (
    select * from matched where days=0 or latest>=now()-make_interval(days=>days)
  ), slice as (
    select * from filtered order by case when ordering='recent' then latest end desc nulls last,
      case when ordering='views' then views end desc nulls last,subscribers desc nulls last,id
      limit page_size offset start_row
  )
  select jsonb_build_object('classified',true,'count',(select count(*) from filtered),'rows',
    coalesce(jsonb_agg((to_jsonb(s)-'meta') || jsonb_build_object('categories',jsonb_build_array(findlist_yt.channel_topic(s.id::text,s.name,s.meta)),'sample',(select count(*) from findlist_yt.videos v where v.channel_id=s.id),
      'paidCount',(select count(*) from findlist_yt.videos v where v.channel_id=s.id and v.details->>'paid'='true'),
      'videos',(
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
