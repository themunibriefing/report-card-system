# Update 2 — what's new and how to add it

Nothing here needs you to start over. Your Supabase project, your data,
`js/supabase-config.js` and your own `css/styles.css` are NOT touched.

## What this update adds

1. **Forgot password** — "Forgot password?" on the sign-in page emails a reset link.
   Admins can also reset a teacher's password from the Teachers page.
2. **Delete** a teacher, student or subject (Students / Teachers / Subjects pages).
3. **Bulk entry of students from Excel** — Students page → "Import from Excel".
4. **Bulk entry of marks from Excel** — "Download Excel template" / "Upload filled sheet"
   on the teacher's Enter Marks page, and on a new admin **Marks** page
   (the Marks link in the admin menu didn't have a page before).
5. **Rename a term** — Terms → Manage terms → "Rename". The "Next term begins" date is there too.
6. **Light blue report card** — a separate file, `css/report-card-blue.css`.
7. **Fix:** the "Next term begins" line on the report card now actually shows.

---

## Step 1 — Check the files you will overwrite

These files are REPLACED by the versions in this folder:

    login.html
    admin/students.html     js/students.js
    admin/teachers.html     js/teachers.js
    admin/terms.html        js/terms.js
                            js/subjects.js
    teacher/marks.html      js/teacher-marks.js
    reports/report-card.html   js/report-card.js

These files are NEW:

    reset-password.html          js/reset-password.js
    admin/marks.html             js/admin-marks.js
    js/students-import.js        js/marks-excel.js
    css/report-card-blue.css
    sql/005_next_term_date.sql   sql/006_delete_and_section.sql
    supabase/functions/manage-teacher/index.ts

`reports/report-card.html` and `js/report-card.js` are YOUR versions with
only two changes: one extra `<link>` line for the blue theme, and the
"next term begins" fix. Your layout, AOI heading, handwritten comment lines
and stamp box are unchanged.

**Careful:** the Students page here includes a "Section" box (your report card
already uses a Section field). If you customised `admin/students.html` or
`js/students.js` yourself (for example a Section dropdown), don't overwrite
them blindly — send them to me and I will merge the changes into your version.

## Step 2 — Run two SQL files in Supabase

Supabase → SQL Editor → New query. Paste each file, click Run, in this order:

1. `sql/005_next_term_date.sql`
2. `sql/006_delete_and_section.sql`

Both are safe to run even if you ran something similar before.
(006 lets a teacher be deleted without losing the marks they entered,
and makes sure the students "section" column exists.)

## Step 3 — Deploy the new Edge Function

In a terminal, inside your project folder (same way you deployed `create-teacher`):

    supabase functions deploy manage-teacher

It powers "Reset password" and "Delete" on the Teachers page.

## Step 4 — Allow the password-reset link (Supabase settings)

Supabase → Authentication → URL Configuration:

* **Site URL**: your GitHub Pages address, for example
  `https://YOUR-USERNAME.github.io/report-card-system/`
* **Redirect URLs** → Add URL, add both:
  * `https://YOUR-USERNAME.github.io/report-card-system/reset-password.html`
  * `http://127.0.0.1:5500/**`   (only needed to test with Live Server)

Without this, the emailed link will not bring people back to the reset page.

**About the emails:** Supabase's built-in email sender is only meant for testing
and allows very few emails per hour. For real school use, add your own email
(SMTP) service under Authentication → Emails → SMTP Settings. Until then, the
administrator can always reset a teacher's password directly (no email needed).

## Step 5 — Copy the files

Copy the folders from this update into your project folder and choose
"Replace" when asked. Reload the site (Ctrl+F5).

---

## How to use the new features

**Forgot password.** Sign-in page → "Forgot password?" → enter email → open the
link in the email → choose a new password.
**Teacher forgot and has no email access:** Teachers → "Reset password" → a new
temporary password is shown once; give it to the teacher.
(An admin who forgets their own password uses the email link.)

**Delete.** Each row has a red "Delete" next to Deactivate. You are asked to
confirm. Deleting is permanent:
* a student → all their marks and comments go too
* a subject → all marks for that subject go too
* a teacher → their login is removed; marks they entered stay but their
  initials show as "—" on report cards
If someone has only left, use **Deactivate** instead — nothing is lost.

**Import students.** Students → "Import from Excel" → "Download template" →
fill it in (only Full Name and Class are required; Class can also be written
like `S2A`) → choose the file. You see how many rows are ready and exactly
which rows are rejected and why (unknown class, duplicate, bad date…).
Then click Import. Nothing is added until you click Import.

**Enter marks from Excel.** On Enter Marks choose the class, subject and term →
"Download Excel template" (it already lists the class's students, and any
marks already saved) → type AI and Exam → "Upload filled sheet". The marks
appear in the table for you to check; **click "Save all marks"** to save.
Rows with a misspelt name or a score above the maximum are skipped and listed.
The admin's Marks page works the same way for any class and subject; marks
entered there are credited to the teacher assigned to that subject and class,
so their initials show on the report card.

**Rename a term.** Terms → Manage terms → "Rename" → type → Save (or press Enter).

**Blue report card.** Automatic. To go back to the old colours, delete the
`<link rel="stylesheet" href="../css/report-card-blue.css" />` line in
`reports/report-card.html`. The blue is designed to print on the same number of
pages as your current card (a printer set to "black and white" will show grey).

---

## Quick test (5 minutes)

1. Sign-in page → Forgot password → email arrives → new password works.
2. Teachers → add a test teacher → Reset password → sign in with the new password → delete the test teacher.
3. Students → Import from Excel → download template → add 3 students → import.
4. Enter Marks → download template → fill → upload → Save → open a report card.
5. Terms → rename a term; set "Next term begins" → report card shows the date.
