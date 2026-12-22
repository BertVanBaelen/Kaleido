import { useLayoutEffect, useRef, type RefObject } from 'react';

// On short screens the dock scrolls with the page, so a change above it would move it. Call the
// returned function right before such a change: the next tap then still lands on the same button.
export function useHeldPlace(
  content: RefObject<HTMLIonContentElement | null>,
  element: RefObject<HTMLElement | null>,
): () => void {
  const heldTop = useRef<number>(undefined);

  // After every render, and before it is painted: scrolls the held element back to its place.
  useLayoutEffect(() => {
    const top = heldTop.current;
    heldTop.current = undefined;
    if (top === undefined || !element.current) return;
    const moved = element.current.getBoundingClientRect().top - top;
    if (moved !== 0) void content.current?.scrollByPoint(0, moved, 0);
  });

  return () => {
    const box = element.current?.getBoundingClientRect();
    if (box?.height && box.top < window.innerHeight && box.bottom > 0) heldTop.current = box.top;
  };
}
