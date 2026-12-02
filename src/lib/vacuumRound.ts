import { vacuumRoomName } from '#/lib/vacuum.ts'
import type { EntityState, HomeAssistant } from '#/types.ts'
import { t } from '#/tiles/i18n.ts'

// What a robot vacuum says about the round it is on, beyond the vacuum's own
// state: what it is doing in detail, what has gone wrong, the room it is in,
// how far through the round it is, and how long its dock has left drying
// the mop. Home Assistant has no common word for any of these, so each is
// read from an entity of the vacuum's own device, or of its dock's, found by
// the integration's own name for it (its translation key, the same in every
// language) or by how its id ends, and failing those from an attribute of
// the vacuum. Each can be named in the tile's config instead. Whatever a
// robot does not say is left out.
//
// What the integrations say, from their source, is listed in docs/TILES.md.

export type RoundEntities = {
  status_entity?: string
  error_entity?: string
  room_entity?: string
  progress_entity?: string
  drying_entity?: string
}

type Part = 'status' | 'station' | 'progress' | 'drying'

// How each part is told apart, the likeliest key first. `own` parts are
// only looked for on the robot itself, since a dock has a status of its own.
// Dreame's state is finer than its status, so it comes first.
const PARTS: Record<Part, { keys: string[]; ends?: RegExp; own?: boolean; percent?: boolean; not?: RegExp }> = {
  status: { keys: ['state', 'status', 'q7_status', 'vacuum_status', 'operational_state'], ends: /_status$/, own: true },
  // Ecovacs and Dreame say what the station is doing apart from the robot.
  station: { keys: ['station_state', 'self_wash_base_status'] },
  progress: {
    keys: ['clean_percent', 'cleaning_progress', 'clean_progress'],
    ends: /_(clean(ing)?_)?(progress|percent)$/,
    percent: true,
    not: /dry/,
  },
  drying: {
    keys: ['mop_drying_remaining_time', 'drying_left', 'drying_remaining_time'],
    ends: /drying_(remaining_time|time_left|left)$/,
  },
}
// What has gone wrong, on the robot or its dock: Roborock's vacuum_error and
// dock_error, Dreame's error, Matter's operational_error, Tapo's
// vacuum_error. Every one found is read, the robot's first.
const ERROR_KEYS = ['vacuum_error', 'dock_error', 'error', 'operational_error', 'station_error']
const ERROR_ENDS = /(^|_)error$/
// What an error sensor says while nothing is wrong.
const NO_ERROR = new Set(['none', 'ok', 'no_error', 'noerror', '0', 'normal'])
// Totals and past rounds say nothing about this one.
const PAST = /total|last|previous|history|lifetime|count/

const nameOf = (d: { name?: string | null; name_by_user?: string | null } | undefined) => d?.name_by_user || d?.name

// The robot's device and its dock's, worked out once for each registry Home
// Assistant hands over. Roborock puts the dock on a device of its own that
// does not say it hangs off the robot, so the dock is any device that hangs
// off the robot, has a name that starts with the robot's, like Saros 10R
// Dock, or comes from the same integration entry as the robot when that
// entry has no other robot, which would make it anyone's dock.
const familyByRegistry = new WeakMap<object, Map<string, Set<string>>>()

function family(hass: HomeAssistant, device: string): Set<string> {
  const devices = hass.devices ?? {}
  let byDevice = familyByRegistry.get(devices)
  if (!byDevice) {
    byDevice = new Map()
    familyByRegistry.set(devices, byDevice)
  }
  const known = byDevice.get(device)
  if (known) return known
  const found = new Set([device])
  const own = devices[device]
  const name = nameOf(own)
  const entries = new Set(own?.config_entries ?? [])
  // The devices with a robot vacuum of their own.
  const robots = new Set(
    Object.values(hass.entities ?? {})
      .filter(entry => entry.entity_id.startsWith('vacuum.') && entry.device_id)
      .map(entry => entry.device_id!),
  )
  const alone = (entry: string) =>
    !Object.values(devices).some(
      other => other.id !== device && robots.has(other.id) && other.config_entries?.includes(entry),
    )
  for (const other of Object.values(devices)) {
    if (other.id === device || robots.has(other.id)) continue
    const its = nameOf(other)
    if (
      other.via_device_id === device ||
      (name && its && its.startsWith(`${name} `)) ||
      other.config_entries?.some(entry => entries.has(entry) && alone(entry))
    )
      found.add(other.id)
  }
  byDevice.set(device, found)
  return found
}

// The entities on the robot's device and its dock's, the robot's first.
function siblings(hass: HomeAssistant, entityId: string, own: boolean) {
  const device = hass.entities?.[entityId]?.device_id
  if (!device) return []
  const devices = own ? new Set([device]) : family(hass, device)
  return Object.values(hass.entities ?? {})
    .filter(entry => entry.device_id && devices.has(entry.device_id) && entry.entity_id.startsWith('sensor.'))
    .sort((a, b) => Number(a.device_id !== device) - Number(b.device_id !== device))
}

