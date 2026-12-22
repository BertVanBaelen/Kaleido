import { useEffect, useState } from 'react';

// The class for a page's container while its blocks rise in; empty again once they have.
export function useEntrance(): string {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setEntering(false);
    }, 1200);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return entering ? 'is-entering' : '';
}
