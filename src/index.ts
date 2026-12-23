import '@fontsource/bangers/latin-400.css';
import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { DestructionSystem } from './systems/destruction.js';
import { FinaleSystem } from './systems/finale.js';
import { PlayerSystem } from './systems/player.js';
import { WeaponSystem } from './systems/weapons.js';

const container = document.getElementById('scene-container') as HTMLDivElement;
const button = document.getElementById('play') as HTMLButtonElement;
const status = document.getElementById('status') as HTMLElement;

let vr = false;

/** The title has one button: Enter VR, or Play on a computer with no headset (or with ?desktop). */
async function offerPlay(): Promise<void> {
  const desktopOnly = new URLSearchParams(location.search).has('desktop');
  vr = !desktopOnly && ((await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)) ?? false);
  const flat = !vr && matchMedia('(any-hover: hover) and (any-pointer: fine)').matches;
  button.textContent = flat ? 'Play' : 'Enter VR';
  button.disabled = !vr && !flat;
  status.textContent = !button.disabled ? '' : window.isSecureContext
    ? 'Open this page in a VR headset to play.'
    : 'VR needs an https:// address.';
}

World.create(container, projectOptions).then(async (world) => {
  // Order matters: movement reads the city, the results page can claim the trigger, weapons read them all.
  world.registerSystem(DestructionSystem);
  world.registerSystem(PlayerSystem);
  world.registerSystem(FinaleSystem);
  world.registerSystem(WeaponSystem);
  const destruction = world.getSystem(DestructionSystem)!;

  button.addEventListener('click', () => {
    destruction.audio.unlock();
    if (vr) world.launchXR();
    else void world.getSystem(PlayerSystem)!.startDesktop();
  });
  // A headset can be plugged in after the page has loaded.
  navigator.xr?.addEventListener('devicechange', () => void offerPlay());
  await offerPlay();

  if (import.meta.env.DEV) {
    // Test hook: `crumble.explode(x, y, z)` from the console.
    Object.assign(window, {
      crumble: destruction,
      crumbleWorld: world,
      crumblePlayer: world.getSystem(PlayerSystem),
      crumbleWeapons: world.getSystem(WeaponSystem),
      crumbleFinale: world.getSystem(FinaleSystem),
    });
  }
}).catch((error: unknown) => {
  console.error(error);
  button.hidden = true;
  status.textContent = `The game could not start: ${error instanceof Error ? error.message : String(error)}`;
});
