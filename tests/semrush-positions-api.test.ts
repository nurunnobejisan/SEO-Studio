/**
 * API contract for the Semrush Organic Positions conversion helper:
 * upload → final property-named workbook + a recorded task run.
 */

import { describe, expect, it } from "vitest";
import { POST as runTaskPost } from "@/app/api/tasks/[taskId]/run/route";
import { GET as listRunsGet } from "@/app/api/tasks/[taskId]/runs/route";

const RAW_EXPORT_TEXT = [
  "Keyword,Position,Previous position,Search Volume,Keyword Difficulty,CPC,URL,Traffic,Traffic (%),Traffic Cost,Competition,Number of Results,Trends,Timestamp,SERP Features by Keyword,Keyword Intents,Position Type",
  '"rooftop bar denver hotel",2,5,1250,18,4.25,"https://www.rooftopdenver.com/rooftop-bar?SEO_id=abc123",42,3.2,178,41,98,,,,',
  '"denver hotel ballroom events",8,12,640,34,6.1,"https://www.rooftopdenver.com/ballroom?SEO_id=def456",12,1.4,73,33,55,,,,',
].join("\n");

function toBase64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

function runRequest(body: Record<string, unknown>) {
  return runTaskPost(
    new Request("http://localhost/api/tasks/semrush-positions/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: { taskId: "semrush-positions" } },
  );
}

describe("POST /api/tasks/semrush-positions/run", () => {
  it("converts an uploaded export to the property-named final workbook and logs the run", async () => {
    const res = await runRequest({
      propertyName: "Grand Hotel Palm Beach",
      fileName: "positions.csv",
      base64: toBase64(RAW_EXPORT_TEXT),
    });
    expect(res.status).toBe(200);

    const json = (await res.json()) as {
      taskId: string;
      status: string;
      data: { filename: string; base64: string; rowCount: number; warnings: string[] };
    };
    expect(json.taskId).toBe("semrush-positions");
    expect(json.status).toBe("Done");
    expect(json.data.filename).toBe("Grand Hotel Palm Beach - Organic Positions.xlsx");
    expect(json.data.base64.length).toBeGreaterThan(100);
    expect(json.data.rowCount).toBe(2);
    expect(Array.isArray(json.data.warnings)).toBe(true);

    const runsRes = await listRunsGet(new Request("http://localhost/api/tasks/semrush-positions/runs"), {
      params: { taskId: "semrush-positions" },
    });
    expect(runsRes.status).toBe(200);
    const runsJson = (await runsRes.json()) as {
      taskId: string;
      runs: Array<{ taskId: string; status: string }>;
    };
    expect(runsJson.taskId).toBe("semrush-positions");
    expect(runsJson.runs.some((run) => run.taskId === "semrush-positions" && run.status === "Done")).toBe(
      true,
    );
  });

  it("rejects an export that is missing the required columns", async () => {
    const res = await runRequest({
      propertyName: "Grand Hotel Palm Beach",
      fileName: "not-semrush.csv",
      base64: toBase64("Foo,Bar\n1,2\n"),
    });
    expect(res.status).toBe(422);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toContain("Missing required column");
  });

  it("blocks conversion when no property is selected", async () => {
    const res = await runRequest({
      fileName: "positions.csv",
      base64: toBase64(RAW_EXPORT_TEXT),
    });
    expect(res.status).toBe(422);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toContain("No property selected");
  });

  it("still 404s unknown task ids", async () => {
    const res = await runTaskPost(
      new Request("http://localhost/api/tasks/nonexistent/run", { method: "POST" }),
      { params: { taskId: "nonexistent" } },
    );
    expect(res.status).toBe(404);
  });
});
