-- ======================================================
-- 026_trip_questions.sql
-- หน้า "รายงานเข้าร้าน" (ติดตามทริป) · 24 ธ.ค. 2569
--   trip_questions          = เรื่องที่หัวหน้าถามเซล (ร้านที่ไม่มีรายงาน / ค่าใช้จ่าย)
--   trip_question_messages  = ข้อความถาม-ตอบของแต่ละเรื่อง
--   trip_reviews            = ทริปที่กด "ตรวจแล้ว"
-- หัวหน้า = admin · manager · executive · marketing ที่สถานะ Active · เซลเห็นเฉพาะเรื่องของตัวเอง
-- เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น และส่งแจ้งเตือน (กระดิ่ง) ให้อีกฝ่ายเอง
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · ต้องรัน 001 มาก่อน (notifications.link)
-- ======================================================

create table if not exists public.trip_questions (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null,
  trip_start  date not null,
  trip_end    date not null,
  topic       text not null default 'shop' check (topic in ('shop', 'cost')),
  visit_date  date,
  shop_id     text,
  shop_name   text not null default '',
  status      text not null default 'open' check (status in ('open', 'resolved')),
  last_side   text not null default 'lead' check (last_side in ('lead', 'sale')),
  last_at     timestamptz not null default now(),
  created_by  uuid not null,
  created_at  timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz
);
create index if not exists trip_questions_sale_idx on public.trip_questions (sale_id, trip_start);
create index if not exists trip_questions_trip_idx on public.trip_questions (trip_start, trip_end);

create table if not exists public.trip_question_messages (
  id          bigint generated always as identity primary key,
  question_id uuid not null references public.trip_questions (id) on delete cascade,
  author_id   uuid not null,
  author_name text not null default '',
  side        text not null check (side in ('lead', 'sale')),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists trip_question_messages_q_idx on public.trip_question_messages (question_id, id);

create table if not exists public.trip_reviews (
  sale_id       uuid not null,
  trip_start    date not null,
  trip_end      date not null,
  reviewed_by   uuid not null,
  reviewed_name text not null default '',
  reviewed_at   timestamptz not null default now(),
  primary key (sale_id, trip_start, trip_end)
);

-- ---------- ใครเป็นหัวหน้า ----------
create or replace function public.trip_is_lead()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and lower(coalesce(status, '')) = 'active'
      and lower(replace(coalesce(role, ''), ' ', '')) in ('admin', 'manager', 'executive', 'marketing')
  );
$$;

-- ---------- สิทธิ์อ่าน (เขียนตรง ๆ ไม่ได้) ----------
alter table public.trip_questions         enable row level security;
alter table public.trip_question_messages enable row level security;
alter table public.trip_reviews           enable row level security;
revoke all on public.trip_questions, public.trip_question_messages, public.trip_reviews from public, anon, authenticated;
grant select on public.trip_questions, public.trip_question_messages, public.trip_reviews to authenticated;

drop policy if exists trip_questions_read on public.trip_questions;
create policy trip_questions_read on public.trip_questions for select to authenticated
  using (sale_id = auth.uid() or (select public.trip_is_lead()));
drop policy if exists trip_question_messages_read on public.trip_question_messages;
create policy trip_question_messages_read on public.trip_question_messages for select to authenticated
  using (exists (select 1 from public.trip_questions q where q.id = question_id)); -- ตามสิทธิ์ของเรื่องนั้น
drop policy if exists trip_reviews_read on public.trip_reviews;
create policy trip_reviews_read on public.trip_reviews for select to authenticated
  using ((select public.trip_is_lead()));

