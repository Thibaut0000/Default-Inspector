import type { ReactNode } from 'react'
import { useI18n } from '../i18n'

export function Notice({ children, onDismiss, action }: { children: ReactNode; onDismiss?: () => void; action?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-l-4 border-ink bg-panel px-4 py-3">
      <p className="min-w-48 flex-1 [overflow-wrap:anywhere]">{children}</p>
      {action}
      {onDismiss && <button type="button" className="link min-h-11" onClick={onDismiss}>{t.errors.dismiss}</button>}
    </div>
  )
}
