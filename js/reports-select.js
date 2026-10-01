let currentProfile = null;

let years = [];
let classes = [];
let streams = [];

let loadedStudents = [];


const alertBox = document.getElementById("alertBox");

const yearSelect = document.getElementById("yearSelect");
const termSelect = document.getElementById("termSelect");
const classSelect = document.getElementById("classSelect");
const streamSelect = document.getElementById("streamSelect");

const tableBody = document.getElementById("tableBody");

const bulkDownloadBtn =
  document.getElementById("bulkDownloadBtn");

const bulkStudentCount =
  document.getElementById("bulkStudentCount");

const bulkProgress =
  document.getElementById("bulkProgress");

const bulkProgressBar =
  document.getElementById("bulkProgressBar");

const bulkProgressFill =
  document.getElementById("bulkProgressFill");


// --------------------------------------------------
// START
// --------------------------------------------------

(async () => {

  currentProfile = await requireRole("admin");

  if (!currentProfile) return;

  document.getElementById("whoAmI").textContent =
    `${currentProfile.full_name} · Administrator`;

  await loadLookups();

})();


document
  .getElementById("logoutBtn")
  .addEventListener("click", logout);


// --------------------------------------------------
// LOAD LOOKUPS
// --------------------------------------------------

async function loadLookups() {

  const [
    { data: y },
    { data: c },
    { data: st }
  ] = await Promise.all([

    supabaseClient
      .from("academic_years")
      .select("id, year, is_current")
      .order("year", { ascending: false }),

    supabaseClient
      .from("classes")
      .select("id, name")
      .eq("is_active", true)
      .order("name"),

    supabaseClient
      .from("streams")
      .select("id, class_id, name")
      .eq("is_active", true)
      .order("name")

  ]);


  years = y || [];
  classes = c || [];
  streams = st || [];


  if (
    years.length === 0 ||
    classes.length === 0
  ) {

    alertBox.innerHTML =
      `<div class="alert error">
        Add an academic year and at least one class
        before generating report cards.
      </div>`;

    return;
  }


  yearSelect.innerHTML =
    years
      .map((yr) => `
        <option value="${yr.id}">
          ${escapeHtml(yr.year)}
          ${yr.is_current ? " (current)" : ""}
        </option>
      `)
      .join("");


  const currentYear =
    years.find((yr) => yr.is_current);

  if (currentYear) {
    yearSelect.value = currentYear.id;
  }


  classSelect.innerHTML =
    classes
      .map((c) => `
        <option value="${c.id}">
          ${escapeHtml(c.name)}
        </option>
      `)
      .join("");


  updateStreamOptions();

  await loadTerms();

  await loadStudents();

}


// --------------------------------------------------
// STREAM OPTIONS
// --------------------------------------------------

function updateStreamOptions() {

  const opts =
    streams.filter(
      (s) => s.class_id === classSelect.value
    );


  streamSelect.innerHTML =
    `<option value="">Whole class</option>` +

    opts
      .map((s) => `
        <option value="${s.id}">
          ${escapeHtml(s.name)}
        </option>
      `)
      .join("");

}


// --------------------------------------------------
// TERMS
// --------------------------------------------------

async function loadTerms() {

  const { data: t } =
    await supabaseClient
      .from("terms")
      .select("id, name, is_current")
      .eq(
        "academic_year_id",
        yearSelect.value
      )
      .order("name");


  termSelect.innerHTML =
    (t || [])
      .map((tm) => `
        <option value="${tm.id}">
          ${escapeHtml(tm.name)}
          ${tm.is_current ? " (current)" : ""}
        </option>
      `)
      .join("");


  const currentTerm =
    (t || []).find(
      (tm) => tm.is_current
    );


  if (currentTerm) {
    termSelect.value = currentTerm.id;
  }

}


// --------------------------------------------------
// FILTER EVENTS
// --------------------------------------------------

yearSelect.addEventListener(
  "change",
  async () => {

    await loadTerms();

    await loadStudents();

  }
);


termSelect.addEventListener(
  "change",
  loadStudents
);


classSelect.addEventListener(
  "change",
  async () => {

    updateStreamOptions();

    await loadStudents();

  }
);


streamSelect.addEventListener(
  "change",
  loadStudents
);


// --------------------------------------------------
// LOAD STUDENTS
// --------------------------------------------------

