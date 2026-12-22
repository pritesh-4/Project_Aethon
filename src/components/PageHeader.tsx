import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="border-b border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 py-6 sm:py-8 font-sans">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-3xl sm:text-4xl font-normal tracking-tight text-[#17202A] font-serif">
          {title}
        </h1>
        <div className="text-sm text-[#56616A] leading-relaxed mt-1 max-w-2xl">{children}</div>
      </div>
    </header>
  );
}
