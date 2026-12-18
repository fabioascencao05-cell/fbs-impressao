const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
const url=process.env.FBS_TEST_URL||'http://127.0.0.1:4173';
await page.goto(url+'/editor');await page.getByText('Mesa salva neste navegador',{exact:true}).waitFor();
const btn=name=>page.getByRole('button',{name,exact:true}), field=name=>page.getByRole('textbox',{name,exact:true});
const set=async(name,v)=>{await field(name).fill(String(v));await field(name).press('Enter')};
const val=async(name)=>Number((await field(name).inputValue()).replace(',','.'));
await btn('Criar quadrado').click();await set('Largura (cm)',8);await set('X (cm)',40);await set('Y (cm)',-4);await btn('Enquadrar seleção').click();
const canvas=page.locator('.graphic-canvas svg');
await btn('Mão / mover tela').click();const r=await canvas.boundingBox();await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+80,r.y+r.height/2+35,{steps:6});await page.mouse.up();assert.equal(await val('X (cm)'),40);assert.equal(await val('Y (cm)'),-4);assert.equal(await val('Largura (cm)'),8);
await btn('Travar zoom').click();const zoom=page.getByLabel('Zoom da mesa');const z=await zoom.inputValue();await canvas.hover();await page.mouse.wheel(0,-200);assert.equal(await zoom.inputValue(),z);await btn('Cancelar zoom').click();assert.equal(await zoom.inputValue(),'100');await btn('Destravar zoom').click();await btn('Mão / mover tela').click();
console.log('PASS mesa livre, arte fora da folha A3, pan independente e zoom travado');
await btn('Selecionar Quadrado').click();await btn('Cor #ff0000').click();
await btn('Criar círculo').click();await set('X (cm)',0);await set('Y (cm)',0);await set('Largura (cm)',6);await btn('Cor #00aa44').click();
await btn('Selecionar Quadrado').click({modifiers:['Shift']});await btn('Agrupar').click();assert.equal(await page.locator('.graphic-object[data-selected=true]').count(),2);
await btn('Desagrupar').click();
await page.getByLabel('Formato da seleção').selectOption('svg');let dl=page.waitForEvent('download');await btn('Baixar somente seleção').click();let download=await dl;let source=fs.readFileSync(await download.path(),'utf8');assert.ok(source.includes('#ff0000')&&source.includes('#00aa44'));assert.ok(source.includes('mm"'));
await btn('Selecionar Círculo').click();await page.getByLabel('Formato da seleção').selectOption('png');dl=page.waitForEvent('download');await btn('Baixar somente seleção').click();download=await dl;const png=fs.readFileSync(await download.path());assert.equal(png.readUInt32BE(16),Math.ceil(6*600/2.54));assert.equal(png.readUInt32BE(20),Math.ceil(6*600/2.54));
console.log('PASS seleção múltipla, agrupamento, SVG composto e PNG individual em escala real');
await page.getByLabel('Destino no mockup').selectOption('left');await btn('Enviar para mockup').click();await page.waitForURL('**/mockup');await page.locator('fieldset.mockup-grid:not([disabled])').waitFor();await page.getByLabel('Escolher arte para editar').selectOption({label:'Manga esquerda · Círculo'});
await page.locator('.mockup-views button').filter({hasText:'Frente'}).click();await btn('Ver frente e costas').click();
assert.ok(await page.locator('.mockup-compare button').filter({hasText:'Manga esquerda'}).count());
for(const face of ['Frente','Costas']){const panel=page.locator('.mockup-compare button').filter({hasText:face});assert.ok(await panel.locator('[data-sleeve-projection="left"] image').count(),face+' precisa conter estampa da manga');}
console.log('PASS manga projetada na frente, costas e miniatura lateral');
await page.getByLabel('Escolher arte para editar').selectOption({label:'Manga esquerda · Círculo'});await page.getByText('Salvo neste navegador',{exact:true}).waitFor();await btn('Editar fora do mockup').click();await page.waitForURL('**/editor');await page.getByText('Mesa salva neste navegador',{exact:true}).waitFor();await btn('Cor #ff8000').click();await btn('Atualizar arte original no mockup').click();await page.waitForURL('**/mockup');await page.locator('fieldset.mockup-grid:not([disabled])').waitFor();await page.getByLabel('Escolher arte para editar').selectOption({label:'Manga esquerda · Círculo'});assert.equal(await val('Largura (cm)'),6);assert.ok((await page.locator('.mockup-layer img').first().getAttribute('src')).includes('ff8000'));console.log('PASS edição externa aplicada somente na camada original');
assert.deepEqual(errors,[]);console.log('PASS nenhum erro JavaScript');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
