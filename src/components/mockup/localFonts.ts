import { readLocalProject, saveLocalProject, type Font } from './draft'
export type LocalFont = { id: `local:${string}`; name: string; file: File }
const KEY='local-font-library-v1'
export async function listCustomFonts(): Promise<LocalFont[]> { return (await readLocalProject<LocalFont[]>(KEY)) ?? [] }
export async function loadCustomFont(id: Font) {
  const font=(await listCustomFonts()).find(f=>f.id===id)
  if(!font) throw new Error('Fonte local não disponível neste navegador. Importe novamente o arquivo da fonte.')
  return font.file.arrayBuffer()
}
export async function importCustomFonts(files: File[]) {
  const fonts=await listCustomFonts()
  const errors: string[]=[]
  const { parse }=await import('opentype.js')
  for(const file of files) {
    try {
      if(!/\.(ttf|otf|woff)$/i.test(file.name) || file.size>15_000_000) throw new Error('Use TTF, OTF ou WOFF de até 15 MB.')
      const parsed=parse(await file.arrayBuffer())
      const family=parsed.names.fontFamily?.en ?? Object.values(parsed.names.fontFamily ?? {})[0] ?? file.name
      const style=parsed.names.fontSubfamily?.en ?? ''
      const name=(family+' '+style).trim()
      if(fonts.some(f=>f.file.name===file.name && f.file.size===file.size && f.file.lastModified===file.lastModified)) continue
      fonts.push({id:`local:${crypto.randomUUID()}`,name,file})
    } catch(e) {errors.push(file.name+': '+(e instanceof Error?e.message:String(e)))}
  }
  await saveLocalProject(KEY,fonts)
  return {fonts,errors}
}
