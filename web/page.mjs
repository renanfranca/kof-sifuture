const FIELD_WIDTH = 352;
const WIDEST_PHONE = 600;

const numbered = (name, count) => Array.from({ length: count }, (_picture, index) => `${name}-${index}`);
const OPENING = [...numbered('kof-row', 14), ...numbered('kof-line', 8), ...numbered('kof-shine', 10), ...numbered('star', 3)];

function pictureReady(name) {
  const picture = new Image();
  picture.src = `assets/${name}.png`;
  return picture.decode().catch(() => undefined);
}

function fillPhoneWidth() {
  if (Math.min(screen.width, screen.height) >= WIDEST_PHONE) return;
  document.querySelector('meta[name=viewport]').content = `width=${FIELD_WIDTH}, viewport-fit=cover`;
}

function stopPageSerialization() {
  document.getElementById('kof-root').id = 'game-page';
}

fillPhoneWidth();
await Promise.all(OPENING.map(pictureReady));
await import('./Default.mjs');
stopPageSerialization();
