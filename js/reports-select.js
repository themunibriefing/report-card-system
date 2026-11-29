let currentProfile = null;
let years = [], classes = [], streams = [];

const alertBox = document.getElementById("alertBox");
const yearSelect = document.getElementById("yearSelect");
const termSelect = document.getElementById("termSelect");
const classSelect = document.getElementById("classSelect");
const streamSelect = document.getElementById("streamSelect");
const tableBody = document.getElementById("tableBody");

(async () => {
  currentProfile = await requireRole("admin");
  if (!currentProfile) return;
  document.getElementById("whoAmI").textContent = `${currentProfile.full_name} · Administrator`;
  await loadLookups();
})();

document.getElementById("logoutBtn").addEventListener("click", logout);

async function loadLookups() {
  const [{ data: y }, { data: c }, { data: st }] = await Promise.all([
    supabaseClient.from("academic_years").select("id, year, is_current").order("year", { ascending: false }),
    supabaseClient.from("classes").select("id, name").eq("is_active", true).order("name"),
    supabaseClient.from("streams").select("id, class_id, name").eq("is_active", true).order("name"),
  ]);

  years = y || []; classes = c || []; streams = st || [];

  if (years.length === 0 || classes.length === 0) {
    alertBox.innerHTML = `<div class="alert error">Add an academic year and at least one class before generating report cards.</div>`;
    return;
  }

  yearSelect.innerHTML = years.map((yr) => `<option value="${yr.id}">${escapeHtml(yr.year)}${yr.is_current ? " (current)" : ""}</option>`).join("");
  const currentYear = years.find((yr) => yr.is_current);
  if (currentYear) yearSelect.value = currentYear.id;

  classSelect.innerHTML = classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");

  updateStreamOptions();
  await loadTerms();
  await loadStudents();
}

function updateStreamOptions() {
  const opts = streams.filter((s) => s.class_id === classSelect.value);
  streamSelect.innerHTML = `<option value="">Whole class</option>` + opts.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
}

async function loadTerms() {
  const { data: t } = await supabaseClient
    .from("terms")
    .select("id, name, is_current")
    .eq("academic_year_id", yearSelect.value)
    .order("name");
  termSelect.innerHTML = (t || []).map((tm) => `<option value="${tm.id}">${escapeHtml(tm.name)}${tm.is_current ? " (current)" : ""}</option>`).join("");
  const currentTerm = (t || []).find((tm) => tm.is_current);
  if (currentTerm) termSelect.value = currentTerm.id;
}

yearSelect.addEventListener("change", async () => {
  await loadTerms();
  await loadStudents();
});
termSelect.addEventListener("change", loadStudents);
classSelect.addEventListener("change", () => {
  updateStreamOptions();
  loadStudents();
});
streamSelect.addEventListener("change", loadStudents);

