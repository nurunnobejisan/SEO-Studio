/**
 * In-memory fake of the minimal Supabase surface the operator-loop adapters
 * use (healing/supabase-adapters.ts). Not a Supabase emulator: it executes the
 * adapter's query chains against plain arrays so adapter behaviour and
 * tenant-scoping can be tested without a database. RLS itself is exercised by
 * the migration SQL assertions in tests/operator-migration.test.ts.
 */

import { randomUUID } from "node:crypto";
import type {
  OperatorListResult,
  OperatorQuery,
  OperatorRow,
  OperatorSingleResult,
  OperatorSupabaseClient,
} from "../../healing/supabase-adapters.ts";

type Mode =
  | { kind: "select" }
  | { kind: "insert"; rows: OperatorRow[] }
  | { kind: "update"; values: OperatorRow }
  | { kind: "delete" };
/**
 * Shared in-memory table store — pass the same instance to every adapter
 * (both tenants) so isolation comes purely from the adapters' scoping, which
 * is exactly what these tests assert.
 */
export class FakeOperatorSupabase implements OperatorSupabaseClient {
  readonly tables = new Map<string, OperatorRow[]>();

  from(table: string): OperatorQuery {
    return new FakeQuery(this.tables, table);
  }

  /** Test helper: seed a row (ids and timestamps filled in if missing). */
  seed(table: string, row: OperatorRow): OperatorRow {
    const rows = this.tables.get(table) ?? [];
    const seeded: OperatorRow = {
      id: randomUUID(),
      created_at: new Date().toISOString(),
      ...row,
    };
    rows.push(seeded);
    this.tables.set(table, rows);
    return seeded;
  }
}

type Filter = { column: string; value: unknown };

class FakeQuery implements OperatorQuery {
  readonly [Symbol.toStringTag] = "Promise";

  private mode: Mode = { kind: "select" };
  private filters: Filter[] = [];
  private orderColumn: string | null = null;
  private orderAscending = true;
  private limitCount: number | null = null;
  private singleMode: "none" | "single" | "maybe" = "none";

  constructor(
    private readonly tables: Map<string, OperatorRow[]>,
    private readonly table: string,
  ) {}

  select(): OperatorQuery {
    return this;
  }

  eq(column: string, value: unknown): OperatorQuery {
    this.filters.push({ column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): OperatorQuery {
    this.orderColumn = column;
    this.orderAscending = options?.ascending ?? true;
    return this;
  }

  limit(count: number): OperatorQuery {
    this.limitCount = count;
    return this;
  }

  insert(rows: OperatorRow | OperatorRow[]): OperatorQuery {
    this.mode = { kind: "insert", rows: Array.isArray(rows) ? rows : [rows] };
    return this;
  }

  update(values: OperatorRow): OperatorQuery {
    this.mode = { kind: "update", values };
    return this;
  }

  delete(): OperatorQuery {
    this.mode = { kind: "delete" };
    return this;
  }

  single(): Promise<OperatorSingleResult> {
    this.singleMode = "single";
    return Promise.resolve(this.execSingle());
  }

  maybeSingle(): Promise<OperatorSingleResult> {
    this.singleMode = "maybe";
    return Promise.resolve(this.execSingle());
  }

  private matches(row: OperatorRow): boolean {
    return this.filters.every((filter) => row[filter.column] === filter.value);
  }

  private exec(): OperatorListResult {
    const rows = this.tables.get(this.table) ?? [];
    if (this.mode.kind === "insert") {
      const inserted: OperatorRow[] = this.mode.rows.map((row) => ({
        id: randomUUID(),
        created_at: new Date().toISOString(),
        ...row,
      }));
      this.tables.set(this.table, [...rows, ...inserted]);
      return { data: inserted, error: null };
    }

    const matched = rows.filter((row) => this.matches(row));
    if (this.mode.kind === "update") {
      for (const row of matched) {
        Object.assign(row, this.mode.values);
      }
      return { data: matched, error: null };
    }
    if (this.mode.kind === "delete") {
      this.tables.set(
        this.table,
        rows.filter((row) => !this.matches(row)),
      );
      return { data: matched, error: null };
    }

    let selected = [...matched];
    if (this.orderColumn) {
      const column = this.orderColumn;
      const ascending = this.orderAscending;
      selected.sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (av === bv) return 0;
        const cmp = String(av) < String(bv) ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitCount !== null) {
      selected = selected.slice(0, this.limitCount);
    }
    return { data: selected, error: null };
  }

  private execSingle(): OperatorSingleResult {
    const { data, error } = this.exec();
    if (error) return { data: null, error };
    const rows = data ?? [];
    if (rows.length > 1) {
      return { data: null, error: "fake: more than one row matched" };
    }
    if (rows.length === 0) {
      return this.singleMode === "maybe" ? { data: null, error: null } : { data: null, error: "fake: no rows matched" };
    }
    return { data: rows[0]!, error: null };
  }

  then<R1, R2>(
    onfulfilled?: ((value: OperatorListResult) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return Promise.resolve(this.exec()).then(onfulfilled, onrejected);
  }

  catch<R>(onrejected: ((reason: unknown) => R | PromiseLike<R>) | null): Promise<OperatorListResult | R> {
    return Promise.resolve(this.exec()).catch(onrejected);
  }

  finally(onfinally?: (() => void) | null): Promise<OperatorListResult> {
    return Promise.resolve(this.exec()).finally(onfinally);
  }
}
