/* 全鋒40週年尾牙活動 */
function createAnniversaryEnding(panel, replay) {
  const ribbons = panel.querySelector('.anniversary-ribbons');
  const close = panel.querySelector('button');
  let active = false;

  for (let i = 0; i < 96; i++) {
    const piece = document.createElement('i');
    const side = i % 2;
    const scatter = (i * 37 % 97) / 97;
    const offset = i % 7 === 5 ? 27 + scatter * 29 : 2.5 + scatter * 25;
    const shape = ['fall-ribbon', 'fall-foil', 'fall-ribbon', 'fall-spark', 'fall-foil'][i % 5];
    piece.className = `celebration-piece ${shape} ${(i * 7 % 11) < 6 ? 'is-gold' : 'is-silver'}`;
    piece.style.setProperty('--x', (side ? 100 - offset : offset) + '%');
    piece.style.setProperty('--drift', (side ? 1 : -1) * (8 + i % 6 * 8) + 'px');
    piece.style.setProperty('--tilt', (side ? 1 : -1) * (260 + i % 7 * 65) + 'deg');
    piece.style.setProperty('--piece-size', (.72 + (i * 9 % 13) * .049).toFixed(2));
    piece.style.setProperty('--duration', (3.8 + i % 9 * .3) + 's');
    piece.style.setProperty('--delay', (i % 32 * .135 - 1 + (i % 3) * .22) + 's');
    ribbons.append(piece);
  }

  const fireworks = [
    { x: 16, y: 24, launch: .15, size: 1.06, silver: false },
    { x: 84, y: 26, launch: .66, size: .96, silver: true },
    { x: 88, y: 46, launch: 1.64, size: .76, silver: false },
    { x: 12, y: 43, launch: 2.26, size: .74, silver: true },
    { x: 21, y: 20, launch: 3.23, size: .86, silver: true },
    { x: 80, y: 18, launch: 3.76, size: 1, silver: false },
    { x: 86, y: 33, launch: 4.37, size: .88, silver: true },
    { x: 13, y: 29, launch: 4.68, size: .91, silver: false },
  ];
  for (const { x, y, launch, size, silver } of fireworks) {
    const burst = document.createElement('span');
    burst.className = 'celebration-burst ' + (silver ? 'is-silver' : 'is-gold');
    burst.style.setProperty('--x', x + '%');
    burst.style.setProperty('--y', y + '%');
    burst.style.setProperty('--launch', launch + 's');
    burst.style.setProperty('--burst-delay', launch + .64 + 's');
    burst.style.setProperty('--size', size);
    for (let i = 0; i < 30; i++) {
      const arm = document.createElement('span');
      arm.className = i % 4 === 0 ? 'burst-arm opposite-metal' : 'burst-arm';
      arm.style.setProperty('--angle', (i * 360 / 30 + i % 3 * 2) + 'deg');
      arm.style.setProperty('--range', (.52 + (i * 7 % 13) * .045).toFixed(2));
      arm.style.setProperty('--trail', (18 + i % 7 * 5) + 'px');
      arm.append(document.createElement('i'));
      burst.append(arm);
    }
    ribbons.append(burst);
  }

  function open() {
    panel.hidden = false;
    close?.focus({ preventScroll: true });
  }
  function returnToResults() {
    panel.hidden = true;
    replay?.()?.focus({ preventScroll: true });
  }

  close?.addEventListener('click', returnToResults);
  panel.addEventListener('keydown', (event) => {
    if (close && event.key === 'Escape') returnToResults();
  });

  return {
    open,
    update(finished) {
      if (active === finished) return;
      active = finished;
      panel.hidden = !finished;
    },
  };
}
