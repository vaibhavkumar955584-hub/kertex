interface KertexLogoProps {
  size?: number;
  className?: string;
  "aria-hidden"?: boolean;
}

export function KertexLogo({
  size = 26,
  className = "",
  "aria-hidden": ariaHidden = true,
}: KertexLogoProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] bg-[#0b0816] ring-1 ring-white/15 ${className}`}
      aria-hidden={ariaHidden}
    >
      <img
        src="/images/kestrel_logo.jpg"
        alt={ariaHidden ? "" : "Kertex"}
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full scale-[1.82] select-none object-cover"
      />
    </span>
  );
}
