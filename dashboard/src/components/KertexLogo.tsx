import { useId } from "react";

interface KertexLogoProps {
  size?: number;
  className?: string;
  "aria-hidden"?: boolean;
}

export function KertexLogo({
  size = 26,
  className,
  "aria-hidden": ariaHidden = true,
}: KertexLogoProps) {
  const id = useId();
  const bgGradId = `kertex-bg-${id}`;
  const planeGradId = `kertex-plane-${id}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={ariaHidden}
    >
      <defs>
        <linearGradient
          id={bgGradId}
          x1="4"
          y1="2"
          x2="28"
          y2="30"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient
          id={planeGradId}
          x1="14"
          y1="15"
          x2="24"
          y2="24"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#C7D2FE" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* Rounded square badge */}
      <rect x="1" y="1" width="30" height="30" rx="8" fill={`url(#${bgGradId})`} />
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="7.5"
        stroke="rgba(255,255,255,0.2)"
        strokeWidth="1"
      />

      {/* Geometric K formed by layered deploy planes */}
      {/* Vertical spine */}
      <rect x="8.5" y="7.5" width="3.75" height="17" rx="0.9" fill="#FFFFFF" />

      {/* Lower angled plane (recessed layer) */}
      <path
        d="M14.1 16L17.4 14.3L24 23.6C24.3 24 24 24.5 23.5 24.5H20.3C20 24.5 19.7 24.3 19.5 24.1L14.1 16Z"
        fill={`url(#${planeGradId})`}
      />

      {/* Upper angled plane (foreground deploy layer) */}
      <path
        d="M13.7 16.5L19.6 7.9C19.8 7.7 20.1 7.5 20.4 7.5H23.5C24 7.5 24.3 8 24 8.4L17.3 17.5L13.7 16.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
