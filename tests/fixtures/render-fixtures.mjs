import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const outDir = path.resolve(process.cwd(), "tests/fixtures/rendered");
fs.mkdirSync(outDir, { recursive: true });

const fixtures = [
  {
    id: "university_st_mw_ra",
    width: 1440,
    height: 620,
    title: "Synthetic Engineering Dept Routine - Fall Term",
    headers: ["Day Code", "08:00 AM - 09:20 AM", "11:00 AM - 01:30 PM", "02:00 PM - 03:20 PM"],
    colWidths: [140, 390, 440, 398],
    rows: [
      ["ST", "CSE 2101 Data Structures\nSec A | R-7A01", "---", "---"],
      ["MW", "---", "CSE 3202 Database Lab\nSec B B1/B2 | R-7A04 (0.75 Cr)", "CSE 2103 Algorithms\nSec A | R-7A02"],
      ["RA", "---", "MAT 2101 Linear Algebra\nSec A | R-7A03", "---"],
    ],
    golden: {
      expectedWorkingDays: ["SAT", "SUN", "MON", "TUE", "WED", "THU"],
      shorthandExpandedCount: 8,
      biweeklyLabCode: "CSE 3202",
    },
  },
  {
    id: "bangla_period_school_routine",
    width: 1440,
    height: 480,
    title: "Synthetic High School Routine - Class IX (Science)",
    headers: ["Day", "1st (09:30-10:15)", "2nd (10:15-11:00)", "3rd-4th Practical (11:00-13:00)"],
    colWidths: [180, 360, 360, 468],
    rows: [
      ["Sunday", "Bangla 1st\n(Rm 102)", "Higher Math\n(Rm 102)", "Physics Practical\n(Merged, Physics Lab)"],
      ["Monday", "English 1st\n(Rm 102)", "Chemistry\n(Rm 102)", "Chemistry Lab\n(Rm Lab-1)"],
    ],
    golden: {
      periodLegendCount: 2,
      mergedPracticalMinutes: 120,
      entriesCount: 6,
    },
  },
  {
    id: "exam_seat_plan_synthetic",
    width: 1440,
    height: 460,
    title: "Synthetic Exam Routine & Seat Plan - Dec 2026",
    headers: ["Date & Day", "Shift", "Time", "Course & Hall / Roll Range"],
    colWidths: [280, 200, 300, 588],
    rows: [
      ["15 Dec 2026 (Tue)", "Morning", "10:00 AM - 01:00 PM", "Physics 1st | Hall 101\nRoll 200101-200160"],
      ["15 Dec 2026 (Tue)", "Afternoon", "02:00 PM - 05:00 PM", "Accounting 1st | Hall 202\nRoll 300001-300080"],
    ],
    golden: {
      documentType: "seat_plan",
      shifts: ["Morning", "Afternoon"],
      entriesCount: 2,
    },
  },
];

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>");
}

function buildHtml(f) {
  const th = f.headers.map((h) => `<th style="border:1px solid #94a3b8;padding:12px;background:#e2e8f0;text-align:left">${escapeHtml(h)}</th>`).join("");
  const trs = f.rows
    .map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #cbd5e1;padding:14px">${escapeHtml(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<!doctype html><html><body style="font-family:sans-serif;padding:24px;background:#fff"><h2>${escapeHtml(f.title)}</h2><table style="border-collapse:collapse;width:100%"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

const FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

function renderPng(f, pngPath) {
  const args = [
    "-size",
    `${f.width}x${f.height}`,
    "xc:#ffffff",
    "-font",
    FONT_PATH,
    "-fill",
    "#0f172a",
    "-pointsize",
    "24",
    "-annotate",
    "+36+52",
    f.title,
  ];
  const startX = 36;
  const startY = 92;
  const headerH = 62;
  const rowH = 104;

  // Draw header cells individually
  let xCursor = startX;
  f.headers.forEach((h, ci) => {
    const w = f.colWidths[ci];
    args.push("-fill", "#e2e8f0", "-stroke", "#94a3b8", "-draw", `rectangle ${xCursor},${startY} ${xCursor + w},${startY + headerH}`);
    args.push("-stroke", "none", "-fill", "#0f172a", "-pointsize", "17", "-annotate", `+${xCursor + 14}+${startY + 38}`, h);
    xCursor += w;
  });

  // Draw body rows & cells individually with clean multi-line wrapping
  f.rows.forEach((row, ri) => {
    const y0 = startY + headerH + ri * rowH;
    let cellX = startX;
    row.forEach((cell, ci) => {
      const w = f.colWidths[ci];
      args.push("-fill", ri % 2 === 0 ? "#ffffff" : "#f8fafc", "-stroke", "#cbd5e1", "-draw", `rectangle ${cellX},${y0} ${cellX + w},${y0 + rowH}`);
      const lines = cell.split("\n");
      lines.forEach((line, li) => {
        const lineY = y0 + (lines.length === 1 ? 56 : 42 + li * 28);
        args.push("-stroke", "none", "-fill", "#1e293b", "-pointsize", "16", "-annotate", `+${cellX + 14}+${lineY}`, line);
      });
      cellX += w;
    });
  });

  args.push(pngPath);
  execFileSync("convert", args);
}

for (const f of fixtures) {
  const htmlPath = path.join(outDir, `${f.id}.html`);
  const pngPath = path.join(outDir, `${f.id}.png`);
  const goldenPath = path.join(outDir, `${f.id}.golden.json`);

  fs.writeFileSync(htmlPath, buildHtml(f), "utf8");
  fs.writeFileSync(goldenPath, JSON.stringify(f.golden, null, 2), "utf8");
  renderPng(f, pngPath);
}

console.log(`[render-fixtures] Rendered ${fixtures.length} crisp non-overlapping PNG fixtures in ${outDir}`);
