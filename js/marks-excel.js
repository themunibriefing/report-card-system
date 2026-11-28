// ============================================================
// Excel / CSV bulk entry of marks — shared by the teacher and
// admin "Enter Marks" pages. Needs SheetJS (global XLSX) and
// admin-common.js (escapeHtml).
//
// Workflow: download a template that already lists the class's
// students -> fill in AI and Exam -> upload it -> the scores are
// loaded into the on-screen grid for review -> Save all marks.
// Nothing is saved until the user clicks Save.
// ============================================================

// ---------- Part 1: pure parsing helpers ----------

function xlNormHeader(h) {
  return String(h === null || h === undefined ? "" : h)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function xlNormName(s) {
  return String(s === null || s === undefined ? "" : s)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function xlCellText(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

function findMarksColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const headers = (rows[i] || []).map(xlNormHeader);
    let name, ai, exam;
    headers.forEach((h, col) => {
      if (name === undefined && ["student name", "name", "student", "full name", "names"].includes(h)) name = col;
      else if (ai === undefined && (/^(ai|aoi)\b/.test(h) || h.includes("activity"))) ai = col;
      else if (exam === undefined && (h.includes("exam") || h.startsWith("final"))) exam = col;
    });
    if (name !== undefined && (ai !== undefined || exam !== undefined)) {
      return { headerIndex: i, name, ai, exam };
    }
  }
  return null;
}

// Returns { value: number | null, error?: string }
function parseScore(v, label, max) {
  if (v === "" || v === null || v === undefined) return { value: null };
  let n;
  if (typeof v === "number") n = v;
  else {
    const t = String(v).trim().replace(",", ".");
    if (t === "") return { value: null };
    if (!/^-?\d+(\.\d+)?$/.test(t)) return { value: null, error: `${label} "${String(v).trim()}" is not a number` };
    n = Number(t);
  }
  if (!isFinite(n)) return { value: null, error: `${label} is not a number` };
  if (n < 0) return { value: null, error: `${label} (${n}) can't be negative` };
  if (n > max) return { value: null, error: `${label} (${n}) is above the maximum of ${max}` };
  return { value: n };
}

/**
 * rows      : sheet as array of arrays (header included)
 * rowOffset : sheet row number of rows[0] minus 1
 * students  : [{ full_name }] in the same order as the on-screen grid
 * Returns { updates: [{index, row, ai, exam}], problems: [{row, name, reason}], blank, error? }
 *   ai / exam are numbers, or null when that cell was left empty (keep the current value).
 */
function parseMarksRows(rows, rowOffset, students, aiMax, examMax) {
  const cols = findMarksColumns(rows);
  if (!cols) {
    return {
      updates: [], problems: [], blank: 0,
      error: "Couldn't find the 'Student Name' and AI / Exam columns. Please use the template.",
    };
  }

  const byName = {};
  students.forEach((s, index) => {
    const k = xlNormName(s.full_name);
    (byName[k] = byName[k] || []).push(index);
  });

  const updates = [];
  const problems = [];
  const seenInFile = {};
  let blank = 0;

  for (let i = cols.headerIndex + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (r.every((c) => xlCellText(c) === "")) continue;

    const rowNum = rowOffset + i + 1;
    const name = xlCellText(r[cols.name]);
    const problem = (reason) => problems.push({ row: rowNum, name: name || "(no name)", reason });

    const aiCell = cols.ai === undefined ? "" : r[cols.ai];
    const examCell = cols.exam === undefined ? "" : r[cols.exam];
    const noScores = xlCellText(aiCell) === "" && xlCellText(examCell) === "";

    if (!name) {
      if (!noScores) problem("Scores entered but the student name is empty");
      continue;
    }
    if (noScores) { blank++; continue; }

    const key = xlNormName(name);
    const matches = byName[key];
    if (!matches) { problem("Name not found in this class list — check the spelling"); continue; }
    if (matches.length > 1) { problem("Two students in this class share this name — enter their marks on the screen instead"); continue; }
    if (seenInFile[key]) { problem(`Appears twice in the file (first at row ${seenInFile[key]})`); continue; }

    const ai = parseScore(aiCell, "AI", aiMax);
    if (ai.error) { problem(ai.error); continue; }
    const exam = parseScore(examCell, "Exam", examMax);
    if (exam.error) { problem(exam.error); continue; }

    seenInFile[key] = rowNum;
    updates.push({ index: matches[0], row: rowNum, ai: ai.value, exam: exam.value });
  }

  return { updates, problems, blank };
}

function buildMarksTemplate({ rows, subjectName, className, termName, yearName, aiMax, examMax }) {
  const wb = XLSX.utils.book_new();

  const aoa = [["Student Name", `AI (out of ${aiMax})`, `Exam (out of ${examMax})`]];
  rows.forEach((r) => {
    aoa.push([
      r.full_name,
      r.ai_score === "" || r.ai_score === null || r.ai_score === undefined ? "" : Number(r.ai_score),
      r.exam_score === "" || r.exam_score === null || r.exam_score === undefined ? "" : Number(r.exam_score),
    ]);
  });
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet["!cols"] = [{ wch: 36 }, { wch: 16 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, sheet, "Marks");

  const info = [
    ["Marks sheet"],
    [`Subject: ${subjectName}`],
    [`Class: ${className}`],
    [`Term: ${termName}  (${yearName})`],
    [],
    ["How to use"],
    ["1. Type the marks on the 'Marks' sheet: AI in the second column, Exam in the third."],
    [`2. AI must be between 0 and ${aiMax}; Exam between 0 and ${examMax}. Total and Grade are worked out by the system.`],
    ["3. If a student has only one of the two marks, leave the other cell empty: it is saved as a dash and counts as 0 (the total is still out of 100). Don't change the student names or the headings."],
    ["4. Save the file, then use 'Upload filled sheet' on the Enter Marks page and click 'Save all marks'."],
  ];
  const infoSheet = XLSX.utils.aoa_to_sheet(info);
  infoSheet["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(wb, infoSheet, "Instructions");
  return wb;
}

// ---------- Part 2: wiring for a marks page (browser only) ----------

/**
 * opts.getState() -> null (not ready) or
 *   { rows, aiMax, examMax, subjectName, className, termName, yearName }
 *     rows = [{ full_name, ai_score, exam_score }]  (same array the grid uses)
 * opts.onApply(updates) -> called with the parsed updates so the page can fill its grid
 * opts.alertEl -> element to show messages in
 */
function setupMarksExcel(opts) {
  const templateBtn = document.getElementById("excelTemplateBtn");
  const uploadBtn = document.getElementById("excelUploadBtn");
  const fileInput = document.getElementById("excelFile");
  if (!templateBtn || !uploadBtn || !fileInput) return;

  const say = (html) => { opts.alertEl.innerHTML = html; };

  templateBtn.addEventListener("click", () => {
    const st = opts.getState();
    if (!st || st.rows.length === 0) {
      say(`<div class="alert error">Choose a class and subject with students first.</div>`);
      return;
    }
    const safe = (t) => String(t).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    const file = `Marks_${safe(st.subjectName)}_${safe(st.className)}_${safe(st.termName)}.xlsx`;
    XLSX.writeFile(buildMarksTemplate(st), file);
  });

  uploadBtn.addEventListener("click", () => {
    const st = opts.getState();
    if (!st || st.rows.length === 0) {
      say(`<div class="alert error">Choose a class and subject with students first.</div>`);
      return;
    }
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    const st = opts.getState();
    if (!st) return;

    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === "marks") || wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
      const rowOffset = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r : 0;

      const result = parseMarksRows(rows, rowOffset, st.rows, st.aiMax, st.examMax);
      if (result.error) {
        say(`<div class="alert error">${escapeHtml(result.error)}</div>`);
        return;
      }

      opts.onApply(result.updates);

      let html = "";
      if (result.updates.length > 0) {
        html += `<div class="alert success">Loaded marks for <strong>${result.updates.length}</strong> student${result.updates.length === 1 ? "" : "s"} from the sheet. Check them below, then click <strong>Save all marks</strong> — nothing is saved until you do.</div>`;
      } else {
        html += `<div class="alert error">No marks were loaded from that file.</div>`;
      }
      if (result.problems.length > 0) {
        const shown = result.problems.slice(0, 10)
          .map((p) => `<li>Row ${p.row} — ${escapeHtml(p.name)}: ${escapeHtml(p.reason)}</li>`)
          .join("");
        html += `<div class="alert error"><strong>${result.problems.length} row${result.problems.length === 1 ? " was" : "s were"} skipped:</strong><ul style="margin:6px 0 0 18px;padding:0;">${shown}</ul>${result.problems.length > 10 ? `<div style="margin-top:4px;">…and ${result.problems.length - 10} more.</div>` : ""}</div>`;
      }
      say(html);
    } catch (err) {
      say(`<div class="alert error">Couldn't read that file: ${escapeHtml(err.message || String(err))}</div>`);
    }
  });
}
