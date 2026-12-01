import { vacuumRoomName } from '#/lib/vacuum.ts'
import type { EntityState, HomeAssistant } from '#/types.ts'

// What a robot vacuum says about the round it is on, beyond the vacuum's own
// state: what it is doing in detail, the room it is in, how far through the
// round it is, how much it has cleaned and for how long, and how long its
// dock has left drying the mop. Home Assistant has no common word for any of
// these, so each is read from an entity of the vacuum's own device, or of a
// device that hangs off it like its dock, found by the integration's own
// name for it (its translation key, the same in every language) or by how
// its id ends. Each can be named in the tile's config instead.

export type RoundEntities = {
  status_entity?: string
  room_entity?: string
  progress_entity?: string
  area_entity?: string
  time_entity?: string
  drying_entity?: string
}

type Part = 'status' | 'progress' | 'area' | 'time' | 'drying'

// How each part is told apart. `own` parts are only looked for on the
// robot itself, since a dock has a status of its own.
const PARTS: Record<Part, { keys: string[]; ends: RegExp; own?: boolean; percent?: boolean }> = {
  status: { keys: ['status', 'vacuum_status'], ends: /_status$/, own: true },
  progress: { keys: ['cleaning_progress'], ends: /_(cleaning_)?progress$/, percent: true },
  area: { keys: ['cleaning_area', 'cleaned_area'], ends: /_(cleaning|cleaned)_area$/ },
  time: { keys: ['cleaning_time'], ends: /_cleaning_(time|duration)$/ },
  drying: { keys: ['mop_drying_remaining_time', 'drying_remaining_time'], ends: /drying_(remaining_time|time_left)$/ },
}
// Totals and past rounds say nothing about this one.
const PAST = /total|last|previous|history|lifetime/

// The robot's device and the devices that hang off it, worked out once for
// each registry Home Assistant hands over. A dock that does not say it hangs
// off the robot is still taken when its name starts with the robot's, like
// Saros 10R Dock.
const familyByRegistry = new WeakMap<object, Map<string, Set<string>>>()

function family(hass: HomeAssistant, device: string): Set<string> {
  const devices = hass.devices ?? {}
  let byDevice = familyByRegistry.get(devices)
  if (!byDevice) {
    byDevice = new Map()
    familyByRegistry.set(devices, byDevice)
  }
  let found = byDevice.get(device)
  if (!found) {
    found = new Set([device])
    const own = devices[device]
    const name = own?.name_by_user || own?.name
    for (const other of Object.values(devices)) {
      const its = other.name_by_user || other.name
      if (other.via_device_id === device || (name && its && its !== name && its.startsWith(`${name} `)))
        found.add(other.id)
    }
    byDevice.set(device, found)
  }
  return found
}

// What each robot's parts were found to be, worked out once for each
// registry Home Assistant hands over, so the tile does not go through every
// entity each time a state changes.
const partsByRegistry = new WeakMap<object, Map<string, string | undefined>>()

function findPart(hass: HomeAssistant, entityId: string, part: Part): string | undefined {
  const registry = hass.entities ?? {}
  let found = partsByRegistry.get(registry)
  if (!found) {
    found = new Map()
    partsByRegistry.set(registry, found)
  }
  const key = `${entityId} ${part}`
  if (!found.has(key)) found.set(key, searchPart(hass, entityId, part))
  return found.get(key)
}

function searchPart(hass: HomeAssistant, entityId: string, part: Part): string | undefined {
  const device = hass.entities?.[entityId]?.device_id
  if (!device) return undefined
  const { keys, ends, own, percent } = PARTS[part]
  const devices = own ? new Set([device]) : family(hass, device)
  let byEnd: string | undefined
  for (const entry of Object.values(hass.entities ?? {})) {
    const id = entry.entity_id
    if (!entry.device_id || !devices.has(entry.device_id) || !id.startsWith('sensor.')) continue
    const object = id.slice(7)
    if (PAST.test(object)) continue
    const state = hass.states[id]
    if (!state || (percent && state.attributes.unit_of_measurement !== '%')) continue
    if (entry.translation_key && keys.includes(entry.translation_key)) return id
    if (!byEnd && ends.test(object)) byEnd = id
  }
  return byEnd
}

const live = (entity: EntityState | undefined) =>
  entity && !['unknown', 'unavailable', ''].includes(entity.state) ? entity : undefined

const numberOf = (entity: EntityState | undefined) => {
  const value = Number(live(entity)?.state)
  return Number.isFinite(value) ? value : undefined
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
  const value = numberOf(entity)
  if (value === undefined) return undefined
  const unit = entity!.attributes.unit_of_measurement
  return unit === 'h' ? value * 60 : unit === 's' ? value / 60 : unit === 'd' ? value * 1440 : value
}

// The resting states a dock dries the mop in: drying is only said over
// these, never over a robot that is out cleaning.
const RESTING = new Set(['charging', 'charging_complete', 'idle', 'docked'])

// What the second tap or the tile shows: a short word for what the robot is
// doing, with the room, how much it has cleaned and for how long, and how
// far through the round it is, each only when the robot says so.
export type Round = {
  // What it is doing, in a few words, like Washing the mop.
  doing?: string
  room?: string
  // From 0 to 100.
  progress?: number
  area?: string
  time?: string
  // How long the dock has left drying the mop, as words.
  drying?: string
}

export function vacuumRound(hass: HomeAssistant, entityId: string, named: RoundEntities = {}): Round {
  const vacuum = hass.states[entityId]
  if (!vacuum) return {}
  const pick = (part: Part) => {
    const id = named[`${part}_entity`] ?? findPart(hass, entityId, part)
    return id ? live(hass.states[id]) : undefined
  }
  const status = pick('status')
  const word = status?.state
  const out = vacuum.state === 'cleaning' || vacuum.state === 'paused'
  const round: Round = {}

  const dryingLeft = inMinutes(pick('drying'))
  const resting = word ? RESTING.has(word) : vacuum.state === 'docked' || vacuum.state === 'idle'
  if (dryingLeft !== undefined && dryingLeft > 0 && resting) {
    round.doing = 'Drying the mop'
    round.drying = minutesText(dryingLeft)
  } else if (word && vacuum.state !== 'paused') {
    // The many kinds of cleaning, by room, by zone or with the mop on, are
    // all cleaning or mopping at a glance. The rest are worded as the
    // integration words them, translated.
    round.doing = /mopping$/.test(word)
      ? 'Mopping'
      : /cleaning$/.test(word) && !/wash/.test(word)
        ? 'Cleaning'
        : (hass.formatEntityState?.(status!) ?? word.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()))
  }

  // Where it is, only while it is out of the dock. Washing the mop or
  // emptying the bin, it is back at the dock half way through a round.
  const atDock = !!word && /wash|empty|dock|charg|drying/.test(word) && !/going_to|back_to/.test(word)
  if (vacuum.state !== 'docked' && !resting && !atDock) round.room = vacuumRoomName(hass, entityId, named.room_entity)

  // What the round has done so far. These keep the last round's figures
  // once it is back, so they only show while it is out.
  if (out) {
    const progress = numberOf(pick('progress'))
    if (progress !== undefined) round.progress = Math.min(100, Math.max(0, progress))
    const area = pick('area')
    const size = numberOf(area)
    if (size !== undefined && size > 0) {
      const unit = area!.attributes.unit_of_measurement
      round.area = `${Math.round(size)}${typeof unit === 'string' ? ` ${unit}` : ''}`
    }
    const time = inMinutes(pick('time'))
    if (time !== undefined && time > 0) round.time = minutesText(time)
  }
  return round
}
