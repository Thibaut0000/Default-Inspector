import { Link } from 'react-router'
import { useI18n } from '../i18n'
import { useTitle } from '../lib/useTitle'

export function Home() {
  const { t } = useI18n()
  useTitle(t.titles.home)
  return (
    <div className="max-w-2xl py-12">
      <h1 className="text-5xl">{t.home.lead}</h1>
      <p className="mt-6 text-lg">{t.home.sub}</p>
      <Link to="/inspect" className="btn btn-main mt-8">{t.home.cta}</Link>
    </div>
  )
}
