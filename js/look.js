// 보기 설정: 화면을 덜 밋밋하게 하는 꾸밈들을 하나씩 켜고 끕니다. 어느 것도 충돌 판정에는 영향을 주지 않습니다

const LOOK = {
  grid: true,                                 // 바닥의 옅은 격자. 한 칸이 GRID 단위라 거리를 눈으로 잴 수 있습니다
  outline: true,                              // 몸, 타겟, 엄폐물의 가장자리 안쪽에 두르는 진한 테두리
  traces: true,                               // 싸움의 흔적: 쓰러진 자리의 얼룩, 총알 자국, 총알 뒤의 꼬리
  paths: false,                               // 적이 가려는 길과, 엄폐물을 돌아갈 때 쓰는 길목들
  halo: false,                                // 몸 둘레로 살짝 번지는 접지 그림자. 그림이 충돌 범위보다 조금 커 보입니다
};
const GRID = 50;
const LOOK_KEY = 'n-shooter-lab.look';
const MARK_LIMIT = 400;                       // 흔적은 이만큼만 남기고 오래된 것부터 지웁니다

try { Object.assign(LOOK, JSON.parse(localStorage.getItem(LOOK_KEY))); } catch {}

for (const box of $('looks').querySelectorAll('input')) {
  box.checked = !!LOOK[box.dataset.look];
  box.addEventListener('change', () => {
    LOOK[box.dataset.look] = box.checked;
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(LOOK)); } catch {}
    box.blur();                               // 초점이 남아 있으면 Space가 구르기 대신 이 칸을 누릅니다
  });
}

// 바닥에 흔적을 남깁니다. blobs는 중심에서의 위치와 크기를 가진 원들입니다.
function leaveMark(x, y, tone, alpha, blobs) {
  if (quiet) return;
  marks.push({ x, y, tone, alpha, blobs });
  if (marks.length > MARK_LIMIT) marks.shift();
}

// 쓰러진 자리의 얼룩입니다. 총알이 날아간 방향으로 튑니다.
function leaveStain(x, y, angle, tone) {
  if (quiet) return;                          // 화면 없이 돌릴 때는 난수도 쓰지 않아야 같은 판이 되풀이됩니다
  const blobs = [{ x: 0, y: 0, r: 15 }];
  for (let i = 0; i < 6; i++) {
    const a = angle + random(-0.7, 0.7), far = random(12, 52);
    blobs.push({ x: Math.cos(a) * far, y: Math.sin(a) * far, r: random(3, 9) });
  }
  leaveMark(x, y, tone, 0.2, blobs);
}

// 테두리: 방금 칠한 도형의 가장자리 안쪽만 어둡게 덧칠합니다. 도형 밖으로는 나가지 않습니다.
function rim() {
  if (!LOOK.outline) return;
  ctx.save();
  ctx.clip();
  ctx.lineWidth = 6;                          // 절반은 잘려 나가 안쪽 3만 남습니다
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.stroke();
  ctx.restore();
}

const HALO = 'rgba(0,0,0,0.2)', HALO_SIZE = 5;