// What was found for each robot, worked out once for each registry Home
// Assistant hands over, so the tile does not go through every entity each
// time a state changes.
const foundByRegistry = new WeakMap<object, Map<string, string[]>>()

function remembered(hass: HomeAssistant, key: string, search: () => string[]) {
  const registry = hass.entities ?? {}
  let found = foundByRegistry.get(registry)
  if (!found) {
    found = new Map()
    foundByRegistry.set(registry, found)
  }
  if (!found.has(key)) found.set(key, search())
  return found.get(key)!
}

function findPart(hass: HomeAssistant, entityId: string, part: Part): string | undefined {
  return remembered(hass, `${entityId} ${part}`, () => {
    const { keys, ends, own, percent, not } = PARTS[part]
    let best: { id: string; rank: number } | undefined
    for (const entry of siblings(hass, entityId, !!own)) {
      const id = entry.entity_id
      const object = id.slice(7)
      if (PAST.test(object) || not?.test(object)) continue
      const state = hass.states[id]
      if (!state || (percent && state.attributes.unit_of_measurement !== '%')) continue
      const at = entry.translation_key ? keys.indexOf(entry.translation_key) : -1
      const rank = at >= 0 ? at : ends?.test(object) ? keys.length : -1
      if (rank >= 0 && (!best || rank < best.rank)) best = { id, rank }
    }
    return best ? [best.id] : []
  })[0]
}

function findErrors(hass: HomeAssistant, entityId: string): string[] {
  return remembered(hass, `${entityId} errors`, () =>
    siblings(hass, entityId, false)
      .filter(entry => {
        const object = entry.entity_id.slice(7)
        if (PAST.test(object)) return false
        return entry.translation_key ? ERROR_KEYS.includes(entry.translation_key) : ERROR_ENDS.test(object)
      })
      .map(entry => entry.entity_id),
  )
}

const live = (entity: EntityState | undefined) =>
  entity && !['unknown', 'unavailable', ''].includes(entity.state) ? entity : undefined

const numberOf = (value: unknown) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value !== '' ? Number(value) : NaN
  return Number.isFinite(n) ? n : undefined
}

// A length of time in minutes, as 18 min or 1 h 5 min.
export function minutesText(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

// A duration sensor's value in minutes, by its unit.
function inMinutes(entity: EntityState | undefined) {
  const value = numberOf(live(entity)?.state)
  if (value === undefined) return undefined
  const unit = entity!.attributes.unit_of_measurement
  return unit === 'h' ? value * 60 : unit === 's' ? value / 60 : unit === 'd' ? value * 1440 : value
}

// The detailed states the integrations say, in a few words of the card's
// own, so a robot reads the same whoever made it. Any other is worded as
// Home Assistant words it, translated, and failing that the key itself
// with its underscores taken out, never the bare key.
const WORDS: Record<string, string> = {}
const word = (phrase: string, ...keys: string[]) => keys.forEach(key => (WORDS[key] = phrase))
word('Washing the mop', 'washing_the_mop', 'washing_mop', 'washing', 'mop_cleaning', 'clean_mop_cleaning')
word('Going to wash the mop', 'going_to_wash_the_mop', 'returning_to_wash', 'back_to_dock_washing_duster')
word('Drying the mop', 'drying', 'drying_mop', 'mop_airdrying')
word('Stopping drying', 'air_drying_stopping')
word('Emptying the bin', 'emptying_the_bin', 'emptying_dustbin', 'emptying', 'auto_emptying')
word('Returning to empty', 'returning_auto_empty')
word('Refilling water', 'refilling', 'clean_add_water')
word('Draining', 'draining', 'returning_to_drain')
word('Cleaning the station', 'station_cleaning')
word('Attaching the mop', 'attaching_the_mop', 'installing_mop')
word('Detaching the mop', 'detaching_the_mop', 'uninstalling_mop')
word('Changing the mop', 'changing_mop')
word('Drying the dust bag', 'dust_bag_drying')
word('Vacuuming', 'sweeping')
word('Vacuuming and mopping', 'sweep_and_mop', 'sweeping_and_mopping', 'sweep_moping')
word('Spot cleaning', 'spot_cleaning')
word('Extra pass', 'second_cleaning', 'extra_cleaning')
word('Mapping', 'mapping', 'building', 'fast_mapping')
word('Going to target', 'going_to_target')
word('Relocating', 'relocating')
word('Remote control', 'remote_control', 'remote_control_active', 'manual_mode')
word('Returning to dock', 'returning_home', 'returning', 'docking', 'seeking_charger', 'recharging')
word('Done, returning', 'returning_finished')
word('Charging', 'charging')
word('Fully charged', 'charging_complete', 'charging_completed')
word('Waiting to charge', 'waiting_to_charge')
word('Charging problem', 'charging_problem', 'charging_error', 'charger_disconnected')
word('Docked', 'docked')
word('Sleeping', 'sleeping')
word('Idle', 'idle', 'waiting_for_orders', 'waiting_for_task')
word('Updating', 'updating', 'upgrading')
word('Paused', 'paused', 'washing_paused')
word('Stopped', 'stopped')
word('Stuck', 'stuck')
word('Error', 'error')
word('Cleaning', 'running')
word('Starting', 'starting')
word('Offline', 'device_offline')

// A key as words, for one nobody worded: segment_cleaning as Segment cleaning.
const spaced = (key: string) => key.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())

