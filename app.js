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
  if(busy)return;busy=true;$('go').disabled=$('ok').disabled=true;$('go').textContent='Đang lấy…';
  try{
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
    say('');return true;
  }catch(e){say(e.message);return false}
  finally{busy=false;$('go').disabled=$('ok').disabled=false;$('go').textContent='Cập nhật';draw()}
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
function span(k){ // k ngày gần nhất tính đến lần lấy số cuối
  if(hist.length<2)return null;
  const to=hist[hist.length-1][0],first=hist[0][0],want=plus(to,-k),from=Math.max(first,want),v=at(to,1)-at(from,1);
  const old=plus(to,-2*k),pv=first<=old?at(from,1)-at(old,1):null;
  return{from,to,full:first<=want,v,s:at(to,2)-at(from,2),pct:pv>0?Math.round((v-pv)/pv*100):null,days:daily(k)};
}
function daily(k){
  if(hist.length<2)return[];
  const o=[],to=hist[hist.length-1][0],first=hist[0][0];
  for(let i=k-1;i>=0;i--){const a=plus(start(to),-i),b=Math.min(plus(a,1),to);if(b>first)o.push({t:a,v:Math.max(0,at(b,1)-at(Math.max(a,first),1))})}
  return o;
}
function ranked(){
  const L=videos.map(x=>({...x,r:x.v/Math.max(1,(Date.now()-x.t)/DAY)})),med={};
  L.forEach(x=>(med[x.k]=med[x.k]||[]).push(x.v));
  for(const k in med){const s=med[k].sort((a,b)=>a-b);med[k]=s.length>4?s[s.length>>1]:0}
  L.forEach(x=>{x.x=med[x.k]?x.v/med[x.k]:0});return L;
}
const fresh=k=>ranked().filter(x=>x.t>=plus(kenh.at,-k)).sort((a,b)=>b.v-a.v);

// ---- vẽ ----
const item=(x,mx,k)=>'<li><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v='+encodeURIComponent(x.id)+'">'+esc(x.n)+'</a><div class="bar"><i style="width:'+Math.max(1,(k==='r'?x.r:x.v)/mx*100)+'%"></i></div><div class="row"><span><b>'+n(x.v)+'</b> lượt xem · '+n(x.l)+' thích</span><span>'+(k==='r'?n(x.r)+' mỗi ngày':'đăng '+dm(x.t))+'</span></div>'+(x.x>=2?'<div class="hot">Gấp '+x.x.toFixed(1).replace('.',',')+' lần video thường lệ</div>':'')+'</li>';
function chart(){
  const s=$('chart');if(!s||!s.clientWidth)return;
  const d=daily(28),W=s.clientWidth,H=s.clientHeight,bot=24,h=H-22-bot,mx=Math.max(1,...d.map(x=>x.v)),st=W/Math.max(7,d.length),bw=Math.min(28,st-2);
  s.setAttribute('viewBox','0 0 '+W+' '+H);
  s.innerHTML='<line x1="0" x2="'+W+'" y1="'+(H-bot+.5)+'" y2="'+(H-bot+.5)+'" stroke="var(--ink)"/>'
    +d.map((x,i)=>{const b=Math.max(x.v?2:0,x.v/mx*h);return'<rect x="'+(i*st+(st-bw)/2)+'" y="'+(H-bot-b)+'" width="'+bw+'" height="'+b+'" fill="var(--c)" opacity="'+(i===sel||(sel<0&&i>=d.length-7)?1:.38)+'"/>'}).join('')
    +'<text x="0" y="'+(H-5)+'">'+dm(d[0].t)+'</text>'+(d.length>1?'<text x="'+Math.min(W,d.length*st)+'" y="'+(H-5)+'" text-anchor="end">'+dm(d[d.length-1].t)+'</text>':'');
  const p=sel>=0&&d[sel]||null,top=d.reduce((a,b)=>b.v>a.v?b:a);
  $('read').innerHTML=p?'<span>Ngày '+dm(p.t)+'</span><b>'+n(p.v)+' lượt xem</b>':'<span>Lượt xem mỗi ngày</span><span>cao nhất '+n(top.v)+', ngày '+dm(top.t)+'</span>';
  s.onpointerdown=s.onpointermove=e=>{const r=s.getBoundingClientRect(),i=Math.floor((e.clientX-r.left)/st);if(i>=0&&i<d.length&&i!==sel){sel=i;chart()}};
}
const title=(s,k)=>{const q=s&&s.pct;return !s?n(kenh.v)+' lượt xem đến lúc này':q==null?'Thêm '+n(s.v)+' lượt xem'+(s.full?' trong '+k+' ngày':' từ '+dm(s.from)):q===0?'Lượt xem '+k+' ngày giữ nguyên':'Lượt xem '+k+' ngày '+(q>0?'tăng ':'giảm ')+Math.abs(q)+'%'};
function draw(){
  $('nav').hidden=$('go').hidden=!kenh;$('name').textContent=kenh?kenh.name:'Báo cáo kênh';
  $('setup').textContent=kenh?'Cài đặt':'Nối kênh YouTube của bạn';
  $('home').hidden=!(/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone);
  if(!kenh)return;
  const s=span(7),new7=fresh(7),best=ranked().sort((a,b)=>b.r-a.r)[0];
  $('find').textContent=title(s,7);
  $('body1').innerHTML=(s?'<div class="read" id="read"></div><svg id="chart" role="img" aria-label="Biểu đồ lượt xem mỗi ngày"></svg>'
      :'<div class="note"><b>Hôm nay là ngày đầu app ghi số</b><p>YouTube chỉ cho biết tổng lượt xem hiện tại. Từ lần mở tiếp theo vào ngày khác, app sẽ tính được lượt xem tăng thêm và vẽ biểu đồ.</p></div>')
    +'<div class="nums">'
    +(s?'<div><b>'+sign(s.v)+'</b><span>lượt xem, '+dm(s.from)+' đến '+dm(s.to)+'</span>'+(s.pct==null?'':'<br><span class="'+(s.pct<0?'down':'up')+'">'+sign(s.pct)+'% so với 7 ngày trước</span>')+'</div>':'')
    +'<div><b>'+(kenh.hide?'Đang ẩn':n(kenh.s))+'</b><span>người đăng ký</span>'+(s&&!kenh.hide?'<br><span class="'+(s.s<0?'down':'up')+'">'+sign(s.s)+(s.full?' trong 7 ngày':' từ '+dm(s.from))+'</span>':'')+'</div>'
    +'<div><b>'+n(kenh.v)+'</b><span>tổng lượt xem</span></div>'
    +'<div><b>'+n(new7.length)+'</b><span>video mới trong 7 ngày</span></div></div>'
    +(best?'<h2>Đang chạy tốt nhất</h2><ul class="list">'+item(best,best.r,'r')+'</ul>':'')
    +'<p class="mut">Lấy số lúc '+new Date(kenh.at).toLocaleString('vi-VN',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})+'. Những ngày bạn không mở app, lượt xem được chia đều giữa hai lần mở.'+(kenh.s>=1000?' YouTube làm tròn số người đăng ký.':'')+'</p>';
  if(s)chart();
  $('sort').value=sort;
  const V=ranked().sort((a,b)=>b[sort]-a[sort]),mx=Math.max(1,...V.map(x=>sort==='r'?x.r:x.v));
  $('body2').innerHTML=V.length?'<p class="mut">'+V.length+' video đăng gần nhất</p><ul class="list">'+V.map(x=>item(x,mx,sort)).join('')+'</ul>':'<p>Kênh chưa có video công khai.</p>';
  $('per').innerHTML=[7,30].map(v=>'<button data-v="'+v+'" aria-pressed="'+(v===per)+'">'+v+' ngày</button>').join('');
  report();
}