async function loadStudents() {
  alertBox.innerHTML = "";
  if (!yearSelect.value || !termSelect.value || !classSelect.value) return;

  tableBody.innerHTML = `<tr><td colspan="5" class="page-loading">Loading…</td></tr>`;

  let query = supabaseClient
    .from("students")
    .select("id, full_name, stream_id")
    .eq("class_id", classSelect.value)
    .eq("status", "active")
    .order("full_name");
  if (streamSelect.value) query = query.eq("stream_id", streamSelect.value);

  const { data: students, error } = await query;
  if (error) {
    tableBody.innerHTML = `<tr><td colspan="5"><div class="empty-state">${escapeHtml(error.message)}</div></td></tr>`;
    return;
  }
  if (students.length === 0) {
    tableBody.innerHTML = `<tr><td colspan="5"><div class="empty-state">No students in this class/stream yet.</div></td></tr>`;
    return;
  }

  const { data: marks } = await supabaseClient
    .from("marks")
    .select("student_id")
    .eq("academic_year_id", yearSelect.value)
    .eq("term_id", termSelect.value)
    .in("student_id", students.map((s) => s.id));

  const countByStudent = {};
  (marks || []).forEach((m) => (countByStudent[m.student_id] = (countByStudent[m.student_id] || 0) + 1));

  // One combined ranking for the entire class, across every stream.
  // The stream selector may filter the visible list, but it never changes
  // the ranking pool or the class-size denominator.
  const rankByStudent = {};
  const { data: ranking, error: rankError } = await supabaseClient.rpc("get_term_ranking", {
    p_class_id: classSelect.value,
    p_stream_id: null,
    p_year_id: yearSelect.value,
    p_term_id: termSelect.value,
  });
  if (!rankError && ranking) ranking.forEach((r) => (rankByStudent[r.student_id] = r));

  const ordered = students.slice().sort((a, b) => {
    const ra = rankByStudent[a.id], rb = rankByStudent[b.id];
    if (ra && rb) return (a.stream_id || "").localeCompare(b.stream_id || "") || ra.rank_position - rb.rank_position || a.full_name.localeCompare(b.full_name);
    if (ra) return -1;
    if (rb) return 1;
    return a.full_name.localeCompare(b.full_name);
  });

  tableBody.innerHTML = ordered
    .map((s) => {
      const count = countByStudent[s.id] || 0;
      const r = rankByStudent[s.id];
      const params = new URLSearchParams({ student: s.id, year: yearSelect.value, term: termSelect.value });
      return `
      <tr>
        <td>${escapeHtml(s.full_name)}</td>
        <td>${count} subject${count === 1 ? "" : "s"}</td>
        <td>${r ? Number(r.average).toFixed(1) : "—"}</td>
        <td>${r ? r.rank_position + " of " + r.ranked_count : "—"}</td>
        <td><a href="../reports/report-card.html?${params.toString()}" target="_blank" class="text-link">Preview / Print</a></td>
      </tr>`;
    })
    .join("");
}

// 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th ...
function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return n + "th";
  switch (n % 10) {
    case 1: return n + "st";
    case 2: return n + "nd";
    case 3: return n + "rd";
    default: return n + "th";
  }
}


// ------------------------------------------------------------
// BULK CLASS REPORT CARDS — one PDF per active student in a ZIP
// ------------------------------------------------------------

const downloadClassBtn = document.getElementById("downloadClassBtn");
const bulkStatus = document.getElementById("bulkStatus");

if (downloadClassBtn) {
  downloadClassBtn.addEventListener("click", downloadWholeClass);
}

function safeFileName(value) {
  return String(value || "Student")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "Student";
}

function waitForCard(frame, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      try {
        const child = frame.contentWindow;
        if (child && child.reportCardError) {
          window.clearInterval(timer);
          reject(new Error(child.reportCardError));
          return;
        }
        if (child && child.reportCardReady) {
          window.clearInterval(timer);
          resolve();
          return;
        }
      } catch (error) {
        window.clearInterval(timer);
        reject(error);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        window.clearInterval(timer);
        reject(new Error("Timed out while preparing the report card."));
      }
    }, 250);
  });
}

