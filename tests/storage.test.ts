import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FILE_SIZE, storagePath, validateAttachment } from '../src/lib/storage';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://review.supabase.co';
test('legacy raw paths and public URLs resolve to the private storage object', () => {
  assert.deepEqual(storagePath('patient/x.pdf'), { bucket: 'historial', path: 'patient/x.pdf' });
  assert.deepEqual(storagePath('https://review.supabase.co/storage/v1/object/public/historial/patient/x.pdf'), { bucket: 'historial', path: 'patient/x.pdf' });
  assert.deepEqual(storagePath('https://review.supabase.co/storage/v1/object/sign/historial/patient/x.pdf?token=expired'), { bucket: 'historial', path: 'patient/x.pdf' });
  assert.equal(storagePath('https://another-site.test/storage/v1/object/public/historial/x.pdf'), null);
});
test('invalid, empty, oversized and executable attachments cannot be uploaded', () => {
  assert.doesNotThrow(() => validateAttachment({ type: 'application/pdf', size: MAX_FILE_SIZE }));
  assert.throws(() => validateAttachment({ type: 'application/pdf', size: MAX_FILE_SIZE + 1 }));
  assert.throws(() => validateAttachment({ type: 'application/pdf', size: 0 }));
  assert.throws(() => validateAttachment({ type: 'image/svg+xml', size: 100 }));
  assert.throws(() => validateAttachment({ type: 'text/html', size: 100 }));
});
