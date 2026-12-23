'use strict';

const gameEffects = new SoundChannel();
const gameMusic = new SoundChannel();
let gameSoundSettings = normalizeSoundSettings();
let pendingEffects = [];
let effectRevision = 0;
let batchDeadline = 0;
let currentEffect = null;
let audioUnlocked = false;
let startSoundPending = true;
let taskSoundOpen = false;
let gamePlaybackMuted = true;
let soundButtons = [];

function gameAudioMuted() {
  return gamePlaybackMuted;
}

function syncSoundButtons() {
  const muted = gameAudioMuted();
  for (const button of soundButtons) {
    button.setAttribute('aria-pressed', String(muted));
    button.title = muted ? 'Включить звук' : 'Выключить звук';
  }
}

function toggleGameSound() {
  gamePlaybackMuted = !gameAudioMuted();
  if (gamePlaybackMuted) stopGameEffects();
  syncSoundButtons();
  refreshMusic();
}

function playbackGain() {
  return gameAudioMuted() ? 0 : gameSoundSettings.master / 100;
}

function masterGain() {
  return gameSoundSettings.muted ? 0 : gameSoundSettings.master / 100;
}

function narrationPlaying() {
  return !taskAudio.paused && !taskAudio.ended && !taskAudio.muted && taskAudio.volume > 0;
}

function deferredSound(track) {
  return typeof publishedMedia !== 'undefined' && publishedMedia.has(track?.file)
    ? loadPublishedMedia(track.file).then(file => ({ ...track, file })) : null;
}

let musicTrackRequest;
function refreshMusic() {
  const { music } = gameSoundSettings;
  const audio = gameMusic.audio;
  audio.volume = playbackGain() * music.volume / 100;
  audio.loop = music.loop;
  if (!music.enabled) gameMusic.load(null);
  else if (audioUnlocked && audio.volume) {
    const track = soundTrack(music);
    if (gameMusic.trackId !== track?.id && musicTrackRequest !== music) {
      const pending = deferredSound(track);
      if (pending) {
        musicTrackRequest = music;
        gameMusic.load(null);
        pending.then(ready => {
          if (gameSoundSettings.music !== music || !playbackGain()) return;
          gameMusic.load(ready);
          refreshMusic();
        }).catch(() => {}).finally(() => {
          if (musicTrackRequest === music) musicTrackRequest = null;
        });
      } else gameMusic.load(track);
    }
  }
  if (!audioUnlocked || !music.enabled || !audio.volume || currentEffect || narrationPlaying()
    || (taskSoundOpen && music.pauseOnTask)) {
    audio.pause();
  } else if (gameMusic.trackId && audio.paused && (!audio.ended || audio.loop)) {
    audio.play().catch(() => {});
  }
}

function advanceEffect(finished) {
  if (finished !== currentEffect) return;
  if (Date.now() > batchDeadline) pendingEffects = [];
  const revision = ++effectRevision;
  currentEffect = pendingEffects.shift() ?? null;
  if (!currentEffect) {
    refreshMusic();
    return;
  }
  const effect = currentEffect;
  const audio = gameEffects.audio;
  gameMusic.audio.pause();
  gameEffects.stop();
  const track = soundTrack(effect);
  const failed = () => {
    if (revision === effectRevision) advanceEffect(effect);
  };
  const play = ready => {
    if (revision !== effectRevision || effect !== currentEffect) return;
    gameEffects.load(ready);
    audio.volume = playbackGain() * effect.volume / 100;
    audio.play().catch(failed);
  };
  const pending = deferredSound(track);
  if (pending) pending.then(play).catch(failed);
  else play(track);
}

function stopGameEffects() {
  effectRevision++;
  pendingEffects = [];
  currentEffect = null;
  gameEffects.stop();
}

function playGameSounds(...events) {
  if (!audioUnlocked || !playbackGain() || narrationPlaying()) return;
  const applicable = events.map(event => gameSoundSettings.events[event])
    .filter(config => config?.enabled && config.volume);
  // Don't queue a turn behind an old action, or a win behind a token.
  // Allow short sequential cues from the same action, but drop stale tails.
  if (!applicable.length || currentEffect === gameSoundSettings.events.win) return;
  if (currentEffect) stopGameEffects();
  batchDeadline = Date.now() + 300;
  pendingEffects = applicable;
  advanceEffect(null);
}

function startGameSounds(...events) {
  if (startSoundPending) {
    startSoundPending = false;
    playGameSounds('start', ...events);
  } else playGameSounds(...events);
}

function resetGameSounds() {
  startSoundPending = true;
  stopGameEffects();
  if (gameMusic.audio.ended) gameMusic.stop();
  refreshMusic();
}

function setTaskSoundOpen(open) {
  taskSoundOpen = open;
  refreshMusic();
}

function applyGameSounds(data) {
  const previous = gameSoundSettings;
  gameSoundSettings = normalizeSoundSettings(data);
  if (!previous.muted && gameSoundSettings.muted) gamePlaybackMuted = true;
  stopGameEffects();
  taskAudio.muted = gameSoundSettings.muted;
  taskAudio.volume = masterGain();
  syncSoundButtons();
  refreshMusic();
}

gameEffects.audio.addEventListener('ended', () => {
  if (currentEffect && gameEffects.audio.ended) advanceEffect(currentEffect);
});
gameEffects.audio.addEventListener('error', () => {
  if (currentEffect && gameEffects.audio.error) advanceEffect(currentEffect);
});

function initGameSounds() {
  soundButtons = [...document.querySelectorAll('.game-sound')];
  for (const slot of document.querySelectorAll('[data-sound-control]')) {
    const button = soundButtons[0].cloneNode(true);
    slot.replaceWith(button);
    soundButtons.push(button);
  }
  for (const button of soundButtons) button.addEventListener('click', toggleGameSound);
  syncSoundButtons();
  function unlock(event) {
    if (!event.isTrusted) return;
    audioUnlocked = true;
    refreshMusic();
  }
  for (const event of ['click', 'keydown']) document.addEventListener(event, unlock, { capture: true });
  function syncNarration() {
    if (gameSoundSettings.muted && !taskAudio.muted) taskAudio.muted = true;
    if (taskAudio.volume > masterGain()) taskAudio.volume = masterGain();
    if (narrationPlaying()) stopGameEffects();
    refreshMusic();
  }
  for (const event of ['play', 'pause', 'ended', 'volumechange']) {
    taskAudio.addEventListener(event, syncNarration);
  }
  taskAudio.volume = masterGain();
}
