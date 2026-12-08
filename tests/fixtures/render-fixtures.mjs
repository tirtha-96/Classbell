import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import sharp from "sharp";
import PDFDocument from "pdfkit";

const outDir = path.resolve(process.cwd(), "tests/fixtures/rendered");
await fs.mkdir(outDir, { recursive: true });

const fixtures = [
  {
    id: "matrix_days_columns",
    title: "Synthetic School Routine — Days as Columns",
    headers: ["Time", "Sunday", "Monday", "Tuesday"],
    rows: [
      ["09:00-09:45", "Bangla", "English", "Mathematics"],
      ["09:45-10:30", "Science", "History", "Geography"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "09:45", subjectName: "Bangla" },
      { dayOfWeek: "MON", startTime: "09:00", endTime: "09:45", subjectName: "English" },
      { dayOfWeek: "TUE", startTime: "09:00", endTime: "09:45", subjectName: "Mathematics" },
      { dayOfWeek: "SUN", startTime: "09:45", endTime: "10:30", subjectName: "Science" },
      { dayOfWeek: "MON", startTime: "09:45", endTime: "10:30", subjectName: "History" },
      { dayOfWeek: "TUE", startTime: "09:45", endTime: "10:30", subjectName: "Geography" },
    ],
  },
  {
    id: "matrix_days_rows",
    title: "Synthetic College Routine — Days as Rows",
    headers: ["Day", "09:00-10:00", "10:15-11:15", "11:30-12:30"],
    rows: [
      ["Saturday", "Physics", "Chemistry", "Biology"],
      ["Sunday", "English", "Mathematics", "ICT"],
      ["Monday", "Accounting", "Economics", "Statistics"],
    ],
    expectedEntries: [
      { dayOfWeek: "SAT", startTime: "09:00", endTime: "10:00", subjectName: "Physics" },
      { dayOfWeek: "SAT", startTime: "10:15", endTime: "11:15", subjectName: "Chemistry" },
      { dayOfWeek: "SAT", startTime: "11:30", endTime: "12:30", subjectName: "Biology" },
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectName: "English" },
      { dayOfWeek: "SUN", startTime: "10:15", endTime: "11:15", subjectName: "Mathematics" },
      { dayOfWeek: "SUN", startTime: "11:30", endTime: "12:30", subjectName: "ICT" },
      { dayOfWeek: "MON", startTime: "09:00", endTime: "10:00", subjectName: "Accounting" },
      { dayOfWeek: "MON", startTime: "10:15", endTime: "11:15", subjectName: "Economics" },
      { dayOfWeek: "MON", startTime: "11:30", endTime: "12:30", subjectName: "Statistics" },
    ],
  },
  {
    id: "evening_program_unmarked_times",
    title: "Synthetic Evening MBA Program",
    headers: ["Day", "Time", "Course", "Room"],
    rows: [
      ["Friday", "5:00-6:20", "Corporate Finance", "501"],
      ["Friday", "6:30-9:30", "Strategic Management", "502"],
    ],
    expectedEntries: [
      { dayOfWeek: "FRI", startTime: "17:00", endTime: "18:20", subjectName: "Corporate Finance", room: "501" },
      { dayOfWeek: "FRI", startTime: "18:30", endTime: "21:30", subjectName: "Strategic Management", room: "502" },
    ],
  },
  {
    id: "period_table_no_time_legend",
    title: "Synthetic Period Table — No Time Legend",
    headers: ["Day", "Period 1", "Period 2", "Period 3"],
    rows: [
      ["Sunday", "Bangla", "Mathematics", "Science"],
      ["Monday", "English", "History", "Geography"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", periodNumber: 1, subjectName: "Bangla", timeMissing: true },
      { dayOfWeek: "SUN", periodNumber: 2, subjectName: "Mathematics", timeMissing: true },
      { dayOfWeek: "SUN", periodNumber: 3, subjectName: "Science", timeMissing: true },
      { dayOfWeek: "MON", periodNumber: 1, subjectName: "English", timeMissing: true },
      { dayOfWeek: "MON", periodNumber: 2, subjectName: "History", timeMissing: true },
      { dayOfWeek: "MON", periodNumber: 3, subjectName: "Geography", timeMissing: true },
    ],
  },
  {
    id: "madrasa_bangla_arabic",
    title: "Synthetic Madrasa Class VIII Routine",
    headers: ["দিন", "সময়", "বিষয়", "কক্ষ"],
    rows: [
      ["রবিবার", "০৯:০০-০৯:৪৫", "কুরআন মাজীদ", "১০১"],
      ["রবিবার", "০৯:৪৫-১০:৩০", "হাদীস", "১০১"],
      ["সোমবার", "১০:৩০-১১:১৫", "ফিকহ", "১০২"],
      ["সোমবার", "১১:১৫-১২:০০", "আরবি", "১০২"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "09:45", subjectName: "কুরআন মাজীদ", room: "১০১" },
      { dayOfWeek: "SUN", startTime: "09:45", endTime: "10:30", subjectName: "হাদীস", room: "১০১" },
      { dayOfWeek: "MON", startTime: "10:30", endTime: "11:15", subjectName: "ফিকহ", room: "১০২" },
      { dayOfWeek: "MON", startTime: "11:15", endTime: "12:00", subjectName: "আরবি", room: "১০২" },
    ],
  },
  {
    id: "polytechnic_merged_practical",
    title: "Synthetic Polytechnic Semester 4 Routine",
    headers: ["Day", "09:00-10:00", "10:00-11:00", "11:00-12:00", "12:00-13:00"],
    rows: [
      ["Sunday", "66611 Mathematics", "66612 Physics", "66651 Practical — merged 3 periods", "↳"],
      ["Monday", "66621 English", "66631 Chemistry", "66641 Workshop", "66642 Drawing"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectCode: "66611", subjectName: "Mathematics" },
      { dayOfWeek: "SUN", startTime: "10:00", endTime: "11:00", subjectCode: "66612", subjectName: "Physics" },
      { dayOfWeek: "SUN", startTime: "11:00", endTime: "13:00", subjectCode: "66651", subjectName: "Practical", kind: "lab" },
      { dayOfWeek: "MON", startTime: "09:00", endTime: "10:00", subjectCode: "66621", subjectName: "English" },
      { dayOfWeek: "MON", startTime: "10:00", endTime: "11:00", subjectCode: "66631", subjectName: "Chemistry" },
      { dayOfWeek: "MON", startTime: "11:00", endTime: "12:00", subjectCode: "66641", subjectName: "Workshop" },
      { dayOfWeek: "MON", startTime: "12:00", endTime: "13:00", subjectCode: "66642", subjectName: "Drawing" },
    ],
  },
  {
    id: "hsc_multi_streams",
    title: "Synthetic HSC Routine — Three Streams",
    headers: ["Day", "Time", "Science", "Humanities", "Business Studies"],
    rows: [
      ["Sunday", "09:00-10:00", "Physics · A", "History · B", "Accounting · C"],
      ["Monday", "10:00-11:00", "Chemistry · A", "Civics · B", "Finance · C"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectName: "Physics", section: "A", stream: "Science" },
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectName: "History", section: "B", stream: "Humanities" },
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectName: "Accounting", section: "C", stream: "Business Studies" },
      { dayOfWeek: "MON", startTime: "10:00", endTime: "11:00", subjectName: "Chemistry", section: "A", stream: "Science" },
      { dayOfWeek: "MON", startTime: "10:00", endTime: "11:00", subjectName: "Civics", section: "B", stream: "Humanities" },
      { dayOfWeek: "MON", startTime: "10:00", endTime: "11:00", subjectName: "Finance", section: "C", stream: "Business Studies" },
    ],
  },
  {
    id: "university_list_st_header",
    title: "Synthetic University List Routine",
    headers: ["Day and time", "Course", "Room"],
    rows: [
      ["ST 08:00AM-09:20AM", "CSE 2101 Data Structures", "Room: 7A01"],
      ["MW 02:00PM-03:20PM", "CSE 3202 Database Lab", "Room: 7A04"],
      ["RA 11:00AM-12:20PM", "MAT 2101 Linear Algebra", "Room: 7A03"],
    ],
    expectedEntries: [
      { dayOfWeek: "ST", startTime: "08:00", endTime: "09:20", subjectCode: "CSE 2101", subjectName: "Data Structures", room: "7A01" },
      { dayOfWeek: "MW", startTime: "14:00", endTime: "15:20", subjectCode: "CSE 3202", subjectName: "Database Lab", room: "7A04" },
      { dayOfWeek: "RA", startTime: "11:00", endTime: "12:20", subjectCode: "MAT 2101", subjectName: "Linear Algebra", room: "7A03" },
    ],
  },
  {
    id: "bangla_exam_two_shifts",
    title: "Synthetic HSC পরীক্ষা রুটিন — ডিসেম্বর ২০২৬",
    headers: ["তারিখ", "শিফট", "সময়", "বিষয়"],
    rows: [
      ["১৫ ডিসেম্বর ২০২৬", "১ম শিফট", "১০:০০-১৩:০০", "পদার্থবিজ্ঞান"],
      ["১৫ ডিসেম্বর ২০২৬", "২য় শিফট", "১৪:০০-১৭:০০", "হিসাববিজ্ঞান"],
    ],
    expectedEntries: [
      { date: "2026-12-15", startTime: "10:00", endTime: "13:00", subjectName: "পদার্থবিজ্ঞান", shift: "১ম শিফট", kind: "exam" },
      { date: "2026-12-15", startTime: "14:00", endTime: "17:00", subjectName: "হিসাববিজ্ঞান", shift: "২য় শিফট", kind: "exam" },
    ],
  },
  {
    id: "seat_plan_rooms_roll_ranges",
    title: "Synthetic Seat Plan — Multiple Rooms",
    headers: ["Date", "Shift", "Subject", "Room / Roll range"],
    rows: [
      ["2026-12-15", "Morning", "Physics", "Hall 101 · 200101-200160"],
      ["2026-12-15", "Afternoon", "Accounting", "Room 204 · 300001-300080"],
      ["2026-12-16", "Morning", "Chemistry", "Hall 202 · 200161-200220"],
    ],
    expectedEntries: [
      { date: "2026-12-15", subjectName: "Physics", room: "Hall 101", rollRange: "200101-200160", shift: "Morning", kind: "exam" },
      { date: "2026-12-15", subjectName: "Accounting", room: "Room 204", rollRange: "300001-300080", shift: "Afternoon", kind: "exam" },
      { date: "2026-12-16", subjectName: "Chemistry", room: "Hall 202", rollRange: "200161-200220", shift: "Morning", kind: "exam" },
    ],
  },
  {
    id: "two_page_pdf_routine",
    title: "Synthetic Two-Page College Routine",
    pages: [
      {
        headers: ["Day", "Time", "Subject", "Room"],
        rows: [
          ["Saturday", "09:00-10:00", "Physics", "301"],
          ["Sunday", "10:00-11:00", "Chemistry", "302"],
        ],
      },
      {
        headers: ["Day", "Time", "Subject", "Room"],
        rows: [
          ["Monday", "11:00-12:00", "Biology", "303"],
          ["Tuesday", "12:00-13:00", "Mathematics", "304"],
        ],
      },
    ],
    expectedEntries: [
      { dayOfWeek: "SAT", startTime: "09:00", endTime: "10:00", subjectName: "Physics", room: "301", pageIndex: 0 },
      { dayOfWeek: "SUN", startTime: "10:00", endTime: "11:00", subjectName: "Chemistry", room: "302", pageIndex: 0 },
      { dayOfWeek: "MON", startTime: "11:00", endTime: "12:00", subjectName: "Biology", room: "303", pageIndex: 1 },
      { dayOfWeek: "TUE", startTime: "12:00", endTime: "13:00", subjectName: "Mathematics", room: "304", pageIndex: 1 },
    ],
  },
  {
    id: "screenshot_with_ui_chrome",
    title: "Synthetic Routine Screenshot with Phone Chrome",
    chrome: true,
    headers: ["Day", "09:00-10:00", "10:00-11:00"],
    rows: [
      ["Sunday", "Bangla", "English"],
      ["Monday", "Math", "Science"],
    ],
    expectedEntries: [
      { dayOfWeek: "SUN", startTime: "09:00", endTime: "10:00", subjectName: "Bangla" },
      { dayOfWeek: "SUN", startTime: "10:00", endTime: "11:00", subjectName: "English" },
      { dayOfWeek: "MON", startTime: "09:00", endTime: "10:00", subjectName: "Math" },
      { dayOfWeek: "MON", startTime: "10:00", endTime: "11:00", subjectName: "Science" },
    ],
  },
];

