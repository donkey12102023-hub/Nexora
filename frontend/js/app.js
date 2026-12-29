const $=s=>document.querySelector(s);
const money=v=>Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateInput=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
let currentUser=null,dashboardData=null,categories=[];
const pageNames={dashboard:"Visão geral",transactions:"Transações",categories:"Categorias",goals:"Metas financeiras",reports:"Relatórios",settings:"Configurações",statements:"Enviar extrato"};
async function api(url,options={}){
 const headers={...(options.headers||{})};
 if(options.body&&!headers["Content-Type"])headers["Content-Type"]="application/json";
 const response=await fetch("/api"+url,{...options,credentials:"same-origin",headers});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){if(response.status===401&&url!=="/auth/login"&&url!=="/auth/register")showAuth();throw new Error(data.error||"Ocorreu um erro.")}
 return data;
}
function message(el,text,success=false){el.textContent=text;el.classList.toggle("success",success)}
function showAuth(){currentUser=null;$("#authScreen").classList.remove("hidden");$("#appScreen").classList.add("hidden");$("#sidebar")?.classList.remove("open");$("#loginForm").classList.remove("hidden");$("#registerForm").classList.add("hidden");$("#authTitle").textContent="Bem-vindo de volta";$("#authSubtitle").textContent="Acesse seu painel e acompanhe a saúde financeira do seu comércio.";$("#authSwitchText").textContent="Ainda não tem uma conta?";$("#toggleAuth").textContent="Criar conta"}
function showApp(user){
 currentUser=user;$("#authScreen").classList.add("hidden");$("#appScreen").classList.remove("hidden");
 const first=(user.name||"U").trim().charAt(0).toUpperCase();
 $("#welcomeTitle").textContent="Olá, "+(user.name||"")+"!";
 $("#profileName").textContent=user.name||"Usuário";$("#profileEmail").textContent=user.email||"";
 $("#profileInitial").textContent=first;$("#topAvatar").textContent=first;
 $("#businessNameLabel").textContent=user.business_name||"Seu comércio";
 $("#todayLabel").textContent=new Date().toLocaleDateString("pt-BR",{day:"2-digit",month:"long",year:"numeric"});
 $("#footerYear").textContent=new Date().getFullYear();
 setPage("dashboard");refreshAll();
}
function setPage(page){
 document.querySelectorAll(".page-section").forEach(el=>el.classList.toggle("hidden",el.id!==page+"Page"));
 document.querySelectorAll(".nav-item").forEach(el=>el.classList.toggle("active",el.dataset.page===page));
 $("#pageBreadcrumb").textContent=pageNames[page]||"Painel";$("#sidebar").classList.remove("open");
 if(page==="transactions")loadTransactions();if(page==="categories")loadCategories();if(page==="goals")loadGoals();if(page==="settings")loadSettings();
 if(page==="reports"){renderReports();loadPublishedReports();}
}
function escapeText(value){return String(value??"")}
function dateLabel(value){if(!value)return"—";const d=new Date(String(value).slice(0,10)+"T12:00:00");return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("pt-BR")}
function statusName(status){return status==="paid"?"Confirmada":status==="pending"?"Pendente":"Cancelada"}
async function refreshAll(){
 try{const [dash,cats]=await Promise.all([api("/dashboard"),api("/categories")]);dashboardData=dash;categories=cats;renderDashboard();fillCategorySelect();loadTransactions();loadGoals();}
 catch(error){message($("#appMessage"),error.message)}
}
function renderDashboard(){
 if(!dashboardData)return;const s=dashboardData.summary;
 $("#incomeValue").textContent=money(s.income);$("#expenseValue").textContent=money(s.expenses);$("#balanceValue").textContent=money(s.balance);$("#bannerBalance").textContent=money(s.balance);
 $("#transactionCount").textContent=s.totalTransactions+" transações no mês";
 const target=Number(s.monthlyRevenueGoal||0),pct=target?Math.min(100,s.income/target*100):0;
 $("#revenueGoalValue").textContent=target?money(target):"Não definida";$("#revenueGoalBar").style.width=pct+"%";
 $("#revenueGoalText").textContent=target?Math.round(pct)+"% da meta alcançada":"Defina sua meta mensal nas configurações";
 renderCashFlow($("#cashFlowChart"),dashboardData.cashFlow);renderCategoryChart($("#categoryChart"),dashboardData.expenseCategories);
 renderRecent(dashboardData.recentTransactions);renderDashboardGoals(dashboardData.goals);if(!$("#reportsPage").classList.contains("hidden"))renderReports();
}
function renderCashFlow(container,rows){
 container.replaceChildren();if(!rows?.length){container.innerHTML='<p class="empty-state">Ainda não há movimentações suficientes para o gráfico.</p>';return}
 const max=Math.max(1,...rows.flatMap(r=>[Number(r.income),Number(r.expenses)]));
 rows.forEach(r=>{const col=document.createElement("div");col.className="flow-month";const bars=document.createElement("div");bars.className="flow-bars";
  [["income",r.income,""],["expense",r.expenses,"expense-bar"]].forEach(([key,val,extra])=>{const bar=document.createElement("i");bar.className="flow-bar "+extra;bar.style.height=Math.max(2,Number(val)/max*125)+"px";bar.title=(key==="income"?"Receitas: ":"Despesas: ")+money(val);bars.append(bar)});
  const label=document.createElement("span");label.className="flow-label";const d=new Date(r.month+"-01T12:00:00");label.textContent=d.toLocaleDateString("pt-BR",{month:"short"}).replace(".","");col.append(bars,label);container.append(col);
 });
}
function renderCategoryChart(container,rows){
 container.replaceChildren();if(!rows?.length){container.innerHTML='<p class="empty-state">Nenhuma despesa confirmada neste mês.</p>';return}
 const max=Math.max(1,...rows.map(r=>Number(r.total)));
 rows.forEach(r=>{const wrap=document.createElement("div");wrap.className="category-row";const label=document.createElement("div");label.className="category-label";const name=document.createElement("span");name.textContent=r.category;const val=document.createElement("strong");val.textContent=money(r.total);label.append(name,val);const track=document.createElement("div");track.className="category-track";const fill=document.createElement("i");fill.style.width=(Number(r.total)/max*100)+"%";track.append(fill);wrap.append(label,track);container.append(wrap)});
}
function renderRecent(rows){
 const box=$("#recentTransactions");box.replaceChildren();if(!rows?.length){box.innerHTML='<p class="empty-state">Nenhuma transação cadastrada.</p>';return}
 rows.forEach(r=>{const row=document.createElement("div");row.className="recent-row";const symbol=document.createElement("span");symbol.className="transaction-symbol "+r.type;symbol.textContent=r.type==="income"?"↗":"↘";const copy=document.createElement("div");copy.className="recent-copy";const title=document.createElement("strong");title.textContent=r.description;const meta=document.createElement("small");meta.textContent=r.category+" · "+dateLabel(r.transaction_date);copy.append(title,meta);const amount=document.createElement("strong");amount.className="recent-amount "+r.type;amount.textContent=(r.type==="income"?"+ ":"− ")+money(r.amount);row.append(symbol,copy,amount);box.append(row)});
}
function renderDashboardGoals(rows){
 const box=$("#dashboardGoals");box.replaceChildren();if(!rows?.length){box.innerHTML='<p class="empty-state">Cadastre uma meta para acompanhar seu progresso.</p>';return}
 rows.forEach(g=>{const pct=Math.min(100,Number(g.current_amount)/Number(g.target_amount)*100);const row=document.createElement("div");row.className="goal-row";const top=document.createElement("div");top.className="goal-row-top";const name=document.createElement("strong");name.textContent=g.name;const percent=document.createElement("span");percent.textContent=Math.round(pct)+"%";top.append(name,percent);const track=document.createElement("div");track.className="progress-track";const fill=document.createElement("i");fill.style.width=pct+"%";track.append(fill);const small=document.createElement("small");small.textContent=money(g.current_amount)+" de "+money(g.target_amount);row.append(top,track,small);box.append(row)});
}
function fillCategorySelect(){
 const select=$("#transactionCategory");if(!select)return;const previous=select.value;select.replaceChildren(new Option("Sem categoria",""));
 categories.filter(c=>c.is_active&&c.kind===$("#type")?.value).forEach(c=>select.add(new Option(c.name,c.id)));
 if([...select.options].some(o=>o.value===previous))select.value=previous;
}
async function loadTransactions(){
 const list=$("#transactionList");if(!list)return;
 try{
  const params=new URLSearchParams();if($("#transactionFilterType")?.value)params.set("type",$("#transactionFilterType").value);if($("#transactionFilterStatus")?.value)params.set("status",$("#transactionFilterStatus").value);
  const rows=await api("/transactions?"+params.toString());list.replaceChildren();
  if(!rows.length){list.innerHTML='<p class="empty-state">Nenhuma transação encontrada.</p>';return}
  const table=document.createElement("table");table.className="data-table";const head=document.createElement("thead");head.innerHTML="<tr><th>DESCRIÇÃO</th><th>CATEGORIA</th><th>DATA</th><th>TIPO</th><th>VALOR</th><th>SITUAÇÃO</th><th>AÇÕES</th></tr>";table.append(head);const body=document.createElement("tbody");
  rows.forEach(r=>{const tr=document.createElement("tr");const cells=[r.description,r.category,dateLabel(r.transaction_date)];cells.forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.append(td)});
   const type=document.createElement("td");const tp=document.createElement("span");tp.className="type-pill "+r.type;tp.textContent=r.type==="income"?"Receita":"Despesa";type.append(tp);tr.append(type);
   const amount=document.createElement("td");amount.textContent=(r.type==="income"?"+ ":"− ")+money(r.amount);amount.style.color=r.type==="income"?"#15966b":"#d95a69";tr.append(amount);
   const status=document.createElement("td");const sp=document.createElement("span");sp.className="status-pill "+r.status;sp.textContent=statusName(r.status);status.append(sp);tr.append(status);
   const actions=document.createElement("td");const group=document.createElement("div");group.className="row-actions";if(r.status!=="cancelled"){const toggle=document.createElement("button");toggle.className="small-button";toggle.textContent=r.status==="paid"?"Marcar pendente":"Confirmar";toggle.addEventListener("click",()=>updateTransaction(r.id,r.status==="paid"?"pending":"paid"));group.append(toggle)}
   const del=document.createElement("button");del.className="small-button danger";del.textContent="Excluir";del.addEventListener("click",()=>deleteTransaction(r.id));group.append(del);actions.append(group);tr.append(actions);body.append(tr)
  });table.append(body);list.append(table);
 }catch(error){message($("#appMessage"),error.message)}
}
async function updateTransaction(id,status){try{await api("/transactions/"+id,{method:"PATCH",body:JSON.stringify({status})});message($("#appMessage"),"Situação atualizada.",true);await refreshAll()}catch(e){message($("#appMessage"),e.message)}}
async function deleteTransaction(id){if(!confirm("Deseja excluir esta transação? Esta ação não pode ser desfeita."))return;try{await api("/transactions/"+id,{method:"DELETE"});message($("#appMessage"),"Transação excluída.",true);await refreshAll()}catch(e){message($("#appMessage"),e.message)}}
async function loadCategories(){
 try{categories=await api("/categories");fillCategorySelect();const box=$("#categoryList");box.replaceChildren();if(!categories.length){box.innerHTML='<p class="empty-state">Nenhuma categoria cadastrada.</p>';return}
 categories.forEach(c=>{const row=document.createElement("div");row.className="category-item";const dot=document.createElement("i");dot.className="category-dot";const copy=document.createElement("div");copy.className="category-copy";const title=document.createElement("strong");title.textContent=c.name;const sub=document.createElement("small");sub.textContent=(c.kind==="income"?"Receita":"Despesa")+" · "+(c.is_active?"Ativa":"Inativa");copy.append(title,sub);const btn=document.createElement("button");btn.className="small-button";btn.textContent=c.is_active?"Desativar":"Ativar";btn.addEventListener("click",()=>toggleCategory(c.id,!c.is_active));row.append(dot,copy,btn);box.append(row)});
 }catch(e){message($("#appMessage"),e.message)}
}
async function toggleCategory(id,is_active){try{await api("/categories/"+id,{method:"PATCH",body:JSON.stringify({is_active})});await loadCategories();message($("#appMessage"),"Categoria atualizada.",true)}catch(e){message($("#appMessage"),e.message)}}
async function loadGoals(){
 try{const rows=await api("/goals");const box=$("#goalList");box.replaceChildren();if(!rows.length){box.innerHTML='<p class="empty-state">Nenhuma meta cadastrada.</p>';return}
 rows.forEach(g=>{const pct=Math.min(100,Number(g.current_amount)/Number(g.target_amount)*100);const row=document.createElement("div");row.className="goal-row";const top=document.createElement("div");top.className="goal-row-top";const name=document.createElement("strong");name.textContent=g.name;const percent=document.createElement("span");percent.textContent=Math.round(pct)+"% · "+(g.status==="active"?"Em andamento":g.status==="completed"?"Concluída":"Arquivada");top.append(name,percent);const track=document.createElement("div");track.className="progress-track";const fill=document.createElement("i");fill.style.width=pct+"%";track.append(fill);const small=document.createElement("small");small.textContent=money(g.current_amount)+" de "+money(g.target_amount)+(g.deadline?" · Prazo: "+dateLabel(g.deadline):"");row.append(top,track,small);
  if(g.status==="active"){const actions=document.createElement("div");actions.className="goal-actions";const input=document.createElement("input");input.type="number";input.min="0";input.step=".01";input.value=g.current_amount;input.setAttribute("aria-label","Progresso da meta "+g.name);const save=document.createElement("button");save.className="small-button";save.textContent="Atualizar progresso";save.addEventListener("click",()=>updateGoal(g.id,input.value));const archive=document.createElement("button");archive.className="small-button";archive.textContent="Arquivar";archive.addEventListener("click",()=>updateGoal(g.id,g.current_amount,"archived"));const remove=document.createElement("button");remove.className="small-button danger";remove.textContent="Excluir";remove.addEventListener("click",()=>deleteGoal(g.id));actions.append(input,save,archive,remove);row.append(actions)}
  box.append(row)
 });
 }catch(e){message($("#appMessage"),e.message)}
}
async function deleteGoal(id){if(!confirm("Deseja excluir esta meta?"))return;try{await api("/goals/"+id,{method:"DELETE"});message($("#appMessage"),"Meta excluída.",true);await refreshAll();await loadGoals()}catch(e){message($("#appMessage"),e.message)}}
async function updateGoal(id,current_amount,status="active"){try{await api("/goals/"+id,{method:"PATCH",body:JSON.stringify({current_amount:Number(current_amount),status})});message($("#appMessage"),"Meta atualizada.",true);await refreshAll();await loadGoals()}catch(e){message($("#appMessage"),e.message)}}
async function loadSettings(){
 try{const d=await api("/settings");$("#settingsUserName").value=d.user_name||"";$("#settingsEmail").textContent=d.email||"—";$("#settingsRole").textContent=d.role==="owner"?"Proprietário":d.role||"—";$("#settingsBusinessName").value=d.business_name||"";$("#monthlyRevenueGoal").value=d.monthly_revenue_goal}
 catch(e){message($("#appMessage"),e.message)}
}
function renderReports(){if(dashboardData){const s=dashboardData.summary;$("#reportIncome").textContent=money(s.income);$("#reportExpenses").textContent=money(s.expenses);$("#reportBalance").textContent=money(s.balance);renderCashFlow($("#reportCashFlow"),dashboardData.cashFlow);renderCategoryChart($("#reportCategories"),dashboardData.expenseCategories)}}
async function loadPublishedReports(){const root=$("#publishedReports");if(!root)return;root.replaceChildren();try{const rows=await api("/reports");if(!rows.length){root.innerHTML='<p class="empty-state">A equipe Nexora ainda não publicou relatórios para seu comércio.</p>';return}rows.forEach(r=>{const card=document.createElement("article");card.className="surface-card";card.style.marginTop="16px";const h=document.createElement("h3");h.textContent=r.title;const period=document.createElement("p");period.textContent=[r.period_start,r.period_end].filter(Boolean).map(dateLabel).join(" até ")||"Análise financeira";const body=document.createElement("p");body.style.whiteSpace="pre-wrap";body.textContent=r.content;const published=document.createElement("small");published.textContent=r.published_at?"Publicado em "+new Date(r.published_at).toLocaleDateString("pt-BR"):"";card.append(h,period,body,published);root.append(card)})}catch(error){root.textContent=error.message}}
$("#toggleAuth").addEventListener("click",()=>{const registering=$("#registerForm").classList.contains("hidden");$("#registerForm").classList.toggle("hidden");$("#loginForm").classList.toggle("hidden");$("#authTitle").textContent=registering?"Crie sua conta":"Bem-vindo de volta";$("#authSubtitle").textContent=registering?"Cadastre seu comércio para começar.":"Acesse seu painel e acompanhe a saúde financeira do seu comércio." ;$("#authSwitchText").textContent=registering?"Já tem uma conta?":"Ainda não tem uma conta?";$("#toggleAuth").textContent=registering?"Entrar":"Criar conta";message($("#authMessage"),"")});
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const d=await api("/auth/login",{method:"POST",body:JSON.stringify({email:$("#loginEmail").value.trim(),password:$("#loginPassword").value})});showApp(d.user)}catch(err){message($("#authMessage"),err.message)}finally{btn.disabled=false}});
$("#registerForm").addEventListener("submit",async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const d=await api("/auth/register",{method:"POST",body:JSON.stringify({name:$("#registerName").value,businessName:$("#businessName").value,email:$("#registerEmail").value.trim(),password:$("#registerPassword").value})});showApp(d.user)}catch(err){message($("#authMessage"),err.message)}finally{btn.disabled=false}});
$("#transactionDate").value=dateInput();
$("#transactionForm").addEventListener("submit",async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{await api("/transactions",{method:"POST",body:JSON.stringify({description:$("#description").value,type:$("#type").value,amount:$("#amount").value,transaction_date:$("#transactionDate").value,category_id:$("#transactionCategory").value||null,status:$("#transactionStatus").value})});e.target.reset();$("#transactionDate").value=dateInput();message($("#appMessage"),"Transação salva com sucesso.",true);await refreshAll()}catch(err){message($("#appMessage"),err.message)}finally{btn.disabled=false}});
$("#categoryForm").addEventListener("submit",async e=>{e.preventDefault();try{await api("/categories",{method:"POST",body:JSON.stringify({name:$("#categoryName").value,kind:$("#categoryKind").value,description:$("#categoryDescription").value})});e.target.reset();message($("#appMessage"),"Categoria criada.",true);await loadCategories()}catch(err){message($("#appMessage"),err.message)}});
$("#goalForm").addEventListener("submit",async e=>{e.preventDefault();try{await api("/goals",{method:"POST",body:JSON.stringify({name:$("#goalName").value,target_amount:$("#goalTarget").value,current_amount:$("#goalCurrent").value,deadline:$("#goalDeadline").value||null})});e.target.reset();$("#goalCurrent").value="0";message($("#appMessage"),"Meta criada.",true);await refreshAll();await loadGoals()}catch(err){message($("#appMessage"),err.message)}});
$("#profileSettingsForm").addEventListener("submit",async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const d=await api("/settings",{method:"PATCH",body:JSON.stringify({user_name:$("#settingsUserName").value.trim(),business_name:$("#settingsBusinessName").value.trim()})});$("#settingsUserName").value=d.user_name;$("#settingsBusinessName").value=d.business_name;$("#profileName").textContent=d.user_name;$("#profileInitial").textContent=(d.user_name||"U").trim().charAt(0).toUpperCase();$("#topAvatar").textContent=(d.user_name||"U").trim().charAt(0).toUpperCase();$("#welcomeTitle").textContent="Olá, "+d.user_name+"!";$("#businessNameLabel").textContent=d.business_name;message($("#profileSettingsMessage"),"Dados atualizados com sucesso.",true)}catch(err){message($("#profileSettingsMessage"),err.message)}finally{btn.disabled=false}});
$("#settingsForm").addEventListener("submit",async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{await api("/settings",{method:"PATCH",body:JSON.stringify({monthly_revenue_goal:$("#monthlyRevenueGoal").value})});message($("#financialSettingsMessage"),"Meta mensal salva com sucesso.",true);await refreshAll()}catch(err){message($("#financialSettingsMessage"),err.message)}finally{btn.disabled=false}});
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.go)));
document.querySelectorAll("[data-quick-type]").forEach(b=>b.addEventListener("click",()=>{setPage("transactions");$("#type").value=b.dataset.quickType;$("#description").focus()}));
$("#transactionFilterType").addEventListener("change",loadTransactions);$("#transactionFilterStatus").addEventListener("change",loadTransactions);
$("#logoutButton").addEventListener("click",async()=>{try{await api("/auth/logout",{method:"POST"});showAuth();$("#loginPassword").value="";message($("#authMessage"),"Sessão encerrada.",true)}catch(e){message($("#appMessage"),e.message)}});
$("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#profileButton").addEventListener("click",()=>setPage("settings"));
$(".notification-button").addEventListener("click",()=>{setPage("transactions");$("#transactionFilterStatus").value="pending";loadTransactions();message($("#appMessage"),"Exibindo transações pendentes.")});
$("#type").addEventListener("change",fillCategorySelect);
document.addEventListener("click",e=>{if(window.innerWidth<=760&&!$("#sidebar").contains(e.target)&&!$("#menuToggle").contains(e.target))$("#sidebar").classList.remove("open")});
async function initialize(){try{const d=await api("/auth/me");showApp(d.user)}catch{showAuth()}}
initialize();
$("#statementForm").addEventListener("submit",async e=>{
 e.preventDefault();const file=$("#statementFile").files[0],btn=e.submitter;
 if(!file||!$("#statementConsent").checked)return;
 btn.disabled=true;message($("#statementMessage"),"Enviando arquivo...");
 try{const form=new FormData();form.append("statement",file);const response=await fetch("/api/statements/upload",{method:"POST",credentials:"same-origin",body:form});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Não foi possível enviar o arquivo.");$("#statementForm").reset();message($("#statementMessage"),data.message,true)}
 catch(error){message($("#statementMessage"),error.message)}finally{btn.disabled=false}
});
