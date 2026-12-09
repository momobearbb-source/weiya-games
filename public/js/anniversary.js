/* 全鋒40週年尾牙活動 */
function createAnniversaryEnding(panel, replay) {
  const ribbons = panel.querySelector('.anniversary-ribbons');
  const close = panel.querySelector('button');
  const colors = ['#ffe49e', '#fff5de', '#dfdce1', '#fa805e', '#ffc2aa'];
  let active = false;
  for (let i = 0; i < 28; i++) {
    const ribbon = document.createElement('i');
    ribbon.className = ['fall-ribbon', 'fall-flower', 'fall-spark'][i % 3];
    ribbon.style.setProperty('--x', ((i * 37 + 9) % 100) + '%');
    ribbon.style.setProperty('--drift', (i % 2 ? 1 : -1) * (24 + (i % 5) * 13) + 'px');
    ribbon.style.setProperty('--tilt', (i % 2 ? 1 : -1) * 540 + 'deg');
    ribbon.style.setProperty('--duration', (3.4 + (i % 8) * .27) + 's');
    ribbon.style.setProperty('--delay', ((i % 12) * .16 - .4) + 's');
    ribbon.style.setProperty('--ribbon', colors[i % colors.length]);
    ribbons.append(ribbon);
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
