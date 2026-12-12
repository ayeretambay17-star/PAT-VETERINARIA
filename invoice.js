/* Comprobantes internos de Patitas. No genera CAE ni facturas fiscales ARCA. */
(() => {
  const $ = id => document.getElementById(id);
  const storageKey = "patitas-comprobantes-internos-v1";
  let items = [];
  let savedInvoices = [];
  let activeInvoice = null;
  try { savedInvoices = JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch (_) {}
  const fmt = value => "$ " + Number(value || 0).toLocaleString("es-AR", {minimumFractionDigits:2, maximumFractionDigits:2});
  const todayISO = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
  const persist = () => localStorage.setItem(storageKey, JSON.stringify(savedInvoices));
  const nextNumber = () => String(savedInvoices.reduce((m,x)=>Math.max(m,Number(x.number)||0),0)+1).padStart(6,"0");
  function fillOptions(){
    if(typeof data === "undefined") return;
    const c=$("invoiceClient"),p=$("invoiceProduct"); if(!c||!p)return;
    const oldC=c.value,oldP=p.value;
    c.innerHTML='<option value="">Seleccionar cliente...</option>'+data.clientes.map(x=>`<option value="${esc(x.id)}">${esc(x.nombre)}${x.dni?' · DNI '+esc(x.dni):''}</option>`).join("");
    p.innerHTML='<option value="">Seleccionar producto...</option>'+data.productos.map(x=>`<option value="${esc(x.id)}">${esc(x.nombre)} · ${fmt(x.precio)}</option>`).join("");
    c.value=oldC;p.value=oldP;
  }
  const clientSelected=()=>typeof data==='undefined'?null:data.clientes.find(x=>String(x.id)===$("invoiceClient").value)||null;
  function getInvoice(){const c=clientSelected();return {number:activeInvoice?.number||nextNumber(),date:$('invoiceDate').value||todayISO(),type:$('invoiceType').value,clientName:c?.nombre||'Cliente sin seleccionar',clientDni:c?.dni||'',items:items.map(x=>({...x})),notes:$('invoiceNotes').value.trim(),total:items.reduce((s,x)=>s+x.quantity*x.price,0)}}
  function preview(inv=getInvoice()){
    $('facEstado').textContent=inv.type.toUpperCase()+' · NO FISCAL';$('facTitulo').textContent=inv.type.toUpperCase();$('facNumero').textContent='N° '+inv.number;
    $('facFecha').textContent=new Date(inv.date+'T12:00:00').toLocaleDateString('es-AR');$('facCliente').textContent=inv.clientName+(inv.clientDni?' · DNI '+inv.clientDni:'');
    $('facItems').innerHTML=inv.items.length?inv.items.map(x=>`<div class="factura-fila"><span>${esc(x.description)} × ${x.quantity}</span><strong>${fmt(x.quantity*x.price)}</strong></div>`).join(''):'<div class="factura-fila"><span>Los artículos aparecerán aquí</span><strong>$ 0</strong></div>';
    $('facTotal').textContent=fmt(inv.total);$('facNotas').textContent=inv.notes?'Observaciones: '+inv.notes:'';renderInvoiceQR(inv);
  }
  function encodePayload(value){
    const bytes=unescape(encodeURIComponent(JSON.stringify(value)));
    return btoa(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function decodePayload(value){
    const base=value.replace(/-/g,'+').replace(/_/g,'/');
    return JSON.parse(decodeURIComponent(escape(atob(base))));
  }
  function renderInvoiceQR(inv){
    const box=$('facQr'); if(!box)return;
    box.innerHTML='';
    if(!inv.id){box.innerHTML='<span>QR</span>';return;}
    const payload={kind:'patitas-demo-invoice',version:1,id:inv.id,number:inv.number,date:inv.date,type:inv.type,clientName:inv.clientName,clientDni:inv.clientDni||'',items:inv.items,total:inv.total,notes:inv.notes||''};
    const url=location.origin+location.pathname+'#ver-factura='+encodePayload(payload);
    if(window.QRCode){new QRCode(box,{text:url,width:82,height:82,colorDark:'#17251f',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});}
    else box.textContent='QR no disponible';
  }
  function showSharedInvoice(){
    const match=location.hash.match(/^#ver-factura=(.+)$/); if(!match)return;
    let inv; try{inv=decodePayload(match[1]);}catch(_){return;}
    if(!inv||inv.kind!=='patitas-demo-invoice')return;
    const money=fmt(inv.total);
    const rows=(inv.items||[]).map(x=>`<tr><td>${esc(x.description)}</td><td>${Number(x.quantity)||0}</td><td>${fmt(x.price)}</td><td>${fmt((Number(x.quantity)||0)*(Number(x.price)||0))}</td></tr>`).join('');
    const view=document.createElement('div'); view.className='patitas-qr-verification';
    view.innerHTML=`<main class="patitas-qr-card"><div class="patitas-qr-top"><img src="logo-patitas.jpg" alt="Patitas Veterinaria"><span>DEMOSTRACIÓN · NO FISCAL</span></div><h1>Comprobante interno</h1><p class="patitas-qr-sub">Detalle compartido mediante código QR</p><div class="patitas-qr-meta"><p><b>Número:</b> ${esc(inv.number)}</p><p><b>Fecha:</b> ${new Date(inv.date+'T12:00:00').toLocaleDateString('es-AR')}</p><p><b>Cliente:</b> ${esc(inv.clientName)}${inv.clientDni?' · DNI '+esc(inv.clientDni):''}</p></div><div class="patitas-qr-table-wrap"><table><thead><tr><th>Artículo</th><th>Cant.</th><th>Precio</th><th>Subtotal</th></tr></thead><tbody>${rows}</tbody></table></div>${inv.notes?`<p class="patitas-qr-notes"><b>Observaciones:</b> ${esc(inv.notes)}</p>`:''}<div class="patitas-qr-total">TOTAL <strong>${money}</strong></div><p class="patitas-qr-warning">Este código muestra datos incluidos en un comprobante de demostración. No acredita autenticidad, pago ni validez fiscal. No está autorizado por ARCA y no contiene CAE.</p><small>ID: ${esc(inv.id)}</small></main>`;
    document.body.innerHTML=''; document.body.appendChild(view); document.title='Comprobante interno | Patitas Veterinaria';
  }
  function renderItems(){
    $('invoiceItemsEditor').innerHTML=items.length?items.map((x,i)=>`<tr><td>${esc(x.description)}</td><td>${x.quantity}</td><td>${fmt(x.price)}</td><td><b>${fmt(x.quantity*x.price)}</b></td><td><button class="invoice-remove-item" type="button" data-remove-item="${i}" aria-label="Quitar artículo">×</button></td></tr>`).join(''):'<tr><td colspan="5" class="empty-cell">Todavía no agregaste artículos.</td></tr>';
    $('invoiceItemCount').textContent=items.length+' artículo'+(items.length===1?'':'s');
    $('invoiceItemsEditor').querySelectorAll('[data-remove-item]').forEach(b=>b.addEventListener('click',()=>{items.splice(Number(b.dataset.removeItem),1);renderItems();preview();}));
  }
  function history(){
    $('invoiceHistoryTable').innerHTML=savedInvoices.length?[...savedInvoices].reverse().map(x=>`<tr><td><b>${esc(x.number)}</b></td><td>${new Date(x.date+'T12:00:00').toLocaleDateString('es-AR')}</td><td>${esc(x.clientName)}</td><td>${esc(x.type)}</td><td><b>${fmt(x.total)}</b></td><td><button class="text-button" type="button" data-view-invoice="${esc(x.id)}">Ver</button></td></tr>`).join(''):'<tr><td colspan="6" class="empty-cell">Todavía no hay comprobantes guardados.</td></tr>';
    $('invoiceHistoryTable').querySelectorAll('[data-view-invoice]').forEach(b=>b.addEventListener('click',()=>{const x=savedInvoices.find(v=>v.id===b.dataset.viewInvoice);if(!x)return;activeInvoice=x;items=x.items.map(v=>({...v}));$('invoiceDate').value=x.date;$('invoiceType').value=x.type;$('invoiceNotes').value=x.notes||'';const c=typeof data==='undefined'?null:data.clientes.find(v=>v.nombre===x.clientName);$('invoiceClient').value=c?String(c.id):'';renderItems();preview(x);window.scrollTo({top:$('page-facturas').offsetTop,behavior:'smooth'});}));
  }
  function reset(){items=[];activeInvoice=null;$('invoiceClient').value='';$('invoiceDate').value=todayISO();$('invoiceType').value='Comprobante interno';$('invoiceProduct').value='';$('invoiceQuantity').value='1';$('invoicePrice').value='';$('invoiceNotes').value='';fillOptions();renderItems();preview();}
  $('btnNuevaFactura').addEventListener('click',()=>{fillOptions();reset();$('invoiceClient').focus();});
  $('invoiceProduct').addEventListener('change',()=>{const p=data.productos.find(x=>String(x.id)===$('invoiceProduct').value);$('invoicePrice').value=p?Number(p.precio||0):'';});
  $('btnAgregarItem').addEventListener('click',()=>{const p=data.productos.find(x=>String(x.id)===$('invoiceProduct').value);const q=Math.floor(Number($('invoiceQuantity').value)),price=Number($('invoicePrice').value);if(!p){showToast('Seleccioná un producto.');return;}if(!Number.isFinite(q)||q<1||!Number.isFinite(price)||price<0){showToast('Revisá cantidad y precio.');return;}items.push({description:p.nombre,quantity:q,price});$('invoiceProduct').value='';$('invoiceQuantity').value='1';$('invoicePrice').value='';renderItems();preview();});
  ['invoiceClient','invoiceDate','invoiceType','invoiceNotes'].forEach(id=>{ $(id).addEventListener('change',()=>preview());$(id).addEventListener('input',()=>preview()); });
  $('btnLimpiarFactura').addEventListener('click',reset);
  $('btnGuardarFactura').addEventListener('click',()=>{const x=getInvoice();if(!clientSelected()){showToast('Seleccioná un cliente antes de guardar.');return;}if(!x.items.length){showToast('Agregá al menos un producto.');return;}if(activeInvoice){x.id=activeInvoice.id;const i=savedInvoices.findIndex(v=>v.id===activeInvoice.id);if(i>=0)savedInvoices[i]={...x};}else{x.id=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2));savedInvoices.push({...x});}persist();activeInvoice=null;history();preview(x);showToast('Comprobante guardado en este navegador.');});
  $('btnImprimirFactura').addEventListener('click',()=>{preview();window.print();});
  // El QR escaneado es solo lectura: no se presenta como validación fiscal.
  const status=$('scanStatus');if(status){const observer=new MutationObserver(()=>{$('facEstado').textContent='QR LEÍDO · NO VALIDADO POR ARCA';});observer.observe(status,{childList:true,characterData:true,subtree:true});}
  showSharedInvoice();
  if(!location.hash.startsWith('#ver-factura=')){$('invoiceDate').value=todayISO();fillOptions();renderItems();preview();history();}
  document.querySelector('[data-page="facturas"]')?.addEventListener('click',fillOptions);
})();