// How long the Diorama widgets take to fade out, and to fade in, in
// milliseconds: the side panel's tiles from one room to the next, and the
// Tap again note over a piece in 3D.
export const FADE_OUT_MS = 140
export const FADE_IN_MS = 220

// Whether the person asked their system for less motion, which skips the
// fades.
export const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
