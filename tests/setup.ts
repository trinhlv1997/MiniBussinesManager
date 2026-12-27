import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- required to extend Env
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    }
  }
}

// reversal_of_id is ON DELETE RESTRICT, so a chain of reversals is removed from its end.
const DELETE_UNREFERENCED_TRANSACTIONS = `
  DELETE FROM inventory_transactions
  WHERE id NOT IN (
    SELECT reversal_of_id FROM inventory_transactions WHERE reversal_of_id IS NOT NULL
  )`;

const DELETE_STATEMENTS = [
  "DELETE FROM retro_cards",
  "DELETE FROM retro_periods",
  "DELETE FROM task_history",
  "DELETE FROM tasks",
  "DELETE FROM team_members",
  "DELETE FROM teams",
  "DELETE FROM inventory_transaction_items",
  DELETE_UNREFERENCED_TRANSACTIONS,
  DELETE_UNREFERENCED_TRANSACTIONS,
  DELETE_UNREFERENCED_TRANSACTIONS,
  "DELETE FROM cashbook_entries",
  // Giữ 10 danh mục mặc định do migration 0024 tạo (id 1-10), xoá danh mục test thêm vào.
  "DELETE FROM cashbook_categories WHERE id > 10",
  "DELETE FROM price_changes",
  "DELETE FROM product_costs",
  // Thông số giá và mức chiết khấu về số liệu ban đầu của migration 0032.
  "UPDATE pricing_settings SET operating_cost = 1746, shipping_cost = 1250, box_ratio = 0.6, include_carton = 1, dealer_ratio = 0.55",
  "DELETE FROM pricing_discount_tiers",
  "INSERT INTO pricing_discount_tiers (min_order_value, rate) VALUES (0, 0), (50000000, 0.05), (200000000, 0.1), (400000000, 0.12)",
  "DELETE FROM product_packaging",
  "DELETE FROM packaging_movements",
  "DELETE FROM packaging_items",
  "DELETE FROM products",
  "DELETE FROM product_categories",
  "DELETE FROM strategy_steps",
  "DELETE FROM strategy_actions",
  "DELETE FROM strategy_goals",
  "DELETE FROM strategies",
  "DELETE FROM leads",
  "DELETE FROM customer_notes",
  "DELETE FROM customers",
  "DELETE FROM attendance_records",
  "DELETE FROM employees",
  "DELETE FROM company_settings",
  "DELETE FROM audit_logs",
  "DELETE FROM admin_sessions",
  "DELETE FROM admin_users",
  "DELETE FROM auth_rate_limits",
];

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(resetDatabase);

// The ledger triggers forbid deleting confirmed rows, so they are lifted during cleanup.
async function resetDatabase() {
  const { results } = await env.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger'",
  ).all<{ name: string; sql: string }>();

  await env.DB.batch([
    ...results.map((trigger) => env.DB.prepare(`DROP TRIGGER ${trigger.name}`)),
    ...DELETE_STATEMENTS.map((statement) => env.DB.prepare(statement)),
    ...results.map((trigger) => env.DB.prepare(trigger.sql)),
  ]);
}
