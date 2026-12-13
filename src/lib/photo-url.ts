/** Small versions of a photo: 160 px for a picture in a table row, 480 px for a card in a grid. */
export const PHOTO_SIZES = [160, 480] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];

/** The address of a photo's small version. The full one (about 125 KB) is only needed when a photo is opened. */
export const smallPhoto = (url: string, size: PhotoSize) => (url.startsWith("/photos/") ? `${url}?s=${size}` : url);
