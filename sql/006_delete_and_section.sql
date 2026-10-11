-- ============================================================
-- Update 2: deleting teachers, plus the students "section" column.
-- Safe to run more than once. Run after 001-005.
-- ============================================================

-- 1) Deleting a teacher must not be blocked just because they
--    once entered marks or wrote a comment. Those records stay;
--    they simply stop pointing at the deleted teacher
--    (their initials then show as a dash on report cards).
do $$
declare
  c record;
begin
  for c in
    select con.conrelid::regclass::text as tbl, con.conname, a.attname
    from pg_constraint con
    join pg_attribute a
      on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.contype = 'f'
      and con.confrelid = 'public.profiles'::regclass
      and con.conrelid in ('public.marks'::regclass, 'public.comments'::regclass)
      and a.attname in ('entered_by', 'updated_by')
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
    execute format(
      'alter table %s add constraint %I foreign key (%I) references public.profiles(id) on delete set null',
      c.tbl, c.conname, c.attname
    );
  end loop;
end $$;

-- 2) Section column used on the report card and in the student
--    import. If you already added it by hand, this does nothing.
alter table students add column if not exists section text;
