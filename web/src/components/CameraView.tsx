import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import { guideBox, type useCamera } from '../lib/camera'

export function CameraView({ camera, aspect, children }: { camera: ReturnType<typeof useCamera>; aspect: number; children?: ReactNode }) {
  const { t } = useI18n()
  const { video, status, size, retry, measure } = camera
  const box = guideBox(size.width, size.height, aspect)
  const percent = (value: number, total: number) => `${(value / total) * 100}%`
  return (
    <div className="table-surface p-3 sm:p-6">
      <div className="relative mx-auto overflow-hidden bg-[#101b35]" style={{ aspectRatio: size.width / size.height, width: `min(100%, calc(70vh * ${size.width / size.height}))` }}>
        <video ref={video} muted playsInline onLoadedMetadata={measure} onResize={measure} aria-label={t.camera.title} className="absolute inset-0 h-full w-full" />
        {status === 'live' ? (
          <div className="absolute shadow-[0_0_0_9999px_rgb(9_14_25/0.55)]" style={{ left: percent(box.x, size.width), top: percent(box.y, size.height), width: percent(box.w, size.width), height: percent(box.h, size.height) }}>
            {children}
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill="none" stroke="#fff" strokeWidth="3">
              <path vectorEffect="non-scaling-stroke" d="M0 12V0h12M88 0h12v12M100 88v12H88M12 100H0V88" />
            </svg>
          </div>
        ) : (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 p-6 text-center text-white" role={status === 'starting' ? 'status' : 'alert'}>
            <p className="max-w-sm">{status === 'starting' ? t.camera.start : t.camera[status]}</p>
            {status !== 'starting' && <button type="button" className="btn border-white" onClick={retry}>{t.inspect.retry}</button>}
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm">{t.camera.guide}</p>
    </div>
  )
}
