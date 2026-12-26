interface KertexLogoProps {
  size?: number;
  className?: string;
}

export function KertexLogo({ size = 28, className = "" }: KertexLogoProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#0a0a0c] ring-1 ring-white/15 dark:ring-white/20 ${className}`}
      aria-hidden="true"
    >
      <img
        src="/images/kestrel_3d_logo.jpg"
        alt="Kertex"
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full scale-[1.35] object-cover select-none"
      />
    </span>
  );
}
