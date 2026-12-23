import '@fontsource/bangers/latin-400.css';
import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { DestructionSystem } from './systems/destruction.js';
import { PlayerSystem } from './systems/player.js';
import { WeaponSystem } from './systems/weapons.js';

const container = document.getElementById('scene-container') as HTMLDivElement;
const xrButton = document.getElementById('enter-vr') as HTMLButtonElement;
const flatButton = document.getElementById('play-flat') as HTMLButtonElement;
const status = document.getElementById('xr-status') as HTMLElement;

World.create(container, projectOptions).then(async (world) => {
  // Order matters: movement reads the city, weapons read both.
  world.registerSystem(DestructionSystem);
  world.registerSystem(PlayerSystem);
  world.registerSystem(WeaponSystem);
  const destruction = world.getSystem(DestructionSystem)!;

  xrButton.addEventListener('click', () => {
    destruction.audio.unlock();
    world.launchXR();
  });
  flatButton.addEventListener('click', () => {
    destruction.audio.unlock();
    void world.getSystem(PlayerSystem)!.startDesktop();
  });
  document.body.classList.add('ready');
  flatButton.disabled = false;

  const supported = (await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)) ?? false;
  xrButton.disabled = !supported;
  status.textContent = supported
    ? ''
    : window.isSecureContext
      ? 'No headset found in this browser. Open this page in the Quest browser to play in VR.'
      : 'VR needs an https:// address. Reload this page over HTTPS.';

  if (import.meta.env.DEV) {
    // Test hook: `crumble.explode(x, y, z)` from the console.
    Object.assign(window, {
      crumble: destruction,
      crumbleWorld: world,
      crumblePlayer: world.getSystem(PlayerSystem),
      crumbleWeapons: world.getSystem(WeaponSystem),
    });
  }
}).catch((error: unknown) => {
  console.error(error);
  status.textContent = `The game could not start: ${error instanceof Error ? error.message : String(error)}`;
});
