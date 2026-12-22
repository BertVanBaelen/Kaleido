import { useId } from 'react';
import { sparklePath } from './Sparkles';

// Decorative, and the same drawing as public/icon.svg, with a star that twinkles.
export default function Tulip({ size, className }: { size: number; className?: string }) {
  const paper = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={paper} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1DC" />
          <stop offset="1" stopColor="#F2D6BE" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="98"
        height="98"
        rx="21.5"
        fill={`url(#${paper})`}
        stroke="#E2C9AC"
        strokeWidth="2"
      />
      <path d="M50 68V91" stroke="#8FB291" strokeWidth="5" strokeLinecap="round" />
      <g stroke="#7E3D55" strokeWidth="2.6" strokeLinejoin="round">
        <path d="M50 84C60 80 68 82 73 73C68 86 59 91 50 89Z" fill="#8FB291" strokeWidth="2.2" />
        <path d="M29 25C38 30 47 41 50 69C33 66 24 47 29 25Z" fill="#F6E0A0" />
        <path d="M71 25C62 30 53 41 50 69C67 66 76 47 71 25Z" fill="#A9D0B2" />
        <path d="M50 17C61 29 63 50 50 69C37 50 39 29 50 17Z" fill="#E899A8" />
      </g>
      <path
        d="M45 30C43 38 44 46 46 52"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity=".8"
      />
      <g transform="translate(74 14) scale(0.36)">
        <path className="w-twinkle" d={sparklePath} fill="#C99A3E" />
      </g>
    </svg>
  );
}
