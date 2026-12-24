import { useEffect, useRef, useState } from 'react';
// Synthetic, local ocean noise; starts only in response to an explicit control click.
export function WorldSound() {
  const context = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(
    () => () => {
      void context.current?.close();
    },
    [],
  );
  async function toggle() {
    if (context.current) {
      const previous = context.current;
      context.current = null;
      await previous.close();
      setPlaying(false);
      return;
    }
    try {
      const audio = new AudioContext();
      context.current = audio;
      const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate),
        samples = buffer.getChannelData(0);
      let smoothed = 0;
      for (let i = 0; i < samples.length; i++) {
        smoothed = 0.97 * smoothed + 0.03 * (Math.random() * 2 - 1);
        samples[i] = smoothed;
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 450;
      const gain = audio.createGain();
      gain.gain.value = 0.14;
      source.connect(filter).connect(gain).connect(audio.destination);
      source.start();
      await audio.resume();
      setPlaying(audio.state === 'running');
    } catch (e) {
      if (context.current) {
        void context.current.close();
        context.current = null;
      }
      setError(String(e));
    }
  }
  return (
    <>
      <button type="button" onClick={() => void toggle()} aria-pressed={playing}>
        {playing ? 'Mute ocean ambience' : 'Play ocean ambience'}
      </button>
      {error && <small role="alert">Audio unavailable: {error}</small>}
    </>
  );
}
