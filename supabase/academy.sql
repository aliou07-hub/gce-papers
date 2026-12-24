-- ===========================================================================
-- GCE Papers Academy — Phase 1 data model
-- Additive only: does not modify the document shop tables (users, documents,
-- purchases, admins). All tables are prefixed academy_ to keep the two
-- products clearly separate.
--
-- ACCESS MODEL (same as the shop): the browser never talks to the database.
-- Every read/write goes through our own server routes using the service-role
-- key (server-side env var only). RLS is enabled on every table with NO
-- policies, and the anon/authenticated roles get no grants, so even a leaked
-- anon key cannot read questions, answers or anyone's progress.
-- ===========================================================================

create type academy_question_type as enum ('mcq_single', 'true_false', 'numeric_input', 'written');
create type academy_answer_source as enum ('marking_scheme', 'generated');
create type academy_review_status as enum ('draft', 'needs_review', 'approved', 'rejected');
create type academy_payment_status as enum ('pending', 'confirmed', 'failed');

-- Subjects, per level (Biology O Level and Biology A Level are different paths).
create table academy_subjects (
  id uuid primary key default gen_random_uuid(),
  level gce_level not null,
  slug text not null,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (level, slug)
);

-- Topics (chapters) in learning-path order inside a subject.
create table academy_topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references academy_subjects(id) on delete cascade,
  title text not null,
  sort_order int not null,
  created_at timestamptz not null default now(),
  unique (subject_id, sort_order)
);

create table academy_questions (
  id uuid primary key default gen_random_uuid(),
  level gce_level not null,
  year int check (year between 2000 and 2100),
  subject_id uuid not null references academy_subjects(id) on delete restrict,
  paper text,
  topic_id uuid references academy_topics(id) on delete set null,
  type academy_question_type not null,
  text text not null,
  -- numeric_input: the correct value and an absolute tolerance
  correct_numeric numeric,
  numeric_tolerance numeric not null default 0 check (numeric_tolerance >= 0),
  numeric_unit text,
  -- written (long) questions: official solution, shown for self-checking, never graded
  official_solution text,
  explanation text,
  source_document_id uuid references documents(id) on delete set null,
  source_page int,
  answer_source academy_answer_source,          -- null = no answer yet
  review_status academy_review_status not null default 'draft',
  ocr_confidence numeric check (ocr_confidence between 0 and 1),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A question can only be approved once it has a trustworthy answer.
  constraint approved_needs_answer check (
    review_status <> 'approved' or answer_source is not null
  ),
  constraint numeric_has_value check (
    type <> 'numeric_input' or review_status <> 'approved' or correct_numeric is not null
  ),
  constraint written_has_solution check (
    type <> 'written' or review_status <> 'approved' or official_solution is not null
  )
);
create index academy_questions_pick on academy_questions (subject_id, topic_id) where review_status = 'approved';

create table academy_question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references academy_questions(id) on delete cascade,
  label text not null,                          -- "A", "B", "True", ...
  text text not null,
  is_correct boolean not null default false,
  sort_order int not null default 0,
  unique (question_id, label)
);
-- At most one correct option per question (mcq_single / true_false).
create unique index academy_one_correct_option on academy_question_options (question_id) where is_correct;

-- A practice session: a fixed, ordered list of questions chosen by the server.
create table academy_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject_id uuid not null references academy_subjects(id) on delete restrict,
  topic_id uuid references academy_topics(id) on delete set null,
  mode text not null default 'practice' check (mode in ('practice', 'review_mistakes')),
  question_ids uuid[] not null,
  is_free boolean not null default false,       -- started under the free allowance
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  correct_count int not null default 0,
  xp_earned int not null default 0,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  check (cardinality(question_ids) between 1 and 50)
);
create index academy_sessions_user on academy_sessions (user_id, started_at desc);

-- One row per answered question. UNIQUE (session_id, question_id) is what
-- locks a question after its first answer in a session: a second submission
-- fails at the database level, whatever the client sends.
create table academy_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references academy_sessions(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  question_id uuid not null references academy_questions(id) on delete cascade,
  subject_id uuid not null references academy_subjects(id) on delete restrict,
  selected_option_id uuid references academy_question_options(id) on delete set null,
  numeric_answer numeric,
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  unique (session_id, question_id)
);
create index academy_attempts_user_time on academy_attempts (user_id, answered_at desc);
create index academy_attempts_user_subject on academy_attempts (user_id, subject_id);

