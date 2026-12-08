import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const renderedDir = path.resolve(process.cwd(), "tests/fixtures/rendered");
const goldenFiles = fs.readdirSync(renderedDir).filter((file) => file.endsWith(".golden.json"));

describe("Synthetic rendered fixture corpus", () => {
  const goldens = goldenFiles.map((file) => ({
    file,
    data: JSON.parse(fs.readFileSync(path.join(renderedDir, file), "utf8")) as {
      id: string;
      synthetic: boolean;
      expectedEntries: Array<Record<string, unknown>>;
      pages: string[];
      pdfFile?: string;
      degradation?: string;
      derivedFrom?: string;
    },
  }));
  const syntheticGoldens = goldens.filter(({ data }) => data.synthetic);

  it("contains the twelve requested synthetic source scenarios", () => {
    const base = syntheticGoldens.filter(({ data }) => !data.derivedFrom);
    expect(base).toHaveLength(12);
    expect(base.every(({ data }) => data.synthetic && data.expectedEntries.length > 0)).toBe(true);
    expect(base.some(({ data }) => data.pdfFile)).toBe(true);
    expect(base.find(({ data }) => data.id === "period_table_no_time_legend")?.data.expectedEntries
      .every((entry) => entry.timeMissing === true && !entry.startTime && !entry.endTime)).toBe(true);
  });

  it("includes every requested degradation for four fixture sources", () => {
    const degraded = syntheticGoldens.filter(({ data }) => data.derivedFrom);
    expect(degraded).toHaveLength(32);
    expect(new Set(degraded.map(({ data }) => data.derivedFrom)).size).toBe(4);
    expect(new Set(degraded.map(({ data }) => data.degradation))).toEqual(new Set([
      "rotate_4deg",
      "perspective_skew",
      "gaussian_blur",
      "jpeg_quality_40",
      "noise",
      "low_contrast",
      "glare_overlay",
      "handwritten_font",
    ]));
  });

  it("keeps image, PDF and golden files present for every rendered case", () => {
    for (const { data } of syntheticGoldens) {
      for (const page of data.pages) {
        expect(fs.existsSync(path.join(renderedDir, page)), `${data.id}: ${page}`).toBe(true);
      }
      if (data.pdfFile) {
        expect(fs.existsSync(path.join(renderedDir, data.pdfFile))).toBe(true);
      }
    }
  });
});
