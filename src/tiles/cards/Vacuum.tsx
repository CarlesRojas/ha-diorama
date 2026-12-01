import { vacuumRound, type RoundEntities } from '#/lib/vacuumRound.ts'
import { callService, type TileEnv } from '#/tiles/actions.ts'
import { ConfirmTile } from '#/tiles/cards/Confirm.tsx'
import { FillTile } from '#/tiles/cards/Fill.tsx'
import type { TileConfig } from '#/tiles/host.tsx'
import { Control } from '#/tiles/Control.tsx'
import { Tile } from '#/tiles/Tile.tsx'
import { t } from '#/tiles/i18n.ts'

export type VacuumConfig = TileConfig &
  RoundEntities & {
    // A sensor with the battery level, for a vacuum that keeps it there
    // rather than in an attribute of its own. Without it, a battery sensor
    // on the same device is used.
    battery_entity?: string
    // What the tap on the tile does: start-pause starts it and pauses it
    // while it cleans, clean-dock starts a full clean and sends it home
    // while it is out, cleaning or paused, as a click on the robot in 3D
    // does. clean-dock unless it is set, on a tile that takes two taps,
    // and start-pause on one that takes one.
    main_tap?: 'start-pause' | 'clean-dock'
  }

// The vacuum's supported_features bits.
const PAUSE = 4
const STOP = 8
const RETURN_HOME = 16
const START = 8192

const STATES: Record<string, string> = {
  cleaning: 'Cleaning',
  docked: 'Docked',
  idle: 'Idle',
  paused: 'Paused',
  returning: 'Returning',
  error: 'Error',
}

type Props = { env: TileEnv; config: VacuumConfig }

// A battery sensor on the same device as the vacuum, for one that keeps
// its level there rather than in an attribute.
function batterySensor(hass: TileEnv['hass'], entityId: string | undefined) {
  const device = entityId ? hass.entities?.[entityId]?.device_id : undefined
  if (!device) return undefined
  return Object.values(hass.entities ?? {}).find(
    entry =>
      entry.device_id === device &&
      entry.entity_id.startsWith('sensor.') &&
      hass.states[entry.entity_id]?.attributes.device_class === 'battery',
  )?.entity_id
}

// A robot vacuum. A tap starts it, or pauses it while it cleans. Start or
// pause, stop and dock buttons sit in the top right corner, only those it
// supports, on a small tile only when they fit.
// The tile is lit only while it cleans: returning is on its way to resting.
// The line under the name says what it is doing in detail, like washing the
// mop, and while it is out the room it is in and how far through the round
// it is, each only when the vacuum says it, see vacuumRound. That progress
// also fills the tile that far while it cleans. Resting, it says its battery, or how long the dock has left drying
// the mop.
// With confirm the tap on the tile acts only on a second tap, and starts a
// full clean or sends it home rather than pausing it, see main_tap. The
// buttons in the corner still act on one.
export default function Vacuum({ env, config }: Props) {
  const entity = env.hass.states[config.entity!]
  const features = Number(entity?.attributes.supported_features ?? 0)
  const supports = (bit: number) => (features & bit) !== 0
  const cleaning = entity?.state === 'cleaning'
  const run = (service: string) => () => callService(env.hass, `vacuum.${service}`, { entity_id: config.entity })
  const pause = run(supports(PAUSE) ? 'pause' : 'stop')
  const start = run('start')
  const home = run('return_to_base')
  const docks = (config.main_tap ?? (config.confirm ? 'clean-dock' : 'start-pause')) === 'clean-dock'

  const battery =
    config.battery_entity ??
    (entity?.attributes.battery_level === undefined ? batterySensor(env.hass, config.entity) : undefined)
  const sensor = battery ? env.hass.states[battery]?.state : undefined
  const level = Number(sensor ?? entity?.attributes.battery_level)
  const known = STATES[entity?.state ?? '']
  const label = known ? t(known) : (entity?.state ?? '')
  const round = config.entity ? vacuumRound(env.hass, config.entity, config) : {}
  // Something gone wrong comes first, in place of what it is doing.
  const doing = round.error ?? round.doing ?? label
  const paused = entity?.state === 'paused'
  // Out on a round, what it has done so far. Resting, its battery, or the
  // mop drying.
  const away = cleaning || paused || round.room !== undefined
  const progress = round.progress !== undefined ? `${Math.round(round.progress)}%` : undefined
  const state = round.drying
    ? `${doing} · ${round.drying}`
    : away
      ? [doing, round.room, progress].filter(Boolean).join(' · ')
      : Number.isFinite(level) && (sensor !== undefined || entity?.attributes.battery_level !== undefined)
        ? `${doing} · ${Math.round(level)}%`
        : doing
  // How far through the round it is fills the tile while it cleans.
  const filled = cleaning && round.progress !== undefined ? round.progress : undefined

  const controls = (
    <>
      {cleaning && (supports(PAUSE) || supports(STOP)) ? (
        <Control icon="ph:pause" label={t('Pause')} onPress={pause} />
      ) : (
        supports(START) && <Control icon="ph:play" label={t('Start')} onPress={start} />
      )}
      {supports(STOP) && <Control icon="ph:stop" label={t('Stop')} onPress={run('stop')} />}
      {supports(RETURN_HOME) && <Control icon="ph:house" label={t('Dock')} onPress={home} />}
    </>
  )
  // What the tap on the tile does now, and whether it ends something, which
  // a tile that takes two taps shows by cutting its lit part back.
  const out = cleaning || paused
  const ends = docks ? out : cleaning
  const tap = docks ? (out ? home : start) : cleaning ? pause : start
  if (config.confirm)
    return (
      <ConfirmTile
        env={env}
        config={config}
        entity={entity}
        on={ends}
        level={filled}
        toggles
        state={state}
        prompt={
          docks
            ? out
              ? t('Tap again to go home')
              : t('Tap again to clean')
            : cleaning
              ? t('Tap again to pause')
              : t('Tap again to start')
        }
        onConfirm={tap}
        controls={controls}
      />
    )
  if (entity && filled !== undefined)
    return (
      <FillTile
        env={env}
        config={config}
        entity={entity}
        value={filled}
        on
        accent="var(--_accent)"
        format={() => state}
        onTap={tap}
        onSend={() => {}}
        readOnly
        controls={controls}
      />
    )
  return (
    <Tile
      env={env}
      config={config}
      entity={entity}
      active={cleaning}
      toggles
      state={state}
      onTap={tap}
      controls={controls}
    />
  )
}
