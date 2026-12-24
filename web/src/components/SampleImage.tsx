import type { ImgHTMLAttributes } from 'react'
import { displayCopy, displaySet } from '../lib/hero'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> & { file: string; alt: string; sizes: string }

/** Example photo for display only, from the copies made by scripts/display-images.mjs. */
export function SampleImage({ file, alt, sizes, ...rest }: Props) {
  // `sizes` and `srcSet` come before `src`, so that the browser never starts on the wrong file.
  return <img sizes={sizes} srcSet={displaySet(file)} src={displayCopy(file, 960)} alt={alt} draggable={false} {...rest} />
}
