"use client";
import { useState } from "react";

export function Gallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [i, setI] = useState(0);
  if (images.length === 0)
    return <div className="flex aspect-square items-center justify-center rounded-[var(--radius)] bg-gradient-to-br from-slate-100 to-slate-200 text-7xl font-bold text-slate-400">{name[0]}</div>;
  return (
    <div>
      <div className="overflow-hidden rounded-[var(--radius)] border border-slate-200 bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[i].url} alt={images[i].alt} className="aspect-square w-full object-contain" />
      </div>
      {images.length > 1 && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
          {images.map((im, k) => (
            <button key={im.url} type="button" onClick={() => setI(k)} aria-label={`Image ${k + 1}`}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${k === i ? "border-brand" : "border-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.url} alt="" className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
