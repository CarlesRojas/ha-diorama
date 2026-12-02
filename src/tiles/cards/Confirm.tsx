import type { TileEnv } from '#/tiles/actions.ts'
import type { TileConfig } from '#/tiles/host.tsx'
import { Tile } from '#/tiles/Tile.tsx'
import type { EntityState } from '#/types.ts'
import { useConfirm } from '#/tiles/twice.ts'
import type { ComponentProps } from 'react'

type Props = {
  env: TileEnv
  config: TileConfig
  entity: EntityState | undefined
  // Lit, as the tile is at rest.
  on: boolean
  fading?: boolean
  state: string
  // Under the name while it waits for the second tap.
  prompt: string
  // Sent on the second tap.
  onConfirm: () => void
  // How much of it is lit while it is on, see useConfirm.
  level?: number
} & Pick<
  ComponentProps<typeof Tile>,
  'accent' | 'glow' | 'glowFrom' | 'role' | 'toggles' | 'controls' | 'unknownIsUnavailable'
>

// A tile that only acts on a second tap, so a stray one never does, see
// useConfirm. Past the lit part it shows the tile as it is. Buttons in its
// corner, like a vacuum's dock, still act on one press: only the tap on the
// tile itself waits for a second.
export function ConfirmTile({
  env,
  config,
  entity,
  on,
  fading,
  state,
  prompt,
  onConfirm,
  controls,
  level,
  ...look
}: Props) {
  const { lit, waiting, shown, step, tap } = useConfirm(on, onConfirm, level)
  const said = waiting ? prompt : state
  return (
    <div className="dio-fill dio-confirm" data-step={step} data-fading={fading || undefined}>
      <Tile
        env={env}
        config={config}
        entity={entity}
        // Under a lit part that stops short, the rest of it looks off.
        active={shown && !waiting && (level ?? 100) >= 100}
        fading={fading}
        state={said}
        onTap={tap}
        controls={controls}
        {...look}
      />
      <div ref={lit} className="dio-fill-lit" inert>
        <Tile env={env} config={config} entity={entity} active state={said} controls={controls} {...look} />
      </div>
    </div>
  )
}
