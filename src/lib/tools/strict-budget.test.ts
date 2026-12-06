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

  it("sends the health logging tool non-strict (too many optional fields) but still validates it", () => {
    const log = tools.find((t) => t.name === "log_health_entry");
    expect(log?.strict).toBe(false);
    expect(registry.get("log_health_entry")?.input.safeParse({ metric: "heart", bpm: 72 }).success).toBe(true);
    expect(registry.get("log_health_entry")?.input.safeParse({ metric: "heart", bogus: 1 }).success).toBe(false);
  });
});
