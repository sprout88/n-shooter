// 마우스와 키보드 입력

/* ───────── 입력 ───────── */
addEventListener('pointermove', aimAt);
canvas.addEventListener('pointerdown', e => {
  aimAt(e);
  if (e.button === 0) fire();                 // 왼쪽 버튼만
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {            // e.code라서 한글 입력 상태에서도 동작합니다
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = /^(BUTTON|INPUT|SELECT)$/.test(e.target?.tagName);   // 버튼이나 패널에 초점이 있을 때
  if (e.code === 'Enter' && !onControl) newGame();
  if (e.code === 'KeyR') limited() && !lab.dodge ? reload() : newGame();   // 재장전할 것이 없으면 다시 시작입니다
  if (e.code === 'KeyM') setMuted(!muted);
  const pick = LABS[/^Digit\d$/.test(e.code) ? (Number(e.code.slice(5)) + 9) % 10 : -1];   // 숫자 키로 실험실을 고릅니다. 0은 열 번째입니다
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
