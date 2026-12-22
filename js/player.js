// 사수의 동작: 조준, 발사, 재장전, 밀치기, 붙잡기, 구르기

/* ───────── 사수의 동작 ───────── */
function aimAt(e) {
  pointer = { x: e.clientX, y: e.clientY };
  aim();
}

// 사수가 움직이면 마우스가 가만히 있어도 조준 방향이 달라지므로 따로 부릅니다.
function aim() {
  if (!pointer || piloted()) return;
  const box = canvas.getBoundingClientRect();
  const dx = (pointer.x - box.left) / world.scale - player.x;
  const dy = (pointer.y - box.top) / world.scale - player.y;
  if (Math.hypot(dx, dy) > 4) player.angle = Math.atan2(dy, dx);
}

function fire() {
  if (over || player.roll > 0) return;        // 판이 끝났거나 구르는 중에는 쏘지 않습니다
  if (lab.ammo) {
    if (player.reloading > 0) return;
    if (!player.ammo) { sound.empty(); reload(); return; }
    player.ammo--;
  }
  const cos = Math.cos(player.angle), sin = Math.sin(player.angle);
  bullets.push({
    x: player.x + cos * muzzle(PLAYER.radius), y: player.y + sin * muzzle(PLAYER.radius),
    vx: cos * BULLET.speed, vy: sin * BULLET.speed, angle: player.angle,
    speed: BULLET.speed, from: 'player',
  });
  player.recoil = 1;
  sound.shot();
  shots++;
  if (lab.stealth) for (const e of enemies) if (dist(e, player) < ENEMY.hearRange) rouse(e);   // 총소리를 듣습니다
  showScore();
}

function reload() {
  if (!lab.ammo || over || player.reloading > 0 || player.ammo >= PLAYER.magazine || player.reserve <= 0) return;
  player.reloading = PLAYER.reload;
  sound.reload();
}

function finishReload() {
  const take = Math.min(PLAYER.magazine - player.ammo, player.reserve);
  player.ammo += take;
  player.reserve -= take;
  player.reloading = 0;
  sound.ready();
  showScore();
}

// 앞쪽 가까이에 있는 적들입니다.
const inFront = (reach, arc) => enemies.filter(e => !(e.held > 0) && dist(e, player) < reach
  && Math.abs(wrap(Math.atan2(e.y - player.y, e.x - player.x) - player.angle)) < arc);

// 밀려나 넘어집니다. 넘어진 동안에는 아무것도 못 합니다.
function knock(e, angle) {
  e.kx = Math.cos(angle) * 520;
  e.ky = Math.sin(angle) * 520;
  e.down = ENEMY.down;
  e.stun = 0;
  e.hurt = 1;
}

// 앞의 적을 밀쳐 넘어뜨립니다. 아직 모르는 적은 그대로 쓰러집니다. 붙잡은 적이 있으면 그 적을 밀어냅니다.
function shove() {
  if (!lab.melee || over || player.shove > 0 || player.roll > 0) return;
  player.shove = PLAYER.shoveEvery;
  player.push = 1;
  sound.shove();
  if (player.shield) {
    player.shield.held = 0;
    knock(player.shield, player.angle);
    player.shield = null;
    return;
  }
  for (const e of inFront(PLAYER.shoveReach, PLAYER.shoveArc)) {
    if (e.alert) knock(e, Math.atan2(e.y - player.y, e.x - player.x));
    else kill(e, player.angle, false);
  }
}

// 앞의 적을 붙잡아 방패로 씁니다. 적의 총알은 붙잡힌 적이 대신 맞습니다. 한 번 더 누르면 밀어냅니다.
function grab() {
  if (!lab.grab || over || player.roll > 0) return;
  if (player.shield) { shove(); return; }
  const near = inFront(PLAYER.shoveReach, PLAYER.shoveArc).sort((a, b) => dist(a, player) - dist(b, player))[0];
  if (!near) return;
  near.held = PLAYER.holdTime;
  near.stun = near.down = near.kx = near.ky = 0;
  near.alert = true;
  player.shield = near;
  sound.grab();
}

// 가는 방향(멈춰 있으면 조준 방향)으로 짧게 구릅니다. 구르는 동안에는 맞지 않습니다.
function roll() {
  if (!lab.roll || over || player.roll > 0 || player.rollWait > 0 || player.shield) return;
  let [dx, dy] = steer();
  if (!dx && !dy) { dx = Math.cos(player.angle); dy = Math.sin(player.angle); }
  player.rx = dx;
  player.ry = dy;
  player.roll = PLAYER.rollTime;
  player.rollWait = PLAYER.rollEvery;
  sound.roll();
}

// 이동 방향입니다. 길이는 0 또는 1이라 대각선도 같은 속도가 됩니다.
function steer() {
  if (piloted()) return [pilot.x, pilot.y];
  let dx = 0, dy = 0;
  for (const code of held) {
    dx += MOVE_KEYS[code][0];
    dy += MOVE_KEYS[code][1];
  }
  const length = Math.hypot(dx, dy);
  return length ? [dx / length, dy / length] : [0, 0];
}
