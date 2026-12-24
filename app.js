/* Pacas Store - lógica principal */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const money = (n) => new Intl.NumberFormat("es-DO",{style:"currency",currency:"DOP",minimumFractionDigits:2}).format(Number(n)||0);
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmtDate = (s) => s ? new Date(`${s}T12:00:00`).toLocaleDateString("es-DO",{day:"2-digit",month:"short",year:"numeric"}) : "—";
  const state = {db:null,records:[],supabase:null,session:null,activeView:"dashboard",editingInventory:null};
  const categories = ["Poloche","Abrigo","Pantalón","Falda","Vestido","Camisa","Short","Otro"];

  function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800);}
  function openDB(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open("PacasStoreDB",1);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("records")){const s=db.createObjectStore("records",{keyPath:"id"});s.createIndex("type","type",{unique:false});}};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  function tx(mode,callback){
    return new Promise((resolve,reject)=>{
      const t=state.db.transaction("records",mode),s=t.objectStore("records");
      let result;try{result=callback(s);}catch(e){reject(e);return;}
      t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
    });
  }
  async function loadRecords(){state.records=await new Promise((resolve,reject)=>{const r=state.db.transaction("records").objectStore("records").getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});}
  async function putRecord(record){record.updatedAt=new Date().toISOString();await tx("readwrite",s=>s.put(record));const i=state.records.findIndex(x=>x.id===record.id);if(i>=0)state.records[i]=record;else state.records.push(record);}
  async function removeRecord(id){await tx("readwrite",s=>s.delete(id));state.records=state.records.filter(x=>x.id!==id);}
  const sales=()=>state.records.filter(r=>r.type==="sale").map(r=>r.data);
  const payments=()=>state.records.filter(r=>r.type==="payment").map(r=>r.data);
  const inventory=()=>state.records.filter(r=>r.type==="inventory").map(r=>r.data);
  const expenses=()=>state.records.filter(r=>r.type==="expense").map(r=>r.data);
  const rec=(id)=>state.records.find(r=>r.id===id);
  function salePayments(saleId){return payments().filter(p=>p.saleId===saleId);}
  function paidAmount(saleId){return salePayments(saleId).reduce((a,p)=>a+Number(p.amount||0),0);}
  function totalSale(sale){return (sale.items||[]).reduce((a,i)=>a+Number(i.quantity||0)*Number(i.price||0),0);}
  function soldAmount(sale){return Math.max(0,totalSale(sale)-Number(sale.forgiven||0));}
  function balance(sale){return Math.max(0,totalSale(sale)-paidAmount(sale.id)-Number(sale.forgiven||0));}
  function saleStatus(sale){const b=balance(sale),p=paidAmount(sale.id);return b<=0.009?(Number(sale.forgiven||0)>0?"Cerrada":"Pagado"):p>0?"Abono parcial":"Pendiente";}
  function badge(status){const c=status==="Pagado"?"badge-paid":status==="Cerrada"?"badge-closed":status==="Abono parcial"?"badge-partial":"badge-pending";return `<span class="badge ${c}">${escapeHTML(status)}</span>`;}
  function customerName(name){return String(name||"").trim();}
  function customerTotals(list=sales()){
    const map=new Map();
    for(const s of list){
      const name=customerName(s.client);const key=name.toLocaleLowerCase("es");
      if(!map.has(key))map.set(key,{name,orders:0,sold:0,received:0,owed:0});
      const x=map.get(key);x.orders++;x.sold+=soldAmount(s);x.received+=paidAmount(s.id);x.owed+=balance(s);
    }
    return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));
  }
  function showView(view){
    state.activeView=view;
    $$(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${view}`));
    $$(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
    const labels={dashboard:["RESUMEN DEL NEGOCIO","Panel principal"],sales:["REGISTRO DE OPERACIONES","Registrar venta"],inventory:["CONTROL DE PRENDAS","Inventario"],debts:["CUENTAS POR COBRAR","Deudas pendientes"],paid:["VENTAS COMPLETADAS","Pagados"],clients:["DIRECTORIO","Clientes"],reports:["ANÁLISIS DEL NEGOCIO","Reportes"],settings:["PREFERENCIAS","Configuración"],expenses:["CONTROL DEL DINERO","Gastos y pérdidas"],periods:["CIERRES Y ENTREGAS","Períodos"]};
    $("#topEyebrow").textContent=labels[view][0];$("#pageTitle").textContent=labels[view][1];$("#sidebar").classList.remove("open");
    renderAll();
  }
  function productRow(item={}){
    const row=document.createElement("div");row.className="product-row";
    const options=categories.map(c=>`<option ${item.category===c?"selected":""}>${c}</option>`).join("");
    const invOptions=inventory().map(i=>`<option value="${escapeHTML(i.id)}" ${item.inventoryId===i.id?"selected":""}>${escapeHTML(i.name)} (${Number(i.quantity)} disp.)</option>`).join("");
    row.innerHTML=`<div class="product-row-head"><strong>Producto <span class="product-index"></span></strong><button type="button" class="remove-product">Quitar</button></div>
      <div class="product-fields">
        <label>Categoría<select class="p-category" required><option value="">Seleccionar</option>${options}</select></label>
        <label>Nombre / referencia<input class="p-name" placeholder="Ej. Poloche negro" value="${escapeHTML(item.name||"")}"></label>
        <label>Cantidad<input class="p-quantity" type="number" min="1" step="1" value="${item.quantity??1}" required></label>
        <label>Precio unitario (RD$)<input class="p-price" type="number" min="0" step="0.01" value="${item.price??""}" placeholder="0.00" required></label>
        <label>Vincular inventario<select class="p-inventory"><option value="">No descontar inventario</option>${invOptions}</select></label>
      </div><div class="line-subtotal">Subtotal <strong>RD$ 0.00</strong></div>`;
    row.querySelector(".remove-product").addEventListener("click",()=>{row.remove();renumberProducts();updateSaleTotal();});
    row.querySelectorAll("input,select").forEach(el=>el.addEventListener("input",updateSaleTotal));
    return row;
  }
  function addProduct(item){$("#saleItems").append(productRow(item));renumberProducts();updateSaleTotal();}
  function renumberProducts(){$$("#saleItems .product-row").forEach((r,i)=>r.querySelector(".product-index").textContent=i+1);}
  function getFormItems(){return $$("#saleItems .product-row").map(r=>({category:r.querySelector(".p-category").value,name:r.querySelector(".p-name").value.trim(),quantity:Number(r.querySelector(".p-quantity").value),price:Number(r.querySelector(".p-price").value),inventoryId:r.querySelector(".p-inventory").value||null}));}
  function updateSaleTotal(){
    let total=0;let count=0;
    $$("#saleItems .product-row").forEach(r=>{const q=Number(r.querySelector(".p-quantity").value)||0,p=Number(r.querySelector(".p-price").value)||0,sub=q*p;total+=sub;count+=q;r.querySelector(".line-subtotal strong").textContent=money(sub);});
    $("#saleTotal").textContent=money(total);$("#itemCount").textContent=`${count} unidad${count===1?"":"es"}`;
    const received=Number($("#initialPayment").value)||0;$("#saleBalance").textContent=money(Math.max(0,total-received));
    $("#initialPayment").max=total;
  }
  async function saveSale(e){
    e.preventDefault();
    const client=customerName($("#saleClient").value),items=getFormItems(),date=$("#saleDate").value||today(),description=$("#saleDescription").value.trim(),total=items.reduce((a,i)=>a+i.quantity*i.price,0),received=Number($("#initialPayment").value)||0;
    if(!client){toast("Escribe el nombre del cliente.");return;}
    if(!items.length||items.some(i=>!i.category||!Number.isInteger(i.quantity)||i.quantity<1||!Number.isFinite(i.price)||i.price<0)){toast("Revisa categoría, cantidad y precio de cada producto.");return;}
    if(received<0||received>total){toast("El pago inicial no puede ser mayor que el total.");return;}
    for(const item of items){if(item.inventoryId){const inv=rec(item.inventoryId)?.data;if(!inv||inv.quantity<item.quantity){toast(`No hay suficientes unidades en inventario: ${inv?.name||"prenda"}.`);return;}}}
    const saleId=uid(),sale={id:saleId,client,date,description,items,total,createdAt:new Date().toISOString()};
    await putRecord({id:saleId,type:"sale",data:sale});
    if(received>0)await putRecord({id:uid(),type:"payment",data:{saleId,amount:received,date,note:"Pago inicial",createdAt:new Date().toISOString()}});
    for(const item of items){if(item.inventoryId){const r=rec(item.inventoryId),d={...r.data,quantity:r.data.quantity-item.quantity};await putRecord({...r,data:d});}}
    $("#saleForm").reset();$("#saleDate").value=today();$("#saleItems").innerHTML="";addProduct();$("#initialPayment").value=0;updateSaleTotal();
    toast("Venta guardada correctamente.");showView("dashboard");
  }
  function renderDashboard(){
    const all=curSales(),todaySales=all.filter(s=>s.date===today()),collected=curPayments().reduce((a,p)=>a+Number(p.amount||0),0),owed=all.reduce((a,s)=>a+balance(s),0),todayTotal=todaySales.reduce((a,s)=>a+soldAmount(s),0);
    $("#statCollected").textContent=money(collected);$("#statPending").textContent=money(owed);$("#statToday").textContent=money(todayTotal);$("#statSales").textContent=all.length;
    const recent=[...all].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||"")).slice(0,6);
    $("#recentSales").innerHTML=recent.length?table(["Cliente","Fecha","Total","Estado"],recent.map(s=>[`<span class="td-main">${escapeHTML(s.client)}</span><span class="td-sub">${(s.items||[]).length} tipo(s) de prenda</span>`,fmtDate(s.date),`<span class="amount">${money(totalSale(s))}</span>`,badge(saleStatus(s))])):empty("Todavía no hay ventas registradas.");
    const debtors=customerTotals(curSales()).filter(c=>c.owed>0.009).slice(0,6);
    $("#debtPreview").innerHTML=debtors.length?debtors.map(c=>`<div class="person-row"><div><strong>${escapeHTML(c.name)}</strong><small>${c.orders} venta(s) · Ha pagado ${money(c.received)}</small></div><b>${money(c.owed)}</b></div>`).join(""):empty("No hay clientes con deudas pendientes.");
  }
  function table(headers,rows){return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v??""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
  function empty(msg){return `<div class="empty-state">${escapeHTML(msg)}</div>`;}
  function renderInventory(){
    const q=$("#inventorySearch").value.toLocaleLowerCase("es"),list=inventory().filter(i=>`${i.name} ${i.category}`.toLocaleLowerCase("es").includes(q));
    $("#inventoryCount").textContent=`${list.length} referencia(s)`;
    $("#inventoryTable").innerHTML=list.length?table(["Prenda","Categoría","Existencia","Precio venta","Costo","Acciones"],list.map(i=>[`<span class="td-main">${escapeHTML(i.name)}</span>`,escapeHTML(i.category),`<span class="amount">${i.quantity}</span>`,money(i.price||0),money(i.cost||0),`<button class="action-btn primary" data-edit-inv="${i.id}">Editar</button><button class="action-btn danger" data-delete-inv="${i.id}">Eliminar</button>`])):empty("No hay prendas en inventario. Agrega la primera referencia.");
    $$("[data-edit-inv]").forEach(b=>b.onclick=()=>editInventory(b.dataset.editInv));
    $$("[data-delete-inv]").forEach(b=>b.onclick=()=>deleteInventory(b.dataset.deleteInv));
  }
  function editInventory(id){const i=rec(id)?.data;if(!i)return;$("#inventoryId").value=i.id;$("#inventoryName").value=i.name;$("#inventoryCategory").value=i.category;$("#inventoryQuantity").value=i.quantity;$("#inventoryPrice").value=i.price||0;$("#inventoryCost").value=i.cost||0;$("#inventoryFormTitle").textContent="Editar prenda";$("#inventoryForm").classList.remove("hidden");}
  async function deleteInventory(id){if(!confirm("¿Eliminar esta referencia del inventario?"))return;await removeRecord(id);renderAll();toast("Prenda eliminada del inventario.");}
  async function saveInventory(e){e.preventDefault();const id=$("#inventoryId").value||uid(),data={id,name:$("#inventoryName").value.trim(),category:$("#inventoryCategory").value,quantity:Number($("#inventoryQuantity").value),price:Number($("#inventoryPrice").value)||0,cost:Number($("#inventoryCost").value)||0};if(!data.name||!data.category||!Number.isInteger(data.quantity)||data.quantity<0){toast("Completa correctamente los datos del inventario.");return;}await putRecord({id,type:"inventory",data});$("#inventoryForm").reset();$("#inventoryId").value="";$("#inventoryForm").classList.add("hidden");renderAll();toast("Inventario guardado.");}
  function openPayment(saleId){const s=sales().find(x=>x.id===saleId);if(!s)return;$("#paymentSaleId").value=saleId;$("#paymentTitle").textContent=`Pago de ${s.client}`;$("#paymentSubtitle").textContent=`Total ${money(totalSale(s))} · Abonado ${money(paidAmount(s.id))} · Debe ${money(balance(s))}`;$("#paymentAmount").value=balance(s);$("#paymentAmount").max=balance(s);$("#paymentDate").value=today();$("#paymentNote").value="";$("#paymentModal").classList.remove("hidden");}
  async function savePayment(e){e.preventDefault();const saleId=$("#paymentSaleId").value,s=sales().find(x=>x.id===saleId),amount=Number($("#paymentAmount").value);if(!s||!amount||amount<=0||amount>balance(s)+.009){toast("El monto debe ser mayor que cero y no superar la deuda.");return;}await putRecord({id:uid(),type:"payment",data:{saleId,amount,date:$("#paymentDate").value||today(),note:$("#paymentNote").value.trim(),createdAt:new Date().toISOString()}});$("#paymentModal").classList.add("hidden");renderAll();toast(balance(s)<=amount+.009?"Pago registrado. La venta quedó pagada.":"Abono registrado correctamente.");}
  function saleActions(s){
    const ai=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
    const eye=ai('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
    const plus=ai('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>');
    const check=ai('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>');
    const trash=ai('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>');
    return `<div class="row-actions"><button class="action-btn primary" data-detail-sale="${s.id}">${eye}Ver detalle</button>${balance(s)>.009?`<button class="action-btn success" data-pay-sale="${s.id}">${plus}Registrar abono</button><button class="action-btn warn" data-close-sale="${s.id}">${check}Cerrar deuda</button>`:""}<button class="action-btn danger" data-delete-sale="${s.id}">${trash}Eliminar</button></div>`;
  }
  function bindSaleActions(){ $$("[data-pay-sale]").forEach(b=>b.onclick=()=>openPayment(b.dataset.paySale));$$("[data-detail-sale]").forEach(b=>b.onclick=()=>showSaleDetail(b.dataset.detailSale));$$("[data-close-sale]").forEach(b=>b.onclick=()=>closeDebt(b.dataset.closeSale));$$("[data-delete-sale]").forEach(b=>b.onclick=()=>deleteSale(b.dataset.deleteSale));}
  function renderDebts(){
    const q=$("#debtSearch").value.toLocaleLowerCase("es"),list=sales().filter(s=>balance(s)>.009&&s.client.toLocaleLowerCase("es").includes(q)).sort((a,b)=>b.date.localeCompare(a.date));
    $("#debtTotal").textContent=`${money(list.reduce((a,s)=>a+balance(s),0))} pendiente en resultados`;
    $("#debtsTable").innerHTML=list.length?table(["Cliente","Fecha venta","Descripción / productos","Total","Abonado","Debe","Acciones"],list.map(s=>[`<span class="td-main">${escapeHTML(s.client)}</span>${periodStart()&&!inPeriod(s.createdAt)?`<span class="td-sub">Período anterior</span>`:""}`,fmtDate(s.date),`${(s.items||[]).map(i=>`${escapeHTML(i.category)} × ${i.quantity}`).join(", ")}`,money(totalSale(s)),money(paidAmount(s.id)),`<span class="amount text-debt">${money(balance(s))}</span>`,saleActions(s)])):empty("No se encontraron deudas pendientes.");
    bindSaleActions();
  }
  function renderPaid(){
    const q=$("#paidSearch").value.toLocaleLowerCase("es"),list=sales().filter(s=>balance(s)<=.009&&s.client.toLocaleLowerCase("es").includes(q)).sort((a,b)=>b.date.localeCompare(a.date));
    $("#paidTable").innerHTML=list.length?table(["Cliente","Fecha venta","Productos","Total pagado","Estado","Acciones"],list.map(s=>[`<span class="td-main">${escapeHTML(s.client)}</span>`,fmtDate(s.date),(s.items||[]).map(i=>`${escapeHTML(i.category)} × ${i.quantity}`).join(", "),money(paidAmount(s.id)),badge(saleStatus(s)),saleActions(s)])):empty("Todavía no hay ventas completamente pagadas.");
    bindSaleActions();
  }
  function renderClients(){
    const q=$("#clientSearch").value.toLocaleLowerCase("es"),list=customerTotals().filter(c=>c.name.toLocaleLowerCase("es").includes(q));
    $("#clientsTable").innerHTML=list.length?table(["Cliente","Ventas","Total comprado","Ha pagado","Debe",""],list.map(c=>[`<span class="td-main">${escapeHTML(c.name)}</span>`,c.orders,money(c.sold),money(c.received),`<span class="amount ${c.owed>.009?"text-debt":""}">${money(c.owed)}</span>`,`<button class="action-btn primary" data-client="${escapeHTML(c.name)}">Ver historial</button>`])):empty("No hay clientes que coincidan con la búsqueda.");
    $$("[data-client]").forEach(b=>b.onclick=()=>showClientDetail(b.dataset.client));
  }
  function showClientDetail(name){
    const ss=sales().filter(s=>s.client.toLocaleLowerCase("es")===name.toLocaleLowerCase("es"));const sold=ss.reduce((a,s)=>a+soldAmount(s),0),received=ss.reduce((a,s)=>a+paidAmount(s.id),0),owed=ss.reduce((a,s)=>a+balance(s),0),box=$("#clientDetail");
    box.classList.remove("hidden");box.innerHTML=`<div class="client-detail-head"><div><h3>${escapeHTML(name)}</h3><p class="muted">Historial de compras y pagos</p></div><button class="action-btn" id="closeClientDetail">Cerrar</button></div><div class="detail-summary"><div class="detail-pill">Compras<strong>${money(sold)}</strong></div><div class="detail-pill">Pagado<strong>${money(received)}</strong></div><div class="detail-pill">Debe<strong class="${owed>.009?"text-debt":""}">${money(owed)}</strong></div></div>${table(["Fecha","Productos","Total","Abonado","Saldo","Estado",""],ss.map(s=>[fmtDate(s.date),(s.items||[]).map(i=>`${escapeHTML(i.category)} × ${i.quantity}`).join(", "),money(totalSale(s)),money(paidAmount(s.id)),money(balance(s)),badge(saleStatus(s)),saleActions(s)]))}`;
    $("#closeClientDetail").onclick=()=>box.classList.add("hidden");bindSaleActions();box.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function showSaleDetail(id){
    const s=sales().find(x=>x.id===id);if(!s)return;const ps=salePayments(id).sort((a,b)=>a.date.localeCompare(b.date));
    const detail=`Venta de ${s.client}\nFecha: ${s.date}\nDescripción: ${s.description||"—"}\n\nProductos:\n${s.items.map(i=>`${i.category} ${i.name||""} | Cantidad: ${i.quantity} | Precio: ${money(i.price)} | Subtotal: ${money(i.quantity*i.price)}`).join("\n")}\n\nTotal: ${money(totalSale(s))}\nPagado: ${money(paidAmount(id))}\nPendiente: ${money(balance(s))}${Number(s.forgiven||0)>0?`\nSaldo cerrado (no cobrado): ${money(s.forgiven)}`:""}\n\nPagos:\n${ps.map(p=>`${p.date}: ${money(p.amount)} ${p.note||""}`).join("\n")||"Sin pagos"}`;
    alert(detail);
  }
  function renderReports(){
    const from=$("#reportFrom").value,to=$("#reportTo").value,ss=sales().filter(s=>(!from||s.date>=from)&&(!to||s.date<=to)),saleTotal=ss.reduce((a,s)=>a+soldAmount(s),0),paymentList=payments().filter(p=>(!from||p.date>=from)&&(!to||p.date<=to)),collected=paymentList.reduce((a,p)=>a+Number(p.amount),0),owed=sales().reduce((a,s)=>a+balance(s),0);
    $("#reportSales").textContent=money(saleTotal);$("#reportCollected").textContent=money(collected);$("#reportPending").textContent=money(owed);
    const days=new Map();ss.forEach(s=>{const d=s.date;if(!days.has(d))days.set(d,{date:d,sales:0,amount:0});const x=days.get(d);x.sales++;x.amount+=soldAmount(s);});
    $("#dailyReport").innerHTML=days.size?table(["Día","Ventas","Total vendido"],[...days.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(x=>[fmtDate(x.date),x.sales,`<span class="amount">${money(x.amount)}</span>`])):empty("No hay ventas en este período.");
    const clients=customerTotals().filter(c=>c.sold>0);
    $("#personReport").innerHTML=clients.length?table(["Cliente","Ventas","Total comprado","Dinero recibido","Pendiente"],clients.map(c=>[escapeHTML(c.name),c.orders,money(c.sold),money(c.received),c.owed>.009?`<span class="amount text-debt">${money(c.owed)}</span>`:money(c.owed)])):empty("Todavía no hay clientes registrados.");
  }
  const startMoney=()=>Number(rec("settings-main")?.data?.initialMoney)||0;
  const totalExpenses=()=>curExpenses().reduce((a,x)=>a+Number(x.amount||0),0);
  const availableMoney=()=>startMoney()+curPayments().reduce((a,p)=>a+Number(p.amount||0),0)-totalExpenses();
  async function removeRemote(id){
    if(!state.supabase||!state.session)return;
    try{const r=await state.supabase.from("business_records").delete().eq("user_id",state.session.user.id).eq("id",id);if(r.error)console.error(r.error);}catch(e){console.error(e);}
  }
  function renderExpenses(){
    const start=startMoney(),spent=totalExpenses(),avail=availableMoney();
    $("#statStart").textContent=money(start);$("#statExpenses").textContent=money(spent);$("#statAvailable").textContent=money(avail);
    $("#statAvailable").closest(".stat-card").classList.toggle("negative",avail<0);
    $("#expAvailable").textContent=money(avail);$("#expAvailable").classList.toggle("text-debt",avail<0);
    if(document.activeElement!==$("#startMoney"))$("#startMoney").value=start;
    const q=$("#expenseSearch").value.toLocaleLowerCase("es"),list=curExpenses().filter(x=>`${x.concept} ${x.kind}`.toLocaleLowerCase("es").includes(q)).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||"").localeCompare(a.createdAt||""));
    $("#expenseTotal").textContent=`${money(list.reduce((a,x)=>a+Number(x.amount||0),0))} en gastos y pérdidas`;
    $("#expensesTable").innerHTML=list.length?table(["Fecha","Concepto","Tipo","Monto",""],list.map(x=>[fmtDate(x.date),`<span class="td-main">${escapeHTML(x.concept)}</span>`,escapeHTML(x.kind),`<span class="amount text-debt">− ${money(x.amount)}</span>`,`<button class="action-btn danger" data-delete-exp="${x.id}">Eliminar</button>`])):empty("Todavía no has registrado gastos ni pérdidas.");
    $$("[data-delete-exp]").forEach(b=>b.onclick=()=>deleteExpense(b.dataset.deleteExp));
  }
  const settings=()=>rec("settings-main")?.data||{};
  const periodStart=()=>settings().periodStart||"";
  const closedPeriods=()=>settings().periods||[];
  const inPeriod=ts=>!periodStart()||(!!ts&&ts>=periodStart());
  const curSales=()=>sales().filter(s=>inPeriod(s.createdAt));
  const curPayments=()=>payments().filter(p=>inPeriod(p.createdAt));
  const curExpenses=()=>expenses().filter(x=>inPeriod(x.createdAt));
  const fmtStamp=iso=>iso?new Date(iso).toLocaleString("es-DO",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}):"—";
  async function saveSettings(patch){
    const cur=rec("settings-main");
    await putRecord({id:"settings-main",type:"settings",data:{...(cur?.data||{}),id:"settings-main",...patch}});
  }
  function buildReport(){
    const all=sales(),cs=curSales(),ps=curPayments(),ex=curExpenses(),init=startMoney();
    const collected=ps.reduce((a,p)=>a+Number(p.amount||0),0),spent=ex.reduce((a,x)=>a+Number(x.amount||0),0);
    let start=periodStart();
    if(!start)start=[...all,...payments(),...expenses()].map(x=>x.createdAt).filter(Boolean).sort()[0]||"";
    const find=id=>all.find(s=>s.id===id);
    const open=all.filter(s=>balance(s)>.009);
    return {
      number:closedPeriods().length+1,start,end:"",initialMoney:init,collected,expensesTotal:spent,available:init+collected-spent,
      salesCount:cs.length,soldTotal:cs.reduce((a,s)=>a+soldAmount(s),0),pendingPeriod:cs.reduce((a,s)=>a+balance(s),0),
      sales:[...cs].sort((a,b)=>a.date.localeCompare(b.date)).map(s=>({date:s.date,client:s.client,sold:soldAmount(s),paid:paidAmount(s.id),balance:balance(s),status:saleStatus(s)})),
      payments:[...ps].sort((a,b)=>a.date.localeCompare(b.date)).map(p=>({date:p.date,client:find(p.saleId)?.client||"—",amount:Number(p.amount||0),note:p.note||"",prev:!!periodStart()&&!!find(p.saleId)&&!inPeriod(find(p.saleId).createdAt)})),
      expenses:[...ex].sort((a,b)=>a.date.localeCompare(b.date)).map(x=>({date:x.date,concept:x.concept,kind:x.kind,amount:Number(x.amount||0)})),
      openDebts:[...open].sort((a,b)=>a.date.localeCompare(b.date)).map(s=>({client:s.client,date:s.date,total:totalSale(s),paid:paidAmount(s.id),balance:balance(s),prev:!!periodStart()&&!inPeriod(s.createdAt)})),
      openDebtsTotal:open.reduce((a,s)=>a+balance(s),0)
    };
  }
  function downloadReport(rep){
    try{if(!window.PeriodPDF||!window.jspdf)throw new Error("PDF no disponible");window.PeriodPDF.download(rep);return true;}
    catch(e){console.error(e);toast("No se pudo crear el PDF. Revisa tu conexión a Internet y vuelve a intentar.");return false;}
  }
  async function closePeriod(){
    const rep=buildReport();
    if(!rep.salesCount&&!rep.payments.length&&!rep.expenses.length&&!rep.initialMoney){toast("Todavía no hay movimientos en este período para cerrar.");return;}
    if(!confirm(`Cerrar el período #${rep.number}\n\nDinero a entregar: ${money(rep.available)}\n(Inicial ${money(rep.initialMoney)} + cobrado ${money(rep.collected)} − gastos ${money(rep.expensesTotal)})\n\nSe descargará el informe en PDF y empezará un período nuevo en cero. No se borra nada del período anterior.\n\n¿Continuar?`))return;
    rep.end=new Date().toISOString();
    await saveSettings({periods:[...closedPeriods(),rep],periodStart:rep.end,initialMoney:0});
    renderAll();
    if(downloadReport(rep))toast(`Período #${rep.number} cerrado. Empezó el período #${rep.number+1}.`);
    else toast(`Período #${rep.number} cerrado. Descarga el PDF desde Períodos cuando tengas Internet.`);
  }
  function renderPeriods(){
    const cur=buildReport(),done=closedPeriods();
    $("#periodNumber").textContent=`Período #${cur.number} (actual)`;
    $("#periodSince").textContent=cur.start?`Desde ${fmtStamp(cur.start)}`:"Desde el inicio del sistema";
    $("#periodBannerText").innerHTML=`<strong>Período #${cur.number}</strong> · ${cur.start?`desde ${fmtStamp(cur.start)}`:"desde el inicio"}`;
    $("#pdInitial").textContent=money(cur.initialMoney);$("#pdCollected").textContent=money(cur.collected);$("#pdExpenses").textContent=money(cur.expensesTotal);$("#pdAvailable").textContent=money(cur.available);
    $("#pdAvailable").closest(".stat-card").classList.toggle("negative",cur.available<0);
    $("#pdExtra").textContent=`${cur.salesCount} venta(s) · vendido ${money(cur.soldTotal)} · pendiente de estas ventas ${money(cur.pendingPeriod)} · deudas totales abiertas ${money(cur.openDebtsTotal)}`;
    $("#periodsTable").innerHTML=done.length?table(["Período","Desde","Hasta","Cobrado","Gastos","Entregado",""],[...done].reverse().map(p=>[`<span class="td-main">#${p.number}</span>`,fmtStamp(p.start),fmtStamp(p.end),money(p.collected),`<span class="amount text-debt">${money(p.expensesTotal)}</span>`,`<span class="amount">${money(p.available)}</span>`,`<div class="row-actions"><button class="action-btn primary" data-pdf-period="${p.number}">Descargar PDF</button></div>`])):empty("Todavía no has cerrado ningún período.");
    $$("[data-pdf-period]").forEach(b=>b.onclick=()=>{const r=closedPeriods().find(x=>x.number===Number(b.dataset.pdfPeriod));if(r)downloadReport(r);});
  }
  async function saveExpense(e){
    e.preventDefault();
    const concept=$("#expenseConcept").value.trim(),amount=Number($("#expenseAmount").value),date=$("#expenseDate").value||today(),kind=$("#expenseKind").value;
    if(!concept||!(amount>0)){toast("Escribe el concepto y un monto mayor que cero.");return;}
    const id=uid();await putRecord({id,type:"expense",data:{id,concept,kind,amount,date,createdAt:new Date().toISOString()}});
    $("#expenseForm").reset();$("#expenseDate").value=today();renderAll();toast(`Se restaron ${money(amount)} del dinero disponible.`);
  }
  async function deleteExpense(id){
    if(!confirm("¿Eliminar este registro? Ese dinero volverá a sumarse al disponible."))return;
    await removeRecord(id);await removeRemote(id);renderAll();toast("Registro eliminado.");
  }
  async function saveStartMoney(e){
    e.preventDefault();const v=Number($("#startMoney").value);
    if(!Number.isFinite(v)||v<0){toast("Escribe un monto válido.");return;}
    await saveSettings({initialMoney:v});renderAll();toast("Dinero inicial guardado.");
  }
  async function deleteSale(saleId){
    const r=rec(saleId),s=r?.data;if(!s)return;
    const pays=state.records.filter(x=>x.type==="payment"&&x.data.saleId===saleId);
    const linked=(s.items||[]).filter(i=>i.inventoryId&&rec(i.inventoryId));
    if(!confirm(`¿Eliminar la venta de ${s.client} por ${money(totalSale(s))}?\n\nSe borrarán también sus pagos (${money(paidAmount(saleId))}). Ese dinero se restará de lo cobrado, del dinero disponible y de las ventas.${linked.length?"\nLas prendas vinculadas al inventario volverán a sus existencias.":""}\n\nEsta acción no se puede deshacer.`))return;
    for(const it of linked){const ir=rec(it.inventoryId);await putRecord({...ir,data:{...ir.data,quantity:Number(ir.data.quantity||0)+Number(it.quantity||0)}});}
    for(const p of pays){await removeRecord(p.id);await removeRemote(p.id);}
    await removeRecord(saleId);await removeRemote(saleId);
    $("#clientDetail").classList.add("hidden");renderAll();toast("Venta eliminada. El dinero fue restado.");
  }
  async function closeDebt(saleId){
    const r=rec(saleId),s=r?.data;if(!s)return;const b=balance(s);if(b<=.009)return;
    if(!confirm(`¿Cerrar la deuda de ${s.client}?\n\nSe eliminará el saldo pendiente de ${money(b)}. Lo ya cobrado (${money(paidAmount(saleId))}) se conserva y la venta pasará a Pagados como cerrada.`))return;
    await putRecord({...r,data:{...s,forgiven:Number(s.forgiven||0)+b,forgivenDate:today()}});
    renderAll();toast("Deuda cerrada. El saldo pendiente fue eliminado.");
  }
  function renderAll(){
    renderDashboard();renderInventory();renderDebts();renderPaid();renderClients();renderReports();renderExpenses();renderPeriods();updateClientSuggestions();
    $("#storageLabel").textContent="Guardado en este dispositivo";
    const s=state.supabase;$("#supabaseStatus").textContent=!s?"No configurado":state.session?`Conectado: ${state.session.user.email}`:"Configurado · inicia sesión";$("#supabaseStatus").classList.toggle("ok",!!state.session);
  }
  function updateClientSuggestions(){$("#clientSuggestions").innerHTML=customerTotals().map(c=>`<option value="${escapeHTML(c.name)}"></option>`).join("");}
  function exportJSON(){const data={app:"PacasStore",version:1,exportedAt:new Date().toISOString(),records:state.records};const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=`pacas-store-copia-${today()}.json`;a.click();URL.revokeObjectURL(url);toast("Copia de seguridad descargada.");}
  async function importJSON(file){try{const data=JSON.parse(await file.text());if(!data||data.app!=="PacasStore"||!Array.isArray(data.records))throw new Error("Archivo no válido");for(const r of data.records){if(r.id&&r.type&&r.data)await putRecord(r);}renderAll();toast("Copia importada correctamente.");}catch(e){toast("No se pudo importar: archivo no válido.");}}
  function initSupabase(){
    const cfg=window.PACAS_CONFIG||{};
    if(!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY||!window.supabase?.createClient){state.supabase=null;return;}
    state.supabase=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    state.supabase.auth.getSession().then(({data})=>{state.session=data.session;renderAll();});
    state.supabase.auth.onAuthStateChange((_event,session)=>{state.session=session;renderAll();});
  }
  async function auth(mode){
    if(!state.supabase){toast("Primero configura SUPABASE_URL y SUPABASE_ANON_KEY en config.js.");return;}
    const email=$("#authEmail").value.trim(),password=$("#authPassword").value;
    if(!email||!password){toast("Escribe tu correo y contraseña.");return;}
    const result=mode==="signup"?await state.supabase.auth.signUp({email,password}):await state.supabase.auth.signInWithPassword({email,password});
    if(result.error){toast(result.error.message);return;}
    state.session=result.data.session;renderAll();toast(mode==="signup"?"Cuenta creada. Revisa tu correo si se solicita verificación.":"Sesión iniciada.");
  }
  async function syncSupabase(){
    if(!state.supabase){toast("Supabase no está configurado.");return;}if(!state.session){toast("Inicia sesión antes de sincronizar.");return;}
    const userId=state.session.user.id;
    try{
      const remote=await state.supabase.from("business_records").select("id,record_type,payload,updated_at").eq("user_id",userId);
      if(remote.error)throw remote.error;
      const remoteMap=new Map((remote.data||[]).map(r=>[r.id,r]));
      for(const r of state.records){
        const cloud=remoteMap.get(r.id);
        if(!cloud||(r.updatedAt||"")>cloud.updated_at){
          const up=await state.supabase.from("business_records").upsert({id:r.id,user_id:userId,record_type:r.type,payload:r.data,updated_at:r.updatedAt||new Date().toISOString()},{onConflict:"user_id,id"});
          if(up.error)throw up.error;
        }else if(cloud.updated_at>(r.updatedAt||"")){
          await putRecord({id:cloud.id,type:cloud.record_type,data:cloud.payload,updatedAt:cloud.updated_at});
        }
      }
      for(const cloud of remote.data||[]){if(!rec(cloud.id))await putRecord({id:cloud.id,type:cloud.record_type,data:cloud.payload,updatedAt:cloud.updated_at});}
      renderAll();toast("Sincronización completada.");
    }catch(e){console.error(e);toast(`Error al sincronizar: ${e.message||"revisa la configuración y las políticas SQL"}`);}
  }
  function wire(){
    $$(".nav-link").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
    $$("[data-go]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.go)));
    $("#menuToggle").onclick=()=>$("#sidebar").classList.toggle("open");
    $("#saleDate").value=today();addProduct();$("#saleForm").addEventListener("submit",saveSale);
    $("#addProduct").onclick=()=>addProduct();$("#initialPayment").addEventListener("input",updateSaleTotal);
    $("#saleForm").addEventListener("reset",()=>setTimeout(()=>{ $("#saleDate").value=today();$("#saleItems").innerHTML="";addProduct();updateSaleTotal();},0));
    $("#showInventoryForm").onclick=()=>{$("#inventoryForm").reset();$("#inventoryId").value="";$("#inventoryFormTitle").textContent="Agregar al inventario";$("#inventoryForm").classList.remove("hidden");};
    $("#cancelInventory").onclick=()=>$("#inventoryForm").classList.add("hidden");$("#inventoryForm").onsubmit=saveInventory;
    $("#inventorySearch").oninput=renderInventory;$("#debtSearch").oninput=renderDebts;$("#paidSearch").oninput=renderPaid;$("#clientSearch").oninput=renderClients;
    $("#paymentForm").onsubmit=savePayment;$("#closePayment").onclick=$("#cancelPayment").onclick=()=>$("#paymentModal").classList.add("hidden");
    $("#exportData").onclick=$("#exportQuick").onclick=exportJSON;$("#importData").onchange=e=>{if(e.target.files[0])importJSON(e.target.files[0]);e.target.value="";};
    $("#reportFrom").onchange=$("#reportTo").onchange=renderReports;
    $("#closePeriodBtn").onclick=closePeriod;$("#previewPeriodBtn").onclick=()=>downloadReport(buildReport());$("#expenseForm").onsubmit=saveExpense;$("#startMoneyForm").onsubmit=saveStartMoney;$("#expenseSearch").oninput=renderExpenses;$("#expenseDate").value=today();
    $("#signUp").onclick=()=>auth("signup");$("#signIn").onclick=()=>auth("signin");$("#syncNow").onclick=syncSupabase;
    $("#signOut").onclick=async()=>{if(state.supabase){await state.supabase.auth.signOut();state.session=null;renderAll();toast("Sesión cerrada.");}};
    document.addEventListener("click",e=>{if(e.target.id==="paymentModal")$("#paymentModal").classList.add("hidden");});
  }
  async function start(){
    try{state.db=await openDB();await loadRecords();}catch(e){console.error(e);alert("No se pudo iniciar el almacenamiento local. Prueba con un navegador actualizado.");return;}
    $("#todayLabel").textContent=new Date().toLocaleDateString("es-DO",{weekday:"short",day:"numeric",month:"short"});
    $("#reportFrom").value=`${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,"0")}-01`;$("#reportTo").value=today();
    wire();initSupabase();renderAll();
  }
  document.addEventListener("DOMContentLoaded",start);
})();
