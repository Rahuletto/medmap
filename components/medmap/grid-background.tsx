import { Circle, G, Line } from 'react-native-svg';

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
  const startX = Math.floor(minX / step) * step;
  const endX = Math.ceil(maxX / step) * step;
  const startY = Math.floor(minY / step) * step;
  const endY = Math.ceil(maxY / step) * step;

  const verticals: number[] = [];
  for (let x = startX; x <= endX; x += step) {
    verticals.push(x);
  }

  const horizontals: number[] = [];
  for (let y = startY; y <= endY; y += step) {
    horizontals.push(y);
  }

  return (
    <G>
      {verticals.map((x, index) => (
        <Line
          key={`grid-v-${index}`}
          x1={x}
          y1={startY}
          x2={x}
          y2={endY}
          stroke={lineColor}
          strokeOpacity={isDark ? 0.06 : 0.05}
          strokeWidth={0.6}
        />
      ))}
      {horizontals.map((y, index) => (
        <Line
          key={`grid-h-${index}`}
          x1={startX}
          y1={y}
          x2={endX}
          y2={y}
          stroke={lineColor}
          strokeOpacity={isDark ? 0.06 : 0.05}
          strokeWidth={0.6}
        />
      ))}
      {verticals.map((x, col) =>
        horizontals.map((y, row) => (
          <Circle
            key={`grid-dot-${col}-${row}`}
            cx={x}
            cy={y}
            r={0.9}
            fill={lineColor}
            fillOpacity={isDark ? 0.12 : 0.1}
          />
        ))
      )}
    </G>
  );
};
