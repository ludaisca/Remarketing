let audio: AudioContext | undefined;

/** Dos notas cortas. El navegador solo deja sonar después de que la persona tocó algo. */
export function sonar(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (const [nota, cuando] of [[660, 0], [880, 0.11]] as const) {
      const tono = audio.createOscillator();
      const volumen = audio.createGain();
      const t = audio.currentTime + cuando;
      tono.frequency.value = nota;
      volumen.gain.setValueAtTime(0, t);
      volumen.gain.linearRampToValueAtTime(0.12, t + 0.015);
      volumen.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      tono.connect(volumen).connect(audio.destination);
      tono.start(t);
      tono.stop(t + 0.25);
    }
  } catch {
    // Sin sonido no pasa nada.
  }
}