-- Progress per student per topic (learning-path nodes).
create table academy_user_progress (
  user_id uuid not null references users(id) on delete cascade,
  topic_id uuid not null references academy_topics(id) on delete cascade,
  questions_answered int not null default 0,
  questions_correct int not null default 0,
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

-- Per-student motivation state: streak (Africa/Douala days), XP, hearts.
create table academy_streaks (
  user_id uuid primary key references users(id) on delete cascade,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  last_active_date date,                        -- a Douala calendar date
  xp_total int not null default 0,
  hearts int not null default 5 check (hearts >= 0),
  hearts_updated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Academy subscriptions. No auto-renewal: each row is one paid period.
create table academy_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  plan text not null,                           -- key from src/lib/academy/config.ts
  amount_fcfa int not null check (amount_fcfa > 0),
  payment_status academy_payment_status not null default 'pending',
  payment_reference text,
  momo_number text not null,
  starts_at timestamptz,                        -- set when the payment is confirmed
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check (payment_status <> 'confirmed' or (starts_at is not null and ends_at > starts_at))
);
create index academy_subscriptions_active on academy_subscriptions (user_id, ends_at desc) where payment_status = 'confirmed';

-- ---------------------------------------------------------------------------
-- Row Level Security: enabled everywhere, no policies => deny-by-default for
-- anon and authenticated. Only the service role (server routes) gets through.
-- ---------------------------------------------------------------------------
alter table academy_subjects          enable row level security;
alter table academy_topics            enable row level security;
alter table academy_questions         enable row level security;
alter table academy_question_options  enable row level security;
alter table academy_sessions          enable row level security;
alter table academy_attempts          enable row level security;
alter table academy_user_progress     enable row level security;
alter table academy_streaks           enable row level security;
alter table academy_subscriptions     enable row level security;

revoke all on academy_subjects, academy_topics, academy_questions, academy_question_options,
  academy_sessions, academy_attempts, academy_user_progress, academy_streaks, academy_subscriptions
  from anon, authenticated;

-- ===========================================================================
-- Phase 2 additions
-- ===========================================================================
alter table academy_subjects add column is_published boolean not null default false;
alter table academy_sessions add column is_preview boolean not null default false;
alter table academy_attempts alter column is_correct drop not null;
alter table academy_attempts add column self_checked boolean not null default false;
alter table academy_attempts add constraint graded_or_self_checked check (self_checked or is_correct is not null);

-- Question number in the original paper (idempotent imports)
alter table academy_questions add column source_question_no integer;
create unique index academy_questions_source_unique
  on academy_questions (source_document_id, source_question_no)
  where source_document_id is not null and source_question_no is not null;

-- ===========================================================================
-- One subscription per level (migration academy_subscriptions_per_level)
-- ===========================================================================
-- Each subscription opens one level only. The rows existing then were test rows.
alter table academy_subscriptions add column level gce_level;
update academy_subscriptions set level = 'O_LEVEL' where level is null;
alter table academy_subscriptions alter column level set not null;
drop index if exists academy_subscriptions_active;
create index academy_subscriptions_active on academy_subscriptions (user_id, level, ends_at desc) where payment_status = 'confirmed';
-- The free trial of a subject can be started once, even with two taps at the same moment.
create unique index academy_sessions_one_free_trial on academy_sessions (user_id, subject_id)
  where is_free and mode = 'practice' and not is_preview;

-- ===========================================================================
-- Security, series of 10, invitations (migration security_series_referrals)
-- ===========================================================================
-- 1. Shop tables: the public keys have no business here. RLS already blocks
--    them; this removes the grants as well.
revoke all on users, documents, purchases, admins from anon, authenticated;

-- 2. Attempt limits shared by every server (passwords, sign-ups).
create table rate_limits (
  key text primary key,                         -- hash, never the phone number itself
  hits int not null,
  window_started timestamptz not null default now()
);
alter table rate_limits enable row level security;
revoke all on rate_limits from anon, authenticated;

create function hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql set search_path = '' as $$
declare v_hits int;
begin
  if random() < 0.01 then
    delete from public.rate_limits where window_started < now() - interval '1 day';
  end if;
  insert into public.rate_limits as r (key, hits) values (p_key, 1)
  on conflict (key) do update set
    hits = case when r.window_started < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_started = case when r.window_started < now() - make_interval(secs => p_window_seconds) then now() else r.window_started end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- 3. Series of 10: random, and never an answered question again before the
--    whole subject has been done.
create index if not exists academy_attempts_user_subject on academy_attempts (user_id, subject_id, answered_at);

create function academy_pick_questions(p_user uuid, p_subject uuid, p_size int, p_include_drafts boolean) returns uuid[]
language sql set search_path = '' as $$
  with seen as (
    select a.question_id, count(*) as n
    from public.academy_attempts a join public.academy_sessions s on s.id = a.session_id
    where a.user_id = p_user and a.subject_id = p_subject and s.mode = 'practice'
    group by a.question_id
  ), pool as (
    select q.id, coalesce(seen.n, 0) as n
    from public.academy_questions q left join seen on seen.question_id = q.id
    where q.subject_id = p_subject
      and (q.review_status = 'approved' or (p_include_drafts and q.review_status in ('draft', 'needs_review')))
  )
  select coalesce(array_agg(id), '{}') from (
    select id from pool where n = (select min(n) from pool) order by random() limit p_size
  ) picked
$$;

-- Questions available and done, per subject; score of every full block of p_block answers.
create function academy_progress(p_user uuid, p_block int)
returns table (subject_id uuid, total int, done int, answered int, blocks int[])
language sql stable set search_path = '' as $$
  with mine as (
    select a.subject_id, a.question_id, a.is_correct,
           row_number() over (partition by a.subject_id order by a.answered_at, a.id) - 1 as rn
    from public.academy_attempts a join public.academy_sessions s on s.id = a.session_id
    where a.user_id = p_user and s.mode = 'practice' and not s.is_preview
  ), blocks as (
    select b.subject_id, array_agg(b.correct order by b.block) as scores
    from (
      select m.subject_id, m.rn / p_block as block, count(*) filter (where m.is_correct)::int as correct
      from mine m group by 1, 2 having count(*) = p_block
    ) b group by b.subject_id
  )
  select s.id,
    (select count(*)::int from public.academy_questions q where q.subject_id = s.id and q.review_status = 'approved'),
    (select count(distinct m.question_id)::int from mine m join public.academy_questions q on q.id = m.question_id and q.review_status = 'approved' where m.subject_id = s.id),
    (select count(*)::int from mine m where m.subject_id = s.id),
    coalesce((select scores from blocks b where b.subject_id = s.id), '{}')
  from public.academy_subjects s where s.is_published
$$;

-- 4. Invitations: credit for the friend who shared the link.
alter table users add column referral_code text not null default substr(md5(gen_random_uuid()::text), 1, 8);
create unique index users_referral_code on users (referral_code);
alter table users add column referred_by uuid references users(id) on delete set null;
create index users_referred_by on users (referred_by) where referred_by is not null;

alter table academy_subscriptions add column credit_fcfa int not null default 0 check (credit_fcfa >= 0);
alter table academy_subscriptions add column referrer_reward_fcfa int not null default 0 check (referrer_reward_fcfa >= 0);

create table academy_referral_rewards (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references users(id) on delete cascade,
  referred_id uuid not null unique references users(id) on delete cascade,   -- one reward per friend, ever
  subscription_id uuid not null references academy_subscriptions(id) on delete cascade,
  amount_fcfa int not null check (amount_fcfa > 0),
  created_at timestamptz not null default now()
);
create index academy_referral_rewards_referrer on academy_referral_rewards (referrer_id);
alter table academy_referral_rewards enable row level security;
revoke all on academy_referral_rewards from anon, authenticated;

create function academy_credit_balance(p_user uuid) returns int
language sql stable set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(amount_fcfa) from public.academy_referral_rewards where referrer_id = p_user), 0)
    - coalesce((select sum(credit_fcfa) from public.academy_subscriptions
        where user_id = p_user
          and (payment_status = 'confirmed' or (payment_status = 'pending' and created_at > now() - interval '1 hour'))), 0)
  )::int
