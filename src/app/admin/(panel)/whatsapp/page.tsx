import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, normalizeMobile, str } from "@/lib/utils";
import { getSetting, saveSetting } from "@/lib/settings";
import { isCloudApiConfigured, sendWhatsApp, waLink } from "@/lib/whatsapp";
import { Check, Field, Flash, PageHead, Section, Stat } from "@/components/admin-ui";

async function saveTemplates(fd: FormData) {
  "use server";
  const v = await requireStaff("whatsapp.manage");
  const cur = await getSetting("whatsapp");
  const t = (k: string, max = 1000) => str(fd.get(k), max) || (cur as Record<string, unknown>)[k] as string;
  const support = str(fd.get("supportNumber"), 20);
  if (support && !normalizeMobile(support)) redirect("/admin/whatsapp?err=Enter+a+valid+10-digit+WhatsApp+number");
  await saveSetting("whatsapp", {
    supportNumber: support ? normalizeMobile(support)! : "", greeting: t("greeting", 300), orderTemplate: t("orderTemplate"), statusTemplate: t("statusTemplate"),
    quoteTemplate: t("quoteTemplate"), catalogueTemplate: t("catalogueTemplate"), sendAutomatically: bool(fd.get("sendAutomatically")),
  });
  await audit(v.user.id, "settings.whatsapp", "Setting", "whatsapp");
  redirect("/admin/whatsapp?ok=WhatsApp+settings+saved");
}

async function testSend(fd: FormData) {
  "use server";
  const v = await requireStaff("whatsapp.manage");
  const to = normalizeMobile(fd.get("to"));
  if (!to) redirect("/admin/whatsapp?err=Enter+a+valid+mobile+number");
  const r = await sendWhatsApp(to, str(fd.get("text"), 1000) || "Test message from Sova Mart.");
  await audit(v.user.id, "whatsapp.test", "Setting", "whatsapp", { sent: r.sent });
  if (r.sent) redirect(`/admin/whatsapp?ok=${encodeURIComponent(`Sent (message id ${r.id}).`)}`);
  if (r.reason !== "WhatsApp Cloud API is not configured") redirect(`/admin/whatsapp?err=${encodeURIComponent(`Cloud API error: ${r.reason}`)}`);
  redirect(r.link);
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaff("whatsapp.manage");
  const sp = await searchParams;
  const [wa, business] = await Promise.all([getSetting("whatsapp"), getSetting("business")]);
  const since = new Date(Date.now() - 30 * 86400000);
  const [clicks, waOrders, sentLog] = await Promise.all([
    prisma.activityEvent.count({ where: { type: "WHATSAPP_CLICK", createdAt: { gte: since } } }),
    prisma.order.count({ where: { source: "WHATSAPP", createdAt: { gte: since } } }),
    prisma.auditLog.findMany({ where: { action: { startsWith: "whatsapp." } }, orderBy: { createdAt: "desc" }, take: 15, include: { user: { select: { name: true } } } }),
  ]);
  const cloud = isCloudApiConfigured();
  return (
    <div>
      <PageHead title="WhatsApp" sub="Click-to-chat ordering works out of the box. Automatic messages need the WhatsApp Business Cloud API (Meta)." />
      <Flash sp={sp} />
      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className={`card p-4 ${cloud ? "border-emerald-300" : "border-amber-300"}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cloud API</p>
          <p className={`mt-1 text-lg font-extrabold ${cloud ? "text-emerald-700" : "text-amber-700"}`}>{cloud ? "Configured" : "Not configured"}</p>
          <p className="text-xs text-slate-500">{cloud ? "Messages can be sent automatically." : "Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server. Until then every button opens WhatsApp with a ready message — nothing is sent automatically."}</p>
        </div>
        <Stat label="WhatsApp clicks (30 days)" value={clicks} hint="Consented visitors only" />
        <Stat label="WhatsApp orders (30 days)" value={waOrders} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Section title="Numbers & message templates" className="lg:col-span-2">
          <form action={saveTemplates} className="space-y-3">
            <p className="text-sm text-slate-600">Orders and enquiries from the website are sent to the business WhatsApp number <b>{business.whatsapp || "(not set — Settings → Business)"}</b>.</p>
            <Field name="supportNumber" label="Support number for the floating chat button (optional)" defaultValue={wa.supportNumber} hint="Defaults to the business WhatsApp number." />
            <Field name="greeting" label="Floating button greeting" defaultValue={wa.greeting} />
            <Field name="orderTemplate" label="Order confirmation" type="textarea" defaultValue={wa.orderTemplate} hint="Placeholders: {name} {number} {total} {link}" />
            <Field name="statusTemplate" label="Order status update" type="textarea" defaultValue={wa.statusTemplate} hint="{name} {number} {status} {total} {link}" />
            <Field name="quoteTemplate" label="Quotation" type="textarea" defaultValue={wa.quoteTemplate} hint="{name} {number} {total} {validUntil} {link}" />
            <Field name="catalogueTemplate" label="Catalogue share" type="textarea" defaultValue={wa.catalogueTemplate} hint="{catalogue} {link}" />
            <Check name="sendAutomatically" label="Send order confirmations automatically after checkout (Cloud API only)" defaultChecked={wa.sendAutomatically} />
            <button className="btn-primary btn-sm">Save</button>
          </form>
        </Section>
        <div className="space-y-5">
          <Section title="Test">
            <form action={testSend} className="space-y-3">
              <Field name="to" label="Mobile" required />
              <Field name="text" label="Message" type="textarea" defaultValue="Test message from Sova Mart." />
              <button className="btn-primary btn-sm">{cloud ? "Send test" : "Open in WhatsApp"}</button>
            </form>
            {business.whatsapp && <a className="mt-3 inline-block text-xs text-brand underline" target="_blank" rel="noopener" href={waLink(business.whatsapp, wa.greeting)}>Preview the customer chat link</a>}
          </Section>
          <Section title="Recent messages">
            <ul className="space-y-1 text-xs">
              {sentLog.map((l) => {
                const d = l.details as { sent?: boolean } | null;
                return <li key={l.id}>{l.action.replace("whatsapp.", "")} · {d?.sent ? <span className="text-emerald-700">sent via API</span> : <span className="text-slate-500">opened click-to-chat</span>} · {l.user?.name}</li>;
              })}
              {sentLog.length === 0 && <li className="text-slate-500">None yet.</li>}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
