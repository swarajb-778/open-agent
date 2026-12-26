import { useCallback, useEffect, useRef } from 'react';

const MARKER = '(1) ';

const addMarker = () => {
  if (!document.title.startsWith(MARKER)) document.title = `${MARKER}${document.title}`;
};

const removeMarker = () => {
  if (document.title.startsWith(MARKER)) document.title = document.title.slice(MARKER.length);
};

const useBackgroundDoneTitle = (pageTitle?: string) => {
  const mounted = useRef(false);
  const unread = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        unread.current = false;
        removeMarker();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      removeMarker();
    };
  }, []);

  // Put the marker back when the page title changes, for example when a new chat gets its name.
  useEffect(() => {
    if (unread.current) addMarker();
  }, [pageTitle]);

  return useCallback(() => {
    if (mounted.current && document.visibilityState === 'hidden') {
      unread.current = true;
      addMarker();
    }
  }, []);
};

export default useBackgroundDoneTitle;