import webgpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { Engine } from './types'

export interface Asset {
  url: string
  /** Uncompressed size. Servers announce the compressed one, which would break the progress. */
  bytes: number
}

const model = (file: string) => `${import.meta.env.BASE_URL}models/${file}`

export const EXTRACTOR: Asset = { url: model('extractor.onnx'), bytes: 11_196_025 }
export const NEAREST: Asset = { url: model('nearest.onnx'), bytes: 3_571 }
export const RUNTIME: Record<Engine, Asset> = {
  webgpu: { url: webgpuWasmUrl, bytes: 28_747_738 },
  wasm: { url: wasmUrl, bytes: 14_848_852 },
}
