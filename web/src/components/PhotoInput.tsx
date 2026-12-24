import { useEffect, useEffectEvent, useRef, useState } from 'react'

const imagesOf = (list: FileList | null | undefined) => [...(list ?? [])]

/** Page-wide drop and paste. Returns whether files are being dragged over the page. */
export function useFileDrop(onFiles: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false)
  const receive = useEffectEvent((files: File[]) => {
    if (files.length) onFiles(files)
  })
  useEffect(() => {
    let depth = 0
    const carriesFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      depth++
      setOver(true)
    }
    const leave = (e: DragEvent) => {
      if (carriesFiles(e) && --depth <= 0) setOver(false)
    }
    const hover = (e: DragEvent) => carriesFiles(e) && e.preventDefault()
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      e.preventDefault()
      depth = 0
      setOver(false)
      receive(imagesOf(e.dataTransfer?.files))
    }
    const paste = (e: ClipboardEvent) => receive(imagesOf(e.clipboardData?.files))
    const controller = new AbortController()
    const options = { signal: controller.signal }
    window.addEventListener('dragenter', enter, options)
    window.addEventListener('dragleave', leave, options)
    window.addEventListener('dragover', hover, options)
    window.addEventListener('drop', drop, options)
    window.addEventListener('paste', paste, options)
    return () => controller.abort()
  }, [])
  return over
}

export function FileButton({ label, main, onFiles }: { label: string; main?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={`btn ${main ? 'btn-main' : ''}`} onClick={() => input.current?.click()}>{label}</button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        aria-label={label}
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={(e) => {
          onFiles(imagesOf(e.target.files))
          e.target.value = ''
        }}
      />
    </>
  )
}
