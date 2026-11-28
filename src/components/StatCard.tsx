"use client";

import type { StatCardProps } from "@/types";

const colorMap: Record<string, string> = {
  blue: "text-[var(--color-primary)] bg-[var(--color-primary-light)]",
  orange: "text-[var(--color-ink)] bg-[var(--color-sky)]/40",
  teal: "text-[var(--color-success)] bg-[var(--color-success-soft)]",
  green: "text-[var(--color-ink)] bg-[var(--color-sage)]/30",
};

export default function StatCard({ icon, title, value, trend, color }: StatCardProps) {
  return (
    <div className="bg-white rounded-[2rem] p-7 md:p-8 border border-[var(--color-neutral-soft)] shadow-[0_8px_40px_rgba(0,0,0,0.02)] flex items-center gap-6 hover:shadow-[0_12px_50px_rgba(0,0,0,0.04)] transition-all transform hover:-translate-y-1">
      <div className={`w-16 h-16 rounded-[1.25rem] flex items-center justify-center ${colorMap[color]}`}>
        {icon}
      </div>
      <div>
        <h4 className="text-[var(--color-muted)] text-[15px] font-light mb-1">{title}</h4>
        <div className="text-3xl font-light text-[var(--color-ink)]">{value}</div>
        <p className="text-xs text-[var(--color-muted)] mt-2 font-light italic">{trend}</p>
      </div>
    </div>
  );
}
