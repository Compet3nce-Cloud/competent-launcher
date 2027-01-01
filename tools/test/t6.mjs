export default async ({ go, shot, click, page, wait, bad }) => {
	const ok=(n,c,x='')=>console.log(c?'ok  ':'FAIL',n,c?'':JSON.stringify(x))
	await go('instances')
	// slow saving, a cropped picture, late events from the sync
	await page.evaluate(async()=>{ MOCK.lib.capes.push({kind:'capes',id:'crop',name:'Cropped',video:false,source:'/pics/sea.png',crop:{x:.1,y:.05,width:.15625,height:.4444,fit:false},time:1}); MOCK.instances[2].client={file:'x',version:'1.14.13',on:true}; MOCK.instances[2].share={};MOCK.emit('changed','instances');MOCK.emit('changed','library');
		const o=__TAURI__.core.invoke; window.order=[]; const saved={...MOCK.client}
		__TAURI__.core.invoke=async(c,a)=>{ if(c==='client_set'){ const d=400-order.length*150; await new Promise(r=>setTimeout(r,Math.max(20,d))); order.push(a.change.capeChoice); for(const[k,v]of Object.entries(a.change)) v===null?delete saved[k]:saved[k]=v; setTimeout(()=>MOCK.emit('changed','saved')); return null } if(c==='client_get'){const s={...saved}; await new Promise(r=>setTimeout(r,60)); return s} return o(c,a)} })
	await go('cosmetics','wardrobe'); await wait(1500); await shot('w1')
	const tile=n=>page.evaluate(n=>[...document.querySelectorAll('.ward .tile')].find(t=>t.textContent===n).click(),n)
	const on=()=>page.evaluate(()=>[...document.querySelectorAll('.ward .tile.on')].map(t=>t.textContent).join())
	await page.evaluate(()=>{window.nodes=[...document.querySelectorAll('.ward .tile')]; window.seen=[]; new MutationObserver(()=>{const t=[...document.querySelectorAll('.ward .tile.on')].map(t=>t.textContent).join(); if(seen.at(-1)!==t)seen.push(t)}).observe(document.querySelector('.ward'),{subtree:true,attributes:true,childList:true})})
	await tile('Cropped'); ok('at once', await on()==='Cropped', await on()); await tile('Account'); await tile('Ruby'); await tile('None'); await tile('Cropped')
	await page.evaluate(()=>{MOCK.emit('changed','library');MOCK.emit('changed','saved')})
	await wait(2000)
	const r=await page.evaluate(()=>({same:nodes.every(n=>n.isConnected),order,seen}))
	ok('tiles were not made again',r.same); ok('saved in order',r.order.join()==='custom/crop,vanilla,custom/ruby,none,custom/crop',r.order); ok('no going back',r.seen.join()==='Cropped,Account,Ruby,None,Cropped',r.seen)
	await shot('w2')
	await page.evaluate(()=>{MOCK.lib.capes=MOCK.lib.capes.filter(c=>c.id!=='crop');MOCK.emit('changed','library')}); await wait(400); ok('deleted one is not worn', await on()==='Account', await on())
	await click('Shields'); await wait(900); await shot('w3')
	const c=await page.$('.ward canvas'), b=await c.boundingBox()
	const drag=async dx=>{const X=b.x+b.width/2,Y=b.y+b.height/2;await page.mouse.move(X,Y);await page.mouse.down();await page.mouse.move(X+dx,Y,{steps:5});await page.mouse.up();await wait(150)}
	for(let i=0;i<4;i++){await drag(100);await c.screenshot({path:`out/c${i}.png`})}
	const ink=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(async()=>{const c=document.querySelector('.ward canvas');const {Doll}=await import('/js/skin3d.js');const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const g=o.getContext('2d');c.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:2}));await new Promise(r=>setTimeout(r,80));r(c.toDataURL().length)})))
	await page.evaluate(()=>{const g=document.querySelector('.ward canvas').getContext('webgl2');const e=g.getExtension('WEBGL_lose_context');e.loseContext();setTimeout(()=>e.restoreContext(),300)}); await wait(1200); await c.screenshot({path:'out/c4.png'})
	await click('Skins'); await tile('Hoodie'); await wait(500); await click('Vanilla'); await wait(700); await shot('w4')
	await click('Client'); const late=()=>page.evaluate(()=>/will show it after a restart/.test(document.getElementById('page').textContent)); const run=async x=>{await page.evaluate(x=>{for(const i of MOCK.instances)if(i.client)i.state=x;MOCK.emit('changed','instances')},x); await wait(600)}; await run('stopped'); ok('nothing runs, nothing said', !await late()); await run('running'); ok('a running game gets it later', await late())
	await go('settings','sharing'); await shot('g1'); await go('cosmetics','themes'); await wait(400); await shot('g2')
	await go('instance','competent','client'); ok('nothing left of it', await page.evaluate(()=>!/Mods and options/.test(document.body.textContent)))
}
