import crypto from "node:crypto";
import { describe, expect, it, beforeAll } from "vitest";

beforeAll(() => {
  process.env.RAZORPAY_KEY_SECRET = "test_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";
  process.env.SESSION_SECRET ||= "unit-test-session-secret-unit-test-session-secret";
});

describe("Razorpay signatures", () => {
  it("accepts only a correctly signed checkout response", async () => {
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    const good = crypto.createHmac("sha256", "test_secret").update("order_1|pay_1").digest("hex");
    expect(verifyCheckoutSignature("order_1", "pay_1", good)).toBe(true);
    expect(verifyCheckoutSignature("order_1", "pay_2", good)).toBe(false);
  });
  it("accepts only a correctly signed webhook body", async () => {
    const { verifyWebhookSignature } = await import("@/lib/razorpay");
    const body = '{"event":"payment.captured"}';
    const sig = crypto.createHmac("sha256", "hook_secret").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig)).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig)).toBe(false);
  });
});

describe("RBAC defaults", () => {
  it("sales reps cannot manage users or see all customers; accountants cannot edit products", async () => {
    const { DEFAULT_ROLE_PERMISSIONS } = await import("@/lib/rbac");
    expect(DEFAULT_ROLE_PERMISSIONS.SALES_REP).not.toContain("users.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.SALES_REP).not.toContain("customers.all");
    expect(DEFAULT_ROLE_PERMISSIONS.ACCOUNTANT).not.toContain("products.edit");
    expect(DEFAULT_ROLE_PERMISSIONS.CUSTOMER).toEqual([]);
  });
});

describe("financialYear", () => {
  it("switches on 1 April IST", async () => {
    const { financialYear } = await import("@/lib/orders");
    expect(financialYear(new Date("2026-03-31T18:29:00Z"))).toBe("25-26");
    expect(financialYear(new Date("2026-03-31T18:30:00Z"))).toBe("26-27");
  });
});
