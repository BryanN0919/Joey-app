// Small SVG charts for Insights. One series per chart (its category color), thin marks with rounded
// data ends, a recessive grid, and tap-to-read values (the touch version of hover).
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { T } from '@/components/ui';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type Bar = { key: string; label: string; value: number; tip: string };

/** Rounded top corners only, anchored to the baseline. */
function barPath(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export function BarChart({ bars, color, average, format, height = 150, labelEvery = 1 }: { bars: Bar[]; color: string; average: number | null; format: (v: number) => string; height?: number; labelEvery?: number }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value), average ?? 0) * 1.12;
  const top = 8;
  const bottom = 20;
  const plotH = height - top - bottom;
  const gap = 2;
  const slot = bars.length ? width / bars.length : 0;
  const barW = Math.max(2, Math.min(28, slot - gap * 2 - (bars.length > 14 ? 0 : slot * 0.3)));
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const sel = picked !== null ? bars[picked] : null;

  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight="700" muted numberOfLines={1}>
        {sel ? sel.tip : average !== null ? `Average ${format(average)} a day` : 'Nothing logged yet'}
      </T>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={bars.map((b) => `${b.label}: ${format(b.value)}`).join(', ')}
        style={{ height }}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[0.5, 1].map((f) => (
              <Line key={f} x1={0} x2={width} y1={top + plotH * (1 - f)} y2={top + plotH * (1 - f)} stroke={c.line} strokeWidth={1} />
            ))}
            <Line x1={0} x2={width} y1={top + plotH} y2={top + plotH} stroke={c.chipOff} strokeWidth={1} />
            {bars.map((b, i) => {
              const x = i * slot + (slot - barW) / 2;
              return (
                <G key={b.key} opacity={picked === null || picked === i ? 1 : 0.45}>
                  <Path d={barPath(x, y(b.value), barW, top + plotH - y(b.value), 4)} fill={color} />
                  {i % labelEvery === 0 || i === bars.length - 1 ? (
                    <SvgText x={i * slot + slot / 2} y={height - 5} fontSize={10} fontFamily={fonts['700']} fill={c.muted} textAnchor="middle">
                      {b.label}
                    </SvgText>
                  ) : null}
                </G>
              );
            })}
            {average !== null ? <Line x1={0} x2={width} y1={y(average)} y2={y(average)} stroke={c.ink} strokeWidth={1.5} strokeDasharray="4 4" opacity={0.55} /> : null}
          </Svg>
        ) : null}
        {/* Hit targets: the whole column, larger than the bar. */}
        <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, flexDirection: 'row' }}>
          {bars.map((b, i) => (
            <Pressable key={b.key} accessibilityLabel={b.tip} style={{ flex: 1 }} onPress={() => setPicked(picked === i ? null : i)} />
          ))}
        </View>
      </View>
    </View>
  );
}

export type Curve = { p: number; points: [number, number][] };
export type Dot = { x: number; y: number; tip: string };

/** Percentile curves (muted, 50th darker) with the baby's measurements on top. */
export function GrowthChart({ curves, dots, color, xMax, yLabel, height = 240 }: { curves: Curve[]; dots: Dot[]; color: string; xMax: number; yLabel: (v: number) => string; height?: number }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const all = [...curves.flatMap((cv) => cv.points.map((p) => p[1])), ...dots.map((d) => d.y)];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo) * 0.06;
  const [y0, y1] = [lo - pad, hi + pad];
  const left = 34;
  const right = 34;
  const top = 8;
  const bottom = 22;
  const px = (m: number) => left + (m / xMax) * (width - left - right);
  const py = (v: number) => top + (1 - (v - y0) / (y1 - y0)) * (height - top - bottom);
  const ticksX = xMax <= 12 ? [0, 3, 6, 9, 12].filter((t) => t <= xMax) : xMax <= 24 ? [0, 6, 12, 18, 24] : [0, 12, 24, 36, 48, 60].filter((t) => t <= xMax);
  const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => y0 + (y1 - y0) * f);
  const sel = picked !== null ? dots[picked] : null;

  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight="700" muted numberOfLines={2}>
        {sel ? sel.tip : dots.length ? 'Tap a dot to see the measurement.' : 'Log a growth measurement to see it on the chart.'}
      </T>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 && all.length ? (
          <Svg width={width} height={height}>
            {ticksY.map((v) => (
              <G key={v}>
                <Line x1={left} x2={width - right} y1={py(v)} y2={py(v)} stroke={c.line} strokeWidth={1} />
                <SvgText x={left - 6} y={py(v) + 3} fontSize={10} fontFamily={fonts['700']} fill={c.muted} textAnchor="end">
                  {yLabel(v)}
                </SvgText>
              </G>
            ))}
            {ticksX.map((m) => (
              <SvgText key={m} x={px(m)} y={height - 6} fontSize={10} fontFamily={fonts['700']} fill={c.muted} textAnchor="middle">
                {m === 0 ? 'Birth' : m % 12 === 0 && m >= 24 ? `${m / 12}y` : `${m}m`}
              </SvgText>
            ))}
            {curves.map((cv) => (
              <G key={cv.p}>
                <Path
                  d={cv.points.map(([m, v], i) => `${i ? 'L' : 'M'}${px(m)},${py(v)}`).join(' ')}
                  stroke={cv.p === 50 ? c.muted : c.chipOff}
                  strokeWidth={cv.p === 50 ? 2 : 1.5}
                  strokeDasharray={cv.p === 50 ? undefined : '3 4'}
                  fill="none"
                />
                {cv.points.length ? (
                  <SvgText x={width - right + 4} y={py(cv.points[cv.points.length - 1][1]) + 3} fontSize={10} fontFamily={fonts['700']} fill={c.muted}>
                    {`${cv.p}th`}
                  </SvgText>
                ) : null}
              </G>
            ))}
            {dots.length > 1 ? <Path d={dots.map((d, i) => `${i ? 'L' : 'M'}${px(d.x)},${py(d.y)}`).join(' ')} stroke={color} strokeWidth={2} fill="none" /> : null}
            {dots.map((d, i) => (
              <Circle key={i} cx={px(d.x)} cy={py(d.y)} r={picked === i ? 6.5 : 5} fill={color} stroke={c.surface} strokeWidth={2} />
            ))}
            {sel ? <Rect x={px(sel.x) - 0.5} y={top} width={1} height={height - top - bottom} fill={c.ink} opacity={0.25} /> : null}
          </Svg>
        ) : null}
        {width > 0
          ? dots.map((d, i) => (
              <Pressable
                key={i}
                accessibilityLabel={d.tip}
                onPress={() => setPicked(picked === i ? null : i)}
                style={{ position: 'absolute', left: px(d.x) - 18, top: py(d.y) - 18, width: 36, height: 36 }}
              />
            ))
          : null}
      </View>
    </View>
  );
}
