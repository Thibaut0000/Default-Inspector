import { useI18n } from '../i18n'
import { grabFrame, useCamera } from '../lib/camera'
import { CameraView } from './CameraView'

const ASPECT = 4 / 3

export function PhotoShooter({ count, onPhoto, onClose }: { count: string; onPhoto: (photo: Blob) => void; onClose: () => void }) {
  const { t } = useI18n()
  const camera = useCamera()
  const { video } = camera
  const shoot = () => {
    const canvas = video.current && grabFrame(video.current, ASPECT)
    canvas?.toBlob((blob) => blob && onPhoto(blob), 'image/jpeg', 0.95)
  }
  return (
    <div className="space-y-4">
      <CameraView camera={camera} aspect={ASPECT} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-main" disabled={camera.status !== 'live'} onClick={shoot}>{t.camera.shoot}</button>
        <button type="button" className="btn" onClick={onClose}>{t.camera.close}</button>
        <p className="num" aria-live="polite">{count}</p>
      </div>
    </div>
  )
}
