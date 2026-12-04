begin;
create table if not exists public.findlist_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 premium_until timestamptz not null
);
create table if not exists public.findlist_audience (
 channel_id text primary key, distribution jsonb not null
);
alter table public.findlist_members enable row level security;
alter table public.findlist_audience enable row level security;
revoke all on public.findlist_members,public.findlist_audience from public,anon,authenticated;
grant select on public.findlist_members,public.findlist_audience to service_role;
notify pgrst,'reload schema';
commit;
-- 회원권 부여는 결제 확인 후 관리자가 별도로 처리합니다.
-- insert into public.findlist_members(user_id,premium_until)
-- select id,now()+interval '30 days' from auth.users where email='회원 이메일'
-- on conflict(user_id) do update set premium_until=excluded.premium_until;
