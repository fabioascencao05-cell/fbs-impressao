const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const url = process.env.FBS_TEST_URL || 'http://127.0.0.1:4173'
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
  const errors = []
  try {
    for (const width of [1366,390]) {
      const page=await browser.newPage({viewport:{width,height:width<500?844:768},acceptDownloads:true})
      page.setDefaultTimeout(9000)
      page.on('pageerror', e=>{errors.push(e.message);console.error(e)})
      const button=name=>page.getByRole('button',{name,exact:typeof name==='string'})
      const shot=async name=>{if(process.env.FBS_SHOTS) await page.screenshot({path:process.env.FBS_SHOTS+'/'+name+width+'.jpg'})}
      const download=async name=>{
        const done=page.waitForEvent('download')
        await button(name).click()
        return fs.readFile(await (await done).path())
      }
      await page.goto(url+'/editor')
      await page.waitForURL('**/studio')
      await button('Criar só texto').waitFor()
      assert.equal(await page.getByText('Editor gráfico').count(),0)
      const buffer=Buffer.from(await page.evaluate(()=>{
        const c=document.createElement('canvas')
        c.width=600;c.height=400
        const ctx=c.getContext('2d')
        ctx.fillStyle='#ffffff';ctx.fillRect(0,0,600,400)
        ctx.fillStyle='#11223c';ctx.fillRect(50,50,500,300)
        ctx.fillStyle='#ff2200';ctx.fillRect(130,100,340,200)
        ctx.fillStyle='#ffffff';ctx.fillRect(240,160,120,80)
        return c.toDataURL().split(',')[1]
      }),'base64')
      await page.getByLabel('Importar sem halftone').setInputFiles({name:'estampa.png',mimeType:'image/png',buffer})
      await button('A4').click()
      const size=page.getByLabel('Largura final (cm)')
      assert.equal(await size.inputValue(),'29.7')
      await page.getByRole('img',{name:'Quadro A4'}).waitFor()
      await button('A3').click()
      assert.equal(await size.inputValue(),'42')
      await page.getByLabel('Mostrar quadro').uncheck()
      await button('Fundo').click()
      await button('Escolher na arte').click()
      const img=page.locator('.fbs-preview-panel img')
      await img.click({position:{x:6,y:6}})
      await page.getByText('#ffffff ×').waitFor()
      await button('Tirar o fundo').click()
      await page.locator('button:enabled',{hasText:'Voltar uma etapa'}).waitFor()
      await page.getByText('42 × 25.20 cm',{exact:false}).waitFor()
      await button('Peito 9 cm').click()
      await button(/Escrever/).click()
      await page.getByLabel('Frase',{exact:true}).fill('FÉ E AÇÃO')
      const shape=page.getByLabel('Seguir formato')
      for (const mode of ['up','down','ring','outline','free']) {
        await shape.selectOption(mode)
        if (mode==='up') await shot('curve')
        if (mode==='free') {
          const r=await page.locator('dialog canvas').boundingBox()
          await page.mouse.move(r.x+r.width*.15,r.y+r.height*.35)
          await page.mouse.down()
          for(let i=1;i<=25;i++) await page.mouse.move(r.x+r.width*(.15+i*.028),r.y+r.height*(.35-.14*Math.sin(i/25*Math.PI)))
          await page.mouse.up()
          await shot('free')
        }
        await page.locator('dialog button:enabled',{hasText:'Aplicar texto'}).waitFor()
      }
      await button('Aplicar texto').click()
      await button('Editar texto').click()
      assert.equal(await shape.inputValue(),'free')
      assert.equal(await page.getByLabel('Frase',{exact:true}).inputValue(),'FÉ E AÇÃO')
      await shape.selectOption('up')
      await page.getByLabel('Fonte',{exact:true}).selectOption('Playfair Display')
      await button('Aplicar texto').click()
      await button('Editar texto').waitFor()
      const png=await download('Baixar PNG')
      assert.equal(png.readUInt32BE(16),1063)
      await button('Restaurar original').click()
      await button(/Escrever/).waitFor()
      await button('Vetor').click()
      await button('Gerar vetor (SVG)').click()
      await button('Baixar SVG').waitFor()
      const svg=(await download('Baixar SVG')).toString()
      assert.match(svg,/viewBox="0 0 600 400"/)
      assert.match(svg,/fill="#11223c"/)
      assert.doesNotMatch(svg,/<image/)
      await button('Voltar uma etapa').click()
      await button('Halftone').click()
      await button('Marinho').click()
      await button('Criar halftone').click()
      await page.getByText('Retícula aplicada',{exact:true}).waitFor()
      await shot('shirt')
      const dots=await download('Baixar PNG')
      assert.equal(dots.readUInt32BE(16),1063)
      const alpha=await page.evaluate(async data=>{
        const img=new Image()
        img.src='data:image/png;base64,'+data
        await img.decode()
        const c=document.createElement('canvas')
        c.width=img.width;c.height=img.height
        const ctx=c.getContext('2d')
        ctx.drawImage(img,0,0)
        const rgba=ctx.getImageData(0,0,c.width,c.height).data
        return [rgba[(300*c.width+145)*4+3],rgba[(300*c.width+300)*4+3],rgba.some((v,i)=>i%4===3&&v!==0&&v!==255)]
      },dots.toString('base64'))
      assert.deepEqual(alpha,[0,255,false])
      await page.reload()
      await button('Voltar uma etapa').click()
      await button('Peito 9 cm').click()
      await button('Criar só texto').click()
      await page.getByLabel('Frase',{exact:true}).fill('SÓ TEXTO')
      await button('Aplicar texto').click()
      await button('Editar texto').waitFor()
      await page.close()
      console.log('PASS',width,'px, A4/A3, recorte, texto, SVG e halftone PNG')
    }
    assert.deepEqual(errors,[])
  } finally { await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
