import { getMessages } from '../i18n';

// Backwards-compatible re-export backed by messages/en.json.
export const publicFormMessages = getMessages('en').leadForm;
