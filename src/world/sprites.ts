// Original 32px idle, walking, and working frames. The atlas is generated locally.
export function drawAgentAtlas(asDataUrl: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  for (let frame = 0; frame < 3; frame++) {
    const pixels: [string, number, number, number, number][] = [
      ['#293845', 8, 4, 16, 9],
      ['#aa6544', 10, 10, 12, 10],
      ['#ffe16b', 8, 19, 16, 8],
      ['#f5c497', 11, 11, 10, 7],
      ['#202b35', 12, 14, 2, 2],
      ['#202b35', 18, 14, 2, 2],
      ['#244d65', frame === 1 ? 7 : 10, 27, 5, 5],
      ['#244d65', frame === 1 ? 20 : 17, 27, 5, 5],
    ];
    if (frame === 2) pixels.push(['#e5b651', 13, 21, 13, 7], ['#4a859c', 15, 22, 9, 4]);
    for (const [color, x, y, width, height] of pixels) {
      ctx.fillStyle = color;
      ctx.fillRect(frame * 32 + x, y, width, height);
    }
  }
  return asDataUrl ? canvas.toDataURL('image/png') : canvas;
}