$$;

-- Creates the pending payment. The user row is locked, so the same credit
-- cannot be used by two payments started together.
create function academy_start_subscription(
  p_user uuid, p_level gce_level, p_plan text, p_price int, p_max_credit_percent int, p_reward_percent int, p_momo text
) returns table (id uuid, amount_fcfa int)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare v_referrer uuid; v_credit int; v_reward int := 0;
begin
  select u.referred_by into v_referrer from public.users u where u.id = p_user for update;
  v_credit := least(public.academy_credit_balance(p_user), p_price * p_max_credit_percent / 100);
  if v_referrer is not null and v_referrer <> p_user
     and not exists (select 1 from public.academy_referral_rewards r where r.referred_id = p_user) then
    v_reward := (p_price - v_credit) * p_reward_percent / 100;
  end if;
  return query
    insert into public.academy_subscriptions as s (user_id, level, plan, amount_fcfa, credit_fcfa, referrer_reward_fcfa, momo_number)
    values (p_user, p_level, p_plan, p_price - v_credit, v_credit, v_reward, p_momo)
    returning s.id, s.amount_fcfa;
end $$;

-- The reward is written in the same transaction as the confirmed payment.
create function academy_grant_referral_reward() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.academy_referral_rewards (referrer_id, referred_id, subscription_id, amount_fcfa)
  select u.referred_by, u.id, new.id, new.referrer_reward_fcfa
  from public.users u where u.id = new.user_id and u.referred_by is not null
  on conflict (referred_id) do nothing;
  return new;
