const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const url = process.env.FBS_TEST_URL || 'http://127.0.0.1:4173'

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
  try {
    const errors = []
    for (const width of [1366, 390]) {
      const mobile = width < 768
      const page = await browser.newPage({viewport: {width, height: mobile ? 844 : 768}, acceptDownloads: true})
      page.setDefaultTimeout(12000)
      page.on('pageerror', error => errors.push(error.message))
      const button = name => page.getByRole('button', {name, exact: typeof name === 'string'})
      const shot = async name => {
        if (process.env.FBS_SHOTS) await page.screenshot({path: process.env.FBS_SHOTS + '/' + name + width + '.jpg'})
      }
      await page.addInitScript(() => { window.showSaveFilePicker = undefined })
      await page.goto(url + '/montar')
      const png = Buffer.from(await page.evaluate(() => {
        const c = document.createElement('canvas')
        c.width = 650
        c.height = 400
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#1541bd'
        ctx.fillRect(25,50,600,300)
        return c.toDataURL().split(',')[1]
      }), 'base64')
      const art = {name:'teste.png', mimeType:'image/png', buffer:png}
      await page.getByLabel('Importar artes da folha').setInputFiles(art)
      await button('Peito 9').click()
      const quantity = page.getByLabel('Quantidade', {exact:true})
      const size = page.locator('[id^=width-]')
      assert.equal(await size.inputValue(),'9')
      await size.fill('9,5')
      await size.press('Enter')
      await page.getByText('Altura 4,75 cm', {exact:false}).waitFor()
      await quantity.fill('2')
      await quantity.press('Enter')
      if (mobile) {
        await button('Fechar fila').click()
        await button('Abrir fila').click()
      }
      await shot('queue')
      await button('Otimizar encaixe').click()
      await page.locator('.upper-canvas').first().waitFor()
      await shot('layout')
      assert.equal(await page.locator('.workspace-bg').evaluate(el=>el.scrollWidth-el.clientWidth),0)
      if (mobile) await button('Artes e download PNG').click()
      const download = button(/^Baixar PNG/)
      await download.waitFor()
      await quantity.fill('1')
      await quantity.press('Escape')
      assert.equal(await quantity.inputValue(),'2')
      const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
      const data = fs.readFileSync(await file.path())
      assert.equal(data.toString('ascii',1,4),'PNG')
      assert.equal(data[25],6)
      assert.ok(data.readUInt32BE(16) > 550)
      await page.reload()
      await page.locator('.upper-canvas').first().waitFor()
      assert.equal(await quantity.inputValue(),'2')
      assert.equal(await size.inputValue(),'9,5')
      console.log('PASS',width,'px, fila, vírgula, proporção, encaixe, PNG RGBA e recuperação',file.suggestedFilename())
      if (!mobile) {
        const [backup] = await Promise.all([page.waitForEvent('download'),button('Salvar projeto (.zip)').click()])
        page.once('dialog', dialog => dialog.accept())
        await button('Limpar tudo').click()
        await button('Abrir projeto FBS (.zip)').waitFor()
        await page.locator('input[accept=".zip"]').setInputFiles(await backup.path())
        await page.getByText('Projeto aberto.').waitFor()
        await page.locator('.upper-canvas').first().waitFor()
        assert.equal(await quantity.inputValue(),'2')
        assert.equal(await size.inputValue(),'9,5')
        console.log('PASS backup ZIP e restauração das posições')
        await page.waitForFunction(() => document.body.textContent.includes('F5 seguro'))
      }
      await page.goto(url+'/studio')
      await page.locator('input[type=file]').first().setInputFiles(art)
      await button('Peito 9 cm').click()
      await button('Fundo').click()
      await button('Fundo').click()
      await shot('studio')
      await button('Usar no mockup').click()
      await page.waitForURL('**/mockup')
      await button('EDITAR / BAIXAR ARTE').waitFor()
      await shot('applied')
      await button('Enviar para Montar Folha').click()
      await page.waitForURL('**/montar')
      await page.locator('.fbs-queue-item').nth(1).waitFor({state:'attached'})
      assert.equal(await size.nth(1).inputValue(),'9')
      await page.waitForFunction(() => document.body.textContent.includes('F5 seguro'))
      await page.reload()
      await page.locator('.fbs-queue-item').nth(1).waitFor({state:'attached'})
      assert.equal(await size.first().inputValue(),'9,5')
      assert.equal(await size.nth(1).inputValue(),'9')
      console.log('PASS',width,'px, tratamento → mockup → folha, largura preservada')
      await page.close()
    }
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
