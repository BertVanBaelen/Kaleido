import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { sparklePath } from './Sparkles';

// As long as the animations in motion.css.
const toastMs = 3400;

const sparkles = [
  { left: -10, top: -2, size: 15, color: '#F6E0A0' },
  { left: 44, top: -6, size: 12, color: '#F2C4CE' },
  { left: 52, top: 34, size: 10, color: '#FFFFFF' },
  { left: -14, top: 32, size: 10, color: '#BFD8E8' },
];

// The tulip that grows and opens, with its sparkles.
export function BloomingTulip({ middle = '#E899A8' }: { middle?: string }) {
  return (
    <span className="tulip-toast-flower">
      <svg width="52" height="65" viewBox="14 8 72 90">
        <g className="w-tulip-grow" stroke="#7E3D55" strokeWidth="2.8" strokeLinejoin="round">
          <path d="M50 68V91" stroke="#8FB291" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M50 84C60 80 68 82 73 73C68 86 59 91 50 89Z" fill="#8FB291" />
          <path
            className="w-petal-left"
            d="M29 25C38 30 47 41 50 69C33 66 24 47 29 25Z"
            fill="#F6E0A0"
          />
          <path
            className="w-petal-right"
            d="M71 25C62 30 53 41 50 69C67 66 76 47 71 25Z"
            fill="#A9D0B2"
          />
          <g className="w-petal-middle">
            <path d="M50 17C61 29 63 50 50 69C37 50 39 29 50 17Z" style={{ fill: middle }} />
            <path
              d="M45 30C43 38 44 46 46 52"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
              opacity=".85"
            />
          </g>
        </g>
      </svg>
      {sparkles.map(({ left, top, size, color }, index) => (
        <svg
          key={color}
          className="w-tulip-sparkle"
          style={{ left, top, animationDelay: `${String(index * 80)}ms` }}
          width={size}
          height={size}
          viewBox="0 0 24 24"
        >
          <path d={sparklePath} fill={color} />
        </svg>
      ))}
    </span>
  );
}

interface Props {
  message: string;
  // Keep it the same function between renders: a new one starts the time again.
  onDone: () => void;
}

// "Sleep logged", with a tulip that grows and opens. It lives in the body, so it plays on, and
// only once, when Ionic hides the page.
export default function TulipToast({ message, onDone }: Props) {
  const [announced, setAnnounced] = useState(false);
  useEffect(() => {
    // Screen readers only read what appears in a status region that is already there.
    const announce = setTimeout(() => {
      setAnnounced(true);
    }, 100);
    const done = setTimeout(onDone, toastMs);
    return () => {
      clearTimeout(announce);
      clearTimeout(done);
    };
  }, [onDone]);

  return createPortal(
    <div className="tulip-toast" role="status">
      <div className="tulip-toast-card" aria-hidden="true">
        <BloomingTulip />
        <span className="tulip-toast-message">{message}</span>
      </div>
      {announced && <span className="visually-hidden">{message}</span>}
    </div>,
    document.body,
  );
}