async function loadStudents() {

  alertBox.innerHTML = "";

  loadedStudents = [];

  bulkDownloadBtn.disabled = true;

  bulkStudentCount.textContent =
    "Loading students...";


  if (
    !yearSelect.value ||
    !termSelect.value ||
    !classSelect.value
  ) {

    bulkStudentCount.textContent =
      "No students loaded.";

    return;
  }


  tableBody.innerHTML =
    `<tr>
      <td colspan="3" class="page-loading">
        Loading…
      </td>
    </tr>`;


  let query =
    supabaseClient
      .from("students")
      .select(`
        id,
        full_name,
        section,
        gender,
        stream_id
      `)
      .eq(
        "class_id",
        classSelect.value
      )
      .eq(
        "status",
        "active"
      )
      .order("full_name");


  if (streamSelect.value) {

    query =
      query.eq(
        "stream_id",
        streamSelect.value
      );

  }


  const {
    data: students,
    error
  } = await query;


  if (error) {

    tableBody.innerHTML =
      `<tr>
        <td colspan="3">
          <div class="empty-state">
            ${escapeHtml(error.message)}
          </div>
        </td>
      </tr>`;


    bulkStudentCount.textContent =
      "Could not load students.";

    return;
  }


  if (
    !students ||
    students.length === 0
  ) {

    tableBody.innerHTML =
      `<tr>
        <td colspan="3">
          <div class="empty-state">
            No students in this class/stream yet.
          </div>
        </td>
      </tr>`;


    bulkStudentCount.textContent =
      "0 students.";

    return;
  }


  loadedStudents = students;


  // ------------------------------------------------
  // LOAD MARK COUNTS
  // ------------------------------------------------

  const {
    data: marks
  } = await supabaseClient
    .from("marks")
    .select("student_id")
    .eq(
      "academic_year_id",
      yearSelect.value
    )
    .eq(
      "term_id",
      termSelect.value
    )
    .in(
      "student_id",
      students.map(
        (s) => s.id
      )
    );


  const countByStudent = {};


  (marks || []).forEach(
    (m) => {

      countByStudent[m.student_id] =
        (
          countByStudent[m.student_id] ||
          0
        ) + 1;

    }
  );


  // ------------------------------------------------
  // RENDER STUDENT TABLE
  // ------------------------------------------------

  tableBody.innerHTML =
    students
      .map((s) => {

        const count =
          countByStudent[s.id] || 0;


        const params =
          new URLSearchParams({
            student: s.id,
            year: yearSelect.value,
            term: termSelect.value
          });


        return `
          <tr>

            <td>
              ${escapeHtml(
                s.full_name
              )}
            </td>

            <td>
              ${count}
              subject${count === 1 ? "" : "s"}
            </td>

            <td>
              <a
                href="../reports/report-card.html?${params.toString()}"
                target="_blank"
                class="text-link"
              >
                Preview / Print
              </a>
            </td>

          </tr>
        `;

      })
      .join("");


  bulkStudentCount.textContent =
    `${students.length} student${students.length === 1 ? "" : "s"} ready.`;


  bulkDownloadBtn.disabled = false;

}


// --------------------------------------------------
// BULK PDF GENERATION
// --------------------------------------------------

bulkDownloadBtn.addEventListener(
  "click",
  generateBulkPdf
);


