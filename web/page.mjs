const FIELD_WIDTH = 352;
const WIDEST_PHONE = 600;

function fillPhoneWidth() {
  if (Math.min(screen.width, screen.height) >= WIDEST_PHONE) return;
  document.querySelector('meta[name=viewport]').content = `width=${FIELD_WIDTH}, viewport-fit=cover`;
}

function stopPageSerialization() {
  document.getElementById('kof-root').id = 'game-page';
}

function byteReader(stream) {
  const reader = stream.getReader();
  let left = new Uint8Array(0);
  return async (count) => {
    const parts = [left];
    let size = left.length;
    while (size < count) {
      const { done, value } = await reader.read();
      if (done) throw new Error('the pack of pictures ended early');
      parts.push(value);
      size += value.length;
    }
    if (parts.length > 1) left = new Uint8Array(await new Blob(parts).arrayBuffer());
    const bytes = left.subarray(0, count);
    left = left.subarray(count);
    return bytes;
  };
}

const waiting = new Map();
const addresses = new Map();
const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
let packFailed = false;

function deliver(name, address) {
  addresses.set(name, address);
  for (const image of waiting.get(name) ?? []) source.set.call(image, address);
  waiting.delete(name);
}

function takePicturesFromThePack() {
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...source,
    set(asked) {
      const name = /^assets\/(.+)$/.exec(asked)?.[1];
      const address = addresses.get(name) ?? asked;
      if (name === undefined || packFailed || addresses.has(name)) source.set.call(this, address);
      else waiting.set(name, [...(waiting.get(name) ?? []), this]);
    },
  });
}

function askForEachPicture() {
  packFailed = true;
  for (const name of [...waiting.keys()]) deliver(name, `assets/${name}`);
}

function decoded(address) {
  return Object.assign(new Image(), { src: address }).decode();
}

async function unpack(openingReady) {
  const response = await fetch('pictures.pack');
  if (!response.ok) throw new Error(`pictures.pack: ${response.status}`);
  const read = byteReader(response.body);
  const size = new DataView((await read(4)).slice().buffer).getUint32(0);
  const { first, pictures } = JSON.parse(new TextDecoder().decode(await read(size)));
  const opening = [];
  for (const [name, length] of pictures) {
    const address = `${URL.createObjectURL(new Blob([await read(length)], { type: 'image/png' }))}#/${name}`;
    if (opening.length === 0) await decoded(address);
    deliver(name, address);
    if (opening.length < first) opening.push(decoded(address).catch(() => undefined));
    if (opening.length === first) openingReady(Promise.all(opening));
  }
  openingReady();
}

const GAME_KEYS = new Set(['Enter', ' ', '1', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape']);

function handLooseKeysToTheGame() {
  document.addEventListener('keydown', (event) => {
    if (event.target !== document.body || !GAME_KEYS.has(event.key)) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const game = document.getElementById('game-keyboard');
    if (!game) return;
    event.preventDefault();
    game.focus({ preventScroll: true, focusVisible: false });
    game.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, code: event.code, repeat: event.repeat, bubbles: true }));
  });
}

fillPhoneWidth();
takePicturesFromThePack();
await new Promise((openingReady) => {
  unpack(openingReady).catch(() => { askForEachPicture(); openingReady(); });
});
await import('./Default.mjs');
stopPageSerialization();
handLooseKeysToTheGame();
