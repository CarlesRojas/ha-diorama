import { addStyles, injectProperties } from '#/host.tsx'
import { FADE_IN_MS, FADE_OUT_MS, stillMotion } from '#/tiles/fade.ts'
import tilesCss from '#/tiles/tiles.css?inline'
import { runConfirm } from '#/tiles/twice.ts'

// The note over a piece in 3D whose device takes two taps, once the first
// has landed: a small widget of the card's own, a two tap tile in all but
// size, built from the same styles. It says what the second tap will do,
// lights half of itself and runs back to nothing over the time the second
// tap has, as the widget does. It fades in when it shows and out when it
// goes, unless the system asks for less motion.

export const TAP_AGAIN_TAG = 'dio-tap-again'

const MARKUP = `
  <div class="dio-fill dio-confirm dio-tap-again" data-step="1">
    <div class="dio-tap-again-blur"></div>
    <div class="dio-tile"><div class="dio-text"><div class="dio-name"></div></div></div>
    <div class="dio-fill-lit" inert>
      <div class="dio-tile" data-active><div class="dio-text"><div class="dio-name"></div></div></div>
    </div>
  </div>
`

export class TapAgainElement extends HTMLElement {
  private lit: HTMLElement
  private glass: HTMLElement
  private frost: HTMLElement
  private names: HTMLElement[]
  private stop: (() => void) | null = null
  private fades: Animation[] = []

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    injectProperties(tilesCss, 'diorama-tiles-properties')
    addStyles(root, tilesCss)
    root.innerHTML = MARKUP
    this.lit = root.querySelector('.dio-fill-lit')!
    this.glass = root.querySelector('.dio-fill > .dio-tile')!
    this.frost = root.querySelector('.dio-tap-again-blur')!
    this.names = [...root.querySelectorAll<HTMLElement>('.dio-name')]
  }

  // A custom element may not give itself attributes while it is built, or
  // the browser refuses to make it, so they wait until it is on the page.
  connectedCallback() {
    this.setAttribute('role', 'status')
  }

  // Shows `prompt` and starts the wait over, on a light dashboard or a dark
  // one.
  show(prompt: string, light: boolean) {
    for (const name of this.names) name.textContent = prompt
    this.toggleAttribute('data-light', light)
    this.stop?.()
    this.stop = runConfirm(this.lit, false, () => (this.stop = null))
    this.fade([0, 1], ['translateY(6px)', 'none'], FADE_IN_MS, 'ease-out')
  }

  // Fades the note in or out. The glass and the lit part fade each on their
  // own rather than the whole note: a note that is only partly there itself
  // could not blur the home behind its glass, which would then snap in at
  // the end of the fade.
  private fade(opacity: [number, number], transform: [string, string], duration: number, easing: string) {
    for (const fade of this.fades) fade.cancel()
    this.fades = []
    if (stillMotion()) return
    const timing = { duration, easing, fill: 'forwards' as const }
    this.fades = [
      ...[this.frost, this.glass, this.lit].map(layer => layer.animate({ opacity }, timing)),
      this.animate({ transform }, timing),
    ]
    // Once in, nothing is left over the note's own look.
    if (opacity[1] === 1) this.fades[0].onfinish = () => this.fades.forEach(fade => fade.cancel())
  }

  // Fades out and takes itself off the page.
  hide() {
    this.stop?.()
    this.stop = null
    if (stillMotion() || !this.isConnected) return this.remove()
    this.fade([1, 0], ['none', 'translateY(6px)'], FADE_OUT_MS, 'ease-in')
    this.fades[0].onfinish = () => this.remove()
  }

  disconnectedCallback() {
    this.stop?.()
    this.stop = null
  }
}

// A new note, or null if the browser could not make one, so a note that
// fails never takes the 3D view down with it.
export function tapAgainElement(): TapAgainElement | null {
  try {
    if (!customElements.get(TAP_AGAIN_TAG)) customElements.define(TAP_AGAIN_TAG, TapAgainElement)
    const el = document.createElement(TAP_AGAIN_TAG)
    return el instanceof TapAgainElement ? el : null
  } catch (error) {
    console.error('Diorama: the Tap again note could not be made', error)
    return null
  }
}
