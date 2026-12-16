const {Plugin,Notice,setIcon}=require('obsidian')
const tools=[['text','type','文字 / 单击定位，双击改字'],['rect','square','矩形'],['arrow','move-up-right','箭头'],['circle','circle','正圆'],['ellipse','circle-dashed','椭圆'],['laser','pointer','激光笔 / 按住拖动，松开淡出'],['lasso','lasso','套索 / 圈选后拖动，Delete 删除'],['delete','eraser','删除']]
function el(parent,tag,cls){
 const n=parent.ownerDocument.createElement(tag)
 n.className=cls;parent.append(n);return n
}
function centerText(node,x){
 Object.assign(node.style,{
  textAlign:'center',maxWidth:'100%',width:'max-content',
  transform:'translateX(clamp('+(-x)+'cqw, -50%, calc('+(100-x)+'cqw - 100%)))'
 })
}
function draw(layer,a){
 const n=el(layer,'div','ix-item')
 n.dataset.id=a.id
 n.style.color=a.color
 if(a.kind==='text'){
  Object.assign(n.style,{left:a.x+'%',top:a.y+'%',fontSize:a.size+'cqw',maxWidth:(100-a.x)+'%'})
  if(a.centered)centerText(n,a.x)
  n.textContent=a.text
  return n
 }
 const w=layer.clientWidth,h=layer.clientHeight
 const dx=(a.u-a.x)*w/100,dy=(a.v-a.y)*h/100
 let width=Math.abs(dx),height=Math.abs(dy)
 if(a.kind==='circle') width=height=Math.min(width,height)
 let x=a.x*w/100,y=a.y*h/100
 if(a.kind==='arrow'){
  width=Math.hypot(dx,dy);height=2
  n.style.transform='rotate('+Math.atan2(dy,dx)+'rad)'
  n.classList.add('ix-arrow')
 }else{
  if(dx<0)x-=width
  if(dy<0)y-=height
  n.style.border='2px solid'
  if(a.kind!=='rect')n.style.borderRadius='50%'
 }
 Object.assign(n.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
 return n
}
module.exports=class InkExtras extends Plugin{
 async onload(){
  this.db=(await this.loadData())??{files:{}}
  this.queue=Promise.resolve()
  this.views=new Map()
  this.histories=new WeakMap()
  this.app.workspace.onLayoutReady(()=>this.sync())
  for(const event of ['layout-change','file-open','active-leaf-change'])
   this.registerEvent(this.app.workspace.on(event,()=>this.sync()))
  this.registerEvent(this.app.vault.on('rename',(file,old)=>{
   for(const k of Object.keys(this.db.files))if(k===old||k.startsWith(old+'/')){
    this.db.files[file.path+k.slice(old.length)]=this.db.files[k];delete this.db.files[k]
   }
   this.save();this.sync()
  }))
  this.addCommand({id:'toggle',name:'PDF 文字与图形',callback:()=>{
   this.sync();this.views.get(this.app.workspace.activeLeaf?.view)?.button.click()
  }})
 }
 save(){
  this.queue=this.queue.then(()=>this.saveData(this.db)).catch(()=>new Notice('Ink Extras 保存失败，请检查磁盘权限'))
 }
 sync(){
  const active=new Set(this.app.workspace.getLeavesOfType('pdf').map(l=>l.view))
  for(const [v,s] of this.views)if(!active.has(v)||v.file!==s.file||!s.button.isConnected){
   s.close();this.views.delete(v)
  }
  for(const v of active)if(v.file&&!this.views.has(v))this.views.set(v,this.attach(v))
 }
 onunload(){for(const s of this.views.values())s.close();this.views.clear()}
 attach(view){
  const file=view.file, root=view.contentEl,win=root.ownerDocument.defaultView
  const button=view.addAction('shapes','文字与图形',()=>toggle())
  const bar=el(root,'div','ix-bar handwriting-mobile-tools-extra')
  bar.hidden=true
  let mode=null,edit,drag,frame,dirty=true
  if(!this.histories.has(file))this.histories.set(file,{past:[],future:[]})
  const {past,future}=this.histories.get(file)
  const buttons={},layers=new Map(),ctrl=new win.AbortController()
  const items=()=>this.db.files[file.path]??[]
  const on=(type,fn)=>win.addEventListener(type,fn,{capture:true,signal:ctrl.signal})
  const ring=el(root.ownerDocument.body,'div','ix-ring')
  ring.hidden=true
  function cursor(e,down){
   ring.hidden=false
   ring.classList.toggle('ix-pressed',down)
   ring.style.transform='translate3d('+(e.clientX-10)+'px,'+(e.clientY-10)+'px,0)'
  }
  on('blur',e=>{if(e.target===win)ring.hidden=true})
  on('pointerout',e=>{
   if(!drag?.removed&&!root.contains(e.relatedTarget))ring.hidden=true
  })
  function btn(icon,label,fn){
   const b=el(bar,'button','clickable-icon');setIcon(b,icon);b.title=label;b.onclick=fn;return b
  }
  const selected=new Set()
  // Excalidraw-style transient trails: fade by age and distance from the tip.
  const trails=new Set()
  function startLaser(l,e){
   const svg=root.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg')
   svg.classList.add('ix-laser')
   svg.setAttribute('viewBox','0 0 100 100')
   svg.setAttribute('preserveAspectRatio','none')
   svg.style.color=color.value
   l.append(svg)
   const segments=[]
   let prev=point(l,e),frameId
   function add(event){
    const q=point(l,event)
    const line=root.ownerDocument.createElementNS(svg.namespaceURI,'line')
    for(const [attr,v] of Object.entries({x1:prev.x,y1:prev.y,x2:q.x,y2:q.y,'vector-effect':'non-scaling-stroke'}))line.setAttribute(attr,v)
    prev=q;svg.append(line)
    segments.push({line,time:win.performance.now()})
    if(segments.length>50)segments.shift().line.remove()
   }
   function clear(){
    win.cancelAnimationFrame(frameId);svg.remove();trails.delete(trail)
   }
   function paint(now){
    while(segments.length&&now-segments[0].time>=1000)segments.shift().line.remove()
    if(!svg.isConnected||(!segments.length&&drag?.laser!==trail)){clear();return}
    segments.forEach(({line,time},i)=>{
     const t=Math.max(0,(now-time)/1000,(segments.length-1-i)/50)
     const strength=1-t*t
     line.style.strokeWidth=String(5*strength)
     line.style.opacity=String(strength)
    })
    frameId=win.requestAnimationFrame(paint)
   }
   const trail={add,clear}
   trails.add(trail);add(e);frameId=win.requestAnimationFrame(paint)
   return trail
  }
  function resetLaser(){
   if(drag?.laser)drag=null
   for(const trail of trails)trail.clear()
   ring.hidden=true
  }
  on('blur',e=>{if(e.target===win&&mode==='laser')resetLaser()})
  let textTap
  function choose(k){
   resetLaser();textTap=null
   ring.classList.toggle('ix-dot',k==='laser')
   for(const l of layers.values())l.querySelector('.ix-selection')?.remove()
   selected.clear()
   edit?.finish();mode=k
   ring.hidden=true
   root.classList.toggle('ix-erasing',!bar.hidden&&(mode==='delete'||mode==='laser'))
   for(const key in buttons){
    buttons[key].classList.toggle('is-active',key===k)
    buttons[key].setAttribute('aria-pressed',String(key===k))
   }
   refresh()
  }
  for(const [k,i,l] of tools)buttons[k]=btn(i,l,()=>choose(mode===k?null:k))
  const color=el(bar,'input','ix-color');color.type='color';color.value='#d32e42';color.title='颜色'
  const size=el(bar,'select','ix-size');size.title='字号'
  for(const v of [12,16,20,24,32])size.add(new win.Option(v,v))
  size.value='16'
  function step(redo){
   if(drag)return
   selected.clear();refresh()
   edit?.finish()
   const [from,to]=redo?[future,past]:[past,future]
   if(!from.length)return
   to.push(items())
   replace(from.pop(),false)
  }
  const undoButton=btn('undo','撤销 (Ctrl+Z)',()=>step(false))
  const redoButton=btn('redo','重做 (Ctrl+Y / Ctrl+Shift+Z)',()=>step(true))
  function updateButtons(){
   undoButton.disabled=!past.length
   redoButton.disabled=!future.length
  }
  updateButtons()
  btn('x','收起，返回手写',()=>toggle(false))
  function toggle(open=bar.hidden){
   bar.hidden=!open;button.classList.toggle('is-active',open);choose(null)
  }
  const replace=(next,remember=true)=>{
   if(remember){future.length=0;past.push(items());if(past.length>60)past.shift()}
   this.db.files[file.path]=next;this.save()
   for(const s of this.views.values())if(s.file===file)s.refresh()
  }
  function put(a){replace([...items().filter(b=>b.id!==a.id),a])}
  function refresh(){updateButtons();dirty=true;schedule()}
  function schedule(){if(!frame)frame=win.requestAnimationFrame(render)}
  const resize=new win.ResizeObserver(refresh)
  function render(){
   frame=0
   for(const [p,l] of layers)if(!root.contains(p)||l.parentNode!==p){
    resize.unobserve(p);layers.delete(p);l.remove()
   }
   if(drag)return
   for(const p of root.querySelectorAll('div.page[data-page-number]')){
    const page=Number(p.dataset.pageNumber),list=items().filter(a=>a.page===page)
    let l=layers.get(p)
    if((bar.hidden||!mode)&&!list.length){if(l){resize.unobserve(p);l.remove();layers.delete(p)}continue}
    if(!l){l=el(p,'div','ix-layer');layers.set(p,l);resize.observe(p)}
    else if(!dirty&&l.dataset.page===String(page))continue
    l.dataset.page=page;l.classList.toggle('ix-on',!bar.hidden&&!!mode)
    l.style.cursor=!mode?'':mode==='text'?'text':mode==='delete'?'none':'crosshair'
    // Keep the active textarea attached so focus and IME composition survive.
    for(const node of l.querySelectorAll('.ix-item'))node.remove()
    for(const a of list)if(a.id!==edit?.id)draw(l,a)
    l.querySelector('.ix-selection')?.remove()
    const group=selectedNodes(l)
    if(group.length){
     const b=bounds(l,group)
     const frame=el(l,'div','ix-selection')
     Object.assign(frame.style,{left:b.left+'%',top:b.top+'%',width:(b.right-b.left)+'%',height:(b.bottom-b.top)+'%'})
    }
   }
   dirty=false
  }
  const observer=new win.MutationObserver(schedule)
  observer.observe(root,{childList:true,subtree:true});schedule()
  function startText(l,a,n){
   if(n)n.hidden=true
   const box=el(l,'textarea','ix-input')
   Object.assign(box.style,{left:a.x+'%',top:a.y+'%',fontSize:a.size+'cqw',color:a.color,maxWidth:(100-a.x)+'%'})
   if(!n)a.centered=true
   if(a.centered)centerText(box,a.x)
   // Store the top edge as before, but anchor new text at the first line's midpoint.
   if(!n){
    const linePct=100*parseFloat(win.getComputedStyle(box).lineHeight)/parseFloat(win.getComputedStyle(l).height)
    a.y=Math.max(0,Math.min(100-linePct,a.y-linePct/2))
    box.style.top=a.y+'%'
   }
   box.value=a.text||'';box.rows=1
   function fit(){
    // An empty editor must never intercept a nearby placement click.
    box.style.pointerEvents=box.value?'auto':'none'
    box.style.whiteSpace='pre';box.style.width='1.3em'
    box.style.width=(box.scrollWidth+3)+'px'
    box.style.whiteSpace='pre-wrap';box.style.height='auto'
    box.style.height=box.scrollHeight+'px'
   }
   const finish=(cancel=false)=>{
    if(edit?.box!==box)return
    edit=null;box.remove()
    if(!cancel&&box.value.trim()&&box.value!==a.text)put({...a,text:box.value})
    refresh()
   }
   edit={box,finish,id:a.id};box.onblur=()=>finish();box.oninput=fit
   box.focus();fit()
  }
  function point(l,e){
   const r=l.getBoundingClientRect(),pct=v=>Math.max(0,Math.min(100,v*100))
   return {x:pct((e.clientX-r.left)/r.width),y:pct((e.clientY-r.top)/r.height)}
  }
  function stop(e){e.preventDefault();e.stopImmediatePropagation()}
  function selectedNodes(l){
   return [...l.querySelectorAll('.ix-item')].filter(n=>selected.has(n.dataset.id))
  }
  function bounds(l,nodes){
   const r=l.getBoundingClientRect(),boxes=nodes.map(n=>n.getBoundingClientRect())
   return {left:100*(Math.min(...boxes.map(b=>b.left))-r.left)/r.width,
    right:100*(Math.max(...boxes.map(b=>b.right))-r.left)/r.width,
    top:100*(Math.min(...boxes.map(b=>b.top))-r.top)/r.height,
    bottom:100*(Math.max(...boxes.map(b=>b.bottom))-r.top)/r.height}
  }
  function inside(path,x,y){
   let hit=false
   for(let i=0,j=path.length-1;i<path.length;j=i++){
    const a=path[i],b=path[j]
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit
   }
   return hit
  }
  function extend(d,q){
   if(d.path){
    d.path.push(q)
    d.line.setAttribute('points',d.path.map(v=>v.x+','+v.y).join(' '))
    return
   }
   const b=d.bounds
   d.dx=Math.max(-b.left,Math.min(q.x-d.p.x,100-b.right))
   d.dy=Math.max(-b.top,Math.min(q.y-d.p.y,100-b.bottom))
   for(const node of d.group)node.style.translate=(d.dx*d.l.clientWidth/100)+'px '+(d.dy*d.l.clientHeight/100)+'px'
  }
  function commitLasso(d){
   if(d.path){
    for(const node of d.l.querySelectorAll('.ix-item')){
     const b=bounds(d.l,[node])
     if(inside(d.path,(b.left+b.right)/2,(b.top+b.bottom)/2))selected.add(node.dataset.id)
    }
   }else if(d.dx||d.dy){
    replace(items().map(a=>{
     if(!selected.has(a.id))return a
     const b={...a,x:a.x+d.dx,y:a.y+d.dy}
     if(a.kind!=='text'){b.u=a.u+d.dx;b.v=a.v+d.dy}
     return b
    }))
   }
  }
  on('keydown',e=>{
   if(!drag&&selected.size&&view===this.app.workspace.activeLeaf?.view&&
    !e.target.closest?.('textarea,input,[contenteditable=true],.cm-editor')&&['Escape','Delete','Backspace'].includes(e.key)){
    stop(e)
    if(e.key!=='Escape')replace(items().filter(a=>!selected.has(a.id)))
    selected.clear();refresh();return
   }
   if(edit&&e.target===edit.box){
    if(!e.isComposing&&(e.key==='Escape'||(e.key==='Enter'&&!e.shiftKey))){stop(e);edit.finish(e.key==='Escape')}
    else e.stopImmediatePropagation()
   }else if(!bar.hidden&&view===this.app.workspace.activeLeaf?.view&&
    (e.ctrlKey||e.metaKey)&&!e.altKey&&!e.isComposing&&(e.code==='KeyZ'||(e.code==='KeyY'&&!e.shiftKey))&&
    !e.target.closest?.('textarea,input,[contenteditable=true],.cm-editor')){
    stop(e);step(e.code==='KeyY'||e.shiftKey)
   }else if(e.key==='Escape'&&!bar.hidden&&view===this.app.workspace.activeLeaf?.view)toggle(false)
  })
  // Test actual screen positions, including a forgiving margin around thin lines.
  function erase(d,e){
   const x=e.clientX,y=e.clientY,r=d.l.getBoundingClientRect()
   const from=d.last||{x,y}
   const steps=Math.max(1,Math.ceil(Math.hypot(x-from.x,y-from.y)/5))
   for(let i=1;i<=steps;i++){
    const px=from.x+(x-from.x)*i/steps,py=from.y+(y-from.y)*i/steps
    for(const n of d.nodes){
     if(d.removed.has(n.dataset.id))continue
     const b=n.getBoundingClientRect()
     if(px<b.left-9||px>b.right+9||py<b.top-9||py>b.bottom+9)continue
     if(n.classList.contains('ix-arrow')){
      const a=d.byId.get(n.dataset.id)
      const dx=(a.u-a.x)*r.width/100,dy=(a.v-a.y)*r.height/100
      const ax=px-r.left-a.x*r.width/100,ay=py-r.top-a.y*r.height/100
      const t=Math.min(1,Math.max(0,(ax*dx+ay*dy)/(dx*dx+dy*dy||1)))
      if(Math.hypot(ax-t*dx,ay-t*dy)>11)continue
     }else if(n.style.borderRadius){
      if(Math.hypot((px-b.left-b.width/2)/(b.width/2+9),(py-b.top-b.height/2)/(b.height/2+9))>1)continue
     }
     d.removed.add(n.dataset.id);n.hidden=true;break
    }
   }
   d.last={x,y}
  }
  on('pointerdown',e=>{
   if(bar.hidden||!mode||e.button!==0||drag||e.target===edit?.box)return
   const l=e.target.closest?.('.ix-layer')
   if(!l||!root.contains(l))return
   stop(e);edit?.finish()
   const n=e.target.closest('.ix-item'),old=items().find(a=>a.id===n?.dataset.id)
   const p=point(l,e),a={...p,id:crypto.getRandomValues(new Uint32Array(4)).join('-'),kind:mode,page:+l.dataset.page,color:color.value,size:+size.value/8}
   if(mode==='laser'){
    l.setPointerCapture(e.pointerId)
    ring.style.setProperty('--ix-beam',color.value)
    cursor(e,true)
    drag={l,id:e.pointerId,laser:startLaser(l,e)}
    return
   }
   if(mode==='delete'){
    l.setPointerCapture(e.pointerId)
    drag={l,id:e.pointerId,removed:new Set(),nodes:[...l.querySelectorAll('.ix-item')].reverse(),
     byId:new Map(items().map(a=>[a.id,a]))}
    cursor(e,true);erase(drag,e);return
   }
   if(mode==='text'){
    const again=old?.kind==='text'&&textTap?.id===old.id&&
     e.timeStamp-textTap.time<450&&Math.hypot(e.clientX-textTap.x,e.clientY-textTap.y)<2
    textTap=!again&&old?.kind==='text'?{id:old.id,x:e.clientX,y:e.clientY,time:e.timeStamp}:null
    if(again)startText(l,old,n)
    else startText(l,a)
    return
   }
   l.setPointerCapture(e.pointerId)
   drag={l,p,a,id:e.pointerId}
   if(mode==='lasso'){
    const frame=l.querySelector('.ix-selection')
    if(e.target!==frame){
     selected.clear();frame?.remove()
     if(old)selected.add(old.id)
    }
    const nodes=selectedNodes(l)
    if(nodes.length){
     drag.bounds=bounds(l,nodes)
     drag.group=frame?.isConnected?[...nodes,frame]:nodes
    }else{
     const svg=root.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg')
     svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none')
     svg.classList.add('ix-rope')
     drag.line=root.ownerDocument.createElementNS(svg.namespaceURI,'polygon')
     drag.line.setAttribute('vector-effect','non-scaling-stroke')
     svg.append(drag.line);l.append(svg);drag.path=[p]
    }
   }
  })
  on('pointermove',e=>{
   if(!drag&&!bar.hidden&&(mode==='delete'||mode==='laser')){
    if(mode==='laser')ring.style.setProperty('--ix-beam',color.value)
    if(root.contains(e.target)&&e.target.closest?.('.ix-layer'))cursor(e,false)
    else ring.hidden=true
   }
   if(!drag||drag.id!==e.pointerId)return
   stop(e)
   if(drag.laser){cursor(e,true);drag.laser.add(e);return}
   if(drag.removed){cursor(e,true);erase(drag,e);return}
   const {l,p,a}=drag,q=point(l,e)
   if(drag.path||drag.group){extend(drag,q);return}
   if(Math.hypot(q.x-p.x,q.y-p.y)<0.25)return
   const b={...a,u:q.x,v:q.y}
   drag.preview?.remove();drag.preview=draw(l,b);drag.next=b
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(type,e=>{
   if(!drag||drag.id!==e.pointerId)return
   const d=drag;drag=null
   if(d.laser){
    if(type==='pointerup'){
     stop(e);d.laser.add(e);cursor(e,false)
     if(!d.l.contains(root.ownerDocument.elementFromPoint(e.clientX,e.clientY)))ring.hidden=true
    }else resetLaser()
    schedule();return
   }
   d.line?.parentNode?.remove()
   if(d.removed){
    if(type==='pointerup'&&d.l.contains(root.ownerDocument.elementFromPoint(e.clientX,e.clientY)))cursor(e,false)
    else ring.hidden=true
   }
   if(type==='pointerup'){
    stop(e)
    if(d.removed){
     if(d.removed.size)replace(items().filter(a=>!d.removed.has(a.id)))
    }else if(d.path||d.group){extend(d,point(d.l,e));commitLasso(d)}
    else if(d.next)put(d.next)

   }
   refresh()
  })
  return {file,button,refresh,close(){
   edit?.finish();ctrl.abort();observer.disconnect();resize.disconnect();win.cancelAnimationFrame(frame)
   for(const l of layers.values())l.remove()
   resetLaser();ring.remove();root.classList.remove('ix-erasing');bar.remove();button.remove()
  }}
 }
}


