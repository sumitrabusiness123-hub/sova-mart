import { requireStaff } from "@/lib/auth";
import { Flash, PageHead, Section } from "@/components/admin-ui";
import { bulkImagesAction } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaff("products.edit");
  return (
    <div className="max-w-3xl space-y-4">
      <PageHead title="Bulk image upload" sub="Upload up to 200 photos at once. Each file is matched to a product by its file name." />
      <Flash sp={await searchParams} />
      <Section title="Upload">
        <form action={bulkImagesAction} className="space-y-3">
          <input type="file" name="files" multiple accept="image/*" required className="text-sm" />
          <button className="btn-primary">Upload images</button>
        </form>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Name files after the product SKU: <code>TS-001.jpg</code>, <code>TS-001-2.jpg</code>, <code>TS-001_back.png</code>.</li>
          <li>Images are resized to max 1600 px, compressed to WebP and stripped of location metadata.</li>
          <li>JPG, PNG, WebP and GIF up to 10 MB each. Total upload up to 25 MB per batch.</li>
        </ul>
      </Section>
    </div>
  );
}