end $$;
create trigger academy_referral_reward after update of payment_status on academy_subscriptions
  for each row when (new.payment_status = 'confirmed' and old.payment_status <> 'confirmed' and new.referrer_reward_fcfa > 0)
  execute function academy_grant_referral_reward();

revoke all on function hit_rate_limit(text, int, int), academy_pick_questions(uuid, uuid, int, boolean),
  academy_progress(uuid, int), academy_credit_balance(uuid),
  academy_start_subscription(uuid, gce_level, text, int, int, int, text), academy_grant_referral_reward()
  from public, anon, authenticated;
grant execute on function hit_rate_limit(text, int, int), academy_pick_questions(uuid, uuid, int, boolean),
  academy_progress(uuid, int), academy_credit_balance(uuid),
  academy_start_subscription(uuid, gce_level, text, int, int, int, text) to service_role;

-- ===========================================================================
-- Five free quizzes per new account, presence, admin area (migrations
-- free_quiz_presence_admin and five_free_quizzes_per_account)
-- ===========================================================================
-- 1. Free quiz: accounts existing before keep none, every new account gets five.
alter table users add column free_quiz boolean not null default false;
alter table users alter column free_quiz set default true;

-- One open at a time in a subject, so two taps at the same moment use only one...
drop index academy_sessions_one_free_trial;
create unique index academy_sessions_one_open_free on academy_sessions (user_id, subject_id)
  where is_free and mode = 'practice' and not is_preview and status = 'active';
-- ...of 5 questions at most...
alter table academy_sessions add constraint free_quiz_max_5
  check (not is_free or is_preview or cardinality(question_ids) <= 5);
-- ...five in all, only for accounts that have them, and never as a "retry my mistakes".
create function academy_check_free_quiz() returns trigger
language plpgsql set search_path = '' as $$
declare v_allowed boolean;
begin
  -- The account is locked, so quizzes started together are counted one by one.
  select u.free_quiz into v_allowed from public.users u where u.id = new.user_id for update;
  if new.mode <> 'practice' or not coalesce(v_allowed, false) then
    raise exception 'no free quiz for this account' using errcode = '42501';
  end if;
  if (select count(*) from public.academy_sessions s
      where s.user_id = new.user_id and s.is_free and not s.is_preview and s.id <> new.id) >= 5 then
    raise exception 'free quizzes used' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger academy_free_quiz before insert or update of is_free, user_id, mode, question_ids on academy_sessions
  for each row when (new.is_free and not new.is_preview) execute function academy_check_free_quiz();

-- 2. Presence: refreshed every few minutes while a page is open.
alter table users add column last_seen_at timestamptz;
create index users_last_seen on users (last_seen_at desc nulls last);

-- 3. Admin area. "Online" = seen in the last 5 minutes.
create function admin_students(p_filter text, p_search text, p_limit int, p_offset int)
returns table (phone text, joined_at timestamptz, last_seen_at timestamptz, online boolean, plans jsonb,
               ever_subscribed boolean, papers int, paid_fcfa int, free_used int, total int)
