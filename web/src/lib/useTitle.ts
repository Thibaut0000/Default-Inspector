import { useEffect } from 'react'
import { SITE_NAME } from '../config'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | ${SITE_NAME}`
  }, [title])
}
