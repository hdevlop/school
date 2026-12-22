/**
 * The longest edge, in pixels, a stored photo keeps. A bus photo fills a
 * card the width of a third of the screen; a staff photo is an avatar. A
 * phone photo of 4000 px and several MB becomes about 100 to 200 KB.
 * The browser shrinks to these before uploading, as a convenience; the
 * server shrinks again and decides what is stored.
 */
export const PHOTO_MAX_EDGE = {
  vehicle: 1280,
  staff: 640,
} as const;

export type PhotoKind = keyof typeof PHOTO_MAX_EDGE;
