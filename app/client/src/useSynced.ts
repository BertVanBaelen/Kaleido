import { useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useEffect, useRef } from 'react';
import { onChanged, sync } from './offline';

// Syncs when the page opens, and reloads it when something it shows changed. A hidden page loads again
// when it is entered.
export function useSynced(reload: () => void) {
  const shown = useRef(false);
  const latest = useRef(reload);
  latest.current = reload;
  useIonViewWillEnter(() => {
    shown.current = true;
    void sync();
  });
  useIonViewWillLeave(() => {
    shown.current = false;
  });
  useEffect(
    () =>
      onChanged(() => {
        if (shown.current) latest.current();
      }),
    [],
  );
}
