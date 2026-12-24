'use strict';
const $=i=>document.getElementById(i);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const n=x=>Math.round(+x||0).toLocaleString('vi-VN'),sign=x=>(Math.round(x)>0?'+':'')+n(x);
const DAY=864e5,start=t=>{const d=new Date(t);d.setHours(0,0,0,0);return +d},plus=(t,k)=>{const d=new Date(t);d.setDate(d.getDate()+k);return +d};
const dm=t=>{const d=new Date(t);return d.getDate()+'/'+(d.getMonth()+1)};
const load=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){say('Máy không cho lưu số liệu. Hãy tắt chế độ duyệt riêng tư hoặc giải phóng bộ nhớ.');return false}};
const say=t=>{$('msg').textContent=t||''};

// kenh: {id,name,uploads,s,hide,v,c,at}; videos: [{id,n,t,v,l,k}]; hist: [[ms,lượt xem,đăng ký]], mỗi ngày giữ lần cuối
let key=load('khoa',''),kenh=load('kenh',null),videos=load('video',[]),hist=load('lich',[]),sort=load('xep','t'),per=load('ky',7),busy=false,sel=-1;
// fb: {id,name,token,short}; fbso: {at,fol,daily:[[ngày,lượt xem,theo dõi tăng thêm]],posts:[{id,n,u,t,v,l,k}]}
let fb=load('fb',null),fbso=load('fbso',null),cur=load('nen','yt');
const NAMES={yt:'YouTube',fb:'Facebook'};

// ---- YouTube Data API ----
async function api(path,q){
  let r,j;
  try{r=await fetch('https://www.googleapis.com/youtube/v3/'+path+'?'+new URLSearchParams({...q,key}));j=await r.json()}
  catch(e){throw new Error('Không kết nối được tới YouTube. Kiểm tra mạng rồi thử lại.')}
  if(r.ok)return j;
  const e=j.error||{},why=[...(e.errors||[]),...(e.details||[])].map(x=>x.reason).join(' ')+' '+e.message;
  throw new Error(/API_KEY_INVALID|not valid/i.test(why)?'Khóa chưa đúng. Hãy chép lại toàn bộ khóa rồi dán vào Cài đặt.'
    :/REFERRER/i.test(why)?'Khóa đang giới hạn cho trang khác. Trong Google Cloud, mục Websites cần có địa chỉ '+location.origin+'/*'
    :/API_KEY_SERVICE_BLOCKED/i.test(why)?'Khóa chưa được phép dùng YouTube Data API v3. Hãy chọn API này trong mục API restrictions của khóa.'
    :/SERVICE_DISABLED|accessNotConfigured/i.test(why)?'YouTube Data API v3 chưa được bật trong Google Cloud. Bật xong, chờ vài phút rồi thử lại.'
    :/quota|rateLimit/i.test(why)?'Đã hết lượt miễn phí của hôm nay. Google mở lại vào khoảng 14 đến 15 giờ chiều, giờ Việt Nam.'
    :'YouTube báo lỗi: '+(e.message||r.status));
}
function channelQuery(s){
  s=s.trim();
  const id=s.match(/(?:^|\/)(UC[\w-]{22})(?:$|[/?])/);if(id)return{id:id[1]};
  let h=(s.match(/@([^/?\s]+)/)||[])[1]||(/^[^/\s]+$/.test(s)?s:'');
  try{h=decodeURIComponent(h)}catch(e){}
  if(!h)throw new Error('Chưa nhận ra kênh. Hãy nhập dạng @tenkenh hoặc dán link kênh.');
  return{forHandle:'@'+h};
}
const secs=d=>{const m=/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d||'')||[];return(+m[1]||0)*86400+(+m[2]||0)*3600+(+m[3]||0)*60+(+m[4]||0)};
async function refresh(q){
  if(busy)return false;busy=true;$('go').disabled=$('ok').disabled=$('fbok').disabled=true;$('go').textContent='Đang lấy…';
  const errs=[],[ok]=await Promise.all([
    youtube(q).then(()=>true,e=>{errs.push(e.message);return false}),
    fb?facebook().catch(e=>{errs.push(e.message)}):null]);
  busy=false;$('go').disabled=$('ok').disabled=$('fbok').disabled=false;$('go').textContent='Cập nhật';
  draw();say(errs.join(' '));return ok;
}
async function youtube(q){
  const c=((await api('channels',{part:'snippet,statistics,contentDetails',...(q||{id:kenh.id})})).items||[])[0];
  if(!c)throw new Error('Không tìm thấy kênh này trên YouTube. Kiểm tra lại tên @ của kênh.');
  const st=c.statistics,now=Date.now();
  const nk={id:c.id,name:c.snippet.title,uploads:c.contentDetails.relatedPlaylists.uploads,s:+st.subscriberCount||0,hide:!!st.hiddenSubscriberCount,v:+st.viewCount||0,c:+st.videoCount||0,at:now};
  let vs=[];
  if(nk.c){
    let next='';
    for(let page=0;page<4&&(page===0||next);page++){ // tối đa 200 video gần nhất
      const list=await api('playlistItems',{part:'contentDetails',playlistId:nk.uploads,maxResults:50,...(next&&{pageToken:next})}),ids=(list.items||[]).map(x=>x.contentDetails.videoId);
      next=list.nextPageToken||'';
      if(ids.length)vs.push(...((await api('videos',{part:'snippet,statistics,contentDetails',id:ids.join(',')})).items||[])
        .filter(x=>!x.snippet.liveBroadcastContent||x.snippet.liveBroadcastContent==='none')
        .map(x=>({id:x.id,n:x.snippet.title,t:+new Date(x.snippet.publishedAt),v:+x.statistics.viewCount||0,l:+x.statistics.likeCount||0,k:secs(x.contentDetails.duration)<=180?'ngan':'dai'})));
    }
  }
  if(kenh&&kenh.id!==nk.id)hist=[];
  kenh=nk;videos=vs;
  merge([[now,nk.v,nk.s]]);
  store('kenh',kenh);store('video',videos);
}

