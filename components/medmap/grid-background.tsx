/**
 * GridBackground — Skia version
 *
 * Migration note: replaced react-native-svg <G>/<Line>/<Circle> with two
 * merged Skia <Path> objects:
 *  • linesPath  – all vertical + horizontal grid lines in one stroke path
 *  • dotsPath   – all intersection dots in one fill path
 * This collapses O(n²) SVG elements into 2 GPU draw calls.
 */
import * as React from 'react';
import { Path, Skia } from '@shopify/react-native-skia';

type Props = {
  isDark: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  step: number;
};

export const GridBackground = ({ isDark, minX, minY, maxX, maxY, step }: Props) => {
  const lineColor = isDark ? '#ffffff' : '#0f172a';
  const lineOpacity = isDark ? 0.06 : 0.05;
  const dotOpacity = isDark ? 0.12 : 0.1;

  const startX = Math.floor(minX / step) * step;
  const endX = Math.ceil(maxX / step) * step;
  const startY = Math.floor(minY / step) * step;
  const endY = Math.ceil(maxY / step) * step;

  // Build a single path for all grid lines (Skia: one stroke draw call)
  const linesPath = React.useMemo(() => {
    const path = Skia.Path.Make();
    for (let x = startX; x <= endX; x += step) {
      path.moveTo(x, startY);
      path.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += step) {
      path.moveTo(startX, y);
      path.lineTo(endX, y);
    }
    return path;
  }, [startX, endX, startY, endY, step]);

  // Build a single path for all intersection dots (Skia: one fill draw call)
  const dotsPath = React.useMemo(() => {
    const path = Skia.Path.Make();
    for (let x = startX; x <= endX; x += step) {
      for (let y = startY; y <= endY; y += step) {
        path.addCircle(x, y, 0.9);
      }
    }
    return path;
  }, [startX, endX, startY, endY, step]);

  return (
    <>
      <Path
        path={linesPath}
        color={lineColor}
        style="stroke"
        strokeWidth={0.6}
        opacity={lineOpacity}
      />
      <Path
        path={dotsPath}
        color={lineColor}
        style="fill"
        opacity={dotOpacity}
      />
    </>
  );
};
