const $ = id => document.getElementById(id);
const createBtn = $('createRoom'), joinBtn = $('joinRoom'), roomInput = $('roomInput');
const lobby = $('lobby'), game = $('game'), roomInfo = $('roomInfo');
const statusEl = $('status'), substatus = $('substatus'), handEl = $('hand');
const myScoreEl = $('myScore'), opScoreEl = $('opScore'), roundNumEl = $('roundNum'), myRoleEl = $('myRole');
const myPlayedEl = $('myPlayed'), opPlayedEl = $('opPlayed'), newRoundBtn = $('newRound');

let peer, conn, isHost = false, myId = '', state = null, selected = null;
const icons = { emperor:'👑', citizen:'👤', slave:'⛓️' };
const names = { emperor:'Empereur', citizen:'Citoyen', slave:'Esclave' };

function code(){ return Math.random().toString(36).slice(2,8).toUpperCase(); }
function makePeer(id){
  peer = new Peer(id, { debug: 1 });
  peer.on('open', id => { myId = id; });
  peer.on('error', err => alert('Erreur connexion : ' + err.type));
}

createBtn.onclick = () => {
  isHost = true;
  const room = 'ecard-' + code();
  makePeer(room);
  peer.on('open', () => {
    roomInfo.textContent = 'Code à envoyer : ' + room.replace('ecard-','');
  });
  peer.on('connection', c => {
    conn = c;
    setupConn();
    conn.on('open', () => startGame());
  });
};

joinBtn.onclick = () => {
  const raw = roomInput.value.trim().toUpperCase();
  if(!raw) return alert('Mets le code de ton pote');
  isHost = false;
  makePeer();
  peer.on('open', () => {
    conn = peer.connect('ecard-' + raw, { reliable:true });
    setupConn();
  });
};

function setupConn(){
  conn.on('open', () => {
    lobby.classList.add('hidden'); game.classList.remove('hidden');
    statusEl.textContent = isHost ? 'Connecté. Tu es Joueur 1.' : 'Connecté. Tu es Joueur 2.';
  });
  conn.on('data', msg => {
    if(msg.type === 'state'){ state = msg.state; render(); }
    if(msg.type === 'play' && isHost){ hostReceivePlay(msg.card); }
    if(msg.type === 'newRound' && isHost){ nextRound(); }
  });
}

function startGame(){
  state = { round:1, scores:{host:0,guest:0}, plays:{host:null,guest:null}, revealed:null, phase:'playing' };
  deal(); sync(); render();
}
function roleFor(player){
  const hostEmperor = state.round % 2 === 1;
  return (player === 'host') === hostEmperor ? 'emperor' : 'slave';
}
function handForRole(role){ return role === 'emperor' ? ['emperor','citizen','citizen','citizen','citizen'] : ['slave','citizen','citizen','citizen','citizen']; }
function deal(){ state.hands = { host: handForRole(roleFor('host')), guest: handForRole(roleFor('guest')) }; state.plays={host:null,guest:null}; state.revealed=null; state.phase='playing'; }
function me(){ return isHost ? 'host' : 'guest'; }
function opp(){ return isHost ? 'guest' : 'host'; }
function sync(){ if(conn?.open) conn.send({type:'state', state}); }

function play(card, index){
  if(!state || state.phase !== 'playing' || state.plays[me()]) return;
  selected = {card,index};
  if(isHost) hostReceivePlay(card, index); else conn.send({type:'play', card, index});
  state.plays[me()] = card;
  render();
}

function hostReceivePlay(card){
  const player = conn && !state.plays.guest && state.plays.host ? 'guest' : (isHost && !state.plays.host ? 'host' : 'guest');
  if(player === 'host') state.plays.host = card; else state.plays.guest = card;
  if(state.plays.host && state.plays.guest) resolveTurn();
  sync(); render();
}

function resolveTurn(){
  const h = state.plays.host, g = state.plays.guest;
  state.revealed = {host:h, guest:g};
  const winner = winnerOf(h,g);
  if(winner === 'draw'){
    removePlayed('host', h); removePlayed('guest', g);
    state.plays={host:null,guest:null};
    statusEl.textContent = 'Citoyen contre Citoyen : égalité';
    if(!state.hands.host.length || !state.hands.guest.length){ state.phase='ended'; }
    return;
  }
  const realWinner = winner === 'host' ? 'host' : 'guest';
  state.scores[realWinner]++;
  state.phase = 'ended';
}
function winnerOf(a,b){
  if(a==='citizen' && b==='citizen') return 'draw';
  if(a==='emperor' && b==='citizen') return 'host';
  if(a==='citizen' && b==='slave') return 'host';
  if(a==='slave' && b==='emperor') return 'host';
  return 'guest';
}
function removePlayed(player, card){
  const i = state.hands[player].indexOf(card);
  if(i>=0) state.hands[player].splice(i,1);
}
function nextRound(){
  if(!isHost){ conn.send({type:'newRound'}); return; }
  state.round++; deal(); sync(); render();
}
newRoundBtn.onclick = nextRound;

function render(){
  if(!state) return;
  const m = me(), o = opp();
  myScoreEl.textContent = state.scores[m]; opScoreEl.textContent = state.scores[o];
  roundNumEl.textContent = state.round; myRoleEl.textContent = names[roleFor(m)];
  const myP = state.revealed?.[m] || state.plays[m];
  const opP = state.revealed?.[o];
  myPlayedEl.textContent = myP ? icons[myP] : '?';
  opPlayedEl.textContent = opP ? icons[opP] : (state.plays[o] ? '✓' : '?');

  if(state.phase === 'ended'){
    const won = state.scores[m] > Number(myScoreEl.dataset.prev || -1) && state.revealed;
    const h = state.revealed?.host, g = state.revealed?.guest;
    const w = h && g ? winnerOf(h,g) : 'draw';
    statusEl.textContent = w === 'draw' ? 'Manche terminée : égalité' : (state.scores[m] > state.scores[o] ? 'Manche terminée' : 'Manche terminée');
    substatus.textContent = 'Clique sur Nouvelle manche pour continuer.';
  } else {
    statusEl.textContent = state.plays[m] ? 'Carte choisie, attends ton pote...' : 'Choisis une carte';
    substatus.textContent = state.plays[o] ? 'Ton adversaire a joué.' : 'Ton adversaire réfléchit.';
  }

  handEl.innerHTML = '';
  state.hands[m].forEach((c,i)=>{
    const btn=document.createElement('button');
    btn.className='card '+c;
    btn.innerHTML = `<span>${icons[c]}</span><small>${names[c]}</small>`;
    btn.disabled = state.phase !== 'playing' || !!state.plays[m];
    btn.onclick=()=>play(c,i);
    handEl.appendChild(btn);
  });
  newRoundBtn.disabled = isHost ? state.phase !== 'ended' : false;
}
