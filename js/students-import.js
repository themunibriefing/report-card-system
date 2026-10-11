// ============================================================
// Bulk student import from an Excel (.xlsx/.xls) or CSV file.
// Needs the SheetJS library (global XLSX) and admin-common.js.
//
// Part 1: pure functions (no page access) — parse + validate.
// Part 2: the Import dialog on the Students page.
// ============================================================

// ---------- Part 1: parsing & validation ----------

const STUDENT_HEADER_ALIASES = {
  name: ["full name", "fullname", "name", "student name", "student", "names"],
  gender: ["gender", "sex"],
  dob: ["date of birth", "dob", "birth date", "birthdate", "date of birth yyyy mm dd"],
  class: ["class", "form", "level"],
  stream: ["stream"],
  section: ["section"],
};

function normHeader(h) {
  return String(h === null || h === undefined ? "" : h)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normKey(s) {
  return String(s === null || s === undefined ? "" : s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function normName(s) {
  return String(s === null || s === undefined ? "" : s)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function cellText(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

// Finds which column holds what, using the first row that has a name column.
function findStudentColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const headers = (rows[i] || []).map(normHeader);
    const map = {};
    headers.forEach((h, col) => {
      for (const key of Object.keys(STUDENT_HEADER_ALIASES)) {
        if (map[key] === undefined && STUDENT_HEADER_ALIASES[key].includes(h)) map[key] = col;
      }
    });
    if (map.name !== undefined && map.class !== undefined) {
      return { headerIndex: i, map };
    }
  }
  return null;
}

function isRealDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

// Returns { value: "YYYY-MM-DD" | null, error?: string }
function parseDob(v) {
  if (v === "" || v === null || v === undefined) return { value: null };

  let y, m, d;

  if (typeof v === "number") {
    // Excel stores dates as serial numbers.
    const parts = XLSX.SSF.parse_date_code(v);
    if (!parts) return { value: null, error: "Date of birth is not a valid date" };
    y = parts.y; m = parts.m; d = parts.d;
  } else if (v instanceof Date) {
    y = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate();
  } else {
    const t = String(v).trim();
    let r;
    if ((r = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
      y = +r[1]; m = +r[2]; d = +r[3];
    } else if ((r = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) {
      d = +r[1]; m = +r[2]; y = +r[3]; // day first
    } else if ((r = t.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/))) {
      d = +r[1]; m = MONTHS[r[2].toLowerCase().slice(0, 4)] || MONTHS[r[2].toLowerCase().slice(0, 3)]; y = +r[3];
    } else {
      return { value: null, error: `Date of birth "${t}" is not recognised (use DD/MM/YYYY or YYYY-MM-DD)` };
    }
  }

  const thisYear = new Date().getFullYear();
  if (!m || !isRealDate(y, m, d) || y < 1980 || y > thisYear) {
    return { value: null, error: "Date of birth is not a valid date" };
  }
  return { value: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
}

function parseGender(v) {
  const t = cellText(v).toLowerCase();
  if (!t) return { value: null };
  if (t === "m" || t === "male" || t === "boy") return { value: "Male" };
  if (t === "f" || t === "female" || t === "girl") return { value: "Female" };
  return { value: null, error: `Gender "${cellText(v)}" must be Male or Female` };
}

/**
 * rows       : array of arrays (the sheet, header row included)
 * rowOffset  : sheet row number of rows[0] minus 1 (normally 0)
 * classes    : [{id, name}]    streams: [{id, class_id, name}]
 * existing   : [{full_name, class_id}]  students already in the system
 * Returns { valid: [{row, label, payload}], rejected: [{row, name, reason}], error? }
 */
function parseStudentRows(rows, rowOffset, classes, streams, existing, schoolId) {
  const cols = findStudentColumns(rows);
  if (!cols) {
    return {
      valid: [],
      rejected: [],
      error: "Couldn't find the 'Full Name' and 'Class' columns. Please use the template.",
    };
  }
  const { headerIndex, map } = cols;

  const classByKey = {};
  classes.forEach((c) => { if (!classByKey[normKey(c.name)]) classByKey[normKey(c.name)] = c; });

  const combo = {}; // "s2a" -> { cls, stream }
  streams.forEach((s) => {
    const cls = classes.find((c) => c.id === s.class_id);
    if (cls) combo[normKey(cls.name + s.name)] = { cls, stream: s };
  });

  const validClassNames = classes.map((c) => c.name).join(", ") || "(none yet)";

  const seen = {};
  existing.forEach((s) => { seen[normName(s.full_name) + "|" + s.class_id] = "existing"; });

  const valid = [];
  const rejected = [];

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key) => (map[key] === undefined ? "" : r[map[key]]);

    const allBlank = r.every((c) => cellText(c) === "");
    if (allBlank) continue;

    const rowNum = rowOffset + i + 1;
    const name = cellText(get("name"));
    const reject = (reason) => rejected.push({ row: rowNum, name: name || "(no name)", reason });

    if (!name) { reject("Full Name is missing"); continue; }

    // ---- class / stream ----
    const classCell = cellText(get("class"));
    const streamCell = cellText(get("stream"));
    if (!classCell) { reject("Class is missing"); continue; }

    let cls = classByKey[normKey(classCell)];
    let stream = null;

    if (cls) {
      if (streamCell) {
        stream = streams.find((s) => s.class_id === cls.id && normKey(s.name) === normKey(streamCell));
        if (!stream) { reject(`Stream "${streamCell}" does not exist in class ${cls.name}`); continue; }
      }
    } else if (combo[normKey(classCell)] && (!streamCell || normKey(streamCell) === normKey(combo[normKey(classCell)].stream.name))) {
      // "S2A" typed in the Class column
      cls = combo[normKey(classCell)].cls;
      stream = combo[normKey(classCell)].stream;
    } else {
      reject(`Class "${classCell}" not found (valid classes: ${validClassNames})`);
      continue;
    }

    // ---- gender / dob ----
    const g = parseGender(get("gender"));
    if (g.error) { reject(g.error); continue; }
    const dob = parseDob(get("dob"));
    if (dob.error) { reject(dob.error); continue; }

    // ---- duplicates ----
    const key = normName(name) + "|" + cls.id;
    if (seen[key] === "existing") { reject(`Already in the system (${cls.name})`); continue; }
    if (seen[key]) { reject(`Duplicate of row ${seen[key]} in this file`); continue; }
    seen[key] = rowNum;

    const section = cellText(get("section"));

    const payload = {
      school_id: schoolId,
      full_name: name,
      gender: g.value,
      date_of_birth: dob.value,
      class_id: cls.id,
      stream_id: stream ? stream.id : null,
    };
    if (section) payload.section = section;

    valid.push({ row: rowNum, label: `${name} — ${cls.name}${stream ? " " + stream.name : ""}`, payload });
  }

  return { valid, rejected };
}

// Builds the downloadable template workbook.
function buildStudentTemplate(classes, streams) {
  const wb = XLSX.utils.book_new();

  const sheet = XLSX.utils.aoa_to_sheet([["Full Name", "Gender", "Date of Birth", "Class", "Stream", "Section"]]);
  sheet["!cols"] = [{ wch: 32 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, sheet, "Students");

  const info = [
    ["How to fill this in"],
    ["1. Type one student per row on the 'Students' sheet, starting under the headings."],
    ["2. Full Name and Class are required. Everything else is optional."],
    ["3. Gender: Male or Female (M / F also work)."],
    ["4. Date of Birth: type it as DD/MM/YYYY (for example 14/03/2010) or YYYY-MM-DD."],
    ["5. Class and Stream must match what is set up in the system exactly (see below)."],
    ["6. Do not rename or reorder the headings."],
    [],
    ["Classes set up in the system"],
  ];
  classes.forEach((c) => {
    const st = streams.filter((s) => s.class_id === c.id).map((s) => s.name);
    info.push([c.name + (st.length ? "   (streams: " + st.join(", ") + ")" : "   (no streams)")]);
  });
  const infoSheet = XLSX.utils.aoa_to_sheet(info);
  infoSheet["!cols"] = [{ wch: 90 }];
  XLSX.utils.book_append_sheet(wb, infoSheet, "Instructions");
  return wb;
}

// ---------- Part 2: the Import dialog (browser only) ----------

(function () {
  if (typeof document === "undefined" || !document.getElementById("importBtn")) return;

  const dlg = document.getElementById("importDialog");
  const fileInput = document.getElementById("importFile");
  const alertEl = document.getElementById("importAlert");
  const previewEl = document.getElementById("importPreview");
  const countsEl = document.getElementById("importCounts");
  const rejWrap = document.getElementById("importRejectedWrap");
  const rejBody = document.getElementById("importRejectedBody");
  const confirmBtn = document.getElementById("importConfirmBtn");

  let lookups = null;     // { profile, classes, streams, existing }
  let pending = [];       // valid rows waiting to be imported
  let rejectedRows = [];

  async function fetchAllStudents() {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseClient
        .from("students")
        .select("full_name, class_id")
        .range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) break;
    }
    return all;
  }

  async function loadLookups() {
    const profile = await fetchOwnProfile();
    const [{ data: classes, error: e1 }, { data: streams, error: e2 }] = await Promise.all([
      supabaseClient.from("classes").select("id, name").eq("is_active", true).order("name"),
      supabaseClient.from("streams").select("id, class_id, name").eq("is_active", true).order("name"),
    ]);
    if (e1 || e2) throw e1 || e2;
    const existing = await fetchAllStudents();
    lookups = { profile, classes: classes || [], streams: streams || [], existing };
  }

  function reset() {
    alertEl.innerHTML = "";
    previewEl.style.display = "none";
    rejWrap.style.display = "none";
    rejBody.innerHTML = "";
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Import";
    fileInput.value = "";
    pending = [];
    rejectedRows = [];
    lookups = null;
  }

  function showRejected() {
    if (rejectedRows.length === 0) { rejWrap.style.display = "none"; return; }
    rejWrap.style.display = "block";
    rejBody.innerHTML = rejectedRows
      .map((r) => `<tr><td>${r.row}</td><td>${escapeHtml(r.name)}</td><td style="white-space:normal;">${escapeHtml(r.reason)}</td></tr>`)
      .join("");
  }

  document.getElementById("importBtn").addEventListener("click", () => {
    reset();
    dlg.showModal();
  });
  document.getElementById("importCloseBtn").addEventListener("click", () => dlg.close());

  document.getElementById("templateBtn").addEventListener("click", async () => {
    try {
      const l = lookups || (await loadLookups(), lookups);
      XLSX.writeFile(buildStudentTemplate(l.classes, l.streams), "Students_template.xlsx");
    } catch (err) {
      alertEl.innerHTML = `<div class="alert error">Couldn't prepare the template: ${escapeHtml(err.message || String(err))}</div>`;
    }
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if (!file) return;
    alertEl.innerHTML = "";
    previewEl.style.display = "none";
    confirmBtn.disabled = true;

    try {
      if (!lookups) await loadLookups();

      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === "students") || wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
      const rowOffset = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r : 0;

      const result = parseStudentRows(rows, rowOffset, lookups.classes, lookups.streams, lookups.existing, lookups.profile.school_id);

      if (result.error) {
        alertEl.innerHTML = `<div class="alert error">${escapeHtml(result.error)}</div>`;
        return;
      }

      pending = result.valid;
      rejectedRows = result.rejected;

      previewEl.style.display = "block";
      countsEl.innerHTML =
        `<strong>${pending.length}</strong> student${pending.length === 1 ? "" : "s"} ready to import` +
        (rejectedRows.length ? ` · <strong style="color:var(--danger);">${rejectedRows.length}</strong> row${rejectedRows.length === 1 ? "" : "s"} rejected` : "");
      showRejected();

      if (pending.length > 0) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = `Import ${pending.length} student${pending.length === 1 ? "" : "s"}`;
      } else {
        alertEl.innerHTML = `<div class="alert error">No valid students were found in this file.</div>`;
      }
    } catch (err) {
      alertEl.innerHTML = `<div class="alert error">Couldn't read that file: ${escapeHtml(err.message || String(err))}</div>`;
    }
  });

  confirmBtn.addEventListener("click", async () => {
    if (pending.length === 0) return;
    confirmBtn.disabled = true;
    confirmBtn.textContent = "Importing…";
    alertEl.innerHTML = "";

    let imported = 0;
    const failed = [];

    for (let i = 0; i < pending.length; i += 100) {
      const batch = pending.slice(i, i + 100);
      const { error } = await supabaseClient.from("students").insert(batch.map((b) => b.payload));
      if (!error) {
        imported += batch.length;
        continue;
      }
      // The batch failed — retry one by one so one bad row doesn't block the rest.
      for (const item of batch) {
        const { error: rowError } = await supabaseClient.from("students").insert(item.payload);
        if (rowError) failed.push({ row: item.row, name: item.payload.full_name, reason: rowError.message });
        else imported++;
      }
    }

    rejectedRows = rejectedRows.concat(failed);
    pending = [];
    showRejected();

    countsEl.innerHTML =
      `<strong>${imported}</strong> imported · <strong>${rejectedRows.length}</strong> rejected`;
    alertEl.innerHTML =
      imported > 0
        ? `<div class="alert success">Imported ${imported} student${imported === 1 ? "" : "s"} successfully.${rejectedRows.length ? " The rejected rows are listed below." : ""}</div>`
        : `<div class="alert error">No students were imported.</div>`;

    confirmBtn.textContent = "Done";
    fileInput.value = "";

    if (typeof loadStudents === "function") await loadStudents();
  });
})();