-- ---------- หัวหน้าถาม (เรื่องเดิม = ต่อท้ายเรื่องเดิม และเปิดเรื่องใหม่ถ้าเคยปิดไว้) ----------
create or replace function public.trip_ask(
  p_sale uuid, p_start date, p_end date, p_topic text, p_date date, p_shop_id text, p_shop_name text, p_body text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text; v_body text := trim(coalesce(p_body, '')); v_shop text := trim(coalesce(p_shop_name, ''));
begin
  if not public.trip_is_lead() then raise exception 'ถามได้เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if v_body = '' then raise exception 'ยังไม่ได้พิมพ์คำถาม'; end if;
  if length(v_body) > 2000 then raise exception 'ข้อความยาวเกิน 2,000 ตัวอักษร'; end if;
  if p_sale = auth.uid() then raise exception 'ถามตัวเองไม่ได้'; end if;
  if not exists (select 1 from public.profiles where id = p_sale) then raise exception 'ไม่พบเซลคนนี้'; end if;
  select coalesce(display_name, '') into v_name from public.profiles where id = auth.uid();

  -- กันสองคนกดถามเรื่องเดียวกันพร้อมกันแล้วได้ 2 เรื่อง
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', p_sale, p_topic, p_date, coalesce(nullif(p_shop_id, ''), v_shop), case when p_topic = 'cost' then p_start end), 26));
  select id into v_id from public.trip_questions
   where sale_id = p_sale and topic = p_topic
     and (case when p_topic = 'cost' then trip_start = p_start and trip_end = p_end
               else visit_date is not distinct from p_date
                    and coalesce(nullif(shop_id, ''), shop_name) = coalesce(nullif(p_shop_id, ''), v_shop) end)
   order by created_at desc limit 1;

  if v_id is null then
    insert into public.trip_questions (sale_id, trip_start, trip_end, topic, visit_date, shop_id, shop_name, created_by)
    values (p_sale, p_start, p_end, p_topic, p_date, nullif(p_shop_id, ''), v_shop, auth.uid()) returning id into v_id;
  else
    update public.trip_questions set status = 'open', last_side = 'lead', last_at = now(), resolved_by = null, resolved_at = null where id = v_id;
  end if;
  insert into public.trip_question_messages (question_id, author_id, author_name, side, body) values (v_id, auth.uid(), v_name, 'lead', v_body);

  insert into public.notifications (user_id, type, title, message, link, is_read)
  values (p_sale, 'comment',
          case when p_topic = 'cost' then 'หัวหน้าถามเรื่องทริปและค่าใช้จ่าย' else 'หัวหน้าถามเรื่องร้าน ' || v_shop end,
          v_name || ': ' || left(v_body, 200), '/pages/reports/trip-questions.html?id=' || v_id, false);
  return v_id;
end $$;

-- ---------- เซลตอบ ----------
create or replace function public.trip_reply(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare q public.trip_questions; v_name text; v_body text := trim(coalesce(p_body, ''));
begin
  select * into q from public.trip_questions where id = p_id for update;
  if q.id is null or q.sale_id <> auth.uid() then raise exception 'ไม่พบคำถามนี้' using errcode = '42501'; end if;
  if v_body = '' then raise exception 'ยังไม่ได้พิมพ์คำตอบ'; end if;
  if length(v_body) > 2000 then raise exception 'ข้อความยาวเกิน 2,000 ตัวอักษร'; end if;
  select coalesce(display_name, '') into v_name from public.profiles where id = auth.uid();

  insert into public.trip_question_messages (question_id, author_id, author_name, side, body) values (p_id, auth.uid(), v_name, 'sale', v_body);
  update public.trip_questions set status = 'open', last_side = 'sale', last_at = now(), resolved_by = null, resolved_at = null where id = p_id;

  -- แจ้งหัวหน้าทุกคนที่เคยถามในเรื่องนี้
  insert into public.notifications (user_id, type, title, message, link, is_read)
  select a.author_id, 'reply', v_name || ' ตอบแล้ว · ' || case when q.topic = 'cost' then 'ทริปและค่าใช้จ่าย' else q.shop_name end,
         left(v_body, 200), '/pages/reports/reportTracker.html?q=' || p_id, false
  from (select distinct author_id from public.trip_question_messages where question_id = p_id and side = 'lead') a;
end $$;

-- ---------- ปิดเรื่อง / เปิดใหม่ ----------
create or replace function public.trip_resolve(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.trip_is_lead() then raise exception 'ปิดเรื่องได้เฉพาะหัวหน้า' using errcode = '42501'; end if;
  update public.trip_questions
     set status = case when p_done then 'resolved' else 'open' end,
         resolved_by = case when p_done then auth.uid() end,
         resolved_at = case when p_done then now() end
   where id = p_id and sale_id <> auth.uid();
  if not found then raise exception 'ไม่พบเรื่องนี้'; end if;
end $$;

-- ---------- ตรวจทริปแล้ว / ยกเลิก ----------
create or replace function public.trip_review(p_sale uuid, p_start date, p_end date, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.trip_is_lead() or p_sale = auth.uid() then raise exception 'ตรวจทริปได้เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if p_done then
    insert into public.trip_reviews (sale_id, trip_start, trip_end, reviewed_by, reviewed_name)
    values (p_sale, p_start, p_end, auth.uid(), (select coalesce(display_name, '') from public.profiles where id = auth.uid()))
    on conflict (sale_id, trip_start, trip_end) do update
      set reviewed_by = excluded.reviewed_by, reviewed_name = excluded.reviewed_name, reviewed_at = now();
  else
    delete from public.trip_reviews where sale_id = p_sale and trip_start = p_start and trip_end = p_end;
  end if;
end $$;

revoke all on function public.trip_is_lead() from public, anon;
revoke all on function public.trip_ask(uuid, date, date, text, date, text, text, text) from public, anon;
revoke all on function public.trip_reply(uuid, text) from public, anon;
revoke all on function public.trip_resolve(uuid, boolean) from public, anon;
revoke all on function public.trip_review(uuid, date, date, boolean) from public, anon;
grant execute on function public.trip_is_lead() to authenticated;
grant execute on function public.trip_ask(uuid, date, date, text, date, text, text, text) to authenticated;
grant execute on function public.trip_reply(uuid, text) to authenticated;
grant execute on function public.trip_resolve(uuid, boolean) to authenticated;
grant execute on function public.trip_review(uuid, date, date, boolean) to authenticated;

insert into public.schema_migrations (version, name) values ('026', 'trip_questions') on conflict (version) do nothing;
