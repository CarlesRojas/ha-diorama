import { showRoom } from '#/lib/showRoom.ts'
import type { HomeAssistant } from '#/types.ts'

export type TitleConfig = { type: string; title?: string; area?: string; room?: string }

type Props = { hass: HomeAssistant | null; config: TitleConfig; area: string | null }

// A section heading, larger than Home Assistant's own, that hides with the
// room filter like the tiles under it. The heading the side panel makes for
// a room of the diorama names that room, and a tap on it flies the diorama
// there, or back to the whole home while that room is in view, as a tap on
// the room's floor does.
export default function Title({ hass, config, area }: Props) {
  const text = config.title ?? (area ? hass?.areas[area]?.name : undefined) ?? ''
  const room = config.room
  if (!room)
    return (
      <div className="dio-title" role="heading" aria-level={2}>
        <span className="truncate">{text}</span>
      </div>
    )
  return (
    <div className="dio-title" role="heading" aria-level={2}>
      <button type="button" className="dio-title-button truncate" onClick={() => showRoom(room)}>
        {text}
      </button>
    </div>
  )
}
