import Link from "next/link";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1c1917" />
      {/* database stack becoming a voice wave; the centre bar is the signal */}
      <rect x="7" y="13" width="2.6" height="6" rx="1.3" fill="#faf9f6" opacity="0.55" />
      <rect x="11.4" y="10" width="2.6" height="12" rx="1.3" fill="#faf9f6" />
      <rect x="15.8" y="6.5" width="2.6" height="19" rx="1.3" fill="#ea5a1f" />
      <rect x="20.2" y="10" width="2.6" height="12" rx="1.3" fill="#faf9f6" />
      <rect x="24.6" y="13" width="2.6" height="6" rx="1.3" fill="#faf9f6" opacity="0.55" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5" aria-label="NEXORA home">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[0.14em] text-ink-900">NEXORA</span>
    </Link>
  );
}
