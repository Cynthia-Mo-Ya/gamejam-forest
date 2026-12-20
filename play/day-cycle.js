import {daylight, presets} from './lighting-presets.js';

// The game's original afternoon sun and fog differ from the editor's clear sky.
const afternoon = {
  name: '默认',
  values: {
    ...daylight,
    sunColor: '#ffdda3',
    sunIntensity: 3.94,
    azimuth: 232.03,
    elevation: 43.29,
    skyColor: '#468fce',
    horizonColor: '#ffeecf',
    cloudOpacity: 1,
    ambientColor: '#d1e5ff',
    groundColor: '#ffb968',
    ambientIntensity: 1.03,
    rimIntensity: 0.29,
    fogColor: '#f9e0c4',
    fogDensity: 0.0075,
    fogFalloff: 0,
    shadowStrength: 1,
  },
};
const [clear, morning, sunset, night] = presets;
export const dayPhases = [morning, clear, afternoon, sunset, night];
export const phaseSeconds = 4 * 60;
export const fadeSeconds = 60;

// Choose only the starting phase so every phase gets one full turn per day.
export function randomDayTime(random = Math.random) {
  return Math.floor(random() * dayPhases.length) * phaseSeconds;
}

// The integer part selects a preset. The fraction blends towards the next one.
export function dayPhase(seconds) {
  seconds = Math.max(0, seconds) % (phaseSeconds * dayPhases.length);
  const index = Math.floor(seconds / phaseSeconds);
  const remaining = phaseSeconds - seconds % phaseSeconds;
  const t = Math.max(0, 1 - remaining / fadeSeconds);
  return (index + t * t * (3 - 2 * t)) % dayPhases.length;
}
