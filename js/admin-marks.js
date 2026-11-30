// ============================================================
// Admin: enter / edit marks for ANY class and subject, with the
// same Excel bulk-entry option the teachers have.
// ============================================================

let currentProfile = null;
let years = [], terms = [], classes = [], streams = [], subjects = [];
let markSettings = { ai_max: 20, exam_max: 80 };
let defaultTeacherId = null; // the assigned subject teacher, used as "entered by" for new marks
let rows = []; // { student_id, full_name, ai_score, exam_score, enteredBy }

const alertBox = document.getElementById("alertBox");
const yearSelect = document.getElementById("yearSelect");
const termSelect = document.getElementById("termSelect");
const classSelect = document.getElementById("classSelect");
const streamSelect = document.getElementById("streamSelect");
const subjectSelect = document.getElementById("subjectSelect");
const scaleNote = document.getElementById("scaleNote");
const marksBody = document.getElementById("marksBody");
const saveAllBtn = document.getElementById("saveAllBtn");

(async () => {
  currentProfile = await requireRole("admin");
  if (!currentProfile) return;
  document.getElementById("whoAmI").textContent = `${currentProfile.full_name} · Administrator`;
  await loadLookups();
})();

document.getElementById("logoutBtn").addEventListener("click", logout);

function gradeFor(total) {
  if (total >= 85) return "A";
  if (total >= 75) return "B";
  if (total >= 60) return "C";
  if (total >= 50) return "D";
  return "E";
}

