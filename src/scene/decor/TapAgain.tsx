import { CONFIRM_MS } from '#/tiles/twice.ts'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Box3, Vector3, type Group, type Object3D } from 'three'

// How far above the top of the piece the middle of the pill floats, in
// meters.
const GAP = 0.15

const box = new Box3()
const top = new Vector3()

type Target = { piece: Object3D; rise: number }

// Puts the anchor over the top of the piece, wherever the piece is now.
function place(anchor: Group | null, target: Target | null) {
  if (!anchor?.parent || !target) return
  target.piece.getWorldPosition(top)
  top.y += target.rise
  anchor.position.copy(anchor.parent.worldToLocal(top))
}

// A small pill over a piece whose device takes two taps, once the first has
// landed: Tap again, over a bar that runs out over the time the second has,
// as the half lit widget runs back. It is drawn in the page over the
// canvas, so the piece itself is never drawn again for it, and it follows
// the piece as it moves, like a robot vacuum on its round.
export default function TapAgain({ item, prompt }: { item: string; prompt: string }) {
  const scene = useThree(state => state.scene)
  const invalidate = useThree(state => state.invalidate)
  const anchor = useRef<Group>(null)
  const bar = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  // The piece, and how far its top stands over where it stands, both found
  // once: the size of a piece does not change in the few seconds this shows.
  const target = useRef<Target | null>(null)

  useLayoutEffect(() => {
    const piece = scene.getObjectByName(`decoration:${item}`)
    if (!piece) return
    box.setFromObject(piece)
    piece.getWorldPosition(top)
    const rise = box.isEmpty() ? 0.5 : box.max.y - top.y + GAP
    target.current = { piece, rise }
    place(anchor.current, target.current)
    // Only drawn on demand, so the pill needs a frame to find its place.
    invalidate()
    return () => {
      target.current = null
    }
  }, [scene, item, invalidate])

  useFrame(() => place(anchor.current, target.current))

  // The bar runs out over the wait, and the pill comes up softly.
  useEffect(() => {
    const ran = bar.current?.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
      duration: CONFIRM_MS,
      easing: 'linear',
      fill: 'forwards',
    })
    const rose = pill.current?.animate(
      [
        { opacity: 0, transform: 'translateY(4px) scale(0.92)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
    )
    return () => {
      ran?.cancel()
      rose?.cancel()
    }
  }, [item])

  return (
    <group ref={anchor}>
      <Html center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div
          ref={pill}
          role="status"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            padding: '3px 10px 5px',
            borderRadius: 999,
            background: 'rgba(0, 0, 0, 0.65)',
            color: '#fff',
            font: '600 12px/1.4 Montserrat, system-ui, sans-serif',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            WebkitBackdropFilter: 'blur(8px)',
            backdropFilter: 'blur(8px)',
          }}
        >
          {prompt}
          <div style={{ height: 2, borderRadius: 1, background: 'rgba(255, 255, 255, 0.25)', overflow: 'hidden' }}>
            <div ref={bar} style={{ height: '100%', background: '#fff', transformOrigin: 'left', borderRadius: 1 }} />
          </div>
        </div>
      </Html>
    </group>
  )
}