const degradations = [
  "rotate_4deg",
  "perspective_skew",
  "gaussian_blur",
  "jpeg_quality_40",
  "noise",
  "low_contrast",
  "glare_overlay",
  "handwritten_font",
];
const degradedFixtureIds = new Set([
  "matrix_days_columns",
  "madrasa_bangla_arabic",
  "polytechnic_merged_practical",
  "bangla_exam_two_shifts",
]);

const escapeXml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");

function buildSvg(fixture, page, handwritten = false) {
  const headers = page.headers ?? fixture.headers;
  const rows = page.rows ?? fixture.rows;
  const width = 1450;
  const chromeHeight = fixture.chrome ? 105 : 0;
  const margin = 32;
  const titleY = chromeHeight + 48;
  const tableY = titleY + 36;
  const columnWidth = (width - margin * 2) / headers.length;
  const rowHeight = 86;
  const height = tableY + (rows.length + 1) * rowHeight + margin;
  const font = handwritten ? "cursive" : "Arial, sans-serif";
  const lines = [];
  if (fixture.chrome) {
    lines.push(`<rect width="${width}" height="42" fill="#111827"/>`);
    lines.push(`<text x="24" y="28" fill="white" font-size="18" font-family="${font}">9:41  ◉  Wi-Fi  ▮▮  87%</text>`);
    lines.push(`<rect y="42" width="${width}" height="46" fill="#f3f4f6"/>`);
    lines.push(`<text x="24" y="72" fill="#111827" font-size="18" font-family="${font}">routine.pdf  ·  page 1 of 1</text>`);
  }
  lines.push(`<text x="${margin}" y="${titleY}" fill="#111827" font-size="26" font-weight="700" font-family="${font}">${escapeXml(fixture.title)}</text>`);
  headers.forEach((value, col) => {
    const x = margin + col * columnWidth;
    const y = tableY;
    lines.push(`<rect x="${x}" y="${y}" width="${columnWidth}" height="${rowHeight}" fill="#dbeafe" stroke="#64748b"/>`);
    lines.push(`<text x="${x + 12}" y="${y + 50}" fill="#0f172a" font-size="17" font-family="${font}">${escapeXml(value)}</text>`);
  });
  rows.forEach((row, rowIndex) => row.forEach((value, col) => {
    const x = margin + col * columnWidth;
    const y = tableY + (rowIndex + 1) * rowHeight;
    lines.push(`<rect x="${x}" y="${y}" width="${columnWidth}" height="${rowHeight}" fill="${rowIndex % 2 ? "#f8fafc" : "#ffffff"}" stroke="#94a3b8"/>`);
    const parts = String(value).split("\n");
    parts.forEach((part, lineIndex) => {
      lines.push(`<text x="${x + 12}" y="${y + 32 + lineIndex * 22}" fill="#111827" font-size="15" font-family="${font}">${escapeXml(part)}</text>`);
    });
  }));
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${lines.join("")}</svg>`);
}

async function noiseOverlay(width, height) {
  let state = 0x5eed1234;
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    state = (1664525 * state + 1013904223) >>> 0;
    const shade = state & 255;
    pixels[i] = shade;
    pixels[i + 1] = shade;
    pixels[i + 2] = shade;
    pixels[i + 3] = 28;
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function makeDegraded(source, degradation) {
  if (degradation === "handwritten_font") return source;
  let image = sharp(source);
  if (degradation === "rotate_4deg") image = image.rotate(4, { background: "#ffffff" });
  if (degradation === "perspective_skew") {
    image = image.affine([1, 0.045, -0.035, 1], { background: "#ffffff", fit: "contain" });
  }
  if (degradation === "gaussian_blur") image = image.blur(1.15);
  if (degradation === "jpeg_quality_40") return image.jpeg({ quality: 40 }).toBuffer();
  if (degradation === "low_contrast") image = image.linear(0.58, 78);
  let rendered = await image.png().toBuffer();
  if (degradation === "noise") {
    const meta = await sharp(rendered).metadata();
    const noise = await noiseOverlay(meta.width, meta.height);
    rendered = await sharp(rendered).composite([{ input: noise, blend: "over" }]).png().toBuffer();
  }
  if (degradation === "glare_overlay") {
    const meta = await sharp(rendered).metadata();
    const glare = Buffer.from(
      `<svg width="${meta.width}" height="${meta.height}" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g"><stop offset="0" stop-color="white" stop-opacity=".8"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient></defs><ellipse cx="${Math.round(meta.width * 0.72)}" cy="${Math.round(meta.height * 0.28)}" rx="${Math.round(meta.width * 0.34)}" ry="${Math.round(meta.height * 0.3)}" fill="url(#g)"/></svg>`
    );
    rendered = await sharp(rendered).composite([{ input: glare }]).png().toBuffer();
  }
  return rendered;
}

