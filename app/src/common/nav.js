var labels = {
  straight:'Đi thẳng', left:'Rẽ trái', right:'Rẽ phải', slightLeft:'Chếch trái',
  slightRight:'Chếch phải', uturn:'Quay đầu', round:'Vòng xuyến', finish:'Đã đến'
}

export function meters(m) {
  if (m < 1000) return Math.round(m) + ' m'
  if (m >= 100000) return Math.round(m / 1000) + ' km'
  return (m/1000).toFixed(1) + ' km'
}
function split(text) {
  var s = text.replace(/[\x00-\x1f]+/g,' ').replace(/ +/g,' ').trim()
  if (s.length <= 15) return [s,'']
  var pos = s.lastIndexOf(' ',15)
  if (pos < 5) pos = 15
  var b = s.slice(pos).trim()
  return [s.slice(0,pos),b.length <= 15 ? b : b.slice(0,13)+'...']
}
function valid(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && n <= 9999999 }
export function parseCue(raw) {
  if (typeof raw !== 'string' || raw.length>1200) return null
  var m
  try {m=JSON.parse(raw)} catch(e) {return null}
  if (!m || m.v!==1 || (m.source!=='test' && m.source!=='gps')) return null
  if (m.turn==='stop'||m.turn==='lost'||m.turn==='off') return m
  if (!Object.prototype.hasOwnProperty.call(labels,m.turn) || !valid(m.m) || !valid(m.left) ||
      typeof m.road!=='string' || !valid(m.step) || !valid(m.min)) return null
  return m
}
export function display(m) {
  var a = split(m.road)
  return {dir:labels[m.turn], icon:'/common/'+m.turn+'.png', distance:meters(m.m),
    road1:a[0],road2:a[1],summary:m.turn==='finish'?'Hoàn tất':meters(m.left)+'  /  '+Math.ceil(m.min)+' ph'}
}
export function sample(i) {
  var r = [
    ['straight',400,'Nguyễn Huệ',1400,17],
    ['right',120,'Lê Lợi',1000,12],
    ['right',25,'Lê Lợi',905,11],
    ['left',60,'Nam Kỳ Khởi Nghĩa',640,8],
    ['slightRight',45,'Lê Thánh Tôn',360,5],
    ['uturn',30,'Đường mẫu',210,3],
    ['finish',0,'Điểm đến mẫu',0,0]
  ][i]
  return {v:1,source:'test',step:i===2?1:i,turn:r[0],m:r[1],road:r[2],left:r[3],min:r[4]}
}
