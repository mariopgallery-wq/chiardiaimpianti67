export function calculateOtsuThreshold(histogram) {
  const total = histogram.reduce((sum, count) => sum + count, 0);
  if (!total) return 128;

  let totalWeighted = 0;
  for (let value = 0; value < histogram.length; value += 1) totalWeighted += value * histogram[value];

  let backgroundWeight = 0;
  let backgroundWeighted = 0;
  let bestVariance = -1;
  let bestThreshold = 128;
  for (let value = 0; value < histogram.length; value += 1) {
    backgroundWeight += histogram[value];
    if (!backgroundWeight) continue;
    const foregroundWeight = total - backgroundWeight;
    if (!foregroundWeight) break;
    backgroundWeighted += value * histogram[value];
    const backgroundMean = backgroundWeighted / backgroundWeight;
    const foregroundMean = (totalWeighted - backgroundWeighted) / foregroundWeight;
    const variance = backgroundWeight * foregroundWeight * (backgroundMean - foregroundMean) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      bestThreshold = value;
    }
  }
  return bestThreshold;
}

export function thresholdRgbaPixels(pixels, threshold) {
  const cutoff = Math.max(0, Math.min(255, Math.round(Number(threshold) || 0)));
  for (let index = 0; index < pixels.length; index += 4) {
    const gray = Math.round(pixels[index] * .299 + pixels[index + 1] * .587 + pixels[index + 2] * .114);
    // Otsu returns the last value in the darker class; preserve that value as black.
    const binary = gray > cutoff ? 255 : 0;
    pixels[index] = binary;
    pixels[index + 1] = binary;
    pixels[index + 2] = binary;
    pixels[index + 3] = 255;
  }
  return pixels;
}
