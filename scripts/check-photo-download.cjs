const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
async function test() {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE})
  try {
    const page=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto((process.env.FBS_TEST_URL || 'http://127.0.0.1:4173')+'/mockup')
    const btn=name=>page.getByRole('button',{name,exact:true})
    await page.locator('fieldset.mockup-grid:not([disabled])').waitFor()
    const upload=async (color,name) => {
      await page.getByLabel('Selecionar imagem para o mockup').setInputFiles({
        name,mimeType:'image/svg+xml',buffer:Buffer.from('<svg width="360" height="210" xmlns="http://www.w3.org/2000/svg"><path fill="'+color+'" d="M0 0H360L180 210Z"/></svg>')
      })
      await btn(name).waitFor()
    }
    await upload('#e01111','Frente.svg')
    const [print]=await Promise.all([page.waitForEvent('download'),btn('Baixar só a arte').click()])
    assert.equal(fs.readFileSync(await print.path()).readUInt32BE(16),Math.ceil(9*600/2.54))
    await page.locator('.mockup-views button').filter({hasText:'Costas'}).click()
    await upload('#143ee0','Costas.svg')
    await page.getByLabel('Escolher arte para editar').selectOption({label:'Frente · Frente.svg'})
    const photograph=async selected=>{
      await btn('Baixar mockup').click()
      const dialog=page.getByRole('dialog',{name:'Baixar mockup'})
      if(selected) await dialog.getByRole('checkbox').check()
      if(process.env.FBS_SHOTS&&!selected)await page.screenshot({path:process.env.FBS_SHOTS+'/choice.jpg'})
      const [download]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Baixar PNG'}).click()])
      const file=fs.readFileSync(await download.path())
      assert.equal(file.readUInt32BE(16),selected?1920:3840)
      const [red,blue]=await page.evaluate(async data=>{
        const img=new Image()
        img.src='data:image/png;base64,'+data
        await img.decode()
        const c=document.createElement('canvas')
        c.width=img.width;c.height=img.height
        const ctx=c.getContext('2d')
        ctx.drawImage(img,0,0)
        const p=ctx.getImageData(0,0,c.width,c.height).data
        let r=0,b=0
        for(let i=0;i<p.length;i+=4){if(p[i]>p[i+2]+90)r++;if(p[i+2]>p[i]+90)b++}
        return [r,b]
      },file.toString('base64'))
      assert.ok(red>500)
      assert.ok(selected?blue===0:blue>500)
    }
    await photograph(false)
    await photograph(true)
    assert.equal(await page.getByLabel('Escolher arte para editar').locator('option').count(),3)
    assert.deepEqual(errors,[])
    console.log('PASS seleção, PNG da estampa, frente e costas, foto com arte isolada sem alterar o pedido')
  } finally {await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
