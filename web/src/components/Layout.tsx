import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { REPO_URL, SITE_NAME } from '../config'
import { useI18n } from '../i18n'
import { FAKE_ENGINE } from '../lib/inspector'

function useTheme() {
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Private browsing: the choice lasts for this visit.
    }
    setTheme(next)
  }
  return [theme, toggle] as const
}

export function Layout() {
  const { t, lang, setLang } = useI18n()
  const [theme, toggleTheme] = useTheme()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  const link = ({ isActive }: { isActive: boolean }) => `inline-flex min-h-11 items-center border-b-2 ${isActive ? 'border-ink' : 'border-transparent hover:border-line'}`
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="btn btn-main fixed left-3 top-3 z-50 -translate-y-24 opacity-0 focus:translate-y-0 focus:opacity-100">{t.nav.skip}</a>
      {FAKE_ENGINE && <p className="bg-ink px-4 py-2 text-center text-sm text-bench">{t.fake}</p>}
      <header className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-x-8 px-4 pt-3 sm:px-8">
        <Link to="/" className="inline-flex min-h-11 items-center text-xl font-bold [font-stretch:125%]">{SITE_NAME}</Link>
        <nav aria-label={t.nav.menu} className="order-last flex w-full gap-6 sm:order-none sm:w-auto">
          <NavLink to="/inspect" className={link}>{t.nav.inspect}</NavLink>
          <NavLink to="/teach" className={link}>{t.nav.teach}</NavLink>
          <NavLink to="/history" className={link}>{t.nav.history}</NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="min-h-11 min-w-11 font-medium" aria-label={t.nav.language} onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}>{lang === 'en' ? 'FR' : 'EN'}</button>
          <button type="button" className="grid size-11 place-items-center" aria-label={theme === 'dark' ? t.nav.light : t.nav.dark} onClick={toggleTheme}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 3v4M5 15a7 7 0 0 1 14 0Z" fill={theme === 'dark' ? 'none' : 'currentColor'} />
              {theme === 'light' && <path d="M12 18v3M6.5 18l-1.5 2.5M17.5 18l1.5 2.5" />}
            </svg>
          </button>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <Outlet />
      </main>
      <footer className="mx-auto mt-12 flex w-full max-w-[90rem] flex-wrap gap-x-8 gap-y-2 border-t border-line px-4 py-6 text-sm text-muted sm:px-8">
        <p>{t.footer.privacy}</p>
        <p>{t.footer.data}</p>
        <p>{t.footer.demo}</p>
        <a className="link sm:ml-auto" href={REPO_URL}>{t.footer.code}</a>
      </footer>
    </div>
  )
}
