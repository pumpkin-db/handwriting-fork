const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict')
;(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const p=await browser.newPage()
p.setDefaultTimeout(2500)
const errors=[];p.on('pageerror',console.log)
p.on('pageerror',e=>errors.push(e.message))
await p.setContent('<header></header><main style="position:relative"><div class="page" data-page-number="1" style="position:relative;width:800px;height:600px"></div></main>')
await p.addStyleTag({path:'styles.css'})
await p.addScriptTag({content:`
const module={},require=()=>({Plugin:class{},setIcon:(b,i)=>b.textContent=i})
`+fs.readFileSync('main.js','utf8')+`
const view={file:{path:'test.pdf'},contentEl:document.querySelector('main'),addAction(i,t,f){const b=document.createElement('button');b.onclick=f;b.textContent=i;document.querySelector('header').append(b);return b}}
let db
async function load(){
window.plugin=Object.assign(new module.exports(),{app:{workspace:{activeLeaf:{view},onLayoutReady:f=>f(),getLeavesOfType:()=>[{view}],on(){}},vault:{on(){}}},loadData:()=>db,saveData:d=>db=structuredClone(d),registerEvent(){},addCommand(){}})
await plugin.onload()
}`})
await p.evaluate(()=>load())
await p.click('header button')
const tool=t=>p.click('[title^="'+t+'"]')
await p.waitForSelector('.ix-on');await p.mouse.click(180,180)
await p.fill('textarea','这一步为什么？')
await p.keyboard.press('Enter')
await p.waitForSelector('.ix-item')
const drag=async(x,y,u,v)=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(u,v,{steps:6});await p.mouse.up();await p.waitForTimeout(45)}
for(const [i,t] of ['矩形','箭头','正圆','椭圆'].entries()){
 await tool(t);await drag(70+i*160,300,190+i*160,380)
}
assert.equal(await p.locator('.ix-item').count(),5)
await tool('移动');await drag(180,180,210,215)
await p.mouse.click(210,215);await p.fill('textarea','中文修改');await p.keyboard.press('Enter')
await p.waitForTimeout(80)
await p.evaluate(async()=>{plugin.onunload();await load()})
await p.waitForSelector('.ix-item')
assert.equal(await p.locator('.ix-item').count(),5)
assert.equal(await p.locator('.ix-item').last().textContent(),'中文修改')
await p.evaluate(()=>document.querySelector('.page').style.cssText='position:relative;width:400px;height:300px')
await p.waitForTimeout(100)
assert.equal(await p.locator('.ix-item').first().evaluate(e=>e.offsetWidth),60)
await p.click('header button');await tool('删除')
await p.locator('.ix-item').first().click()
await p.waitForTimeout(60)
assert.equal(await p.locator('.ix-item').count(),4)
await tool('撤销');await p.waitForTimeout(60)
assert.equal(await p.locator('.ix-item').count(),5)
assert.deepEqual(errors,[])
console.log('PASS')
}finally{await browser.close()}
})()

