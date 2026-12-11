// A Radix Dialog (like safetywing-company's modals) with cannons anchored to it:
// pieces rise from behind the modal, then fall in front of it.
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useRef, useState } from 'react'
import { ConfettiLayer, useConfetti, type Cannon, type ConfettiConfig } from '../src'

// Relative to the modal box (tune them in the editor while the modal is open).
const MODAL: Cannon[] = [
  { x: 0.12, y: 0.35, angle: -24, spread: 60, power: 3.2 },
  { x: 0.88, y: 0.35, angle: 24, spread: 60, power: 3.2 },
]

export function ModalDemo({ config }: { config: ConfettiConfig }) {
  const [open, setOpen] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const modal = useConfetti(
    { ...config, cannons: MODAL, burst: 90, stream: 0, layer: { rise: 'modal-behind', fall: 'front' } },
    { name: 'modal', anchor: contentRef },
  )

  // Fire once the modal has finished popping in, so the anchor box is final.
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => void modal.fire(), 220)
    return () => clearTimeout(t)
  }, [open, modal])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button className="cta">Open modal</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        {/* Between the overlay and the content: "behind the modal". */}
        <ConfettiLayer name="modal-behind" />
        <Dialog.Content ref={contentRef} className="modal">
          <Dialog.Title>Welcome aboard!</Dialog.Title>
          <Dialog.Description>
            Cannons anchored to this modal. Open the editor (⌥C) while it's open to move them.
          </Dialog.Description>
          <div className="modal-actions">
            <button className="ghost" onClick={() => void modal.fire()}>
              Again!
            </button>
            <Dialog.Close asChild>
              <button className="cta">Close</button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
