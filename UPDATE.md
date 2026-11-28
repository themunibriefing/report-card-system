# Update 3 — everything new, in one package

This REPLACES "Update 2". If you already applied part of Update 2, just apply
this one on top (choose "Replace"). Your Supabase project, your data,
`js/supabase-config.js` and your own `css/styles.css` are NOT touched.

## What this adds

From Update 2:
1. Forgot password (email link) + admin "Reset password" for a teacher
2. Delete a teacher, student or subject
3. Bulk entry of students from Excel
4. Bulk entry of marks from Excel (teacher page + a new admin **Marks** page)
5. Rename a term
6. "Next term begins" now shows on the report card

New in Update 3:
7. **Report card on blue paper** (solid light blue, no gradient) with the
   **school logo as a faint background image**
8. **Average and class position** on the report card and on the Report Cards list
9. **Empty score = dash**: if only one of AI / Exam is entered, the other is
   saved as a dash and counts as 0; the total is still out of 100

---

## Step 1 — Files

REPLACED (your version is overwritten):

    login.html
    admin/students.html     js/students.js
    admin/teachers.html     js/teachers.js
    admin/terms.html        js/terms.js
    admin/reports.html      js/reports-select.js
                            js/subjects.js
                            js/admin-results.js
                            js/student-record.js
    teacher/marks.html      js/teacher-marks.js
                            js/teacher-results.js
    reports/report-card.html   js/report-card.js

NEW:

    reset-password.html          js/reset-password.js
    admin/marks.html             js/admin-marks.js
    js/students-import.js        js/marks-excel.js
    css/report-card-blue.css
    sql/005 ... sql/008          supabase/functions/manage-teacher/index.ts

`reports/report-card.html` and `js/report-card.js` are YOUR versions with small
additions only (blue theme link, average/position line, logo background,
next-term fix). Your layout, AOI heading, handwritten comment lines and stamp
box are unchanged.

**Careful:** the Students page here includes a "Section" box. If you changed
`admin/students.html` or `js/students.js` yourself (e.g. a Section dropdown),
send them to me before overwriting.

## Step 2 — Run FOUR SQL files, in this order

Supabase → SQL Editor → New query → paste → Run, one file at a time:

1. `sql/005_next_term_date.sql`
2. `sql/006_delete_and_section.sql`
3. `sql/007_fix_profiles_policy_recursion.sql`
4. `sql/008_dash_scores_and_ranking.sql`

All are safe to run more than once.

* **007** fixes a flaw in the very first database file I gave you: on a brand-new
  database, signing in fails with "infinite recursion detected in policy for
  relation profiles". Your sign-in already works, so you have fixed this some
  way before — 007 then changes nothing you can see. (It matters if you ever
  rebuild the database from the SQL files.)
* **008** lets a score be empty, rebuilds the Total and Grade columns (existing
  marks are recalculated automatically and keep their values) and adds the
  ranking calculation.

If any of them shows an error, copy the exact message to me before going on.

## Step 3 — Deploy the new Edge Function

    supabase functions deploy manage-teacher

(For "Reset password" and "Delete" on the Teachers page.)

## Step 4 — Allow the password-reset link

Supabase → Authentication → URL Configuration:
* Site URL: your GitHub Pages address
* Redirect URLs → add `https://YOUR-USERNAME.github.io/report-card-system/reset-password.html`
  (and `http://127.0.0.1:5500/**` if you test with Live Server)

Supabase's built-in email sender allows only a few emails per hour; for real use
add your own email service (Authentication → Emails → SMTP Settings). Admins can
always reset a teacher's password directly.

## Step 5 — Copy the files, reload (Ctrl+F5)

---

## The rules, exactly

**Empty score (dash).** On Enter Marks (teacher or admin) or in an Excel sheet:
* Only AI entered → Exam is saved as a dash (—), counted as 0.
* Only Exam entered → AI is saved as a dash (—), counted as 0.
* Total = AI + Exam, still out of 100; the grade comes from that total.
* Both empty → nothing is saved for that student.
* A typed 0 is a real zero and is different from an empty box.
Dashes show as "—" on the results pages, student record and report card.

**Average.** The mean of the student's subject totals for the term (each out of
100), to ONE decimal place. Only subjects that have marks are counted.

**Position.** Students are ranked by that average (highest = 1st), against the
other active students in the SAME class and stream (or the whole class if the
student has no stream). The same average gives the same position
(1st, 2nd, 2nd, 4th). Students with no marks are not ranked.
Shown as "Average: 72.4 | Position: 3rd out of 45".
Only an administrator and that class's class teacher see it; a subject teacher
opening a card sees the card without the average line (they can't see the
whole class's marks).

**One page.** When printing, the results table uses fixed column widths and tighter
rows so up to 14 subjects fit on one A4 page (16 with normal subject names). Very long
subject names wrap onto two lines; even with 5 of them among 14 subjects it still fits A4.
This lives in the same file as the blue theme (`css/report-card-blue.css`), so don't
delete that file or its `<link>` line unless you want the old spacing back.

**Blue paper and logo.** The logo is the one uploaded in Settings (none uploaded
= no background image). White logo backgrounds blend into the paper.
When printing, tick nothing special — the blue prints by itself. "Save as PDF"
gives a full blue page; an office printer will leave a thin white edge because
printers cannot print to the very edge of the sheet.

---

## Quick test (5 minutes)

1. Enter Marks → give one student only an AI score → Save → the Exam shows "—",
   Total = the AI score. Open their report card: dash in Exam, blue paper, logo.
2. Report Cards list → Average and Position columns fill in; the card shows the
   same numbers.
3. Sign-in page → Forgot password works; Teachers → Reset password works.
4. Students → Import from Excel with the template; Enter Marks → Excel upload.