// ---- ảnh báo cáo ----
let blob=null,text='';
function report(){
  if($('s-bao-cao').hidden||!kenh)return;
  const s=span(per),top=fresh(per),list=top.slice(0,3),y0=s?1010:810,c=document.createElement('canvas');c.width=1080;c.height=y0+Math.max(1,list.length)*190+150;
  const g=c.getContext('2d'),F=(w,z)=>{g.font=w+' '+z+'px -apple-system,system-ui,"Helvetica Neue",Arial,sans-serif'};
  const fit=(t,w)=>{if(g.measureText(t).width<=w)return t;const a=[...t];while(a.length>1&&g.measureText(a.join('')+'…').width>w)a.pop();return a.join('').trim()+'…'};
  const tx=(t,x,y,col,w)=>{g.fillStyle=col||'#1a1817';g.fillText(w?fit(String(t),w):t,x,y)};
  const two=(t,x,y,w,lh)=>{const W=String(t).split(/\s+/);let a='';while(W.length&&g.measureText(a+W[0]).width<=w)a+=W.shift()+' ';tx(a.trim()||W.shift(),x,y,'',w);if(W.length)tx(W.join(' '),x,y+lh,'',w)};
  const head='Báo cáo '+per+' ngày',range=s?dm(s.from)+' đến '+dm(s.to):'đến ngày '+dm(kenh.at);
  g.fillStyle='#ffe3dc';g.fillRect(0,0,1080,c.height);
  F(800,96);tx(head,56,140);F(600,48);tx(kenh.name,56,220,'#5f4c46',968);
  g.fillStyle='#990f3d';g.fillRect(0,270,1080,y0-370);
  F(600,46);tx('YouTube, '+range,56,350,'#fff',968);
  F(800,150);const big=n(s?s.v:kenh.v);tx(big,56,510,'#fff');
  const l1=s?'lượt xem mới'+(s.pct==null?'':', '+(s.pct<0?'giảm ':'tăng ')+Math.abs(s.pct)+'%'):'tổng lượt xem',l2=kenh.hide?'':n(kenh.s)+' người đăng ký'+(s?' ('+sign(s.s)+')':'');
  F(600,46);tx(l1,56,582,'#fff',968);
  if(s){const d=s.days,mx=Math.max(1,...d.map(x=>x.v)),w=968/per;d.forEach((x,j)=>{const h=Math.max(3,x.v/mx*180);g.fillStyle='#ffe3dc';g.fillRect(56+j*w,810-h,w-(per===7?12:5),h)})}
  tx(l2,56,s?876:646,'#fff',968);
  F(800,52);tx(top.length?n(top.length)+' video mới':'Không có video mới',56,y0-10);
  list.forEach((x,i)=>{const y=y0+70+i*190;F(600,44);two(x.n,56,y,700,56);F(800,56);g.textAlign='right';tx(n(x.v),1024,y);F(400,36);tx('lượt xem',1024,y+48,'#5f4c46');g.textAlign='left'});
  F(400,36);tx('Lập ngày '+new Date().toLocaleDateString('vi-VN'),56,c.height-44,'#5f4c46');
  text=head+' · '+kenh.name+'\nYouTube, '+range+'\n'+big+' '+l1+(l2?'\n'+l2:'')+'\n'+n(top.length)+' video mới'+list.map(x=>'\n- '+x.n+': '+n(x.v)+' lượt xem').join('');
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
addEventListener('hashchange',route);addEventListener('resize',()=>{if(kenh&&hist.length>1)chart()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&kenh&&key&&Date.now()-kenh.at>3e5)refresh()});
$('key').value=key;$('chan').value=kenh?kenh.id:'';
route();
if(kenh&&key)refresh();
