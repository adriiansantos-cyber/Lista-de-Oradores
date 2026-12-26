const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), cp = require('node:child_process'), os = require('node:os');
const assert = require('node:assert/strict');
const root=__dirname;
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');const p=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!p.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}fs.readFile(p,(err,b)=>{if(err){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.json')?'application/json':p.endsWith('.png')?'image/png':'text/html');res.end(b);});});
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oradores-qa-'));
let browser,ws,id=0,buffer='',pending=new Map(),session,errors=[];
function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params,...(sessionId?{sessionId}:{})}));setTimeout(()=>{if(pending.has(n)){pending.delete(n);reject(new Error('Timeout '+method));}},15000).unref();});}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},session);if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
async function click(selector){await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);}
async function change(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
async function searchWizard(value){await evaluate(`(()=>{const el=document.querySelector('.wizard-picker input[type="search"]');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
async function wizardResults(){return evaluate('[...document.querySelectorAll(".wizard-choice:not([hidden])")].map(el=>el.dataset.value)');}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=cp.spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:['ignore','ignore','pipe'],windowsHide:true});
 browser.stderr.on('data',()=>{});
 browser.on('error',e=>console.error('Browser launch:',e));
 let endpoint;
 for(let i=0;i<80;i++){const file=path.join(profile,'DevToolsActivePort');if(fs.existsSync(file)){const lines=fs.readFileSync(file,'utf8').trim().split('\n');endpoint='ws://127.0.0.1:'+lines[0]+lines[1];break;}if(browser.exitCode!=null)throw new Error('Browser exit '+browser.exitCode);await new Promise(r=>setTimeout(r,100));}
 if(!endpoint)throw new Error('No browser debugging endpoint');
 ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 ws.onmessage=event=>{const data=JSON.parse(event.data);if(data.id&&pending.has(data.id)){const p=pending.get(data.id);pending.delete(data.id);data.error?p.reject(new Error(JSON.stringify(data.error))):p.resolve(data.result);}else if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails);};
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});({sessionId:session}=await send('Target.attachToTarget',{targetId,flatten:true}));
 await send('Runtime.enable',{},session);await send('Page.enable',{},session);await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true},session);
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'},session);
 for(let i=0;i<50;i++){if(await evaluate('!!window.__app'))break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(await evaluate('!!window.__app'),true);
 // Explicit light must survive automatic browser darkening; system remains adaptive.
 await evaluate('__app.st.config.temaVisual="claro";__app.render()');
 const clearShot=await send('Page.captureScreenshot',{format:'png'},session);
 const backgroundClip={x:0,y:100,width:8,height:100,scale:1};
 const clearBackground=await send('Page.captureScreenshot',{format:'png',clip:backgroundClip},session);
 await send('Emulation.setAutoDarkModeOverride',{enabled:true},session);
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'light');
 assert.match(await evaluate('getComputedStyle(document.documentElement).colorScheme'),/light/);
 const forcedShot=await send('Page.captureScreenshot',{format:'png'},session);
 const forcedBackground=await send('Page.captureScreenshot',{format:'png',clip:backgroundClip},session);
 fs.mkdirSync(path.join(root,'qa'),{recursive:true});
 fs.writeFileSync(path.join(root,'qa','claro-sem-escurecimento-forcado.png'),Buffer.from(clearShot.data,'base64'));
 fs.writeFileSync(path.join(root,'qa','claro-com-escurecimento-forcado.png'),Buffer.from(forcedShot.data,'base64'));
 assert.ok(Buffer.from(clearBackground.data,'base64').equals(Buffer.from(forcedBackground.data,'base64')),'Auto darkening changed the explicit light background');
 await send('Emulation.setAutoDarkModeOverride',{enabled:false},session);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]},session);
 await evaluate('__app.st.config.temaVisual="claro";__app.render()');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'light');
 await evaluate('__app.st.config.temaVisual="sistema";__app.render()');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]},session);
 await evaluate('__app.render()');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'light');
 await evaluate('__app.st.config.temaVisual="escuro";__app.render()');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');
 await evaluate('__app.st.config.temaVisual="claro";__app.render()');
 await send('Emulation.setEmulatedMedia',{features:[]},session);
 await evaluate(`(()=>{const a=__app,st=a.st;st.config.local='Central';st.oradores=[{nome:'Ana',cong:'Central',fone:'85999990000'},{nome:'Carlos',cong:'Norte',fone:''}];st.congregacoes=['Norte','Sul'];st.esbocos=[{n:1,tema:'Tema de teste'}];st.prog=[];a.render();})()`);
 // Home symmetry and independent pending-card actions, using disposable data.
 await evaluate(`(()=>{const st=__app.st,t=Core.D.today();st.prog=[{id:'qa-local',tipo:'local',data:Core.D.iso(t+2),orador:'Carlos',destino:'Central',esboco:1,cantico:'',imagens:'',confirmado:''},{id:'qa-envio',tipo:'envio',data:Core.D.iso(t+3),orador:'Ana',destino:'Norte',esboco:1,cantico:'',imagens:''}];__app.go('inicio');})()`);
 assert.equal(await evaluate('document.querySelectorAll(".home-section")[0].querySelectorAll(".item").length'),1);
 assert.equal(await evaluate('document.querySelectorAll(".home-section")[1].querySelectorAll(".item").length'),1);
 assert.equal(await evaluate('[...document.querySelectorAll(".home-section")].every(s=>s.innerHTML.indexOf("class=\\"item\\"")<s.innerHTML.indexOf("class=\\"kpis\\""))'),true);
 await evaluate('__app.go("pend")');
 assert.equal(await evaluate('document.querySelectorAll(".pend-card [data-act=confirmar]").length'),1);
 await click('.pend-card [data-act="msg"]');
 assert.match(await evaluate('document.querySelector(".sheet").innerText'),/Solicitar confirmação/);
 assert.equal(await evaluate('__app.st.prog[0].confirmado'),'');
 await click('[data-act="closeSheet"]');
 fs.mkdirSync(path.join(root,'qa'),{recursive:true});
 for(const theme of ['claro','escuro']) {
   await evaluate('__app.st.config.temaVisual='+JSON.stringify(theme)+';__app.render()');
   const pendingShot=await send('Page.captureScreenshot',{format:'png'},session);
   fs.writeFileSync(path.join(root,'qa','pendencias-'+theme+'.png'),Buffer.from(pendingShot.data,'base64'));
 }
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:740,deviceScaleFactor:1,mobile:true},session);
 await evaluate('__app.st.config.tamanhoTexto="maior";__app.render()');
 assert.equal(await evaluate('[...document.querySelectorAll(".pend-card,.pend-filters,.pend-actions .btn")].every(e=>e.getBoundingClientRect().right<=innerWidth)'),true,'Pending controls overflow');
 const botoesAlinhados = `(()=>{const row=document.querySelector('.pend-confirmation-actions');const [solicitar,trocar]=[...row.children].map(el=>el.getBoundingClientRect());return solicitar.top===trocar.top && solicitar.height===trocar.height && Math.abs(solicitar.width-trocar.width)<1 && Math.abs(trocar.right-row.getBoundingClientRect().right)<1;})()`;
 assert.equal(await evaluate(botoesAlinhados),true,'Request and replacement should share a row at 320px');
 await click('.pend-card [data-act="confirmar"]');
 assert.equal(await evaluate('__app.st.prog[0].confirmado'),'SIM');
 assert.match(await evaluate('document.querySelector("#groupConfirmationText").value'),/^\*PROGRAMAÇÃO DE DISCURSO CONFIRMADA\*\n\n\*Data:\* [^\n]+\n\*Orador:\* Carlos\n\*Congregação do orador:\* Norte\n\*Tema:\* Nº 1 · Tema de teste\n\*Cântico:\* A definir\n\*Mídias:\* A definir$/);
 await click('[data-act="editarConfirmacaoGrupo"]');
 await change('#f_cant','45'); await change('#f_img','NÃO'); await click('[data-act="saveProg"]');
 assert.match(await evaluate('document.querySelector("#groupConfirmationText").value'),/\*Cântico:\* 45\n\*Mídias:\* Não/);
 await evaluate('window.open=url=>{window.__whatsapp=url;return {}; }');
 await click('[data-act="enviarConfirmacaoGrupo"]');
 assert.equal(await evaluate('new URL(window.__whatsapp).pathname'),'/');
 assert.equal(await evaluate('new URL(window.__whatsapp).searchParams.get("text")'),await evaluate('document.querySelector("#groupConfirmationText").value'));
 await click('[data-act="closeSheet"]');
 await evaluate('__app.st.prog[0].cantico="";__app.render()');
 assert.match(await evaluate('document.querySelector(".pend-card").innerText'),/Cântico a definir/);
 assert.equal(await evaluate('document.querySelectorAll(".pend-card [data-act=confirmar]").length'),0);
 assert.equal(await evaluate('document.querySelectorAll(".pend-card [data-act=trocarOrador]").length'),0);
 await click('.pend-card [data-act="editProg"]');
 assert.ok(await evaluate('!!document.querySelector(".sheet")'));
 assert.equal(await evaluate('!!document.querySelector(\'#f_conf option[value="substituir"]\')'),false);
 // A declined local booking can be reassigned in place without carrying over the original response.
 await evaluate(`(()=>{const s=__app.st,p=s.prog[0];Object.assign(p,{confirmado:'NÃO',cantico:8,imagens:'SIM',pedido:Core.D.iso(Core.D.today()),hora:'19h'});s.oradores.push({nome:'Bruno',cong:'Sul'});s.prog.push({...s.prog[1],id:'qa-conflito',data:p.data});__app.go('pend');})()`);
 assert.match(await evaluate('document.querySelector(".pend-card").innerText'),/Presença recusada/);
 assert.equal(await evaluate(botoesAlinhados),true,'Request again and replacement should share a row');
 await click('[data-act="trocarOrador"]');
 assert.deepEqual(await evaluate('[...document.querySelector("#sub_orador").options].map(o=>o.value)'),['','Bruno']);
 await click('[data-act="closeSheet"]');
 assert.equal(await evaluate('__app.st.prog[0].orador'),'Carlos');
 await evaluate('__app.go("prog")');
 await click('[data-act="editProg"][data-id="qa-local"]');
 await evaluate('document.querySelector("#f_hora").value="20h"');
 await change('#f_conf','substituir');
 assert.match(await evaluate('document.querySelector(".sheet h2").textContent'),/Substituir orador/);
 await click('[data-act="closeSheet"]');
 assert.deepEqual(await evaluate('[document.querySelector("#f_hora").value, document.querySelector("#f_conf").value]'),['20h','NÃO']);
 await evaluate('document.querySelector("#f_hora").value="19h"');
 await change('#f_conf','substituir');
 await change('#sub_orador','Bruno');
 await click('[data-act="salvarSubstituicao"][data-msg="sim"]');
 assert.match(await evaluate('document.querySelector("#m_txt").value'),/Olá, Bruno!/);
 assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('lista-oradores-v1')).prog[0]`),{
   id:'qa-local',tipo:'local',data:await evaluate('Core.D.iso(Core.D.today()+2)'),orador:'Bruno',destino:'Central',
   esboco:1,cantico:'',imagens:'',confirmado:'',pedido:'',hora:'19h',origem:'Sul'
 });
 await click('[data-act="confMsg"]');
 assert.match(await evaluate('document.querySelector("#groupConfirmationText").value'),/\*Orador:\* Bruno\n\*Congregação do orador:\* Sul/);
 await click('[data-act="closeSheet"]');
 // Keep the edited records visible across their history, the list and the calendar.
 const cadastrosOriginais = await evaluate('(({config,oradores,congregacoes,horarios,esbocos})=>({config,oradores,congregacoes,horarios,esbocos}))(__app.st)');
 await evaluate(`(()=>{const {st,ui}=__app,p=st.prog[0],hoje=Core.D.today();
   st.prog.push({...p,id:'qa-passado',data:Core.D.iso(hoje-1)},
     {...p,id:'qa-hoje',data:Core.D.iso(hoje),tipo:undefined},
     {...p,id:'qa-envio-origem',data:Core.D.iso(hoje+4),tipo:'envio',destino:'Norte'});
   p.hora='';st.config.visualizacao='calendario';Object.assign(ui.prog,{orador:'Bruno',dia:p.data,mes:p.data.slice(0,7)});__app.go('cadastros');
 })()`);
 await click('[data-act="hist"][data-v="Bruno"]');
 await click('[data-act="editFromHist"]');
 await change('#o_nome','Bruno Silva'); await change('#o_cong','Norte');
 await click('[data-act="saveOrad"]');
 assert.deepEqual(await evaluate(`(()=>{const ids=['qa-local','qa-hoje','qa-passado','qa-envio-origem'];return ids.map(id=>__app.st.prog.find(p=>p.id===id).origem);})()`),['Norte','Norte','Sul','Sul']);
 assert.equal(await evaluate('document.querySelector("#view .hero b").textContent'),'Bruno Silva');
 assert.ok(await evaluate('!!document.querySelector(\'[data-act="editProg"][data-id="qa-local"]\')'));
 await evaluate('__app.go("prog")');
 assert.equal(await evaluate('document.querySelector(\'[data-chg="calendarOrador"]\').value'),'Bruno Silva');
 assert.match(await evaluate('document.querySelector(".calendar-details").innerText'),/Bruno Silva[\s\S]*Norte → Central/);
 assert.doesNotMatch(await evaluate('document.querySelector(".calendar-details").innerText'),/Sul/);
 await evaluate('__app.go("cadastros")'); await click('[data-act="cadAba"][data-v="c"]');
 await click('[data-act="hist"][data-v="Central"]'); await click('[data-act="editFromHist"]');
 await change('#c_nome','Centro'); await change('#c_hora','18h30'); await click('[data-act="saveCong"]');
 assert.equal(await evaluate('document.querySelector("#view .hero b").textContent'),'Centro');
 await evaluate('__app.go("cadastros")'); await click('[data-act="cadAba"][data-v="e"]');
 await click('[data-act="hist"][data-v="1"]'); await click('[data-act="editFromHist"]');
 await change('#e_n','21'); await change('#e_tema','Tema atualizado'); await click('[data-act="saveEsb"]');
 assert.equal(await evaluate('document.querySelector("#view .hero b").textContent'),'Nº 21');
 await evaluate('__app.go("prog")');
 assert.match(await evaluate('document.querySelector(".calendar-details").innerText'),/18h30[\s\S]*Nº 21 · Tema atualizado[\s\S]*Norte → Centro/);
 await click('.calendar-details [data-act="editProg"]');
 assert.match(await evaluate('document.querySelector("#f_hora").placeholder'),/18h30/);
 const novaData = await evaluate('Core.D.iso(Core.D.today()+40)');
 await change('#f_data',novaData); await change('#f_hora','20h'); await change('#f_cant','17');
 await change('#f_img','NÃO'); await change('#f_conf','NÃO'); await click('[data-act="saveProg"]');
 assert.equal(await evaluate('document.querySelector(".calendar-day.selected").dataset.v'),novaData);
 const programacaoEditada = /20h[\s\S]*Tema atualizado[\s\S]*presença recusada[\s\S]*cântico 17[\s\S]*imagens NÃO/;
 assert.match(await evaluate('document.querySelector(".calendar-details").innerText'),programacaoEditada);
 await evaluate('__app.go("config")'); await change('[data-chg="cfgVisualizacao"]','lista'); await evaluate('__app.go("prog")');
 assert.match(await evaluate('document.querySelector(\'[data-act="editProg"][data-id="qa-local"]\').innerText'),programacaoEditada);
 assert.deepEqual(await evaluate(`(()=>{const p=JSON.parse(localStorage.getItem('lista-oradores-v1')).prog[0];return [p.data,p.orador,p.origem,p.destino,p.esboco,p.confirmado];})()`),[novaData,'Bruno Silva','Norte','Centro',21,'NÃO']);
 // Restore fixtures for the existing guided scheduling checks.
 await evaluate(`Object.assign(__app.st,${JSON.stringify(cadastrosOriginais)});Object.assign(__app.ui.prog,{mes:'',dia:'',orador:''});`);
 await evaluate('__app.st.prog=[];__app.st.informes=[];__app.st.config.temaVisual="claro";__app.st.config.tamanhoTexto="normal";__app.go("inicio")');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true},session);
 await click('[data-act="newEnvio"]');
 assert.match(await evaluate('document.querySelector(".sheet").innerText'),/Etapa 1 de 5/);
 await evaluate(`__app.st.oradores.push({nome:'Álvaro',cong:'Central'});__app.st.congregacoes.push('São José');`);
 await change('#w_tipo','envio');await evaluate('document.querySelector("#w_data").value="2027-01-17"');await click('[data-act="wizardNext"]');
 await click('.wizard-picker summary');
 await searchWizard('alv'); assert.deepEqual(await wizardResults(),['Álvaro']);
 await searchWizard('lvaro'); assert.deepEqual(await wizardResults(),[]);
 await searchWizard('Carlos'); assert.deepEqual(await wizardResults(),[]);
 assert.equal(await evaluate('document.querySelector(".wizard-picker [role=status]").hidden'),false);
 await searchWizard('ana'); await click('.wizard-choice[data-value="Ana"]'); await click('[data-act="wizardNext"]');
 await click('.wizard-picker summary'); await searchWizard('jos'); assert.deepEqual(await wizardResults(),['São José']);
 await searchWizard('ose'); assert.deepEqual(await wizardResults(),[]);
 await searchWizard('norte'); await click('.wizard-choice[data-value="Norte"]'); await click('[data-act="wizardNext"]');
 await click('.wizard-picker summary'); await searchWizard('1'); assert.deepEqual(await wizardResults(),['1']);
 await searchWizard('ema'); assert.deepEqual(await wizardResults(),[]);
 await searchWizard('tem tes'); await click('.wizard-choice[data-value="1"]'); await click('[data-act="wizardNext"]');
 assert.match(await evaluate('document.querySelector(".sheet").innerText'),/Revise o agendamento/);
 await click('[data-act="wizardSave"]');
 assert.equal(await evaluate('__app.st.prog.length'),1);
 assert.match(await evaluate('document.querySelector(".sheet").innerText'),/Informe da programação/);
 assert.equal(await evaluate('__app.st.informes.length'),1);
 // Native WhatsApp is replaced with a stub in this test; no external message is sent.
 await evaluate('window.open=()=>({})');await click('[data-act="sendMsg"]');
 assert.equal(await evaluate('__app.st.informes.at(-1).acao'),'Aberto no WhatsApp');
 await evaluate('__app.st.prog[0].destino="Sul";__app.go("informes")');
 assert.match(await evaluate('document.querySelector("#view").innerText'),/Programação alterada/);
 await evaluate('__app.go("config")');await change('[data-prop="temaVisual"]','escuro');await change('[data-prop="tamanhoTexto"]','grande');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');
 await change('[data-chg="cfgVisualizacao"]','calendario');await evaluate('__app.go("prog")');
 assert.ok(await evaluate('!!document.querySelector(".calendar-grid")'));
 await evaluate('__app.go("busca")');await evaluate(`(()=>{const el=document.querySelector('[data-inp="globalSearch"]');el.value='Ana';el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 assert.match(await evaluate('document.querySelector("#view").innerText'),/Ana/);
 await evaluate('__app.go("rodizio")');await change('[data-chg="rodTipo"]','envio');
 await evaluate('__app.go("compartilhar")');await change('[data-chg="cmpTipo"]','envio');await change('[data-chg="cmpIni"]','2027-01-01');await change('[data-chg="cmpFim"]','2027-01-31');await click('[data-act="zap"]');
 assert.match(await evaluate('document.querySelector(".sheet").innerText'),/Revisar antes de compartilhar/);
 await click('[data-act="closeSheet"]');
 await evaluate('__app.openProg({},__app.st.prog[0].id)');
 // Auto accept the delete confirmation through a test-only browser override.
 await evaluate('window.confirm=()=>true');await click('[data-act="delProg"]');
 assert.equal(await evaluate('__app.st.prog.length'),0);await evaluate('__app.go("lixeira")');await click('[data-act="undoDelete"]');assert.equal(await evaluate('__app.st.prog.length'),1);
 await evaluate('__app.go("inicio")');
 assert.match(await evaluate('getComputedStyle(document.querySelectorAll(".home-section .hero")[1]).backgroundImage'),/54, 118, 92/);
 await evaluate('document.querySelector("#toast").style.display="none"');
 fs.mkdirSync(path.join(root,'qa'),{recursive:true});
 const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},session);fs.writeFileSync(path.join(root,'qa','inicio-noturno.png'),Buffer.from(shot.data,'base64'));
 assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
 // Accessibility preferences remain usable at narrow widths, and survive a reload.
 await evaluate('__app.go("config")');await change('[data-prop="tamanhoTexto"]','maior');await change('[data-chg="contrast"]','sim');
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:740,deviceScaleFactor:1,mobile:true},session);
 for(const route of ['inicio','config','prog','pend','rodizio','busca','informes','lixeira']) {
   await evaluate('__app.go('+JSON.stringify(route)+')');
   assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true,route+' overflow');
 }
 await evaluate('__app.go("inicio")');await click('[data-act="newProg"]');
 assert.equal(await evaluate('document.activeElement.getAttribute("role")'),'dialog');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'},session);
 assert.equal(await evaluate('!!document.querySelector(".sheet")'),false);
 // A transfer saved by an older version is repaired on startup and persisted.
 await evaluate(`(()=>{const k='lista-oradores-v1',s=JSON.parse(localStorage.getItem(k));
   s.prog.push({id:'qa-carregado',tipo:'local',orador:'Carlos',origem:'Sul',destino:'Central',data:Core.D.iso(Core.D.today()+5)});
   localStorage.setItem(k,JSON.stringify(s));
 })()`);
 await send('Page.reload',{},session);
 for(let i=0;i<50;i++){try{if(await evaluate('!!window.__app && document.readyState === "complete"'))break;}catch{}await new Promise(r=>setTimeout(r,100));}
 assert.equal(await evaluate('__app.st.config.temaVisual'),'escuro');
 assert.equal(await evaluate('__app.st.config.visualizacao'),'calendario');
 assert.equal(await evaluate('__app.st.prog.length'),2);
 assert.equal(await evaluate(`JSON.parse(localStorage.getItem('lista-oradores-v1')).prog.find(p=>p.id==='qa-carregado').origem`),'Norte');
 assert.equal(await evaluate(`__app.st.prog.find(p=>p.id==='qa-carregado').origem`),'Norte');
 assert.ok(await evaluate('__app.st.informes.length>=2'));
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log('OK: Chrome 390px — agendamento guiado completo, informe, tema, calendário, busca, rodízio, revisão e desfazer.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser){if(ws?.readyState===1)await send('Browser.close').catch(()=>{});ws?.close();browser.kill();}server.close();});
