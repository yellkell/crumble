import { Vector3 } from '@iwsdk/core';

/** Direction from the street towards the sun. Two sides of every block catch it. */
export const SUN_DIR = new Vector3(0.63, 0.62, 0.47).normalize();
