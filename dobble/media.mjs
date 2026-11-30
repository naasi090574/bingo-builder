export async function optimizeImage(file, limit = 1024) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .91));
    return encoded?.type === 'image/webp' && (scale < 1 || encoded.size < file.size) ? encoded : file;
  } finally {
    bitmap.close();
  }
}

export function createMediaUrls() {
  const entries = new Map();
  return {
    get(id, media) {
      if (!id || !media[id]) return '';
      if (!entries.has(id)) entries.set(id, URL.createObjectURL(media[id]));
      return entries.get(id);
    },
    prune(ids, onRemove) {
      for (const [id, url] of entries) if (!ids.has(id)) {
        URL.revokeObjectURL(url);
        entries.delete(id);
        onRemove?.(url);
      }
    },
  };
}

const tones = { tap: [540], bell: [680, 970], low: [280, 210], chime: [520, 660, 790, 1040] };

export function createSoundPlayer() {
  let context;
  let audio;
  let oscillator;
  let playback = 0;
  return {
    preload(url) {
      if (!url || audio?.src === new URL(url, location.href).href) return;
      audio = new Audio(url);
      audio.preload = 'auto';
      audio.load();
    },
    stop() {
      playback++;
      audio?.pause();
      oscillator?.stop();
      oscillator = null;
    },
    async play(choice, url, volume) {
      this.stop();
      if (!volume || choice === 'none') return;
      if (choice === 'custom') {
        if (!url) return;
        if (audio?.src !== new URL(url, location.href).href) audio = new Audio(url);
        audio.currentTime = 0;
        audio.volume = volume;
        await audio.play();
        return;
      }
      const sequence = tones[choice];
      if (!sequence) return;
      const request = playback;
      context ??= new AudioContext();
      if (context.state === 'suspended') await context.resume();
      if (request !== playback) return;
      oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.connect(gain).connect(context.destination);
      const start = context.currentTime;
      sequence.forEach((frequency, index) => {
        const time = start + index * .11;
        oscillator.frequency.setValueAtTime(frequency, time);
        gain.gain.setValueAtTime(Math.max(.0001, volume * .22), time);
        gain.gain.exponentialRampToValueAtTime(.0001, time + .1);
      });
      oscillator.start(start);
      oscillator.stop(start + sequence.length * .11);
    },
  };
}