// What a detailed state says, in a few words. The many kinds of cleaning,
// by room, by zone or with the mop on, are cleaning or mopping at a glance.
function wordsFor(hass: HomeAssistant, entity: EntityState | undefined, key: string) {
  const own = WORDS[key]
  if (own) return t(own)
  if (/mop(p)?ing$/.test(key)) return t('Mopping')
  if (/cleaning$/.test(key)) return t('Cleaning')
  const said = entity && hass.formatEntityState?.(entity)
  return said && said !== key ? said : spaced(key)
}

// What a dock is doing that is worth saying over what the robot is: not
// idle, which says nothing.
const STATION_IDLE = new Set(['idle', 'none', 'ok', 'standby'])

// What the robot is doing and the dock does at the same time, in the
// vacuum's own states, that keeps the robot at the dock.
const AT_DOCK = /wash|empty|dock|charg|dry|refill|drain|station/

export type Round = {
  // What it is doing, in a few words, like Washing the mop.
  doing?: string
  // What has gone wrong, in words, while something has.
  error?: string
  room?: string
  // From 0 to 100.
  progress?: number
  // How long the dock has left drying the mop, as words.
  drying?: string
}

export function vacuumRound(hass: HomeAssistant, entityId: string, named: RoundEntities = {}): Round {
  const vacuum = hass.states[entityId]
  if (!vacuum) return {}
  const attrs = vacuum.attributes
  const pick = (part: Part) => {
    const id = (part === 'station' ? undefined : named[`${part}_entity` as const]) ?? findPart(hass, entityId, part)
    return id ? live(hass.states[id]) : undefined
  }
  const out = vacuum.state === 'cleaning' || vacuum.state === 'paused'
  const resting = vacuum.state === 'docked' || (vacuum.state === 'idle' && !out)
  const round: Round = {}

  // What it is doing: the status sensor, or the vacuum's own status
  // attribute where an integration keeps it there, like Xiaomi and Roomba.
  const status = pick('status')
  const key = status?.state ?? (typeof attrs.status === 'string' ? attrs.status : undefined)
  const station = pick('station')
  const stationKey = station && !STATION_IDLE.has(station.state) ? station.state : undefined
  // Roborock's status says charging while the dock dries the mop, so drying
  // is read from the time it has left, over a robot that is resting.
  const dryingLeft = inMinutes(pick('drying'))
  if (dryingLeft !== undefined && dryingLeft > 0 && resting) {
    round.doing = t('Drying the mop')
    round.drying = minutesText(dryingLeft)
  } else if (stationKey && resting) round.doing = wordsFor(hass, station, stationKey)
  else if (key && vacuum.state !== 'paused') round.doing = wordsFor(hass, status, key)

  // What has gone wrong, on the robot or its dock.
  const errors = named.error_entity ? [named.error_entity] : findErrors(hass, entityId)
  for (const id of errors) {
    const sensor = live(hass.states[id])
    if (!sensor || NO_ERROR.has(sensor.state.toLowerCase())) continue
    // Ecovacs gives a number, and says it in its description.
    const described = sensor.attributes.description
    round.error =
      numberOf(sensor.state) !== undefined
        ? typeof described === 'string' && described
          ? described
          : undefined
        : wordsFor(hass, sensor, sensor.state)
    if (round.error) break
  }
  // Xiaomi, Roomba and Dreame keep the error as an attribute while in one.
  if (!round.error && vacuum.state === 'error' && typeof attrs.error === 'string' && attrs.error)
    round.error = NO_ERROR.has(attrs.error.toLowerCase()) ? undefined : spaced(attrs.error)

  // Where it is, only while it is out of the dock, not back at it half way
  // through a round to wash the mop or empty the bin.
  const atDock = !!key && AT_DOCK.test(key) && !/going_to|back_to|returning/.test(key)
  if (!resting && !atDock) round.room = vacuumRoomName(hass, entityId, named.room_entity)

  // How far through the round it is. It keeps the last round's figure once
  // it is back, so it only shows while it is out. Dreame also keeps it as
  // an attribute.
  if (out) {
    const progress = numberOf(pick('progress')?.state) ?? numberOf(attrs.cleaning_progress)
    if (progress !== undefined) round.progress = Math.min(100, Math.max(0, progress))
  }
  return round
}
