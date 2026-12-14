// Mirror the API's limits (lymon-backend image-upload.constants.ts, Property.MAX_MEDIA_ITEMS).
export const ALLOWED_IMAGE_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_GALLERY_ITEMS = 30;
