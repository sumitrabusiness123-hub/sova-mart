"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-slate-600">Please try again. If the problem continues, contact us on WhatsApp.</p>
      <button onClick={reset} className="btn-primary mt-6">Try again</button>
    </div>
  );
}
