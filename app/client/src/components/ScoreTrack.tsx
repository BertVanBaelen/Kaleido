import type { CSSProperties } from 'react';
import { scoreColor } from '../journal';

// Decorative: the status list next to it names every status and score.
export default function ScoreTrack({ scores }: { scores: number[] }) {
  return (
    <div className="score-track" aria-hidden="true">
      {scores.map((score, index) => (
        <span
          key={index}
          className="score-dot"
          style={{ '--score': score, background: scoreColor(score) } as CSSProperties}
        />
      ))}
    </div>
  );
}
