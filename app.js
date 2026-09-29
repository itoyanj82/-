const expenses = [
  {name:'スーパーA', detail:'卵・牛乳・野菜', amount:4860, tag:'食費', icon:'🛒', date:'9月28日'},
  {name:'ドラッグストアB', detail:'洗剤・ティッシュ', amount:2380, tag:'日用品', icon:'＋', date:'9月26日'},
  {name:'コンビニC', detail:'昼食・飲み物', amount:820, tag:'食費', icon:'☕', date:'9月25日'},
  {name:'Google One', detail:'200GB プラン', amount:380, tag:'固定費', icon:'G', date:'9月1日'}
];
const subscriptions = [
  {name:'Google One', detail:'200GB ストレージ', amount:380, date:'毎月1日', icon:'G'},
  {name:'写真共有アプリ', detail:'プレミアムプラン', amount:980, date:'毎月12日', icon:'▣'},
  {name:'動画サービス', detail:'スタンダードプラン', amount:1_490, date:'毎月20日', icon:'▶'}
];
const yen = n => '¥' + n.toLocaleString('ja-JP');
const recentList = document.querySelector('#recent-list');
const allReceipts = document.querySelector('#all-receipts');
function expenseMarkup(e){return `<div class="expense-row"><span class="expense-icon">${e.icon}</span><div><strong>${e.name}</strong><small>${e.detail} ・ ${e.date}</small></div><span class="expense-price">${yen(e.amount)}</span></div>`}
function renderExpenses(filter=''){const list=expenses.filter(e=>`${e.name}${e.detail}${e.tag}`.includes(filter)); recentList.innerHTML=list.slice(0,4).map(expenseMarkup).join('')||'<p class="muted">該当する支出がありません</p>'; allReceipts.innerHTML=`<div class="receipt-item"><span>支出内容</span><span>購入先</span><span>タグ</span><span>金額</span></div>`+list.map(e=>`<div class="receipt-item"><span><strong>${e.detail}</strong><small>${e.date}</small></span><span>${e.name}</span><span><em class="tag">${e.tag}</em></span><span>${yen(e.amount)}</span></div>`).join('')}
function renderSubscriptions(){document.querySelector('#subscription-list').innerHTML=subscriptions.map(s=>`<article class="subscription-card"><div class="service-icon">${s.icon}</div><h3>${s.name}</h3><p>${s.detail}</p><div class="cost">${yen(s.amount)} <small>/ 月</small></div><footer><span>${s.date}に自動入力</span><span>編集　›</span></footer></article>`).join('')}
function renderCompare(){const data=[['卵 10個','スーパーA','¥238','スーパーB','¥258','スーパーC','¥248'],['牛乳 1L','スーパーA','¥198','スーパーB','¥188','スーパーC','¥208'],['コーヒー 200g','スーパーA','¥680','スーパーB','¥720','スーパーC','¥648']];document.querySelector('#compare-list').innerHTML='<div class="compare-row"><span>商品</span><span>購入先</span><span>価格</span><span>最安値</span></div>'+data.map(d=>`<div class="compare-row"><span><strong>${d[0]}</strong></span><span class="store"><i class="store-mark">${d[1].slice(-1)}</i>${d[1]}</span><span>${d[2]}</span><span class="best">${d[5]} ${d[6]}　✓</span></div>`).join('')}
renderExpenses();renderSubscriptions();renderCompare();
document.querySelectorAll('.nav-item[data-view], [data-view-link]').forEach(btn=>btn.addEventListener('click',()=>{const view=btn.dataset.view||btn.dataset.viewLink;document.querySelectorAll('.view').forEach(v=>v.classList.remove('active-view'));document.querySelector(`#${view}-view`).classList.add('active-view');document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.view===view));document.querySelector('#page-title').textContent=view==='dashboard'?'おかえりなさい、なおひろさん。':({receipts:'レシートを確認する',subscriptions:'固定費を管理する',compare:'おトクな買い物を探す'}[view]);}));
function toast(message){const t=document.querySelector('#toast');t.textContent=message;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2800)}
['#upload-trigger','#upload-trigger-2'].forEach(id=>document.querySelector(id)?.addEventListener('click',()=>document.querySelector('#receipt-upload').click()));
document.querySelector('#receipt-upload').addEventListener('change',e=>{if(e.target.files[0])toast('レシートを読み取り中… 確認画面を準備しています');});
document.querySelector('#receipt-search').addEventListener('input',e=>renderExpenses(e.target.value));
document.querySelector('#add-subscription').addEventListener('click',()=>toast('固定費の登録フォームを準備しています'));document.querySelector('#chart-filter').addEventListener('change',e=>toast(`${e.target.value}の月別グラフに切り替えました`));