// ---- Facebook Graph API ----
async function graph(path,q,token){
  let r,j;
  try{r=await fetch('https://graph.facebook.com/v26.0/'+path+'?'+new URLSearchParams({...q,access_token:token||fb.token}));j=await r.json()}
  catch(e){throw new Error('Không kết nối được tới Facebook. Kiểm tra mạng rồi thử lại.')}
  if(!j.error)return j;
  const e=j.error,x=new Error(e.code===190?'Mã Facebook không đúng hoặc đã hết hiệu lực. Hãy lấy mã mới rồi dán lại trong Cài đặt.'
    :e.code===10||(e.code>=200&&e.code<300)?'Mã Facebook thiếu quyền. Hãy tạo lại mã, chọn đủ pages_show_list, pages_read_engagement và read_insights.'
    :[4,17,32,613].includes(e.code)?'Facebook đang giới hạn số lần lấy. Hãy thử lại sau khoảng một giờ.'
    :'Facebook báo lỗi: '+(e.message||r.status));
  x.code=e.code;throw x;
}
function pageRef(s){ // ID, tên người dùng hoặc link của Trang
  s=s.trim();if(!s)return'';
  const id=s.match(/[?&]id=(\d+)/)||s.match(/^(\d+)$/);if(id)return id[1];
  const u=s.replace(/^https?:\/\//,'').replace(/^(?:[\w-]+\.)*(?:facebook|fb)\.com\//,'').replace(/^(?:p|pages)\//,'').split(/[?#]/)[0].split('/').filter(Boolean),n=u.find(x=>/^\d{8,}$/.test(x))||u[0]||'';
  const tail=n.match(/-(\d{8,})$/);if(tail)return tail[1];
  if(!/^[\w.]+$/.test(n)||n==='share')throw new Error('Chưa nhận ra Trang. Hãy nhập ID của Trang, là một dãy số.');
  return n;
}
async function connectFacebook(token,ref){
  const need=['pages_show_list','pages_read_engagement','read_insights'];
  const d=await graph('debug_token',{input_token:token},token).then(x=>x.data||{},e=>{if(e.code===190)throw e;return{}});
  const miss=d.scopes?need.filter(x=>!d.scopes.includes(x)):[];
  if(miss.length)throw new Error('Mã thiếu quyền '+miss.join(', ')+'. Hãy thêm quyền rồi tạo lại mã.');
  const short=d.expires_at>0&&d.expires_at*1000-Date.now()<3*DAY;
  const page=async()=>{const p=await graph('me',{fields:'id,name'},token);return[{id:p.id,name:p.name,token,short}]};
  if(d.type==='PAGE')return page();
  const a=await graph('me/accounts',{fields:'id,name,access_token',limit:100},token).catch(e=>{if(e.code===100)return null;throw e});
  if(!a)return page(); // mã của Trang không có mục accounts
  const F='id,name,access_token',m={},add=x=>{if(x&&x.id&&x.access_token&&!m[x.id])m[x.id]={id:x.id,name:x.name,token:x.access_token,short}},none=()=>null;
  if(ref){
    const p=await graph(encodeURIComponent(ref),{fields:F},token).catch(e=>{if(e.code===190)throw e;return null});
    add(p);
    if(!p||!p.access_token)throw new Error('Facebook không cho mã này mở Trang '+(p&&p.name||ref)+'. Hãy tạo lại mã, thêm quyền business_management và chọn đúng Trang trong cửa sổ Facebook.');
    return Object.values(m);
  }
  (a.data||[]).forEach(add);
  // Trang thuộc tài khoản doanh nghiệp thường không có trong me/accounts
  const ids=[...new Set([].concat(...(d.granular_scopes||[]).filter(x=>/^pages_|^read_insights$/.test(x.scope)).map(x=>x.target_ids||[])))].filter(x=>!m[x]).slice(0,30);
  (await Promise.all(ids.map(x=>graph(x,{fields:F},token).catch(none)))).forEach(add);
  if((d.scopes||[]).includes('business_management')){
    const B=((await graph('me/businesses',{fields:'id',limit:25},token).catch(none))||{}).data||[];
    const R=await Promise.all([].concat(...B.map(b=>['owned_pages','client_pages'].map(e=>graph(b.id+'/'+e,{fields:F,limit:100},token).catch(none)))));
    R.forEach(x=>((x&&x.data)||[]).forEach(add));
  }
  const L=Object.values(m);
  if(!L.length)throw new Error('Mã này chưa thấy Trang nào. Khi tạo mã, hãy chọn Trang của bạn trong cửa sổ Facebook, hoặc nhập ID Trang vào ô ID.');
  return L;
}
// Facebook chốt ngày theo giờ California; end_time là lúc hết ngày đó
const fbDay=t=>{const d=new Date(new Date(t.replace(/([+-]\d\d)(\d\d)$/,'$1:$2'))-DAY);return +new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())};
async function insight(metric){
  const now=Math.floor(Date.now()/1000),m={};
  const d=(await graph(fb.id+'/insights',{metric,period:'day',since:now-89*86400,until:now})).data||[];
  ((d[0]||{}).values||[]).forEach(x=>{if(typeof x.value==='number')m[fbDay(x.end_time)]=x.value});return m;
}
const line=t=>String(t||'').split('\n').map(x=>x.trim()).filter(Boolean)[0]||'';
async function fbPosts(){
  const o=[],stop=plus(Date.now(),-35);let after='';
  for(let i=0;i<4;i++){
    const j=await graph(fb.id+'/published_posts',{fields:'id,message,created_time,permalink_url,reactions.summary(total_count).limit(0),insights.metric(post_media_view)',limit:25,...(after&&{after})});
    (j.data||[]).forEach(x=>{const v=((((x.insights||{}).data||[])[0]||{}).values||[])[0];o.push({id:x.id,n:line(x.message),u:x.permalink_url||'',t:+new Date(fbTime(x.created_time)),v:v&&+v.value||0,l:((x.reactions||{}).summary||{}).total_count||0,k:/\/reel\//.test(x.permalink_url)?'reel':'bai'})});
    after=j.paging&&j.paging.next&&j.paging.cursors&&j.paging.cursors.after;
    if(!after||(o.length&&o[o.length-1].t<stop))break;
  }
  return o;
}
const fbTime=t=>String(t).replace(/([+-]\d\d)(\d\d)$/,'$1:$2');
async function fbReels(){ // số lượt phát của reel, dùng khi bài viết không kèm lượt xem
  const j=await graph(fb.id+'/video_reels',{fields:'id,post_id,description,created_time,permalink_url,views,likes.summary(true).limit(0)',limit:50});
  return(j.data||[]).map(x=>({id:x.post_id?(String(x.post_id).includes('_')?x.post_id:fb.id+'_'+x.post_id):x.id,vid:x.id,n:line(x.description),u:/^\//.test(x.permalink_url||'')?'https://www.facebook.com'+x.permalink_url:x.permalink_url||'',t:+new Date(fbTime(x.created_time)),v:+x.views||0,l:((x.likes||{}).summary||{}).total_count||0,k:'reel'}));
}
async function facebook(){
  const quiet=e=>{if(e.code===190)throw e;return null},page=fb.id;
  const [me,v,add,del,posts,reels]=await Promise.all([graph(page,{fields:'name,followers_count'}),insight('page_media_view'),
    insight('page_daily_follows_unique').catch(quiet),insight('page_daily_unfollows_unique').catch(quiet),fbPosts().catch(quiet),fbReels().catch(quiet)]);
  if(!fb||fb.id!==page)return;
  if(!Object.keys(v).length&&fbso&&fbso.daily.length)throw new Error('Facebook không trả số liệu nữa, có thể quyền đã hết. Hãy lấy mã mới rồi dán lại trong Cài đặt. App đang hiện số cũ.');
  const all=posts||[];
  (reels||[]).forEach(x=>{const p=all.find(y=>y.id===x.id||y.u.includes('/reel/'+x.vid));if(!p)all.push(x);else{p.k='reel';p.v=p.v||x.v;p.n=p.n||x.n;p.l=p.l||x.l}});
  all.forEach(x=>{delete x.vid;x.n=x.n||'Bài không có chữ'});
  const days=Object.keys(v).map(Number).sort((a,b)=>a-b),g=add&&Object.keys(add).length?d=>(add[d]||0)-((del||{})[d]||0):()=>null;
  fbso={at:Date.now(),fol:me.followers_count==null?null:me.followers_count,daily:days.map(d=>[d,v[d],g(d)]),posts:all,miss:!posts&&!reels};
  fb.name=me.name||fb.name;store('fb',fb);store('fbso',fbso);
}

function merge(rows){
  const m={};hist.concat(rows).sort((a,b)=>a[0]-b[0]).forEach(x=>{m[start(x[0])]=x});
  hist=Object.values(m).sort((a,b)=>a[0]-b[0]).slice(-800);store('lich',hist);
}

// ---- tính toán: giữa hai lần mở app, lượt xem được chia đều theo thời gian ----
function at(t,i){
  if(!hist.length)return 0;
  if(t<=hist[0][0])return hist[0][i];
  for(let j=1;j<hist.length;j++){const a=hist[j-1],b=hist[j];if(t<=b[0])return a[i]+(b[i]-a[i])*(t-a[0])/(b[0]-a[0])}
  return hist[hist.length-1][i];
}
function ytSpan(k){ // k ngày gần nhất tính đến lần lấy số cuối
  if(hist.length<2)return null;
  const to=hist[hist.length-1][0],first=hist[0][0],want=plus(to,-k),from=Math.max(first,want),v=at(to,1)-at(from,1);
  const old=plus(to,-2*k),pv=first<=old?at(from,1)-at(old,1):null;
  return{from,to,full:first<=want,v,s:at(to,2)-at(from,2),pct:pv>0?Math.round((v-pv)/pv*100):null,days:ytDaily(k)};
}
function ytDaily(k){
  if(hist.length<2)return[];
  const o=[],to=hist[hist.length-1][0],first=hist[0][0];
  for(let i=k-1;i>=0;i--){const a=plus(start(to),-i),b=Math.min(plus(a,1),to);if(b>first)o.push({t:a,v:Math.max(0,at(b,1)-at(Math.max(a,first),1))})}
  return o;
}
const fbDaily=k=>fbso.daily.slice(-k).map(x=>({t:x[0],v:x[1]}));
function fbSpan(k){
  const d=fbso.daily,a=d.slice(-k),b=d.slice(-2*k,-k),sum=(r,i)=>r.reduce((t,x)=>t+(x[i]||0),0);if(!a.length)return null;
  const v=sum(a,1),pv=b.length===k?sum(b,1):0;
  return{from:a[0][0],to:a[a.length-1][0],full:a.length===k,v,s:a.some(x=>x[2]!=null)?sum(a,2):null,pct:pv>0?Math.round((v-pv)/pv*100):null,days:fbDaily(k)};
}
const span=(p,k)=>p==='yt'?ytSpan(k):fbSpan(k),daily=(p,k)=>p==='yt'?ytDaily(k):fbDaily(k);
function ranked(p){
  const L=(p==='yt'?videos.map(x=>({...x,u:'https://www.youtube.com/watch?v='+encodeURIComponent(x.id)})):fbso.posts).map(x=>({...x,r:x.v/Math.max(1,(Date.now()-x.t)/DAY)})),med={};
  L.forEach(x=>(med[x.k]=med[x.k]||[]).push(x.v));
  for(const k in med){const s=med[k].sort((a,b)=>a-b);med[k]=s.length>4?s[s.length>>1]:0}
  L.forEach(x=>{x.x=med[x.k]?x.v/med[x.k]:0});return L;
}
const fresh=(p,k)=>ranked(p).filter(x=>x.t>=plus((p==='yt'?kenh:fbso).at,-k)).sort((a,b)=>b.v-a.v);

// ---- vẽ ----
const item=(x,mx,k)=>'<li><a target="_blank" rel="noopener"'+(/^https:\/\//.test(x.u)?' href="'+esc(x.u)+'"':'')+'>'+esc(x.n)+'</a><div class="bar"><i style="width:'+Math.max(1,(k==='r'?x.r:x.v)/mx*100)+'%"></i></div><div class="row"><span><b>'+n(x.v)+'</b> lượt xem · '+n(x.l)+' thích</span><span>'+(k==='r'?n(x.r)+' mỗi ngày':'đăng '+dm(x.t))+'</span></div>'+(x.x>=2?'<div class="hot">Gấp '+x.x.toFixed(1).replace('.',',')+' lần thường lệ</div>':'')+'</li>';
function chart(){
  const s=$('chart');if(!s||!s.clientWidth)return;
  const d=daily(cur,28),W=s.clientWidth,H=s.clientHeight,bot=24,h=H-22-bot,mx=Math.max(1,...d.map(x=>x.v)),st=W/Math.max(7,d.length),bw=Math.min(28,st-2);
  s.setAttribute('viewBox','0 0 '+W+' '+H);
  s.innerHTML='<line x1="0" x2="'+W+'" y1="'+(H-bot+.5)+'" y2="'+(H-bot+.5)+'" stroke="var(--ink)"/>'
    +d.map((x,i)=>{const b=Math.max(x.v?2:0,x.v/mx*h);return'<rect x="'+(i*st+(st-bw)/2)+'" y="'+(H-bot-b)+'" width="'+bw+'" height="'+b+'" fill="var(--c)" opacity="'+(i===sel||(sel<0&&i>=d.length-7)?1:.38)+'"/>'}).join('')
    +'<text x="0" y="'+(H-5)+'">'+dm(d[0].t)+'</text>'+(d.length>1?'<text x="'+Math.min(W,d.length*st)+'" y="'+(H-5)+'" text-anchor="end">'+dm(d[d.length-1].t)+'</text>':'');
  const p=sel>=0&&d[sel]||null,top=d.reduce((a,b)=>b.v>a.v?b:a);
  $('read').innerHTML=p?'<span>Ngày '+dm(p.t)+'</span><b>'+n(p.v)+' lượt xem</b>':'<span>Lượt xem mỗi ngày</span><span>cao nhất '+n(top.v)+', ngày '+dm(top.t)+'</span>';
  s.onpointerdown=s.onpointermove=e=>{const r=s.getBoundingClientRect(),i=Math.floor((e.clientX-r.left)/st);if(i>=0&&i<d.length&&i!==sel){sel=i;chart()}};
}
const title=(s,k)=>{const q=s&&s.pct;return !s?n(kenh.v)+' lượt xem đến lúc này':q==null?'Thêm '+n(s.v)+' lượt xem'+(s.full?' trong '+k+' ngày':' từ '+dm(s.from)):q===0?'Lượt xem '+k+' ngày giữ nguyên':'Lượt xem '+k+' ngày '+(q>0?'tăng ':'giảm ')+Math.abs(q)+'%'};
function seg(id){
  $(id).innerHTML=Object.keys(NAMES).map(p=>'<button data-p="'+p+'" aria-pressed="'+(p===cur)+'">'+NAMES[p]+'</button>').join('');
  $(id).onclick=e=>{const b=e.target.closest('button');if(b){cur=b.dataset.p;sel=-1;store('nen',cur);draw()}};
}
const time=t=>new Date(t).toLocaleString('vi-VN',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
function draw(){
  if(!NAMES[cur])cur='yt';
  document.body.dataset.p=cur;
  $('nav').hidden=$('go').hidden=!kenh;$('name').textContent=kenh?kenh.name:'Báo cáo kênh';
  $('setup').textContent=kenh?'Cài đặt':'Nối kênh YouTube của bạn';$('fbbox').hidden=!kenh;
  $('home').hidden=!(/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone);
  $('fbst').textContent=!fb?'Chưa nối. Dán mã truy cập để xem số liệu Trang của bạn.':'Đang nối Trang '+fb.name+'.'+(fb.short?' Mã này chỉ dùng được vài giờ. Hãy bấm Extend Access Token trong trang Debugger rồi dán mã mới.':' Cần lấy mã mới nếu bạn đổi mật khẩu Facebook, gỡ ứng dụng Meta, hoặc không mở app quá 90 ngày.');
  $('fboff').hidden=!fb;
  if(!kenh)return;
  seg('plat');seg('plat2');
  $('per').innerHTML=[7,30].map(v=>'<button data-v="'+v+'" aria-pressed="'+(v===per)+'">'+v+' ngày</button>').join('');
  $('sort').value=sort;$('sort').hidden=cur==='fb'&&!fbso;
  if(cur==='fb'&&!fbso){
    $('find').textContent=fb?'Chưa lấy được số liệu Facebook':'Facebook chưa được nối';
    $('body1').innerHTML=$('body2').innerHTML='<p>'+(fb?'Bấm Cập nhật để thử lại.':'Dán mã truy cập của Trang một lần để xem lượt xem và người theo dõi ở đây.')+'</p>'+(fb?'':'<p><a class="btn" href="#cai-dat">Mở Cài đặt</a></p>');
    return report();
  }
  const yt=cur==='yt',s=span(cur,7),new7=fresh(cur,7),best=ranked(cur).sort((a,b)=>b.r-a.r)[0],fol=yt?kenh.s:fbso.fol,hide=yt&&kenh.hide;
  $('find').textContent=s||yt?title(s,7):'Facebook chưa có số liệu lượt xem';
  $('body1').innerHTML=(s?'<div class="read" id="read"></div><svg id="chart" role="img" aria-label="Biểu đồ lượt xem mỗi ngày"></svg>'
      :yt?'<div class="note"><b>Hôm nay là ngày đầu app ghi số</b><p>YouTube chỉ cho biết tổng lượt xem hiện tại. Từ lần mở tiếp theo vào ngày khác, app sẽ tính được lượt xem tăng thêm và vẽ biểu đồ.</p></div>'
      :'<div class="note"><p>Facebook chỉ trả số liệu theo ngày cho Trang có từ 100 lượt thích trở lên. Nếu Trang đã đủ, hãy thử lấy mã mới rồi dán lại trong Cài đặt.</p></div>')
    +'<div class="nums">'
    +(s?'<div><b>'+(yt?sign(s.v):n(s.v))+'</b><span>lượt xem, '+dm(s.from)+' đến '+dm(s.to)+'</span>'+(s.pct==null?'':'<br><span class="'+(s.pct<0?'down':'up')+'">'+sign(s.pct)+'% so với 7 ngày trước</span>')+'</div>':'')
    +(fol==null?'':'<div><b>'+(hide?'Đang ẩn':n(fol))+'</b><span>người '+(yt?'đăng ký':'theo dõi')+'</span>'+(s&&!hide&&s.s!=null?'<br><span class="'+(s.s<0?'down':'up')+'">'+sign(s.s)+(s.full?' trong 7 ngày':' từ '+dm(s.from))+'</span>':'')+'</div>')
    +(yt?'<div><b>'+n(kenh.v)+'</b><span>tổng lượt xem</span></div>':'')
    +'<div><b>'+n(new7.length)+'</b><span>'+(yt?'video':'bài')+' mới trong 7 ngày</span></div></div>'
    +(best?'<h2>Đang chạy tốt nhất</h2><ul class="list">'+item(best,best.r||1,'r')+'</ul>':'')
    +'<p class="mut">Lấy số lúc '+time((yt?kenh:fbso).at)+'. '+(yt?'Những ngày bạn không mở app, lượt xem được chia đều giữa hai lần mở.'+(kenh.s>=1000?' YouTube làm tròn số người đăng ký.':''):'Facebook chốt số mỗi ngày một lần, theo giờ California.')+'</p>'+(!yt&&fb.short?'<div class="note"><p>Mã Facebook hiện tại chỉ dùng được vài giờ. Hãy bấm Extend Access Token trong trang Debugger rồi dán mã mới trong Cài đặt.</p></div>':'');
  if(s)chart();
  const V=ranked(cur).sort((a,b)=>b[sort]-a[sort]),mx=Math.max(1,...V.map(x=>sort==='r'?x.r:x.v));
  $('body2').innerHTML=V.length?'<p class="mut">'+V.length+(yt?' video':' bài và reel')+' đăng gần nhất</p><ul class="list">'+V.map(x=>item(x,mx,sort)).join('')+'</ul>':'<p>'+(yt?'Kênh chưa có video công khai.':fbso.miss?'Facebook chưa cho lấy danh sách bài. Bấm Cập nhật để thử lại.':'Trang chưa có bài công khai.')+'</p>';
  report();
}

// ---- ảnh báo cáo ----
let blob=null,text='';
function report(){
  if($('s-bao-cao').hidden||!kenh)return;
  const hasFb=!!fbso,B=(hasFb?['yt','fb']:['yt']).map(p=>{const s=span(p,per),top=fresh(p,per),list=top.slice(0,hasFb?2:3),h=s?640:440;return{p,s,top,list,h,full:h+100+Math.max(1,list.length)*190}}),c=document.createElement('canvas');c.width=1080;c.height=270+B.reduce((t,b)=>t+b.full,0)+110;
  const g=c.getContext('2d'),F=(w,z)=>{g.font=w+' '+z+'px -apple-system,system-ui,"Helvetica Neue",Arial,sans-serif'};
  const fit=(t,w)=>{if(g.measureText(t).width<=w)return t;const a=[...t];while(a.length>1&&g.measureText(a.join('')+'…').width>w)a.pop();return a.join('').trim()+'…'};
  const tx=(t,x,y,col,w)=>{g.fillStyle=col||'#1a1817';g.fillText(w?fit(String(t),w):t,x,y)};
  const two=(t,x,y,w,lh)=>{const W=String(t).split(/\s+/);let a='';while(W.length&&g.measureText(a+W[0]).width<=w)a+=W.shift()+' ';tx(a.trim()||W.shift(),x,y,'',w);if(W.length)tx(W.join(' '),x,y+lh,'',w)};
  const head='Báo cáo '+per+' ngày';
  g.fillStyle='#ffe3dc';g.fillRect(0,0,1080,c.height);
  F(800,96);tx(head,56,140);F(600,48);tx(kenh.name,56,220,'#5f4c46',968);
  text=head+' · '+kenh.name;let y=270;
  B.forEach(({p,s,top,list,h,full})=>{
    const yt=p==='yt',word=yt?'video':'bài',fol=yt?(kenh.hide?null:kenh.s):fbso.fol,range=s?dm(s.from)+' đến '+dm(s.to):'đến ngày '+dm((yt?kenh:fbso).at);
    g.fillStyle=yt?'#990f3d':'#0b5a63';g.fillRect(0,y,1080,h);
    F(600,46);tx(NAMES[p]+', '+range,56,y+80,'#fff',968);
    const big=s?n(s.v):yt?n(kenh.v):'Chưa có',l1=s?'lượt xem'+(yt?' mới':'')+(s.pct==null?'':', '+(s.pct<0?'giảm ':'tăng ')+Math.abs(s.pct)+'%'):yt?'tổng lượt xem':'số liệu lượt xem';
    const l2=fol==null?'':n(fol)+' người '+(yt?'đăng ký':'theo dõi')+(s&&s.s!=null?' ('+sign(s.s)+')':'');
    F(800,150);tx(big,56,y+240,'#fff');F(600,46);tx(l1,56,y+312,'#fff',968);
    if(s){const d=s.days,mx=Math.max(1,...d.map(x=>x.v)),w=968/per;d.forEach((x,j)=>{const z=Math.max(3,x.v/mx*180);g.fillStyle='#ffe3dc';g.fillRect(56+j*w,y+540-z,w-(per===7?12:5),z)})}
    tx(l2,56,y+(s?606:376),'#fff',968);
    F(800,52);tx(top.length?n(top.length)+' '+word+' mới':'Không có '+word+' mới',56,y+h+90);
    list.forEach((x,i)=>{const z=y+h+170+i*190;F(600,44);two(x.n,56,z,700,56);F(800,56);g.textAlign='right';tx(n(x.v),1024,z);F(400,36);tx('lượt xem',1024,z+48,'#5f4c46');g.textAlign='left'});
    text+='\n\n'+NAMES[p]+', '+range+'\n'+big+' '+l1+(l2?'\n'+l2:'')+'\n'+n(top.length)+' '+word+' mới'+list.map(x=>'\n- '+x.n+': '+n(x.v)+' lượt xem').join('');
    y+=full;
  });
  F(400,36);tx('Lập ngày '+new Date().toLocaleDateString('vi-VN'),56,c.height-44,'#5f4c46');
  $('shot').src=c.toDataURL('image/png');$('shot').alt=text;c.toBlob(b=>{blob=b},'image/png');
}
$('save').onclick=async()=>{
  if(!blob)return;const f=new File([blob],'bao-cao-'+per+'-ngay.png',{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e.name!=='AbortError')say('Chưa mở được bảng chia sẻ. Hãy nhấn giữ ảnh rồi chọn lưu.')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9e3);
};
const copy=async(b,t)=>{const old=b.textContent;let ok=true;try{await navigator.clipboard.writeText(t)}catch(e){ok=false}b.textContent=ok?'Đã chép':'Không chép được';setTimeout(()=>{b.textContent=old},1800);return ok};
$('copy').onclick=()=>copy($('copy'),text);

// ---- cài đặt, sao lưu ----
$('form').onsubmit=async e=>{
  e.preventDefault();const old=key;key=$('key').value.trim();
  if(!key||!$('chan').value.trim()){key=old;return say('Cần nhập cả khóa và kênh.')}
  let q;try{q=channelQuery($('chan').value)}catch(x){key=old;return say(x.message)}
  if(await refresh(q)){store('khoa',key);$('chan').value=kenh.id;location.hash='#hom-nay';route()}else key=old;
};
const useFb=async p=>{fb=p;fbso=null;store('fb',fb);store('fbso',null);$('fbpick').innerHTML='';$('fbkey').value=$('fbid').value='';
  if(await refresh(),!fbso)return;cur='fb';store('nen',cur);location.hash='#hom-nay';route()};
$('fbform').onsubmit=async e=>{
  e.preventDefault();if(busy)return;const t=$('fbkey').value.replace(/\s+/g,'');if(!t)return say('Hãy dán mã Facebook trước.');
  $('fbok').disabled=true;say('Đang kiểm tra mã…');
  try{
    const ref=pageRef($('fbid').value),L=await connectFacebook(t,ref);
    if(L.length===1&&(ref||!fb))return await useFb(L[0]);
    say('');$('fbpick').innerHTML='<p>Chọn Trang muốn xem. Nếu thiếu Trang, nhập ID Trang ở ô trên rồi bấm lại Nối Facebook.</p>'+L.map((p,i)=>'<button type="button" data-i="'+i+'">'+esc(p.name)+'</button>').join('');
    $('fbpick').onclick=e=>{const b=e.target.closest('button');if(b)useFb(L[b.dataset.i])};
  }catch(x){say(x.message)}finally{$('fbok').disabled=busy}
};
$('fboff').onclick=()=>{fb=fbso=null;cur='yt';store('fb',null);store('fbso',null);store('nen',cur);draw();say('Đã ngắt Facebook và xóa mã khỏi máy.')};
$('bakout').onclick=async()=>{
  if(!hist.length)return say('Chưa có lịch sử để sao lưu.');
  const t=JSON.stringify({kenh:kenh&&kenh.id,lich:hist});if(!await copy($('bakout'),t))$('bak').value=t;
};
$('bakin').onclick=()=>{
  let j;try{j=JSON.parse($('bak').value)}catch(e){}
  const ok=j&&Array.isArray(j.lich)&&j.lich.length&&j.lich.every(x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite)&&x[0]<=Date.now());
  if(!ok)return say('Đoạn sao lưu chưa đúng hoặc bị thiếu. Hãy chép lại toàn bộ.');
  if(!kenh)return say('Hãy nối kênh ở trên trước, rồi nạp lịch sử.');
  if(j.kenh!==kenh.id)return say('Đoạn này là lịch sử của một kênh khác.');
  merge(j.lich);$('bak').value='';draw();say('Đã nạp lịch sử, bắt đầu từ '+dm(hist[0][0])+'.');
};
$('go').onclick=()=>refresh();
$('sort').onchange=e=>{sort=e.target.value;store('xep',sort);draw()};
$('per').onclick=e=>{const b=e.target.closest('button');if(b){per=+b.dataset.v;store('ky',per);draw()}};

const TABS=['hom-nay','video','bao-cao','cai-dat'];
function route(){
  const h=location.hash.slice(1),t=!kenh?'cai-dat':TABS.includes(h)?h:TABS[0];
  TABS.forEach(x=>{$('s-'+x).hidden=x!==t});
  document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+t)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  say('');sel=-1;scrollTo(0,0);draw();
}
addEventListener('hashchange',route);addEventListener('resize',()=>{if(kenh)chart()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&kenh&&key&&Date.now()-kenh.at>3e5)refresh()});
$('key').value=key;$('chan').value=kenh?kenh.id:'';
route();
if(kenh&&key)refresh();
