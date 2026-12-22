// 플레이어의 동작: 조준, 발사, 재장전

/* ───────── 플레이어의 동작 ───────── */
function aimAt(e) {
  pointer = { x: e.clientX, y: e.clientY };
  aim();
}

// 플레이어가 움직이면 마우스가 가만히 있어도 조준 방향이 달라지므로 따로 부릅니다.
function aim() {
  if (!pointer || piloted()) return;
  const box = canvas.getBoundingClientRect();
  const dx = (pointer.x - box.left) / world.scale - player.x;
  const dy = (pointer.y - box.top) / world.scale - player.y;
  if (Math.hypot(dx, dy) > 4) player.angle = Math.atan2(dy, dx);
}

function fire() {
  if (over || lab.dodge) return;              // 판이 끝난 뒤에는 쏘지 않습니다. 투사체 실험실에서는 피하기만 합니다
  if (player.fireWait > 0) return;            // 연사 간격이 지나기 전에는 누가 조종하든 쏠 수 없습니다
  if (limited()) {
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
  player.fireWait = PLAYER.fireEvery;
  player.recoil = 1;
  sound.shot();
  shots++;
  showScore();
}

function reload() {
  if (!limited() || over || player.reloading > 0 || player.ammo >= PLAYER.magazine) return;
  player.reloading = PLAYER.reload;
  sound.reload();
}

function finishReload() {
  player.ammo = PLAYER.magazine;
  player.reloading = 0;
  sound.ready();
  showScore();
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
