import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));
import { registry } from "./index";

/**
 * The Messages API compiles every `strict: true` tool schema of a request into one
 * grammar and caps it: 20 strict tools, 24 optional parameters in total, 16 union-typed
 * parameters. Going over returns a 400 on every chat request, so this budget is checked
 * against the real tool list. When it fails, mark the tool with many optional fields
 * `strict: false` (its zod schema still validates the call) or cut optional fields.
 * https://platform.claude.com/docs/en/build-with-claude/structured-outputs#schema-complexity-limits
 */
const LIMITS = { tools: 20, optional: 24, unions: 16 };

type Schema = { properties?: Record<string, Schema>; required?: string[]; anyOf?: unknown; type?: unknown; items?: Schema };

function count(schema: Schema): { optional: number; unions: number } {
  let optional = 0;
  let unions = 0;
  const required = new Set(schema.required ?? []);
  for (const [key, prop] of Object.entries(schema.properties ?? {})) {
    if (!required.has(key)) optional++;
    if (prop.anyOf || Array.isArray(prop.type)) unions++;
    const nested = count(prop.items ?? prop);
    optional += nested.optional;
    unions += nested.unions;
  }
  return { optional, unions };
}

describe("menstrual cycle data stays out of the chat", () => {
  const health = registry.toClaudeTools().filter((t) => /health|lifestyle|burnout/.test(t.name));

  it("has health tools to check; none offers the cycle metric or talks about periods", () => {
    expect(health.map((t) => t.name).sort()).toEqual(["delete_health_entry", "get_burnout_overview", "get_health_summary", "list_health_entries", "log_health_entry", "log_lifestyle_entry"]);
    for (const t of health) {
      // (`cycle` is also the cycling sport type, so the metric list is checked, not the word.)
      const metric = (t.input_schema as { properties?: { metric?: { enum?: string[] } } }).properties?.metric?.enum ?? [];
      expect(metric, t.name).not.toContain("cycle");
      expect(JSON.stringify(t), t.name).not.toMatch(/menstr|adet|period|döngü/i);
    }
  });

  it("rejects the cycle metric in every health tool input", () => {
    for (const name of ["log_health_entry", "log_lifestyle_entry", "list_health_entries", "get_health_summary"]) {
      const tool = registry.get(name)!;
      expect(tool.input.safeParse({ metric: "cycle", days: 30, start: "2026-12-01" }).success, name).toBe(false);
    }
  });

  it("registers no tool whose name is about the cycle", () => {
    expect(registry.list().filter((t) => /cycle|period|menstr|adet/i.test(t.name))).toEqual([]);
  });
});

describe("strict tool schema budget", () => {
  const tools = registry.toClaudeTools();
  const strict = tools.filter((t) => t.strict);
  const totals = strict.reduce(
    (sum, t) => {
      const c = count(t.input_schema as Schema);
      return { optional: sum.optional + c.optional, unions: sum.unions + c.unions };
    },
    { optional: 0, unions: 0 },
  );

  it("stays under the API's complexity limits for strict tools", () => {
    expect(strict.length).toBeLessThanOrEqual(LIMITS.tools);
    expect(totals.optional).toBeLessThanOrEqual(LIMITS.optional);
    expect(totals.unions).toBeLessThanOrEqual(LIMITS.unions);
  });

  it("sends the health logging tools non-strict (too many optional fields) but still validates them", () => {
    for (const name of ["log_health_entry", "log_lifestyle_entry"]) {
      expect(tools.find((t) => t.name === name)?.strict).toBe(false);
      expect(registry.get(name)?.input.safeParse({ metric: "heart", bogus: 1 }).success).toBe(false);
    }
    expect(registry.get("log_health_entry")?.input.safeParse({ metric: "heart", bpm: 72 }).success).toBe(true);
    expect(registry.get("log_lifestyle_entry")?.input.safeParse({ metric: "sport", sport_type: "run", sport_minutes: 30 }).success).toBe(true);
  });
});
