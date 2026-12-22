// 마우스와 키보드 입력

/* ───────── 입력 ───────── */
addEventListener('pointermove', aimAt);
canvas.addEventListener('pointerdown', e => {
  aimAt(e);
  if (e.button === 0) fire();                 // 왼쪽 버튼은 발사, 오른쪽 버튼은 밀치기
  if (e.button === 2) shove();
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {            // e.code라서 한글 입력 상태에서도 동작합니다
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = /^(BUTTON|INPUT|SELECT)$/.test(e.target?.tagName);   // 버튼이나 패널에 초점이 있을 때
  if (e.code === 'Enter' && !onControl) newGame();
  if (e.code === 'KeyR') lab.ammo ? reload() : newGame();   // 탄창이 없는 실험실에서는 예전처럼 다시 시작입니다
  if (e.code === 'KeyM') setMuted(!muted);
  if (e.code === 'KeyF') shove();
  if (e.code === 'KeyE') grab();
  if (e.code === 'Space' && lab.roll && !onControl) { e.preventDefault(); roll(); }
  const pick = LABS[/^Digit[1-9]$/.test(e.code) ? e.code.slice(5) - 1 : -1];   // 숫자 키로 실험실을 고릅니다
  if (pick) openLab(pick.id);
  if (e.code in MOVE_KEYS) held.add(e.code);
});
addEventListener('keyup', e => {
  held.delete(e.code);
  if (e.key === 'Meta') held.clear();         // 맥은 Cmd를 누른 동안 다른 키의 keyup을 보내지 않습니다
});
addEventListener('blur', () => held.clear()); // 창을 벗어나면 계속 걸어가지 않게 멈춥니다
$('restart').addEventListener('click', newGame);
$('again').addEventListener('click', newGame);