async function loadLookups() {
  const [{ data: y }, { data: c }, { data: st }, { data: sb }] = await Promise.all([
    supabaseClient.from("academic_years").select("id, year, is_current").order("year", { ascending: false }),
    supabaseClient.from("classes").select("id, name").eq("is_active", true).order("name"),
    supabaseClient.from("streams").select("id, class_id, name").eq("is_active", true).order("name"),
    supabaseClient.from("subjects").select("id, name").eq("is_active", true).order("name"),
  ]);
  years = y || []; classes = c || []; streams = st || []; subjects = sb || [];

  if (years.length === 0 || classes.length === 0 || subjects.length === 0) {
    alertBox.innerHTML = `<div class="alert error">Add at least one academic year (with terms), class and subject first.</div>`;
    marksBody.innerHTML = `<tr><td colspan="6"><div class="empty-state">Nothing to enter marks for yet.</div></td></tr>`;
    return;
  }

  yearSelect.innerHTML = years.map((yr) => `<option value="${yr.id}">${escapeHtml(yr.year)}${yr.is_current ? " (current)" : ""}</option>`).join("");
  const currentYear = years.find((yr) => yr.is_current);
  if (currentYear) yearSelect.value = currentYear.id;

  classSelect.innerHTML = classes.map((x) => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join("");
  subjectSelect.innerHTML = subjects.map((x) => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join("");

  updateStreamOptions();
  await loadTerms();
  await loadMarksGrid();
}

function updateStreamOptions() {
  const opts = streams.filter((s) => s.class_id === classSelect.value);
  streamSelect.innerHTML =
    `<option value="">Whole class</option>` +
    opts.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
}

async function loadTerms() {
  const { data: t } = await supabaseClient
    .from("terms")
    .select("id, name, is_current")
    .eq("academic_year_id", yearSelect.value)
    .order("name");
  terms = t || [];
  termSelect.innerHTML = terms.map((tm) => `<option value="${tm.id}">${escapeHtml(tm.name)}${tm.is_current ? " (current)" : ""}</option>`).join("");
  const currentTerm = terms.find((tm) => tm.is_current);
  if (currentTerm) termSelect.value = currentTerm.id;
}

yearSelect.addEventListener("change", async () => { await loadTerms(); await loadMarksGrid(); });
termSelect.addEventListener("change", loadMarksGrid);
classSelect.addEventListener("change", async () => { updateStreamOptions(); await loadMarksGrid(); });
streamSelect.addEventListener("change", loadMarksGrid);
subjectSelect.addEventListener("change", loadMarksGrid);

async function loadMarksGrid() {
  alertBox.innerHTML = "";
  rows = [];
  if (!classSelect.value || !subjectSelect.value || !termSelect.value) {
    marksBody.innerHTML = `<tr><td colspan="6"><div class="empty-state">This academic year has no terms yet — add them on the Terms page.</div></td></tr>`;
    return;
  }
  marksBody.innerHTML = `<tr><td colspan="6" class="page-loading">Loading…</td></tr>`;

  const subjectId = subjectSelect.value;
  const classId = classSelect.value;
  const streamId = streamSelect.value;

  const { data: ms } = await supabaseClient
    .from("mark_settings")
    .select("ai_max, exam_max")
    .eq("subject_id", subjectId)
    .eq("class_id", classId)
    .eq("academic_year_id", yearSelect.value)
    .eq("term_id", termSelect.value)
    .maybeSingle();
  markSettings = ms || { ai_max: 20, exam_max: 80 };
  scaleNote.textContent = `Activity of Integration out of ${markSettings.ai_max} · Final Examination out of ${markSettings.exam_max} · An empty box is saved as a dash (—) and counts as 0; the total is still out of 100.`;

  // Who teaches this subject in this class? New marks are credited to them,
  // so the report card shows the subject teacher's initials, not the admin's.
  const { data: ta } = await supabaseClient
    .from("teacher_assignments")
    .select("teacher_id, stream_id")
    .eq("subject_id", subjectId)
    .eq("class_id", classId)
    .eq("academic_year_id", yearSelect.value);
  const match = (ta || []).find((a) => !streamId || !a.stream_id || a.stream_id === streamId);
  defaultTeacherId = match ? match.teacher_id : null;

  let studentQuery = supabaseClient
    .from("students")
    .select("id, full_name")
    .eq("class_id", classId)
    .eq("status", "active")
    .order("full_name");
  if (streamId) studentQuery = studentQuery.eq("stream_id", streamId);

  const { data: students, error: studErr } = await studentQuery;
  if (studErr) {
    marksBody.innerHTML = `<tr><td colspan="6"><div class="empty-state">${escapeHtml(studErr.message)}</div></td></tr>`;
    return;
  }
  if (students.length === 0) {
    marksBody.innerHTML = `<tr><td colspan="6"><div class="empty-state">No active students in this class yet.</div></td></tr>`;
    return;
  }

  const { data: existing } = await supabaseClient
    .from("marks")
    .select("id, student_id, ai_score, exam_score, entered_by")
    .eq("subject_id", subjectId)
    .eq("academic_year_id", yearSelect.value)
    .eq("term_id", termSelect.value)
    .in("student_id", students.map((s) => s.id));

  const byStudent = {};
  (existing || []).forEach((m) => (byStudent[m.student_id] = m));

  rows = students.map((s) => {
    const m = byStudent[s.id];
    return {
      student_id: s.id,
      full_name: s.full_name,
      // a dash (empty score) is stored as NULL; show it as an empty box
      ai_score: m && m.ai_score !== null ? m.ai_score : "",
      exam_score: m && m.exam_score !== null ? m.exam_score : "",
      hasMark: !!m,
      markId: m ? m.id : null,
      enteredBy: m ? m.entered_by : undefined,
    };
  });

  renderGrid();
}

function renderGrid() {
  const cell = "width:70px;padding:6px 8px;border:1px solid var(--border);border-radius:4px;";
  marksBody.innerHTML = rows
    .map((r, i) => {
      const total = (Number(r.ai_score) || 0) + (Number(r.exam_score) || 0);
      const any = r.ai_score !== "" || r.exam_score !== "";
      return `
    <tr data-row="${i}">
      <td>${escapeHtml(r.full_name)}</td>
      <td><input type="number" min="0" max="${markSettings.ai_max}" step="0.5" value="${r.ai_score}" placeholder="—" data-field="ai" style="${cell}" /></td>
      <td><input type="number" min="0" max="${markSettings.exam_max}" step="0.5" value="${r.exam_score}" placeholder="—" data-field="exam" style="${cell}" /></td>
      <td class="row-total">${any ? total : "—"}</td>
      <td class="row-grade">${any ? gradeFor(total) : "—"}</td>
      <td>${r.markId ? `<button type="button" class="text-link danger" data-delete-mark="${i}">Delete</button>` : ""}</td>
    </tr>`;
    })
    .join("");
}

marksBody.addEventListener("input", (e) => {
  const tr = e.target.closest("tr");
  if (!tr) return;
  const i = Number(tr.dataset.row);
  const field = e.target.dataset.field;
  if (!field) return;

  rows[i][field === "ai" ? "ai_score" : "exam_score"] = e.target.value;

  const total = (Number(rows[i].ai_score) || 0) + (Number(rows[i].exam_score) || 0);
  const any = rows[i].ai_score !== "" || rows[i].exam_score !== "";
  tr.querySelector(".row-total").textContent = any ? total : "—";
  tr.querySelector(".row-grade").textContent = any ? gradeFor(total) : "—";
});

saveAllBtn.addEventListener("click", async () => {
  alertBox.innerHTML = "";

  // A student is saved as soon as ONE score is entered; the empty one is recorded as a dash (counts as 0).
  const toSave = rows.filter((r) => r.ai_score !== "" || r.exam_score !== "");
  if (toSave.length === 0) {
    alertBox.innerHTML = `<div class="alert error">Enter at least one score first.</div>`;
    return;
  }
  for (const r of toSave) {
    const aiBad = r.ai_score !== "" && (Number(r.ai_score) > markSettings.ai_max || Number(r.ai_score) < 0);
    const exBad = r.exam_score !== "" && (Number(r.exam_score) > markSettings.exam_max || Number(r.exam_score) < 0);
    if (aiBad || exBad) {
      alertBox.innerHTML = `<div class="alert error">${escapeHtml(r.full_name)}'s scores are out of range (AI: 0–${markSettings.ai_max}, Exam: 0–${markSettings.exam_max}).</div>`;
      return;
    }
  }

  saveAllBtn.disabled = true;
  saveAllBtn.textContent = "Saving…";

  const payload = toSave.map((r) => ({
    school_id: currentProfile.school_id,
    student_id: r.student_id,
    subject_id: subjectSelect.value,
    class_id: classSelect.value,
    academic_year_id: yearSelect.value,
    term_id: termSelect.value,
    ai_score: r.ai_score === "" ? null : Number(r.ai_score),
    exam_score: r.exam_score === "" ? null : Number(r.exam_score),
    // keep whoever entered it originally; otherwise credit the subject teacher (or the admin)
    entered_by: r.hasMark ? r.enteredBy : defaultTeacherId || currentProfile.id,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabaseClient
    .from("marks")
    .upsert(payload, { onConflict: "student_id,subject_id,academic_year_id,term_id" });

  saveAllBtn.disabled = false;
  saveAllBtn.textContent = "Save all marks";

  if (error) {
    alertBox.innerHTML = `<div class="alert error">${escapeHtml(error.message)}</div>`;
    return;
  }

  alertBox.innerHTML = `<div class="alert success">Saved ${toSave.length} student${toSave.length === 1 ? "" : "s"}' marks.</div>`;
  await loadMarksGrid();
});

// ------------------------------------------------------------
// Excel: download a template / upload a filled sheet
// ------------------------------------------------------------
setupMarksExcel({
  alertEl: alertBox,
  getState: () => {
    if (!subjectSelect.value || !classSelect.value || !termSelect.value) return null;
    const label = (sel) => sel.options[sel.selectedIndex].text.replace(" (current)", "");
    return {
      rows,
      aiMax: markSettings.ai_max,
      examMax: markSettings.exam_max,
      subjectName: label(subjectSelect),
      className: label(classSelect) + (streamSelect.value ? " " + label(streamSelect) : ""),
      termName: label(termSelect),
      yearName: label(yearSelect),
    };
  },
  onApply: (updates) => {
    updates.forEach((u) => {
      if (u.ai !== null) rows[u.index].ai_score = u.ai;
      if (u.exam !== null) rows[u.index].exam_score = u.exam;
    });
    renderGrid();
  },
});

// ------------------------------------------------------------
// Delete a wrongly entered mark (removes that student's saved
// AI and Exam for this subject and term).
// ------------------------------------------------------------
marksBody.addEventListener("click", async (e) => {
  const idx = e.target.dataset.deleteMark;
  if (idx === undefined) return;

  const r = rows[Number(idx)];
  if (!r || !r.markId) return;

    const termName = termSelect.options[termSelect.selectedIndex].text.replace(" (current)", "");

  if (!confirm(`Delete ${r.full_name}'s saved marks for ${subjectSelect.options[subjectSelect.selectedIndex].text} (${termName})?\n\nBoth the AI and Exam scores are removed, and the subject will show dashes on their report card. You can enter new marks afterwards.`)) return;

  alertBox.innerHTML = "";
  const { error } = await supabaseClient.from("marks").delete().eq("id", r.markId);

  if (error) {
    alertBox.innerHTML = `<div class="alert error">Couldn't delete the marks: ${escapeHtml(error.message)}</div>`;
    return;
  }

  alertBox.innerHTML = `<div class="alert success">${escapeHtml(r.full_name)}'s marks were deleted.</div>`;
  await loadMarksGrid();
});
