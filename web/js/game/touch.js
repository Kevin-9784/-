// Minimal on-screen controls for touch devices.
export function setupTouch(input) {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const root = document.createElement('div');
  root.className = 'touch-controls';
  root.innerHTML = `
    <div class="tc-left"><button data-a="left">◀</button><button data-a="right">▶</button></div>
    <div class="tc-right"><button data-a="brake">BRAKE</button><button data-a="throttle">GAS</button></div>
    <button class="tc-pause" data-a="pause">❚❚</button>`;
  document.body.appendChild(root);
  const state = { left: 0, right: 0, throttle: 0, brake: 0 };
  const sync = () => {
    input.touch.active = true;
    input.touch.throttle = state.throttle;
    input.touch.brake = state.brake;
    input.touch.steer = state.left - state.right;
  };
  root.querySelectorAll('button').forEach((b) => {
    const a = b.dataset.a;
    const on = (e) => {
      e.preventDefault();
      if (a === 'pause') {
        input.events.push('pause');
        return;
      }
      state[a] = 1;
      b.classList.add('down');
      sync();
    };
    const off = (e) => {
      e.preventDefault();
      if (a === 'pause') return;
      state[a] = 0;
      b.classList.remove('down');
      sync();
    };
    b.addEventListener('touchstart', on, { passive: false });
    b.addEventListener('touchend', off, { passive: false });
    b.addEventListener('touchcancel', off, { passive: false });
  });
  return {
    show(v) {
      root.classList.toggle('show', v && isTouch);
    },
  };
}
