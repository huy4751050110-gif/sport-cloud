const ui={date:today(),courts:[],day:[],sel:[]};
const loadCourts=async()=>{ui.courts=await API.courts()};
async function load(){await loadCourts();ui.day=await API.day(ui.date)}
const reload=async()=>{await load();R()};
function R(){$('#main').innerHTML=stf()}
function stf(){
 let h=`<div class="bar"><label>Ngày<input type="date" data-c="date" value="${ui.date}"></label></div><div class="mx"><table><tr><th class="rn">Sân</th>${H.map(t=>`<th>${t}h</th>`).join('')}</tr>`;
 ui.courts.forEach(c=>{h+=`<tr><th class="rn">${esc(c.ten)}</th>`+H.map(t=>{if(!on(c))return '<td class="mt"></td>';const b=ui.day.find(r=>r.id_san==c.id&&r.gio==t);return b?`<td><button class="cell ${b.trang_thai=='Đã check-in'?'ci':'ok'}" data-a="detail" data-v="${b.id}" title="${esc(b.ten_khach)}">${esc(initial(b.ten_khach))}</button></td>`:`<td><button class="cell" data-a="counter" data-cid="${c.id}" data-h="${t}" aria-label="Đặt ${esc(c.ten)} lúc ${t}h">+</button></td>`}).join('')+'</tr>'});
 return h+'</table></div><p class="legend">Ô xanh là lịch đã xác nhận, ô vàng là khách đã check-in, dấu + là giờ trống để đặt tại quầy, ô sọc là sân đang bảo trì.</p>';
}
Object.assign(A,{
 detail:d=>{const b=ui.day.find(x=>x.id==d.v),c=ui.courts.find(x=>x.id==b.id_san)||{ten:''};
  dlg(`<h3>Đơn ${esc(b.ma_don)}</h3><p><b>${esc(b.ten_khach)}</b>${b.sdt_khach?', '+esc(b.sdt_khach):''}<br>${esc(c.ten)}, ${vd(ui.date)}, ${b.gio}:00 đến ${+b.gio+1}:00<br>${fmt(b.don_gia)}, ${esc(b.phuong_thuc)}</p><span class="st ${cls(b.trang_thai)}">${b.trang_thai}</span><div class="row"><button class="ghost" data-a="close">Đóng</button>${b.trang_thai=='Đã xác nhận'?`<button class="danger" data-a="cancel" data-v="${b.id}">Hủy lịch</button>`:''}${b.trang_thai=='Đã xác nhận'&&ui.date==today()?`<button class="go" data-a="checkin" data-v="${b.id}">Check-in</button>`:''}</div>`)},
 cancel:async d=>{await API.cancel(+d.v,ui.phone);if(D.open)D.close();await reload();toast('Đã hủy lịch')},
 checkin:async d=>{await API.checkin(+d.v);D.close();await reload();toast('Đã check-in')},
 counter:d=>{const c=ui.courts.find(x=>x.id==+d.cid),h=+d.h;
  dlg(`<h3>Đặt tại quầy</h3><p>${esc(c.ten)}, ${vd(ui.date)}, ${h}:00 đến ${h+1}:00</p><div class="tot">${fmt(price(c,h))}</div><label>Họ tên khách<input id="cn"></label><label>Số điện thoại<input id="cp" inputmode="tel"></label><p class="legend">Khách trả tiền mặt tại quầy.</p><div class="row"><button class="ghost" data-a="close">Hủy</button><button class="go" data-a="docounter" data-cid="${c.id}" data-h="${h}">Xác nhận đặt</button></div>`)},
 docounter:async d=>{const name=$('#cn').value.trim(),phone=$('#cp').value.trim();
  if(!name)return toast('Vui lòng nhập họ tên khách.');
  if(phone&&!/^\d{9,11}$/.test(phone))return toast('Số điện thoại gồm 9 đến 11 chữ số.');
  try{const r=await API.counterBook(+d.cid,ui.date,+d.h,name,phone);D.close();await reload();toast('Đã đặt '+r.ma_don)}
  catch(e){D.close();await reload();toast(e.message)}}
});
Object.assign(C,{
 date:async t=>{ui.date=t.value||today();ui.sel=[];await reload()}
});
(async()=>{try{const vt=await guard(['LeTan','QuanLy']);if(!vt)return;await shell('letan',vt);await load();R()}catch(e){fail(e)}})();
