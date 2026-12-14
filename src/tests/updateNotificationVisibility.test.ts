import assert from 'node:assert/strict';
import { shouldShowUpdateNotification } from '../utils/updateNotificationVisibility.js';

const available = {
  updateAvailable: true,
  sessionDismissed: false,
  isOfflineFallback: false,
};

assert.equal(shouldShowUpdateNotification(available), true, 'a fresh online update should be visible');
assert.equal(
  shouldShowUpdateNotification({ ...available, sessionDismissed: true }),
  false,
  'a deferred update must not keep showing the header notification'
);
assert.equal(
  shouldShowUpdateNotification({ ...available, isOfflineFallback: true }),
  false,
  'an offline fallback must not present an actionable update notification'
);
assert.equal(
  shouldShowUpdateNotification({ ...available, updateAvailable: false }),
  false,
  'the notification must be hidden when no update is available'
);
assert.equal(shouldShowUpdateNotification(null), false, 'an uninitialized updater must not show a notification');

console.log('PASS: update notification visibility respects availability, deferral, and offline fallback.');
