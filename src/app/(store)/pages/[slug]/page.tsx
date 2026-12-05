import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { renderMarkdown } from "@/lib/markdown";

type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await prisma.page.findUnique({ where: { slug: (await params).slug } });
  if (!p || !p.isPublished) return {};
  return { title: p.seoTitle || p.title, description: p.seoDescription || undefined, alternates: { canonical: `/pages/${p.slug}` } };
}

export default async function Page({ params }: P) {
  const p = await prisma.page.findUnique({ where: { slug: (await params).slug } });
  if (!p || !p.isPublished) notFound();
  return (
    <article className="container-x max-w-3xl py-10">
      <h1 className="mb-6 text-3xl font-extrabold text-slate-900">{p.title}</h1>
      <div className="prose-sm text-slate-700" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.content) }} />
    </article>
  );
}
