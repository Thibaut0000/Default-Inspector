import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraStatus = 'starting' | 'live' | 'denied' | 'none' | 'busy'

function statusOf(error: unknown): CameraStatus {
  const name = (error as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy'
  return 'none'
}

/** Streams the camera while the component is mounted, rear camera first, and always stops it afterwards. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<CameraStatus>('starting')
  const [size, setSize] = useState({ width: 4, height: 3 })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    const stop = () => stream?.getTracks().forEach((track) => track.stop())
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setStatus('none')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
        if (stopped || !video.current) return stop()
        stream.getVideoTracks()[0]?.addEventListener('ended', () => !stopped && setStatus('busy'))
        video.current.srcObject = stream
        await video.current.play()
        if (!stopped) setStatus('live')
      } catch (error) {
        stop()
        if (!stopped) setStatus(statusOf(error))
      }
    }
    void start()
    return () => {
      stopped = true
      stop()
    }
  }, [attempt])

  const retry = useCallback(() => {
    setStatus('starting')
    setAttempt((n) => n + 1)
  }, [])
  const measure = useCallback(() => {
    if (video.current?.videoWidth) setSize({ width: video.current.videoWidth, height: video.current.videoHeight })
  }, [])
  return { video, status, size, retry, measure }
}

/** Largest centred box of the given shape within 88% of the picture. */
export function guideBox(width: number, height: number, aspect: number) {
  const w = Math.min(width * 0.88, height * 0.88 * aspect)
  const h = w / aspect
  return { x: (width - w) / 2, y: (height - h) / 2, w, h }
}

/** Copies what is inside the guide, so that the model sees the framing it was taught. */
export function grabFrame(video: HTMLVideoElement, aspect: number): HTMLCanvasElement | null {
  if (video.readyState < 2 || !video.videoWidth) return null
  const box = guideBox(video.videoWidth, video.videoHeight, aspect)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(box.w)
  canvas.height = Math.round(box.h)
  canvas.getContext('2d')?.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height)
  return canvas
}