async function downloadWholeClass() {
  if (!yearSelect.value || !termSelect.value || !classSelect.value) {
    bulkStatus.textContent = "Choose an academic year, term and class first.";
    return;
  }
  if (!window.JSZip) {
    bulkStatus.textContent = "The ZIP download library did not load. Check your internet connection and reload this page.";
    return;
  }

  downloadClassBtn.disabled = true;
  const originalLabel = downloadClassBtn.textContent;
  downloadClassBtn.textContent = "Preparing ZIP…";
  bulkStatus.textContent = "Loading all active students in the selected class…";

  try {
    // Deliberately do not apply the stream filter: this is a whole-class export.
    const { data: students, error } = await supabaseClient
      .from("students")
      .select("id, full_name")
      .eq("class_id", classSelect.value)
      .eq("status", "active")
      .order("full_name");

    if (error) throw error;
    if (!students || students.length === 0) {
      bulkStatus.textContent = "There are no active students in this class.";
      return;
    }

    const zip = new JSZip();
    const failures = [];
    const className = classes.find((c) => c.id === classSelect.value)?.name || "Class";
    const yearName = years.find((y) => y.id === yearSelect.value)?.year || "Year";
    const termName = termSelect.options[termSelect.selectedIndex]?.textContent || "Term";

    for (let i = 0; i < students.length; i++) {
      const student = students[i];
      bulkStatus.textContent = `Generating report cards: ${i + 1} of ${students.length} — ${student.full_name}`;

      const frame = document.createElement("iframe");
      frame.title = `Report card for ${student.full_name}`;
      frame.style.cssText = "position:fixed;left:-12000px;top:0;width:900px;height:1250px;border:0;visibility:hidden;";
      document.body.appendChild(frame);

      try {
        const url = new URL("../reports/report-card.html", window.location.href);
        url.searchParams.set("student", student.id);
        url.searchParams.set("year", yearSelect.value);
        url.searchParams.set("term", termSelect.value);
        url.searchParams.set("batch", "1");

        await new Promise((resolve, reject) => {
          frame.onload = resolve;
          frame.onerror = () => reject(new Error("Could not open the report-card page."));
          frame.src = url.href;
        });

        await waitForCard(frame);
        const childWindow = frame.contentWindow;
        const childDoc = frame.contentDocument;
        await childDoc.fonts?.ready;

        const imageWaits = Array.from(childDoc.images).map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
            window.setTimeout(resolve, 8000);
          });
        });
        await Promise.all(imageWaits);

        if (!childWindow.html2pdf) {
          throw new Error("The PDF generator did not load. Check your internet connection.");
        }

        const card = childDoc.getElementById("reportCard");
        if (!card) throw new Error("The report-card content was not found.");

        // Do not silently create a clipped or multi-page report card.
        // The compact A4 layout is designed for the school's 14-subject maximum.
        if (card.scrollHeight > card.clientHeight + 2 ||
            card.scrollWidth > card.clientWidth + 2) {
          throw new Error(
            "This student's report-card content exceeds the one-page A4 layout. " +
            "Check unusually long subject names or school details before retrying."
          );
        }

        const pdfWorker = childWindow.html2pdf()
          .set({
            margin: 0,
            image: { type: "jpeg", quality: 0.98 },
            html2canvas: {
              scale: 1,
              useCORS: true,
              backgroundColor: "#d9ebf9",
              logging: false,
              windowWidth: 900,
              windowHeight: 1250,
              scrollX: 0,
              scrollY: 0
            },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
            pagebreak: { mode: [] }
          })
          .from(card)
          .toPdf();

        const pdf = await pdfWorker.get("pdf");
        if (pdf.getNumberOfPages() !== 1) {
          throw new Error(
            "The generated PDF was not exactly one A4 page. This report card was not added to the ZIP."
          );
        }
        const pdfBlob = pdf.output("blob");

        const filename = `${String(i + 1).padStart(2, "0")}_${safeFileName(student.full_name)}.pdf`;
        zip.file(filename, pdfBlob);
      } catch (studentError) {
        console.error("Bulk report-card error for", student.full_name, studentError);
        failures.push(`${student.full_name}: ${studentError.message || "Unknown error"}`);
      } finally {
        frame.remove();
      }
    }

    if (Object.keys(zip.files).length === 0) {
      throw new Error("No report cards could be generated. " + failures.join(" | "));
    }

    if (failures.length) {
      zip.file("DOWNLOAD_ISSUES.txt", failures.join("\n"));
    }

    bulkStatus.textContent = "Creating ZIP file…";
    const blob = await zip.generateAsync({ type: "blob" }, (meta) => {
      bulkStatus.textContent = `Creating ZIP file: ${Math.round(meta.percent)}%`;
    });

    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = `${safeFileName(className)}_${safeFileName(yearName)}_${safeFileName(termName)}_Report_Cards.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);

    const successful = Object.keys(zip.files).filter((name) => name.endsWith(".pdf")).length;
    bulkStatus.textContent = failures.length
      ? `Downloaded ${successful} report cards. ${failures.length} could not be generated; see DOWNLOAD_ISSUES.txt inside the ZIP.`
      : `Successfully prepared ${successful} individual PDF report cards for the whole class.`;
  } catch (error) {
    console.error("Bulk class download failed:", error);
    bulkStatus.textContent = `Could not download class report cards: ${error.message || error}`;
  } finally {
    downloadClassBtn.disabled = false;
    downloadClassBtn.textContent = originalLabel;
  }
}
