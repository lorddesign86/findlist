begin;
create or replace function public.findlist_existing_v33()
returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(channel_id),'[]'::jsonb) from findlist_yt.channels
$$;
create or replace function public.findlist_add_v33(payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cid text := payload->'channel'->>'id';
begin
 lock table findlist_yt.channels in share row exclusive mode;
 if exists(select 1 from findlist_yt.channels where channel_id=cid) then
  return jsonb_build_object('skipped',true,'channel_id',cid);
 end if;
 return public.findlist_yt_import_v3(payload);
end; $$;
revoke all on function public.findlist_existing_v33(), public.findlist_add_v33(jsonb) from public,anon,authenticated;
grant execute on function public.findlist_existing_v33(), public.findlist_add_v33(jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
select jsonb_array_length(public.findlist_existing_v33()) as "기존 채널 수";
