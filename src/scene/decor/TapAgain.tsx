import { FADE_OUT_MS, stillMotion } from '#/tiles/fade.ts'
import { tapAgainElement, type TapAgainElement } from '#/tiles/tapAgain.ts'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Box3, Vector3, type Object3D } from 'three'

// How far above the top of the piece the middle of the note floats, in
// meters.
const GAP = 0.15

// The least room kept between the note and the edge of the view, in pixels.
const EDGE = 8

const box = new Box3()
const at = new Vector3()

type Props = {
  item: string
  prompt: string
  light: boolean
  // The wait is over: the note fades out, then says it is gone.
  leaving: boolean
  onGone: () => void
  // A tap on the note, which is the second tap.
  onTap: () => void
}

// The Tap again note over a piece whose device takes two taps, see
// src/tiles/tapAgain.ts, laid over the canvas in the page and kept over the
// top of the piece as the camera turns or the piece moves, like a robot
// vacuum on its round. The element is the card's own to add and take away,
// so it never outlives the wait or the card.
export default function TapAgain({ item, prompt, light, leaving, onGone, onTap }: Props) {
  const scene = useThree(state => state.scene)
  const camera = useThree(state => state.camera)
  const gl = useThree(state => state.gl)
  const size = useThree(state => state.size)
  const invalidate = useThree(state => state.invalidate)
  const note = useRef<TapAgainElement | null>(null)
  // The piece, and how far its top stands over where it stands, found once:
  // the size of a piece does not change in the few seconds this shows.
  const target = useRef<{ piece: Object3D; rise: number } | null>(null)

  // What the note is told to do, kept fresh without building it again.
  const gone = useRef(onGone)
  const tapped = useRef(onTap)
  useEffect(() => {
    gone.current = onGone
    tapped.current = onTap
  })

  useLayoutEffect(() => {
    const host = gl.domElement.parentElement
    if (!host) return
    const el = tapAgainElement()
    if (!el) return
    Object.assign(el.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      height: 'auto',
      translate: '-50% -50%',
      zIndex: '20',
      visibility: 'hidden',
    })
    // A tap on the note is the second tap. It is kept from the canvas and
    // the camera under it, which would take it for a press on the home.
    const keep = (e: Event) => e.stopPropagation()
    const tap = (e: MouseEvent) => {
      e.stopPropagation()
      if (e.button === 0) tapped.current()
    }
    el.addEventListener('pointerdown', keep)
    el.addEventListener('pointerup', keep)
    el.addEventListener('click', tap)
    host.appendChild(el)
    note.current = el
    const piece = scene.getObjectByName(`decoration:${item}`)
    if (piece) {
      box.setFromObject(piece)
      piece.getWorldPosition(at)
      target.current = { piece, rise: box.isEmpty() ? 0.5 : box.max.y - at.y + GAP }
    }
    // Only drawn on demand, so the note needs a frame to find its place.
    invalidate()
    return () => {
      el.removeEventListener('pointerdown', keep)
      el.removeEventListener('pointerup', keep)
      el.removeEventListener('click', tap)
      note.current = null
      target.current = null
      el.remove()
    }
  }, [gl, scene, item, invalidate])

  useEffect(() => {
    note.current?.show(prompt, light)
  }, [prompt, light])

  useEffect(() => {
    if (!leaving) return
    // On its way out it takes no taps, which go to the home again.
    if (note.current) note.current.style.pointerEvents = 'none'
    note.current?.hide()
    const timer = setTimeout(() => gone.current(), stillMotion() ? 0 : FADE_OUT_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  // Over the top of the piece, wherever it is now, and out of sight while
  // the piece is behind the camera.
  useFrame(() => {
    const el = note.current
    const found = target.current
    if (!el || !found) return
    found.piece.getWorldPosition(at)
    at.y += found.rise
    at.project(camera)
    const behind = at.z > 1
    el.style.visibility = behind ? 'hidden' : 'visible'
    // Kept whole inside the view, for a piece near its edge, as on a phone.
    const halfW = el.offsetWidth / 2 + EDGE
    const halfH = el.offsetHeight / 2 + EDGE
    const x = ((at.x + 1) / 2) * size.width
    const y = ((1 - at.y) / 2) * size.height
    el.style.left = `${Math.min(Math.max(x, halfW), Math.max(halfW, size.width - halfW))}px`
    el.style.top = `${Math.min(Math.max(y, halfH), Math.max(halfH, size.height - halfH))}px`
  })

  return null
}
