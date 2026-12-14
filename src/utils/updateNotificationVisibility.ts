import type { UpdaterState } from '../types';

/**
 * The update bell is visible only while an update can be acted on in this session.
 * A deferred update stays available in updater settings, but must not keep nagging
 * the user through the global header or an offline fallback state.
 */
export function shouldShowUpdateNotification(
  state: Pick<UpdaterState, 'updateAvailable' | 'sessionDismissed' | 'isOfflineFallback'> | null | undefined
): boolean {
  return Boolean(
    state?.updateAvailable &&
    !state.sessionDismissed &&
    !state.isOfflineFallback
  );
}
