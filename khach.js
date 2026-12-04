const ui={tab:'book',sport:'Tất cả',date:today(),cid:null,sel:[],courts:[],taken:[],mine:[],name:'',phone:''};
try{const m=JSON.parse(localStorage.getItem('sc_me')||'{}');ui.name=m.name||'';ui.phone=m.phone||''}catch(e){}
const loadCourts=async()=>{ui.courts=await API.courts()};
const loadAvail=async()=>{ui.taken=ui.cid?(await API.availability(ui.cid,ui.date)).map(Number):[]};
const loadMine=async()=>{ui.mine=ui.phone?await API.myBookings(ui.phone):[]};
async function load(){await loadCourts();ui.tab=='book'?await loadAvail():await loadMine()}
const reload=async()=>{await load();R()};
function R(){$('#main').innerHTML=cus()}
function cus(){
 const t=[['book','Đặt sân'],['mine','Lịch của tôi']].map(([k,l])=>`<button data-a="tab" data-v="${k}" class="${ui.tab==k?'on':''}">${l}</button>`).join('');
 return `<div class="tabs">${t}</div>`+(ui.tab=='book'?book():mine());
}
function book(){
 const sports=['Tất cả',...new Set(ui.courts.map(c=>c.mon))];
 const cs=ui.courts.filter(c=>ui.sport=='Tất cả'||c.mon==ui.sport);
 const c=ui.courts.find(x=>x.id==ui.cid&&on(x));
 let h=`<div class="bar"><label>Ngày<input type="date" data-c="date" value="${ui.date}" min="${today()}"></label><div class="chips">${sports.map(s=>`<button class="chip ${ui.sport==s?'on':''}" data-a="sport" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
 h+=`<div class="courts">${cs.map(x=>`<button class="court ${ui.cid==x.id?'on':''}" data-a="court" data-v="${x.id}" ${on(x)?'':'disabled'}><b>${esc(x.ten)}</b><span>${esc(x.mon)}</span><small>${on(x)?fmt(x.gia_thuong)+'/giờ, cao điểm '+fmt(x.gia_cao_diem):'Đang bảo trì'}</small></button>`).join('')}</div>`;
 if(!c)return h+'<p class="empty">Chọn một sân để xem khung giờ trống.</p>';
 h+=`<h2>${esc(c.ten)}, ${vd(ui.date)}</h2><div class="slots">${H.map(t=>{const b=ui.taken.includes(t),p=isPast(ui.date,t);return `<button class="slot ${ui.sel.includes(t)?'sel':''}" data-a="slot" data-v="${t}" ${b||p?'disabled':''}>${t}:00<small>${b?'Đã đặt':p?'Đã qua':price(c,t)/1000+'k'}</small></button>`}).join('')}</div><p class="legend">Giờ cao điểm 17:00 đến 21:00 có giá cao hơn. Mỗi ô là 1 giờ, bạn có thể chọn nhiều ô.</p>`;
 if(ui.sel.length){const tot=ui.sel.reduce((s,t)=>s+price(c,t),0);h+=`<div class="sum"><span>${ui.sel.length} giờ, ${fmt(tot)}</span><button data-a="checkout">Đặt sân</button></div>`}
 return h;
}
function mine(){
 if(!ui.mine.length)return '<p class="empty">Bạn chưa có lịch nào. Hãy đặt sân đầu tiên ở tab Đặt sân.</p>';
 return ui.mine.map(b=>`<div class="item"><div><b>${esc(b.san)}</b><small>${vd(b.ngay)}, ${b.gio}:00 đến ${+b.gio+1}:00. Mã ${esc(b.ma_don)}, ${fmt(b.don_gia)}</small></div><div><span class="st ${cls(b.trang_thai)}">${b.trang_thai}</span> ${b.trang_thai=='Đã xác nhận'&&!isPast(b.ngay,+b.gio)?`<button class="danger" data-a="cancel" data-v="${b.id}">Hủy lịch</button>`:''}</div></div>`).join('');
}
Object.assign(A,{
 tab:async d=>{ui.tab=d.v;await reload()},
 sport:d=>{ui.sport=d.v;ui.cid=null;ui.sel=[];ui.taken=[];R()},
 court:async d=>{ui.cid=+d.v;ui.sel=[];await loadAvail();R()},
 slot:d=>{const h=+d.v,i=ui.sel.indexOf(h);i<0?ui.sel.push(h):ui.sel.splice(i,1);R()},
 checkout:()=>{const c=ui.courts.find(x=>x.id==ui.cid),tot=ui.sel.reduce((s,t)=>s+price(c,t),0);
  dlg(`<h3>Xác nhận đặt sân</h3><p>${esc(c.ten)}, ${vd(ui.date)}<br>${[...ui.sel].sort((a,b)=>a-b).map(t=>t+':00').join(', ')}</p><div class="tot">${fmt(tot)}</div><label>Họ tên<input id="fn" value="${esc(ui.name)}" autocomplete="name"></label><label>Số điện thoại<input id="fp" inputmode="tel" value="${esc(ui.phone)}" autocomplete="tel"></label><fieldset><legend>Phương thức thanh toán</legend><label><input type="radio" name="pm" value="VNPAY" checked>VNPAY</label><label><input type="radio" name="pm" value="MoMo">MoMo</label><label><input type="radio" name="pm" value="QR Banking">QR Banking</label></fieldset><p class="legend">Đây là bản thử nghiệm, chưa trừ tiền thật.</p><div class="row"><button class="ghost" data-a="close">Quay lại</button><button class="go" data-a="pay">Thanh toán ${fmt(tot)}</button></div>`)},
 pay:async()=>{const name=$('#fn').value.trim(),phone=$('#fp').value.trim(),m=document.querySelector('input[name=pm]:checked').value;
  if(!name)return toast('Vui lòng nhập họ tên.');
  if(!/^\d{9,11}$/.test(phone))return toast('Số điện thoại gồm 9 đến 11 chữ số.');
  try{
   const r=await API.book(ui.cid,ui.date,[...ui.sel],name,phone,m);
   ui.name=name;ui.phone=phone;try{localStorage.setItem('sc_me',JSON.stringify({name,phone}))}catch(e){}
   ui.sel=[];D.close();ui.tab='mine';await reload();toast('Đã xác nhận đơn '+r.ma_don+'. Đưa mã này cho lễ tân khi check-in.');
  }catch(e){D.close();ui.sel=[];await loadAvail();R();toast(e.message)}},
 cancel:async d=>{await API.cancel(+d.v,ui.phone);if(D.open)D.close();await reload();toast('Đã hủy lịch')}
});
Object.assign(C,{
 date:async t=>{ui.date=t.value||today();ui.sel=[];await reload()}
});
(async()=>{try{await shell('khach');await load();R()}catch(e){fail(e)}})();
