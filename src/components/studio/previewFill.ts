// Checkerboard so transparency (removed background) is obvious in the preview.
export const CHECKER =
  'conic-gradient(#c9ccd4 0deg 90deg, #f4f5f7 90deg 180deg, #c9ccd4 180deg 270deg, #f4f5f7 270deg 360deg)'

export function previewFill(value:string,shirt:string) {
  return value==='checker' ? CHECKER : value==='shirt' ? shirt : value
}
