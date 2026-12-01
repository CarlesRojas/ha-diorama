// A room of the diorama asked for from outside the card, like the heading of
// its tiles in the side panel. The card that has the room flies to it, or
// back to the whole home while that room is already in view.

export const SHOW_ROOM_EVENT = 'dio-show-room'

declare global {
  interface WindowEventMap {
    'dio-show-room': CustomEvent<string>
  }
}

export function showRoom(room: string) {
  window.dispatchEvent(new CustomEvent(SHOW_ROOM_EVENT, { detail: room }))
}

export function onShowRoom(listener: (room: string) => void) {
  const handle = (event: CustomEvent<string>) => listener(event.detail)
  window.addEventListener(SHOW_ROOM_EVENT, handle)
  return () => window.removeEventListener(SHOW_ROOM_EVENT, handle)
}
