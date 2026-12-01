import { Control } from '#/tiles/Control.tsx'
import { t } from '#/tiles/i18n.ts'

type Props = { invert: boolean; stops: boolean; onOpen: () => void; onStop: () => void; onClose: () => void }

// The up, stop and down buttons of a wide cover tile, on their own so they
// can be redrawn without touching the rest of the tile. The arrows stay
// where they are and only swap what they do: up always on the left, down
// always on the right. Inverted, for a cover that opens downward like a
// projector screen, up closes and down opens. Stop shows only for a cover
// that can stop. None is ever disabled, since a cover driven by radio may
// not be where its state says.
export default function CoverControls({ invert, stops, onOpen, onStop, onClose }: Props) {
  return (
    <>
      <Control
        icon="ph:caret-up"
        label={invert ? t('Close the cover') : t('Open the cover')}
        onPress={invert ? onClose : onOpen}
      />
      {stops && <Control icon="ph:stop" label={t('Stop')} onPress={onStop} />}
      <Control
        icon="ph:caret-down"
        label={invert ? t('Open the cover') : t('Close the cover')}
        onPress={invert ? onOpen : onClose}
      />
    </>
  )
}
