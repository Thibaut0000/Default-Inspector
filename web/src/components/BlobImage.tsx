import { useCallback, type ImgHTMLAttributes } from 'react'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { source: Blob | string; alt: string }

/** An <img> that owns the object URL of its blob. */
export function BlobImage({ source, alt, ...rest }: Props) {
  const attach = useCallback(
    (image: HTMLImageElement) => {
      const url = typeof source === 'string' ? source : URL.createObjectURL(source)
      image.src = url
      return () => {
        if (typeof source !== 'string') URL.revokeObjectURL(url)
      }
    },
    [source],
  )
  return <img ref={attach} alt={alt} draggable={false} {...rest} />
}
