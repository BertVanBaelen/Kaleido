import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { BloomingTulip } from './TulipToast';

// The tulip has this long to open and close, then draws together into a pearl. motion.css has the
// same durations.
const openMs = 2800;
const foldMs = 450;
const flightMs = 750;
// A day that never arrives must not keep the screen covered.
const giveUpMs = 8000;

interface Props {
  message: string;
  color: string;
  // The day is on screen with its log.
  ready: boolean;
  // The circle the pearl lands in.
  target: () => Element | null | undefined;
  onDone: () => void;
}

// Over the whole screen: a tulip opens with its middle petal in the status colour, closes, draws
// together into a pearl of that petal, and the pearl goes to its day. A tap skips.
export default function TulipBloom({ message, color, ready, target, onDone }: Props) {
  const [announced, setAnnounced] = useState(false);
  const [opened, setOpened] = useState(false);
  const [flying, setFlying] = useState(false);
  const pearl = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // Screen readers only read what appears in a status region that is already there.
    const announce = setTimeout(() => {
      setAnnounced(true);
    }, 100);
    const open = setTimeout(() => {
      setOpened(true);
    }, openMs);
    const giveUp = setTimeout(onDone, giveUpMs);
    return () => {
      clearTimeout(announce);
      clearTimeout(open);
      clearTimeout(giveUp);
    };
  }, []);

  useEffect(() => {
    if (!opened || !ready) return;
    let flight: Animation | undefined;
    const timer = setTimeout(() => {
      const circle = target();
      const bead = pearl.current;
      if (!circle || !bead) {
        onDone();
        return;
      }
      // On a short screen the day may be under the dock.
      circle.closest('button')?.scrollIntoView({ block: 'nearest' });
      const from = bead.getBoundingClientRect();
      const to = circle.getBoundingClientRect();
      const x = to.x + to.width / 2 - (from.x + from.width / 2);
      const y = to.y + to.height / 2 - (from.y + from.height / 2);
      const scale = to.width / from.width;
      const at = (dx: number, dy: number, size: number) =>
        `translate(${String(dx)}px, ${String(dy)}px) scale(${String(size)})`;
      setFlying(true);
      flight = bead.animate(
        [
          { transform: 'none' },
          { transform: at(x / 2, y / 2 - 70, (1 + scale) / 2), offset: 0.5 },
          { transform: at(x, y, scale) },
        ],
        { duration: flightMs, easing: 'cubic-bezier(0.45, 0, 0.35, 1)', fill: 'forwards' },
      );
      flight.onfinish = onDone;
    }, foldMs);
    return () => {
      clearTimeout(timer);
      flight?.cancel();
    };
  }, [opened, ready]);

  const classes = ['tulip-bloom'];
  if (opened) classes.push('is-opened');
  if (flying) classes.push('is-flying');

  return createPortal(
    <div
      className={classes.join(' ')}
      style={{ '--swatch': color } as CSSProperties}
      onClick={onDone}
    >
      <div className="tulip-bloom-back" />
      <div className="tulip-bloom-flower" aria-hidden="true">
        <BloomingTulip middle={color} />
      </div>
      <p className="tulip-bloom-message" aria-hidden="true">
        {message}
      </p>
      <span ref={pearl} className="tulip-bloom-pearl" aria-hidden="true">
        <span className="w-bead" />
      </span>
      <p className="visually-hidden" role="status">
        {announced && message}
      </p>
    </div>,
    document.body,
  );
}