language sql stable set search_path = '' as $$
  with s as (
    select u.phone_number as phone, u.created_at as joined_at, u.last_seen_at,
      coalesce(u.last_seen_at > now() - interval '5 minutes', false) as online,
      (select jsonb_object_agg(x.level, x.ends_at) from (
         select a.level, max(a.ends_at) as ends_at from public.academy_subscriptions a
         where a.user_id = u.id and a.payment_status = 'confirmed' and a.ends_at > now() group by a.level) x) as plans,
      exists (select 1 from public.academy_subscriptions a where a.user_id = u.id and a.payment_status = 'confirmed') as ever_subscribed,
      (select count(*)::int from public.purchases p where p.user_id = u.id and p.payment_status = 'confirmed') as papers,
      (coalesce((select sum(p.amount_paid_fcfa) from public.purchases p where p.user_id = u.id and p.payment_status = 'confirmed'), 0)
       + coalesce((select sum(a.amount_fcfa) from public.academy_subscriptions a where a.user_id = u.id and a.payment_status = 'confirmed'), 0))::int as paid_fcfa,
      (select count(*)::int from public.academy_sessions q where q.user_id = u.id and q.is_free and not q.is_preview) as free_used
    from public.users u
    where p_search = '' or u.phone_number like '%' || p_search || '%'
  )
  select s.*, (count(*) over ())::int from s
  where case p_filter
    when 'online' then s.online
    when 'subscribed' then s.plans is not null
    when 'expired' then s.ever_subscribed and s.plans is null
    when 'never' then not s.ever_subscribed
    else true end
  order by s.last_seen_at desc nulls last, s.joined_at desc
  limit least(p_limit, 100) offset greatest(p_offset, 0)
$$;

create function admin_overview() returns jsonb
language sql stable set search_path = '' as $$
  with t as (select date_trunc('day', now() at time zone 'Africa/Douala') at time zone 'Africa/Douala' as today),
  money as (
    select 'papers' as kind, amount_paid_fcfa as amount, coalesce(confirmed_at, created_at) as paid_at from public.purchases where payment_status = 'confirmed'
    union all
    select 'plans', amount_fcfa, coalesce(confirmed_at, created_at) from public.academy_subscriptions where payment_status = 'confirmed'
  ), active as (
    select distinct user_id, level from public.academy_subscriptions
    where payment_status = 'confirmed' and starts_at <= now() and ends_at > now()
  )
  select jsonb_build_object(
    'online', (select count(*) from public.users where last_seen_at > now() - interval '5 minutes'),
    'students', (select count(*) from public.users),
    'newToday', (select count(*) from public.users, t where created_at >= t.today),
    'newWeek', (select count(*) from public.users where created_at > now() - interval '7 days'),
    'subscribers', (select count(distinct user_id) from active),
    'subscribersO', (select count(*) from active where level = 'O_LEVEL'),
    'subscribersA', (select count(*) from active where level = 'A_LEVEL'),
    'freeUsed', (select count(*) from public.academy_sessions where is_free and mode = 'practice' and not is_preview),
    'moneyToday', (select coalesce(sum(amount), 0) from money, t where paid_at >= t.today),
    'moneyMonth', (select coalesce(sum(amount), 0) from money where paid_at > now() - interval '30 days'),
    'moneyPlans', (select coalesce(sum(amount), 0) from money where kind = 'plans'),
    'moneyPapers', (select coalesce(sum(amount), 0) from money where kind = 'papers'),
    'latestPlans', coalesce((select jsonb_agg(p order by p."paidAt" desc) from (
      select u.phone_number as phone, a.level, a.plan, a.amount_fcfa as amount, coalesce(a.confirmed_at, a.created_at) as "paidAt", a.ends_at as "endsAt"
      from public.academy_subscriptions a join public.users u on u.id = a.user_id
      where a.payment_status = 'confirmed' order by coalesce(a.confirmed_at, a.created_at) desc limit 50) p), '[]')
  )
$$;

revoke all on function academy_check_free_quiz(), admin_students(text, text, int, int), admin_overview() from public, anon, authenticated;
grant execute on function admin_students(text, text, int, int), admin_overview() to service_role;
