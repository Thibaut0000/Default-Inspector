import { Link } from 'react-router'
import { useI18n } from '../i18n'
import { useTitle } from '../lib/useTitle'

export function NotFound() {
  const { t } = useI18n()
  useTitle(t.titles.missing)
  return (
    <div className="py-24">
      <h1 className="text-4xl">{t.missing.title}</h1>
      <Link to="/" className="btn mt-6">{t.missing.back}</Link>
    </div>
  )
}
