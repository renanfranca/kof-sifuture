import './Default.mjs';

const FIELD_WIDTH = 352;
const WIDEST_PHONE = 600;

function fillPhoneWidth() {
  if (Math.min(screen.width, screen.height) >= WIDEST_PHONE) return;
  document.querySelector('meta[name=viewport]').content = `width=${FIELD_WIDTH}, viewport-fit=cover`;
}

function stopPageSerialization() {
  document.getElementById('kof-root').id = 'game-page';
}

stopPageSerialization();
fillPhoneWidth();
