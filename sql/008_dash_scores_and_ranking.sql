-- ============================================================
-- Update 3: dash for an empty score + average and class ranking.
-- Run after 001-007. Safe to run more than once.
-- ============================================================

-- ------------------------------------------------------------
-- 1) An empty score is recorded as a dash (stored as NULL) and
--    counts as 0. Total is still out of 100.
--    At least one of the two scores must be entered.
-- ------------------------------------------------------------

-- total and grade are calculated columns that depend on the two
-- scores, so they are dropped and re-created with "empty counts as 0".
alter table marks drop column if exists total;
alter table marks drop column if exists grade;

alter table marks alter column ai_score drop not null;
alter table marks alter column exam_score drop not null;

alter table marks drop constraint if exists marks_at_least_one_score;
alter table marks add constraint marks_at_least_one_score
  check (ai_score is not null or exam_score is not null);

alter table marks add column total numeric
  generated always as (coalesce(ai_score, 0) + coalesce(exam_score, 0)) stored;

alter table marks add column grade text
  generated always as (
    case
      when (coalesce(ai_score, 0) + coalesce(exam_score, 0)) >= 85 then 'A'
      when (coalesce(ai_score, 0) + coalesce(exam_score, 0)) >= 75 then 'B'
      when (coalesce(ai_score, 0) + coalesce(exam_score, 0)) >= 60 then 'C'
      when (coalesce(ai_score, 0) + coalesce(exam_score, 0)) >= 50 then 'D'
      else 'E'
    end
  ) stored;

-- ------------------------------------------------------------
-- 2) Average and position in class for one term.
--    Average = mean of the student's subject totals (each out of
--    100), to 1 decimal place. Students are ranked by that
--    average; equal averages share a position (1, 2, 2, 4 ...).
--    Ranked against active students of the same class (and the
--    same stream, if a stream is given).
--
--    Only an administrator, or that class's class teacher, may
--    use it — so a subject teacher can't see the whole class.
-- ------------------------------------------------------------
create or replace function get_term_ranking(
  p_class_id uuid,
  p_stream_id uuid,
  p_year_id uuid,
  p_term_id uuid
)
returns table (
  student_id uuid,
  subjects_count integer,
  average numeric,
  rank_position integer,
  ranked_count integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid;
begin
  select c.school_id into v_school from classes c where c.id = p_class_id;

  if v_school is null or v_school is distinct from my_school_id() then
    return;
  end if;

  if not is_admin() and not exists (
    select 1
    from class_teacher_assignments cta
    where cta.teacher_id = auth.uid()
      and cta.class_id = p_class_id
      and cta.academic_year_id = p_year_id
      and (cta.stream_id is null or cta.stream_id is not distinct from p_stream_id)
  ) then
    return;
  end if;

  return query
  with per_student as (
    select s.id as sid,
           count(m.id)::integer as n,
           round(avg(m.total), 1) as avg1
    from students s
    join marks m
      on m.student_id = s.id
     and m.academic_year_id = p_year_id
     and m.term_id = p_term_id
    where s.class_id = p_class_id
      and s.status = 'active'
      and (p_stream_id is null or s.stream_id = p_stream_id)
    group by s.id
  )
  select ps.sid,
         ps.n,
         ps.avg1,
         (rank() over (order by ps.avg1 desc))::integer,
         (count(*) over ())::integer
  from per_student ps;
end;
$$;

revoke all on function get_term_ranking(uuid, uuid, uuid, uuid) from public;
revoke all on function get_term_ranking(uuid, uuid, uuid, uuid) from anon;
grant execute on function get_term_ranking(uuid, uuid, uuid, uuid) to authenticated;
