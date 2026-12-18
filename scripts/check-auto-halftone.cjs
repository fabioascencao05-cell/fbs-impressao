const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const url=process.env.FBS_TEST_URL||'http://127.0.0.1:4173'

async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-dev-shm-usage']})
  try {
    const page=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true})
    page.setDefaultTimeout(20000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    const button=name=>page.getByRole('button',{name,exact:true})
    const download=async()=>{
      const done=page.waitForEvent('download')
      await button('Baixar PNG para impressão').click()
      return fs.readFile(await (await done).path())
    }
    await page.goto(url+'/studio')
    const buffer=Buffer.from(await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=720;c.height=800
      const x=c.getContext('2d')
      x.fillStyle='#ffffff';x.fillRect(0,0,720,800)
      x.fillStyle='#000000';x.fillRect(100,100,520,600)
      x.fillStyle='#ff3300';x.fillRect(180,180,360,440)
      x.fillStyle='#fff';x.fillRect(310,310,100,160)
      return c.toDataURL().split(',')[1]
    }),'base64')
    const choose=page.waitForEvent('filechooser')
    await page.getByText('Escolher imagem',{exact:true}).click()
    await (await choose).setFiles({name:'automatico.png',mimeType:'image/png',buffer})
    await button('Baixar PNG para impressão').waitFor({timeout:80000})
    assert.equal(await button('Costas 28 cm').getAttribute('aria-pressed'),'true')
    assert.equal(await button('Preta').getAttribute('aria-pressed'),'true')
    assert.equal(await page.getByText('Frequência').count(),0)
    let png=await download()
    assert.equal(png.readUInt32BE(16),3307)
    assert.equal(png.readUInt32BE(20),Math.round(3307*600/520))
    assert.equal(png.readUInt32BE(png.indexOf('pHYs')+4),11811)
    const sample=async bytes=>page.evaluate(async data=>{
      const i=new Image();i.src='data:image/png;base64,'+data;await i.decode()
      const c=document.createElement('canvas');c.width=1;c.height=1
      const x=c.getContext('2d')
      const alpha=(u,v)=>{x.clearRect(0,0,1,1);x.drawImage(i,Math.floor(i.width*u),Math.floor(i.height*v),1,1,0,0,1,1);return x.getImageData(0,0,1,1).data[3]}
      return [alpha(.05,.05),alpha(.1,.1),alpha(.3,.35),alpha(.5,.5)]
    },bytes.toString('base64'))
    assert.deepEqual(await sample(png),[0,0,255,255])
    const previous=await page.locator('.fbs-preview-panel img').getAttribute('src')
    await button('Branca').click()
    await page.waitForFunction(old=>document.querySelector('.fbs-preview-panel img')?.getAttribute('src')!==old,previous,{timeout:80000})
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Baixar PNG para impressão'))?.disabled)
    png=await download()
    assert.deepEqual(await sample(png),[255,255,255,0])
    console.log('PASS upload automático, fundo externo, preto, branco e recálculo sobre original')
    await button('Peito 9 cm').click()
    await page.waitForSelector('button[aria-pressed=true]:has-text("Peito 9 cm")')
    await button('Mais ajustes').click()
    assert.equal(await page.getByLabel('Largura final (cm)').inputValue(),'9')
    assert.equal(await page.getByLabel('Saída PNG').inputValue(),'300')
    assert.equal(await button('22.5°').getAttribute('class').then(s=>s.includes('border-primary')),true)
    await button('Voltar ao modo simples').click()
    png=await download()
    assert.equal(png.readUInt32BE(16),1063)
    await button('Desfazer halftone').click()
    await button('Desfazer halftone').waitFor({state:'detached'})
    await page.waitForFunction(()=>document.querySelector('.fbs-preview-panel img')?.naturalWidth===720)
    const drop=async(bg,ink)=>{
      await page.evaluate(({bg,ink})=>{
        const c=document.createElement('canvas');c.width=400;c.height=400
        const x=c.getContext('2d')
        if(bg){x.fillStyle=bg;x.fillRect(0,0,400,400)}
        x.fillStyle=ink;x.beginPath();x.arc(200,200,160,0,Math.PI*2);x.fill()
        const transfer=new DataTransfer()
        const bytes=Uint8Array.from(atob(c.toDataURL().split(',')[1]),v=>v.charCodeAt(0))
        transfer.items.add(new File([bytes],'circulo.png',{type:'image/png'}))
        document.querySelector('.fbs-upload-zone, .fbs-studio main').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}))
      },{bg,ink})
    }
    await drop('black','red')
    await button('Baixar PNG para impressão').waitFor()
    assert.deepEqual(await sample(await download()),[0,0,255,255])
    await drop(null,'white')
    await page.getByRole('alert').filter({hasText:'sumiu'}).waitFor({timeout:30000})
    assert.equal(await button('Baixar PNG para impressão').count(),0)
    await button('Preta').click()
    await button('Baixar PNG para impressão').waitFor()
    assert.deepEqual(await sample(await download()),[0,0,255,255])
    console.log('PASS arrastar, fundo preto, fundo transparente, aviso de arte vazia e recuperação')
    assert.deepEqual(errors,[])
    console.log('PASS tamanho recalculado e desfazer conserva original')
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