async function writeFixture(fixture) {
  const pages = fixture.pages ?? [{ headers: fixture.headers, rows: fixture.rows }];
  const pageFiles = [];
  for (let index = 0; index < pages.length; index++) {
    const svg = buildSvg(fixture, pages[index]);
    const imagePath = path.join(outDir, `${fixture.id}${pages.length > 1 ? `-page-${index + 1}` : ""}.png`);
    await sharp(svg).png().toFile(imagePath);
    pageFiles.push(path.basename(imagePath));
  }
  let pdfFile = null;
  if (fixture.id === "two_page_pdf_routine") {
    pdfFile = `${fixture.id}.pdf`;
    const pdfPath = path.join(outDir, pdfFile);
    await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ autoFirstPage: false, size: "A4", margin: 20 });
      const stream = fsSync.createWriteStream(pdfPath);
      stream.on("finish", resolve);
      stream.on("error", reject);
      doc.pipe(stream);
      for (const pageFile of pageFiles) {
        doc.addPage({ size: "A4", margin: 20 });
        doc.image(path.join(outDir, pageFile), 20, 20, { fit: [555, 800], align: "center", valign: "center" });
      }
      doc.end();
    });
  }
  const golden = {
    id: fixture.id,
    synthetic: true,
    documentType: fixture.id.includes("exam") || fixture.id.includes("seat_plan") ? "exam_routine" : "weekly_class_routine",
    expectedEntries: fixture.expectedEntries,
    pages: pageFiles,
    ...(pdfFile ? { pdfFile } : {}),
  };
  await fs.writeFile(path.join(outDir, `${fixture.id}.golden.json`), `${JSON.stringify(golden, null, 2)}\n`);
  return { pageFiles, golden };
}

for (const fixture of fixtures) {
  const { pageFiles, golden } = await writeFixture(fixture);
  if (!degradedFixtureIds.has(fixture.id)) continue;
  const source = await fs.readFile(path.join(outDir, pageFiles[0]));
  for (const degradation of degradations) {
    const variantId = `${fixture.id}--${degradation}`;
    const variantSource = degradation === "handwritten_font"
      ? await sharp(buildSvg(fixture, fixture.pages?.[0] ?? fixture, true)).png().toBuffer()
      : source;
    const image = await makeDegraded(variantSource, degradation);
    const fileName = `${variantId}${degradation === "jpeg_quality_40" ? ".jpg" : ".png"}`;
    await fs.writeFile(path.join(outDir, fileName), image);
    await fs.writeFile(
      path.join(outDir, `${variantId}.golden.json`),
      `${JSON.stringify({ ...golden, id: variantId, derivedFrom: fixture.id, degradation, pages: [fileName] }, null, 2)}\n`
    );
  }
}

console.log(`[render-fixtures] Rendered ${fixtures.length} synthetic fixtures and ${degradedFixtureIds.size * degradations.length} degraded variants in ${outDir}`);
