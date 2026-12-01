import { mediaClick } from '#/signals.ts'
import { callService, formatState, moreInfo, type TileEnv } from '#/tiles/actions.ts'
import { ConfirmTile } from '#/tiles/cards/Confirm.tsx'
import { FillTile } from '#/tiles/cards/Fill.tsx'
import { Control } from '#/tiles/Control.tsx'
import { MEDIA } from '#/tiles/features/media.tsx'
import { numberOf, supports } from '#/tiles/features/parts.tsx'
import type { TileConfig } from '#/tiles/host.tsx'
import { bylineOf } from '#/tiles/playing.ts'
import { Tile } from '#/tiles/Tile.tsx'
import { t } from '#/tiles/i18n.ts'

// The media player features the buttons need, as Home Assistant numbers them.
const PAUSE = 1
const PREVIOUS = 16
const NEXT = 32
const TURN_OFF = 256
const PLAY = 16384

type Props = { env: TileEnv; config: TileConfig }

// A speaker or a TV. A tap pauses or plays what it has on, and switches it
// on and off while it has nothing on or cannot play and pause. The line under the name says what is playing. The top right corner has
// previous, play or pause, and next buttons, and a power button for one
// that is on and can be turned off, on a small tile only when they fit. Lit while it plays. With the volume
// feature the whole tile is its volume, filled from the left, and a tap
// still plays or pauses it. With confirm the tap on the tile acts only on a
// second tap, and the buttons in the corner still act on one.
export default function Media({ env, config }: Props) {
  const entity = env.hass.states[config.entity!]
  const attributes = entity?.attributes ?? {}
  const features = typeof attributes.supported_features === 'number' ? attributes.supported_features : 0
  const playing = entity?.state === 'playing'
  const loaded = playing || entity?.state === 'paused'
  const title = [attributes.media_title, bylineOf(attributes, null, attributes.media_title)].filter(
    part => typeof part === 'string' && part.trim(),
  )
  const on = !!entity && !['off', 'standby', 'unavailable', 'unknown'].includes(entity.state)
  const muted = attributes.is_volume_muted === true
  const loudness = (v: number) => (muted ? t('Muted') : `${v}%`)
  const level = entity && numberOf(entity, 'volume_level')
  const shown = loaded && title.length ? title.join(' · ') : formatState(env.hass, entity)
  // The volume buttons say how loud it plays first, like the volume does.
  const state =
    config.feature === 'volume-buttons' && on && level != null
      ? `${loudness(Math.round(level * 100))} · ${shown}`
      : shown
  const run = (service: string) => () => callService(env.hass, `media_player.${service}`, { entity_id: config.entity })
  const tap = mediaClick(entity?.state, features)
  const onTap = tap ? run(tap) : () => moreInfo(env.host, config.entity)
  const controls = (loaded || on) && (
    <>
      {loaded && features & PREVIOUS ? (
        <Control icon="ph:skip-back" label={t('Previous')} onPress={run('media_previous_track')} />
      ) : null}
      {loaded && features & (playing ? PAUSE : PLAY) ? (
        <Control
          icon={playing ? 'ph:pause' : 'ph:play'}
          label={playing ? t('Pause') : t('Play')}
          onPress={run('media_play_pause')}
        />
      ) : null}
      {loaded && features & NEXT ? (
        <Control icon="ph:skip-forward" label={t('Next')} onPress={run('media_next_track')} />
      ) : null}
      {on && features & TURN_OFF ? (
        <Control icon="ph:power-bold" label={t('Turn off')} onPress={run('turn_off')} />
      ) : null}
    </>
  )
  // Two taps only play, pause or switch it, over any volume it was set to
  // show.
  if (config.confirm && tap) {
    const { feature: _, ...plain } = config
    const prompt =
      tap === 'media_pause'
        ? t('Tap again to pause')
        : tap === 'media_play'
          ? t('Tap again to play')
          : on
            ? t('Tap again to turn off')
            : t('Tap again to turn on')
    return (
      <ConfirmTile
        env={env}
        config={plain}
        entity={entity}
        // Lit while the tap would end something: playing, or switched on.
        on={tap === 'media_pause' || (tap === 'toggle' && on)}
        accent="var(--_accent-media)"
        toggles
        state={shown}
        prompt={prompt}
        onConfirm={onTap}
        controls={controls}
      />
    )
  }
  if (config.feature === 'volume-slider' && on && supports(entity, MEDIA.volumeSet)) {
    const { feature: _, ...plain } = config
    return (
      <FillTile
        env={env}
        config={plain}
        entity={entity}
        value={Math.round((level ?? 0) * 100)}
        on={playing}
        accent="var(--_accent-media)"
        format={v => [loudness(v), ...(loaded ? title : [])].join(' · ')}
        onTap={onTap}
        onSend={v =>
          callService(env.hass, 'media_player.volume_set', { entity_id: entity.entity_id, volume_level: v / 100 })
        }
      />
    )
  }
  return (
    <Tile
      env={env}
      config={config}
      entity={entity}
      active={playing}
      accent="var(--_accent-media)"
      toggles
      state={state}
      onTap={onTap}
      controls={controls}
    />
  )
}
