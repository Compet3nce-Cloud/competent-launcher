// the Spotify overlay (js/spotify.js): its places in some layouts, its buttons, dragging, when it shows; and that the buttons of the mouse are gone
export default async({go,shot,wait,page,click,bad})=>{
const ch=c=>page.evaluate(async c=>{(await import('/js/spotify.js')).change(c)},c);
await page.evaluate(()=>{MOCK.song={title:'Starlight and a very long name of a song',artist:'Muse',album:'Black Holes',playing:true,at:63000,length:240000,prev:true,next:true,seek:true}});
await ch({on:true});await wait(1300);
for(const [l,p] of [['inventory','top_left'],['workbench','bottom_right'],['split','bottom_right'],['stage','bottom_left'],['orbit','bottom_left']]){await page.evaluate(async l=>{(await import('/js/look.js')).change({menuLayout:l})},l);await ch({place:p});await go('instances');await wait(900);await shot('q_'+l)}
await go('settings','spotify');await wait(300);await shot('q_page');
await page.evaluate(async()=>{(await import('/js/look.js')).change({menuLayout:'lobby'})});
await ch({place:'bottom_left',design:'card'});await go('instances');await wait(900);await shot('q_card');await ch({design:'mini'});await wait(900);await shot('q_mini');
// pressing, seeking, dragging, turning off
const ok=(n,c,x='')=>console.log(c?'ok  ':'FAIL',n,c?'':JSON.stringify(x)),calls=w=>page.evaluate(w=>MOCK.calls.filter(c=>c[0]===w).map(c=>c[1]),w);
await ch({design:'card'});await wait(300);await click('Pause');ok('pause',(await calls('spotify_do')).some(c=>c.what==='toggle'));await wait(500);ok('shows play',!!await page.$('#spotify [aria-label=Play]'));
await click('The next song');await wait(900);ok('new song',await page.$eval('#spotify .s-text span',e=>e.textContent)==='Another song');
const t=await (await page.$('#spotify .s-track')).boundingBox();await page.mouse.click(t.x+t.width/2,t.y+t.height/2);await wait(100);const s=(await calls('spotify_do')).find(c=>c.what==='seek');ok('seek to the middle',s&&Math.abs(s.at-120000)<2000,s);
const b=await (await page.$('#spotify .s-art')).boundingBox();await page.mouse.move(b.x+10,b.y+10);await page.mouse.down();await page.mouse.move(b.x+300,b.y-200,{steps:5});await page.mouse.up();await wait(300);
const mine=()=>page.evaluate(async()=>(await import('/js/store.js')).get('spotify.own'));const own=await mine();ok('dragged',Array.isArray(own),own);ok('a drag does not open Spotify',!(await calls('spotify_open')).length);await shot('q_drag');
await page.click('#spotify .s-art');await wait(50);ok('a click does',(await calls('spotify_open')).length===1);
await ch({place:'top_right'});await wait(300);ok('place takes over',!await mine());
await ch({paused:false});await wait(1300);ok('hidden while paused',!await page.$('#spotify')&&!await page.evaluate(()=>document.body.dataset.spot));await ch({paused:true});
await page.evaluate(()=>{MOCK.song=null});await wait(1300);ok('hidden when closed',!await page.$('#spotify'));await ch({closed:true});await wait(200);ok('shown when wanted',!!await page.$('#spotify.shut'));await shot('q_shut');
await ch({on:false});await wait(200);const n=(await calls('spotify_now')).length;await wait(3300);ok('off asks nothing',!await page.$('#spotify')&&(await calls('spotify_now')).length===n);
await go('instances','all');await go('instances');await page.mouse.click(600,300,{button:'back'});await wait(300);ok('side button does nothing',await page.$eval('.scene',()=>true).catch(()=>false));ok('no arrows',!await page.$('.arrows'));
}