async function generateBulkPdf() {

  if (
    !loadedStudents ||
    loadedStudents.length === 0
  ) {

    alertBox.innerHTML =
      `<div class="alert error">
        There are no students available for this selection.
      </div>`;

    return;
  }


  const {
    jsPDF
  } = window.jspdf;


  if (
    !window.html2canvas ||
    !jsPDF
  ) {

    alertBox.innerHTML =
      `<div class="alert error">
        PDF libraries have not loaded. Please refresh the page and try again.
      </div>`;

    return;
  }


  const originalButtonText =
    bulkDownloadBtn.textContent;


  bulkDownloadBtn.disabled = true;

  bulkDownloadBtn.textContent =
    "Generating PDF...";


  bulkProgressBar.style.display =
    "block";

  bulkProgressFill.style.width =
    "0%";


  try {

    const pdf =
      new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });


    for (
      let i = 0;
      i < loadedStudents.length;
      i++
    ) {

      const student =
        loadedStudents[i];


      bulkProgress.textContent =
        `Generating report ${i + 1} of ${loadedStudents.length}: ${student.full_name}`;


      const progress =
        ((i + 1) /
          loadedStudents.length) *
        100;


      bulkProgressFill.style.width =
        `${progress}%`;


      // --------------------------------------------
      // CREATE HIDDEN IFRAME
      // --------------------------------------------

      const reportUrl =
        buildReportUrl(
          student.id
        );


      const iframe =
        document.createElement("iframe");


      iframe.style.position =
        "fixed";

      iframe.style.left =
        "-10000px";

      iframe.style.top =
        "0";

      iframe.style.width =
        "794px";

      iframe.style.height =
        "1123px";

      iframe.style.border =
        "0";

      iframe.style.background =
        "#ffffff";


      document.body.appendChild(
        iframe
      );


      try {

        await loadIframe(
          iframe,
          reportUrl
        );


        // ----------------------------------------
        // WAIT FOR REPORT CARD TO FINISH
        // ----------------------------------------

        await waitForReportCard(
          iframe
        );


        const reportCard =
          iframe.contentDocument
            .getElementById(
              "reportCard"
            );


        if (!reportCard) {

          throw new Error(
            `Report card element was not found for ${student.full_name}.`
          );

        }


        // ----------------------------------------
        // CAPTURE REPORT CARD
        // ----------------------------------------

        const canvas =
          await html2canvas(
            reportCard,
            {
              scale: 2,
              useCORS: true,
              backgroundColor:
                "#ffffff",
              logging: false,
              windowWidth: 794
            }
          );


        const imageData =
          canvas.toDataURL(
            "image/jpeg",
            0.95
          );


        // ----------------------------------------
        // A4 DIMENSIONS
        // ----------------------------------------

        const pageWidth =
          210;

        const pageHeight =
          297;


        const margin =
          5;

        const usableWidth =
          pageWidth -
          (margin * 2);

        const usableHeight =
          pageHeight -
          (margin * 2);


        const imageRatio =
          canvas.width /
          canvas.height;


        let imageWidth =
          usableWidth;

        let imageHeight =
          imageWidth /
          imageRatio;


        if (
          imageHeight >
          usableHeight
        ) {

          imageHeight =
            usableHeight;

          imageWidth =
            imageHeight *
            imageRatio;

        }


        const x =
          (pageWidth -
            imageWidth) /
          2;

        const y =
          (pageHeight -
            imageHeight) /
          2;


        // ----------------------------------------
        // NEW PAGE
        // ----------------------------------------

        if (i > 0) {
          pdf.addPage();
        }


        pdf.addImage(
          imageData,
          "JPEG",
          x,
          y,
          imageWidth,
          imageHeight
        );


      } finally {

        iframe.remove();

      }


      // Give the browser a moment between reports.
      await sleep(100);

    }


    // ------------------------------------------------
    // FILE NAME
    // ------------------------------------------------

    const yearName =
      getSelectedText(
        yearSelect
      );

    const termName =
      getSelectedText(
        termSelect
      );

    const className =
      getSelectedText(
        classSelect
      );

    const streamName =
      streamSelect.value
        ? getSelectedText(
            streamSelect
          )
        : "Whole_Class";


    const filename =
      sanitizeFilename(
        `${className}_${streamName}_${termName}_${yearName}_Report_Cards.pdf`
      );


    // ------------------------------------------------
    // SAVE
    // ------------------------------------------------

    pdf.save(filename);


    alertBox.innerHTML =
      `<div class="alert success">
        Bulk PDF generated successfully for
        ${loadedStudents.length} student${loadedStudents.length === 1 ? "" : "s"}.
      </div>`;


    bulkProgress.textContent =
      "PDF generation complete.";


  } catch (error) {

    console.error(
      "Bulk PDF generation error:",
      error
    );


    alertBox.innerHTML =
      `<div class="alert error">
        Could not generate the bulk PDF:
        ${escapeHtml(
          error.message ||
          "Unknown error"
        )}
      </div>`;


    bulkProgress.textContent =
      "PDF generation failed.";

  } finally {

    bulkDownloadBtn.disabled =
      false;

    bulkDownloadBtn.textContent =
      originalButtonText;

  }

}


// --------------------------------------------------
// BUILD REPORT URL
// --------------------------------------------------

function buildReportUrl(studentId) {

  const params =
    new URLSearchParams({
      student: studentId,
      year: yearSelect.value,
      term: termSelect.value
    });


  return (
    `${window.location.origin}` +
    `${window.location.pathname.replace(
      /\/admin\/reports\.html$/,
      ""
    )}` +
    `/reports/report-card.html?` +
    params.toString()
  );

}


// --------------------------------------------------
// LOAD IFRAME
// --------------------------------------------------

function loadIframe(
  iframe,
  url
) {

  return new Promise(
    (resolve, reject) => {

      const timeout =
        setTimeout(
          () => {

            reject(
              new Error(
                "Timed out while loading a report card."
              )
            );

          },
          30000
        );


      iframe.onload = () => {

        clearTimeout(
          timeout
        );

        resolve();

      };


      iframe.onerror = () => {

        clearTimeout(
          timeout
        );

        reject(
          new Error(
            "Could not load the report card."
          )
        );

      };


      iframe.src = url;

    }
  );

}


// --------------------------------------------------
// WAIT FOR REPORT CARD
// --------------------------------------------------

async function waitForReportCard(
  iframe
) {

  const maximumWait =
    30000;

  const start =
    Date.now();


  while (
    Date.now() -
      start <
    maximumWait
  ) {

    try {

      const reportCard =
        iframe.contentDocument
          ?.getElementById(
            "reportCard"
          );


      if (
        reportCard &&
        reportCard.style.display !==
          "none"
      ) {

        return;

      }

    } catch (error) {

      // Ignore temporary iframe access
      // problems while the document loads.

    }


    await sleep(250);

  }


  throw new Error(
    "The report card took too long to load."
  );

}


// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function sleep(ms) {

  return new Promise(
    (resolve) =>
      setTimeout(
        resolve,
        ms
      )
  );

}


function getSelectedText(
  select
) {

  const option =
    select.options[
      select.selectedIndex
    ];


  return option
    ? option.textContent
        .trim()
        .replace(
          /\s*\(current\)\s*/i,
          ""
        )
    : "Unknown";

}


function sanitizeFilename(
  name
) {

  return name
    .replace(
      /[<>:"/\\|?*]+/g,
      ""
    )
    .replace(
      /\s+/g,
      "_"
    )
    .trim();

}