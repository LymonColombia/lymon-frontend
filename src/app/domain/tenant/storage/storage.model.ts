import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from '@/domain/tenant/storage/storage.constants';

export type MediaCategory = 'experiences' | 'units' | 'properties';

export interface GetPresignedUrlRequest {
  fileName: string;
  contentType: string;
  fileSize: number;
  category: MediaCategory;
}

export interface GetPresignedUrlResponse {
  presignedUrl: string;
  fileUrl: string;
  key: string;
}

export interface UploadedFile {
  fileUrl: string;
  key: string;
  fileName: string;
  contentType: string;
}

/** One step of an upload: `fraction` goes 0 → 1; `uploaded` arrives once, with the last step. */
export interface UploadProgress {
  fraction: number;
  uploaded: UploadedFile | null;
}

/**
 * A media item the client tracks while editing: the object `key` needed for
 * writes, paired with the public `url` returned by reads for display.
 */
export interface MediaItem {
  key: string;
  url: string;
}

// ponytail: assumes public URL is <host>/<key>; pathname minus leading slash == object key
export const keyFromMediaUrl = (url: string): string => new URL(url).pathname.slice(1);

export type ImageRejection = 'type' | 'size';

/** Why the API would refuse this file as an image, or null when it would take it. */
export function imageRejection(file: File): ImageRejection | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) return 'type';
  return file.size > MAX_IMAGE_BYTES ? 'size' : null;
}
