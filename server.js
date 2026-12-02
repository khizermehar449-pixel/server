// Anime Auction Arena - central game server (HTTP + WebSocket)
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const {WebSocketServer}=require('ws');
const {CH,SLOTS,BUDGET,ovr,localScore}=require('./public/shared.js');
const PORT=process.env.PORT||3000;
const PUB=path.join(__dirname,'public');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const lan=()=>Object.values(os.networkInterfaces()).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal).map(i=>i.address);

const server=http.createServer((req,res)=>{
  let u=decodeURIComponent(req.url.split('?')[0]);
  if(u==='/info'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ips:lan(),port:PORT}));}
  if(u==='/')u='/index.html';
  const f=path.join(PUB,path.normalize(u));
  if(!f.startsWith(PUB)){res.writeHead(403);return res.end();}
  fs.readFile(f,(e,d)=>{
    if(e){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});res.end(d);
  });
});

const rooms=new Map(),wss=new WebSocketServer({server});
const newState=()=>({phase:'lobby',pool:[],i:0,bid:0,high:-1,turn:0,budgets:[BUDGET,BUDGET],t0:[],t1:[],verdict:null});
const maxBid=(s,p)=>{const n=s['t'+p].length;return n>=SLOTS?0:s.budgets[p]-(SLOTS-n-1);};
function award(s,p,price){s['t'+p].push({c:s.pool[s.i],p:price});s.budgets[p]-=price;s.i++;}
function advance(s){
  for(;;){
    if(s.i>=s.pool.length){s.phase='result';return;}
    s.bid=0;s.high=-1;s.turn=s.i%2;
    const f=[0,1].filter(p=>s['t'+p].length>=SLOTS);
    if(f.length===1){const o=1-f[0];if(maxBid(s,o)>=1){award(s,o,1);continue;}}
    return;
  }
}
function startAuction(room){
  const s=room.s;
  s.pool=CH.map((_,i)=>i).sort(()=>Math.random()-.5).slice(0,SLOTS*2);
  s.i=0;s.budgets=[BUDGET,BUDGET];s.t0=[];s.t1=[];s.verdict=null;s.phase='auction';
  room.round=(room.round||0)+1;room.judging=false;advance(s);
}
function broadcast(room){
  [0,1].forEach(p=>{const w=room.ws[p];if(w&&w.readyState===1)w.send(JSON.stringify({t:'state',seat:p,code:room.code,names:room.names,bot:room.bot,s:room.s}));});
  if(room.s.phase==='result'&&!room.s.verdict&&!room.judging)judge(room);
  botTick(room);
}
// ---------- computer opponent ----------
function botTick(room){
  const s=room.s;
  if(!room.bot||s.phase!=='auction'||s.turn!==1||room.timer)return;
  room.timer=setTimeout(()=>{room.timer=null;botMove(room);},900+Math.random()*900);
}
function botMove(room){
  const s=room.s;if(s.phase!=='auction'||s.turn!==1)return;
  const c=CH[s.pool[s.i]],mb=maxBid(s,1),left=SLOTS-s.t1.length;
  let want=Math.round((ovr(c)-45)*0.75+Math.random()*6-3);
  want=Math.max(2,Math.min(want,mb,Math.round(s.budgets[1]/Math.max(1,left)*1.8)));
  if(s.high<0){s.bid=Math.min(mb,Math.max(1,Math.round(want*0.3)));s.high=1;s.turn=0;}
  else if(s.bid<want&&s.bid+1<=mb){
    const inc=Math.max(1,Math.min(want-s.bid,[1,5,10][Math.random()*3|0]));
    s.bid+=inc;s.high=1;s.turn=0;
  }else{award(s,s.high,s.bid);advance(s);}
  broadcast(room);
}
// ---------- judge (formula, or Claude if ANTHROPIC_API_KEY is set) ----------
async function judge(room){
  room.judging=true;const s=room.s,round=room.round;
  const T=[0,1].map(p=>s['t'+p].map(e=>CH[e.c])),ls=T.map(localScore);
  let v={p1:ls[0],p2:ls[1],winner:ls[0]===ls[1]?-1:ls[0]>ls[1]?0:1,mvp:'',ai:false,
    reasoning:'Scored by formula: average overall rating plus same-series synergy and brains/teamwork bonuses.'};
  if(process.env.ANTHROPIC_API_KEY){
    try{
      const t=i=>T[i].map(c=>`${c.name} (${c.series}; ${Object.entries(c.s).map(([k,x])=>k+' '+x).join(', ')})`).join('\n');
      const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',
        headers:{'content-type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'},
        body:JSON.stringify({model:process.env.CLAUDE_MODEL||'claude-sonnet-4-6',max_tokens:500,messages:[{role:'user',content:
`You are the judge of an anime team battle. Decide which team would win a 5v5 fight and score each 0-100, considering stats, each character's abilities, synergy and matchups.
Team A (${room.names[0]}):\n${t(0)}\n\nTeam B (${room.names[1]}):\n${t(1)}\n
Reply with ONLY JSON: {"p1Score":number,"p2Score":number,"winner":0 or 1,"reasoning":"3 punchy sentences","mvp":"character name"}`}]})});
      const j=JSON.parse((await r.json()).content[0].text.replace(/```json|```/g,'').trim());
      if(typeof j.p1Score==='number'&&typeof j.p2Score==='number'&&[0,1].includes(j.winner))
        v={p1:j.p1Score,p2:j.p2Score,winner:j.winner,reasoning:String(j.reasoning||''),mvp:String(j.mvp||''),ai:true};
    }catch(e){console.log('AI judge failed, using formula:',e.message);}
  }
  if(room.round===round){s.verdict=v;room.judging=false;broadcast(room);}
}
// ---------- connections ----------
const send=(ws,o)=>ws.readyState===1&&ws.send(JSON.stringify(o));
function genCode(){const L='ABCDEFGHJKMNPQRSTUVWXYZ';let c;do{c=Array.from({length:4},()=>L[Math.random()*L.length|0]).join('');}while(rooms.has(c));return c;}
wss.on('connection',ws=>{
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw);}catch(e){return;}
    const name=String(m.name||'Player').slice(0,16)||'Player';
    if(m.t==='create'){
      const code=genCode(),bot=!!m.bot;
      const room={code,bot,names:[name,bot?'Computer':''],tokens:[String(m.token),bot?'BOT':null],ws:[ws,null],s:newState(),round:0};
      rooms.set(code,room);ws.room=room;ws.seat=0;
      if(bot)startAuction(room);
      return broadcast(room);
    }
    if(m.t==='join'||m.t==='resume'){
      const room=rooms.get(String(m.code||'').toUpperCase());
      if(!room)return send(ws,{t:'err',msg:'No game with that code.',resume:m.t==='resume'});
      let p=room.tokens.indexOf(String(m.token));
      if(p<0){
        if(m.t==='resume'||room.tokens[1])return send(ws,{t:'err',msg:room.tokens[1]?'That game already has two players.':'Game not found.',resume:m.t==='resume'});
        p=1;room.tokens[1]=String(m.token);room.names[1]=name;room.ws[1]=ws;ws.room=room;ws.seat=1;startAuction(room);
      }else{room.ws[p]=ws;ws.room=room;ws.seat=p;}
      return broadcast(room);
    }
    const room=ws.room,p=ws.seat;if(!room)return;const s=room.s;
    if(m.t==='bid'&&s.phase==='auction'&&s.turn===p){
      const n=Number(m.n);if(![1,5,10,20].includes(n)||s.bid+n>maxBid(s,p))return;
      s.bid+=n;s.high=p;s.turn=1-p;broadcast(room);
    }else if(m.t==='pass'&&s.phase==='auction'&&s.turn===p&&s.high>=0){
      award(s,s.high,s.bid);advance(s);broadcast(room);
    }else if(m.t==='again'&&s.phase==='result'&&room.tokens[1]){
      startAuction(room);broadcast(room);
    }
  });
  ws.on('close',()=>{
    const r=ws.room;if(!r)return;
    if(r.ws[ws.seat]===ws)r.ws[ws.seat]=null;
    setTimeout(()=>{if(!r.ws[0]&&!r.ws[1])rooms.delete(r.code);},30*60*1000);
  });
});
function start(){
  server.on('error',e=>console.log('Server error:',e.message));
  server.listen(PORT,'0.0.0.0',()=>{
    console.log(`\nAnime Auction Arena is running!\n  On this PC:   http://localhost:${PORT}`);
    lan().forEach(ip=>console.log(`  Friends (same Wi-Fi):  http://${ip}:${PORT}`));
    console.log(process.env.ANTHROPIC_API_KEY?'  AI judge: Claude':'  AI judge: formula (set ANTHROPIC_API_KEY to use Claude)');
  });
}
module.exports={start};
if(require.main===module)start();
