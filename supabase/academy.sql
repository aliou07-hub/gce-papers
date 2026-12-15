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
