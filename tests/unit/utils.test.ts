import { describe, expect, it } from "vitest";
import { csvCell, normalizeMobile, parseIstLocal, slugify, toIstLocal, safeEqual } from "@/lib/utils";
import { inr, toPaise, rupees } from "@/lib/money";
import { renderMarkdown } from "@/lib/markdown";
import { passwordProblem, hashPassword, verifyPassword } from "@/lib/password";

describe("normalizeMobile", () => {
  it("accepts Indian mobiles with or without +91 / 0", () => {
    expect(normalizeMobile("+91 93325 00230")).toBe("9332500230");
    expect(normalizeMobile("09332500230")).toBe("9332500230");
    expect(normalizeMobile("9332500230")).toBe("9332500230");
  });
  it("rejects invalid numbers", () => {
    expect(normalizeMobile("12345")).toBeNull();
    expect(normalizeMobile("5332500230")).toBeNull();
  });
});

describe("IST dates", () => {
  it("parses datetime-local values as IST", () => {
    expect(parseIstLocal("2026-04-01T10:30")?.toISOString()).toBe("2026-04-01T05:00:00.000Z");
    expect(parseIstLocal("2026-04-01")?.toISOString()).toBe("2026-03-31T18:30:00.000Z");
    expect(parseIstLocal("not a date")).toBeNull();
  });
  it("round-trips", () => {
    expect(toIstLocal(parseIstLocal("2026-12-05T23:45"))).toBe("2026-12-05T23:45");
  });
});

describe("csvCell", () => {
  it("quotes commas and quotes", () => expect(csvCell('a,"b"')).toBe('"a,""b"""'));
  it("guards against formula injection", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-5")).toBe("'-5");
  });
});

describe("money", () => {
  it("parses rupees into paise", () => {
    expect(toPaise("1,250.50")).toBe(125050);
    expect(toPaise("₹ 99")).toBe(9900);
    expect(toPaise("")).toBeNull();
    expect(toPaise("-1")).toBeNull();
  });
  it("formats paise", () => {
    expect(inr(125050)).toBe("₹1,250.50");
    expect(rupees(9900)).toBe("99");
  });
});

describe("misc", () => {
  it("slugify", () => expect(slugify("Soft Toys & Gifts!")).toMatch(/^soft-toys-gifts$/));
  it("safeEqual", () => { expect(safeEqual("abc", "abc")).toBe(true); expect(safeEqual("abc", "abd")).toBe(false); });
});

describe("renderMarkdown", () => {
  it("escapes HTML so pages cannot inject scripts", () => {
    const html = renderMarkdown("<script>alert(1)</script>\n[x](javascript:alert(1))");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript:');
  });
  it("renders headings, lists and links", () => {
    const html = renderMarkdown("# Title\n\n- one\n- **two**\n\n[Shop](/products)");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<li><strong>two</strong></li>");
    expect(html).toContain('<a href="/products" rel="noopener">Shop</a>');
  });
});

describe("passwords", () => {
  it("rejects weak passwords", () => {
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("Sova2026mart")).toBeNull();
  });
  it("hashes and verifies", async () => {
    const h = await hashPassword("Sova2026mart");
    expect(h).not.toContain("Sova2026mart");
    expect(await verifyPassword("Sova2026mart", h)).toBe(true);
    expect(await verifyPassword("wrong-pass1", h)).toBe(false);
  });
});
