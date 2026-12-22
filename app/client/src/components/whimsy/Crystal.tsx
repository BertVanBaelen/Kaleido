import { useId } from 'react';

// Decorative. Its string runs on far above the drawing, so it can hang from beyond the header.
export default function Crystal() {
  const glass = useId();
  return (
    <svg className="w-crystal" width="70" height="155" viewBox="0 0 70 155" aria-hidden="true">
      <defs>
        <linearGradient id={glass} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF4D6" />
          <stop offset="0.55" stopColor="#CDBFE6" />
          <stop offset="1" stopColor="#BFD8E8" />
        </linearGradient>
      </defs>
      <g className="w-sway">
        <path d="M35 -100V82" stroke="#C99A3E" strokeWidth="1.6" />
        <circle cx="35" cy="74" r="3.4" fill="#C99A3E" />
        <path
          d="M35 82L55.4 107.5L35 149.2L14.6 107.5Z"
          fill={`url(#${glass})`}
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M14.6 107.5H55.4" stroke="#FFFFFF" strokeWidth="1.3" opacity=".9" />
        <path d="M35 82L27.2 107.5L35 149.2L42.8 107.5Z" fill="#FFFFFF" opacity=".42" />
        <path d="M35 82L55.4 107.5H42.8Z" fill="#F2C4CE" opacity=".7" />
        <path d="M35 149.2L14.6 107.5H27.2Z" fill="#BFD8E8" opacity=".85" />
      </g>
    </svg>
  );
}
