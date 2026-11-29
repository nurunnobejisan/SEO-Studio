/**
 * Multi-instance state tests.
 *
 * Serverless deployments run one instance per invocation, so module-level
 * in-memory stores silently lose data. These tests assert that two separate
 * "instances" (fresh module registries / separate factory calls) observe the
 * same state when Supabase is mocked:
 *
 *   - src/core/training-feedback.ts (change history + design settings)
 *   - src/core/runs.ts              (task runs — already Supabase-backed)
 *   - healing scheduler + approval queue (via src/lib/healing-supabase.ts)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

/* -------------------------------------------------------- fake supabase ---- */

interface FakeDb {
  tables: Map<string, Row[]>;
  client: {
    from: (table: string) => unknown;
  };
}

function makeFakeDb(): FakeDb {
  const tables = new Map<string, Row[]>();
  let seq = 0;

  function rowsFor(table: string): Row[] {
    let rows = tables.get(table);
    if (!rows) {
      rows = [];
      tables.set(table, rows);
    }
    return rows;
  }

  function build(table: string): Record<string, unknown> & PromiseLike<{ data: unknown; error: { message: string } | null }> {
    type Op = "select" | "insert" | "upsert" | "update" | "delete";
    const state: {
      op: Op;
      payload: Row | Row[] | null;
      eq: Array<[string, unknown]>;
      neq: Array<[string, unknown]>;
      orderCol: string | null;
      orderAsc: boolean;
      limitCount: number | null;
      single: boolean;
      wantRows: boolean;
    } = {
      op: "select",
      payload: null,
      eq: [],
      neq: [],
      orderCol: null,
      orderAsc: true,
      limitCount: null,
      single: false,
      wantRows: false,
    };

    function matches(row: Row): boolean {
      return (
        state.eq.every(([col, val]) => row[col] === val) &&
        state.neq.every(([col, val]) => row[col] !== val)
      );
    }

    function execute(): { data: unknown; error: { message: string } | null } {
      const rows = rowsFor(table);
      if (state.op === "upsert") {
        const payloadRows = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const payload of payloadRows as Row[]) {
          const idx = rows.findIndex((row) => row.id === payload.id);
          if (idx === -1) rows.push({ ...payload });
          else rows[idx] = { ...rows[idx], ...payload };
        }
        return { data: state.payload, error: null };
      }
      if (state.op === "insert") {
        const payloadRows = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = payloadRows.map((payload) => {
          const row = { ...payload } as Row;
          if (!row.id) {
            seq += 1;
            row.id = `gen-${seq}`;
          }
          return row;
        });
        rows.push(...inserted);
        if (state.wantRows && state.single) {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: state.wantRows ? inserted : null, error: null };
      }
      if (state.op === "update") {
        let updated: Row | null = null;
        for (let i = 0; i < rows.length; i += 1) {
          if (matches(rows[i])) {
            rows[i] = { ...rows[i], ...(state.payload as Row) };
            updated = rows[i];
          }
        }
        if (state.wantRows && state.single) {
          return { data: updated, error: updated ? null : { message: "row not found" } };
        }
        return { data: null, error: null };
      }
      if (state.op === "delete") {
        const kept = rows.filter((row) => !matches(row));
        tables.set(table, kept);
        return { data: null, error: null };
      }
      // select
      let out = rows.filter(matches);
      if (state.orderCol) {
        out = [...out].sort((a, b) => {
          const av = String(a[state.orderCol!] ?? "");
          const bv = String(b[state.orderCol!] ?? "");
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return state.orderAsc ? cmp : -cmp;
        });
      }
      if (state.limitCount !== null) out = out.slice(0, state.limitCount);
      if (state.single) {
        return { data: out[0] ?? null, error: out.length > 0 ? null : { message: "row not found" } };
      }
      return { data: out, error: null };
    }

    const builder: Record<string, unknown> = {
      upsert(payload: Row | Row[]) {
        state.op = "upsert";
        state.payload = payload;
        return builder;
      },
      insert(payload: Row | Row[]) {
        state.op = "insert";
        state.payload = payload;
        return builder;
      },
      update(payload: Row) {
        state.op = "update";
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = "delete";
        return builder;
      },
      select(_columns?: string) {
        if (state.op === "select") {
          state.wantRows = true;
          return builder;
        }
        // post-insert/update select: keep the op, mark that rows are wanted
        state.wantRows = true;
        return builder;
      },
      eq(col: string, val: unknown) {
        state.eq.push([col, val]);
        return builder;
      },
      neq(col: string, val: unknown) {
        state.neq.push([col, val]);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        state.orderCol = col;
        state.orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit(n: number) {
        state.limitCount = n;
        return builder;
      },
      single() {
        state.single = true;
        return builder;
      },
      then(
        resolve: (value: { data: unknown; error: { message: string } | null }) => unknown,
        reject: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return builder as never;
  }

  return {
    tables,
    client: {
      from(table: string) {
        return build(table);
      },
    },
  };
}

const hoisted = vi.hoisted(() => {
  return { db: null as null | ReturnType<typeof makeFakeDb> };
});

vi.mock("@/lib/supabase", () => {
  return {
    isSupabaseConfigured: () => hoisted.db !== null,
    getSupabase: () => {
      if (!hoisted.db) throw new Error("Supabase is not configured (test)");
      return hoisted.db.client;
    },
  };
});

beforeEach(() => {
  hoisted.db = makeFakeDb();
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
});

afterEach(() => {
  hoisted.db = null;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  vi.resetModules();
});

/* --------------------------------------------------------------- tests ---- */

describe("multi-instance state with mocked Supabase", () => {
  it("training-feedback: a fresh instance sees instance A's applied change and design settings", async () => {
    // Instance A: apply a design change.
    const instanceA = await import("@/core/training-feedback");
    const outcome = await instanceA.processTrainingFeedback({
      authorName: "Operator A",
      category: "design",
      feedbackText: "switch the accent theme to sky",
    });
    expect(outcome.status).toBe("applied");

    // Instance B: brand-new module registry, same mocked Supabase.
    vi.resetModules();
    const instanceB = await import("@/core/training-feedback");
    const history = await instanceB.listChangeHistory();
    expect(history).toHaveLength(1);
    expect(history[0]?.authorName).toBe("Operator A");
    expect(history[0]?.summary).toContain("Theme: lime -> sky");

    const settings = await instanceB.getDesignSettings();
    expect(settings.accentTheme).toBe("sky");

    // Instance B can revert what instance A applied, and instance A (fresh
    // again) observes the revert.
    const revert = await instanceB.revertTrainingChange(history[0]!.id);
    expect(revert.reverted?.status).toBe("reverted");

    vi.resetModules();
    const instanceC = await import("@/core/training-feedback");
    const historyAfter = await instanceC.listChangeHistory();
    expect(historyAfter[0]?.status).toBe("reverted");
    expect((await instanceC.getDesignSettings()).accentTheme).toBe("lime");
  });

  it("runs: a fresh instance sees and updates a run created by instance A", async () => {
    const instanceA = await import("@/core/runs");
    const created = await instanceA.createTaskRun({
      propertyId: "prop-1",
      taskId: "title-meta",
      inputs: { url: "https://example.com" },
    });

    vi.resetModules();
    const instanceB = await import("@/core/runs");
    const updated = await instanceB.updateTaskRun(created.id, {
      status: "Done",
      outputs: { title: "ok" },
    });
    expect(updated?.status).toBe("Done");

    const listed = await instanceB.listTaskRuns("title-meta", "prop-1");
    expect(listed).toHaveLength(1);
    expect(listed[0]?.status).toBe("Done");
  });

  it("healing scheduler: two instances share schedules and queued jobs", async () => {
    const { createSupabaseScanScheduler } = await import("@/lib/healing-supabase");
    const schedulerA = createSupabaseScanScheduler();
    const schedule = await schedulerA.register({ targetUrl: "https://example.com", cron: "*/5 * * * *" });

    // Instance B (separate factory call, same Supabase) sees A's schedule.
    const schedulerB = createSupabaseScanScheduler();
    expect(await schedulerB.list()).toHaveLength(1);

    // A materializes a due job; B sees and drains it.
    await schedulerA.takeDue(new Date("2026-03-01T09:30:00"));
    expect(await schedulerB.queued()).toHaveLength(1);

    const drained = await schedulerB.drain();
    expect(drained).toHaveLength(1);
    expect(drained[0]).toMatchObject({ targetUrl: "https://example.com", scheduleId: schedule.id });
    expect(await schedulerA.queued()).toHaveLength(0);
  });

  it("healing approval queue: instance B sees, decides, and instance A observes the decision", async () => {
    const { createSupabaseApprovalQueue } = await import("@/lib/healing-supabase");

    // Minimal FixPatch / PatchTriage shapes (only fields the queue reads).
    const patch = {
      patchId: "patch-1",
      targetUrl: "https://example.com",
      platform: "wordpress",
      mutations: [
        {
          field: "meta_description",
          action: "replace",
          before: "old",
          after: "new",
          risk: "low",
          autoApply: false,
        },
      ],
      generatedAt: new Date().toISOString(),
    } as never;
    const triage = {
      overallRisk: "low",
      requiresApproval: false,
      autoDeployable: true,
      mutations: [{ field: "meta_description", risk: "low", action: "replace" }],
    } as never;

    const queueA = createSupabaseApprovalQueue();
    const request = await queueA.submit({ patch, triage, now: "2026-03-01T09:30:00" });
    expect(request.status).toBe("pending");

    const queueB = createSupabaseApprovalQueue();
    expect(await queueB.pending()).toHaveLength(1);

    const decided = await queueB.decide(request.id, "approved", "ok", "2026-03-01T09:35:00");
    expect(decided?.status).toBe("approved");

    // A fresh queue instance observes B's decision.
    const queueC = createSupabaseApprovalQueue();
    expect((await queueC.get(request.id))?.status).toBe("approved");
    expect(await queueC.pending()).toHaveLength(0);
  });
});
