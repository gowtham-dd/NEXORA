export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  dark = false,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  align?: "center" | "left";
  dark?: boolean;
}) {
  const a = align === "center" ? "mx-auto text-center" : "";
  return (
    <div className={`max-w-2xl ${a}`}>
      <p className={`font-mono text-[11px] uppercase tracking-[0.2em] ${dark ? "text-brand-300" : "text-brand-600"}`}>{eyebrow}</p>
      <h2 className={`mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.05] ${dark ? "text-paper" : "text-ink-900"}`}>
        {title}
      </h2>
      {description && <p className={`mt-4 text-base leading-relaxed sm:text-lg ${dark ? "text-stone-400" : "text-ink-500"}`}>{description}</p>}
    </div>
  );
}
