import {
  buildGraph,
  CANVAS_H,
  CANVAS_W,
  CX,
  CY,
  type GraphEdge,
  type GraphNode,
  type MedMapIllness,
} from '@/lib/graph-layout';
import * as React from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import Svg, { Circle, Defs, G, Line, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Text } from '@/components/ui/text';
import { GridBackground } from '@/components/medmap/grid-background';
import type { FilterKey } from '@/components/medmap/filter-pills';

const GRID_STEP = 30;
const DEFAULT_ACCENT = '#14B8A6';

type GestureMode = 'none' | 'pan' | 'pinch';

type GestureState = {
  mode: GestureMode;
  startX: number;
  startY: number;
  startOffsetX: number;
  startOffsetY: number;
  startDist: number;
  startZoom: number;
};

const INITIAL_GESTURE: GestureState = {
  mode: 'none',
  startX: 0,
  startY: 0,
  startOffsetX: 0,
  startOffsetY: 0,
  startDist: 0,
  startZoom: 1,
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const touchesDistance = (touchA: NativeTouchEvent, touchB: NativeTouchEvent) => {
  const dx = touchA.pageX - touchB.pageX;
  const dy = touchA.pageY - touchB.pageY;
  return Math.hypot(dx, dy);
};

const polarPoint = (centerX: number, centerY: number, radius: number, angleRad: number) => ({
  x: centerX + Math.cos(angleRad) * radius,
  y: centerY + Math.sin(angleRad) * radius,
});

const spreadGraphNodes = (nodes: GraphNode[]) => {
  const MIN_ILLNESS_RADIUS = 132;
  return nodes.map((node) => {
    if (node.type !== 'illness') return node;
    const dx = node.x - CX;
    const dy = node.y - CY;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance >= MIN_ILLNESS_RADIUS) return node;
    const ratio = MIN_ILLNESS_RADIUS / distance;
    return {
      ...node,
      x: CX + dx * ratio,
      y: CY + dy * ratio,
    };
  });
};

const buildOutwardMedSubNodes = (illnessNode: GraphNode): GraphNode[] => {
  const meds = illnessNode.illnessFull?.medications ?? [];
  if (!meds.length) return [];

  const outwardAngle = Math.atan2(illnessNode.y - CY, illnessNode.x - CX);
  const arcSpread = meds.length <= 2 ? Math.PI / 3 : Math.PI / 1.9;
  const start = outwardAngle - arcSpread / 2;
  const step = meds.length > 1 ? arcSpread / (meds.length - 1) : 0;
  const orbitRadius = illnessNode.r + 72;

  return meds.map((med, index) => {
    const angle = start + step * index;
    const point = polarPoint(illnessNode.x, illnessNode.y, orbitRadius, angle);
    return {
      id: `${illnessNode.id}::${med.id}`,
      type: 'medSub',
      parentId: illnessNode.id,
      x: point.x,
      y: point.y,
      r: 16,
      label: med.name,
      icon: '💊',
      color: illnessNode.color ?? DEFAULT_ACCENT,
      medFull: med,
    };
  });
};

type Props = {
  illnesses: MedMapIllness[];
  activeFilter: FilterKey;
  isDark: boolean;
  theme: {
    border: string;
    card: string;
    foreground: string;
    chart1: string;
    accent: string;
    warn: string;
  };
  selectedNode: GraphNode | null;
  onSelectNode: (node: GraphNode | null) => void;
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export const GraphCanvas = ({ illnesses, activeFilter, isDark, theme, selectedNode, onSelectNode }: Props) => {
  const [expandedIllnessId, setExpandedIllnessId] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = React.useState({ width: CANVAS_W, height: CANVAS_H });
  const [canvasLayout, setCanvasLayout] = React.useState({ width: CANVAS_W, height: CANVAS_H });
  const [edgeFocus, setEdgeFocus] = React.useState(0);
  const [illnessFocus, setIllnessFocus] = React.useState(0);

  const gestureRef = React.useRef<GestureState>(INITIAL_GESTURE);
  const cameraAnimRef = React.useRef<Animated.Value | null>(null);
  const cameraAnimListenerRef = React.useRef<string | null>(null);
  const moveRafRef = React.useRef<number | null>(null);
  const pulseAnim = React.useRef(new Animated.Value(0)).current;
  const edgeFocusAnim = React.useRef(new Animated.Value(0)).current;
  const illnessFocusAnim = React.useRef(new Animated.Value(0)).current;
  const zoomRef = React.useRef(zoom);
  const offsetRef = React.useRef(offset);

  React.useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  React.useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  const graph = React.useMemo(() => {
    const base = buildGraph(illnesses);
    return {
      edges: base.edges,
      nodes: spreadGraphNodes(base.nodes),
    };
  }, [illnesses]);

  const illnessNodes = React.useMemo(() => graph.nodes.filter((node) => node.type === 'illness'), [graph.nodes]);

  const expandedIllnessNode = React.useMemo(
    () => graph.nodes.find((node) => node.id === expandedIllnessId && node.type === 'illness') ?? null,
    [graph.nodes, expandedIllnessId]
  );

  const subNodes = React.useMemo(() => {
    if (!expandedIllnessNode) return [];
    return buildOutwardMedSubNodes(expandedIllnessNode);
  }, [expandedIllnessNode]);

  const visibleNodes = React.useMemo(() => [...graph.nodes, ...subNodes], [graph.nodes, subNodes]);

  const allEdges = React.useMemo<GraphEdge[]>(
    () => [
      ...graph.edges,
      ...subNodes.map((item) => ({
        from: item.parentId ?? '',
        to: item.id,
        sub: true,
        warn: Boolean(item.medFull?.interaction),
      })),
    ],
    [graph.edges, subNodes]
  );

  const graphBounds = React.useMemo(() => {
    const EDGE_PADDING = 44;
    if (!visibleNodes.length) {
      return { minX: 0, maxX: CANVAS_W, minY: 0, maxY: CANVAS_H };
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const node of visibleNodes) {
      minX = Math.min(minX, node.x - node.r - EDGE_PADDING);
      maxX = Math.max(maxX, node.x + node.r + EDGE_PADDING);
      minY = Math.min(minY, node.y - node.r - EDGE_PADDING);
      maxY = Math.max(maxY, node.y + node.r + EDGE_PADDING);
    }

    return {
      minX: Math.min(minX, 0),
      maxX: Math.max(maxX, CANVAS_W),
      minY: Math.min(minY, 0),
      maxY: Math.max(maxY, CANVAS_H),
    };
  }, [visibleNodes]);

  const nodeMap = React.useMemo(
    () =>
      visibleNodes.reduce<Record<string, GraphNode>>((acc, item) => {
        acc[item.id] = item;
        return acc;
      }, {}),
    [visibleNodes]
  );

  const stopCameraAnimation = React.useCallback(() => {
    if (!cameraAnimRef.current) return;
    cameraAnimRef.current.stopAnimation();
    if (cameraAnimListenerRef.current) {
      cameraAnimRef.current.removeListener(cameraAnimListenerRef.current);
    }
    cameraAnimRef.current = null;
    cameraAnimListenerRef.current = null;
  }, []);

  React.useEffect(() => {
    return () => {
      if (moveRafRef.current != null) {
        cancelAnimationFrame(moveRafRef.current);
      }
      stopCameraAnimation();
    };
  }, [stopCameraAnimation]);

  React.useEffect(() => {
    const edgeId = edgeFocusAnim.addListener(({ value }) => setEdgeFocus(value));
    const illnessId = illnessFocusAnim.addListener(({ value }) => setIllnessFocus(value));
    return () => {
      edgeFocusAnim.removeListener(edgeId);
      illnessFocusAnim.removeListener(illnessId);
    };
  }, [edgeFocusAnim, illnessFocusAnim]);

  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 1200, useNativeDriver: false }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1200, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  React.useEffect(() => {
    Animated.timing(edgeFocusAnim, {
      toValue: selectedNode ? 1 : 0,
      duration: 170,
      useNativeDriver: false,
    }).start();

    Animated.timing(illnessFocusAnim, {
      toValue: selectedNode?.type === 'illness' ? 1 : 0,
      duration: 170,
      useNativeDriver: false,
    }).start();
  }, [edgeFocusAnim, illnessFocusAnim, selectedNode]);

  const clampOffset = React.useCallback(
    (candidate: { x: number; y: number }, currentZoom: number) => {
      const viewW = CANVAS_W / currentZoom;
      const viewH = CANVAS_H / currentZoom;

      const minCenterX = graphBounds.minX + viewW / 2;
      const maxCenterX = graphBounds.maxX - viewW / 2;
      const minCenterY = graphBounds.minY + viewH / 2;
      const maxCenterY = graphBounds.maxY - viewH / 2;

      const desiredCenterX = CX + candidate.x;
      const desiredCenterY = CANVAS_H / 2 + candidate.y;

      const clampedCenterX =
        minCenterX > maxCenterX
          ? (graphBounds.minX + graphBounds.maxX) / 2
          : clamp(desiredCenterX, minCenterX, maxCenterX);
      const clampedCenterY =
        minCenterY > maxCenterY
          ? (graphBounds.minY + graphBounds.maxY) / 2
          : clamp(desiredCenterY, minCenterY, maxCenterY);

      return {
        x: clampedCenterX - CX,
        y: clampedCenterY - CANVAS_H / 2,
      };
    },
    [graphBounds.maxX, graphBounds.maxY, graphBounds.minX, graphBounds.minY]
  );

  React.useEffect(() => {
    setOffset((current) => clampOffset(current, zoomRef.current));
  }, [clampOffset]);

  const animateCamera = React.useCallback(
    (targetZoom: number, targetOffset: { x: number; y: number }, duration = 220) => {
      stopCameraAnimation();

      const fromZoom = zoomRef.current;
      const fromOffset = offsetRef.current;
      const toZoom = clamp(targetZoom, 1, 3);
      const toOffset = clampOffset(targetOffset, toZoom);

      const progress = new Animated.Value(0);
      cameraAnimRef.current = progress;
      cameraAnimListenerRef.current = progress.addListener(({ value }) => {
        const nextZoom = fromZoom + (toZoom - fromZoom) * value;
        const nextOffset = {
          x: fromOffset.x + (toOffset.x - fromOffset.x) * value,
          y: fromOffset.y + (toOffset.y - fromOffset.y) * value,
        };
        setZoom(nextZoom);
        setOffset(clampOffset(nextOffset, nextZoom));
      });

      Animated.timing(progress, {
        toValue: 1,
        duration,
        useNativeDriver: false,
      }).start(() => {
        stopCameraAnimation();
        setZoom(toZoom);
        setOffset(toOffset);
      });
    },
    [clampOffset, stopCameraAnimation]
  );

  const focusNode = React.useCallback(
    (node: GraphNode) => {
      const preferredZoom = node.type === 'medSub' ? 2.25 : node.type === 'illness' ? 1.9 : 1.3;
      animateCamera(preferredZoom, { x: node.x - CX, y: node.y - CANVAS_H / 2 }, 230);
    },
    [animateCamera]
  );

  const zoomBy = React.useCallback(
    (factor: number) => {
      const nextZoom = clamp(zoomRef.current * factor, 1, 3);
      if (selectedNode) {
        animateCamera(nextZoom, { x: selectedNode.x - CX, y: selectedNode.y - CANVAS_H / 2 }, 180);
        return;
      }
      setZoom(nextZoom);
      setOffset((current) => clampOffset(current, nextZoom));
    },
    [animateCamera, clampOffset, selectedNode]
  );

  const onCanvasSectionLayout = React.useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const maxW = Math.max(width - 8, 260);
    const maxH = Math.max(height - 24, 320);
    const scale = clamp(Math.min(maxW / CANVAS_W, maxH / CANVAS_H), 0.6, 1.25);
    const nextWidth = CANVAS_W * scale;
    const nextHeight = CANVAS_H * scale;
    setCanvasSize((prev) => {
      if (Math.abs(prev.width - nextWidth) < 0.5 && Math.abs(prev.height - nextHeight) < 0.5) {
        return prev;
      }
      return { width: nextWidth, height: nextHeight };
    });
  }, []);

  const onCanvasLayout = React.useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setCanvasLayout((prev) => {
      if (Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5) {
        return prev;
      }
      return { width, height };
    });
  }, []);

  const onTouchStart = React.useCallback(
    (event: GestureResponderEvent) => {
      stopCameraAnimation();
      const touches = event.nativeEvent.touches;
      if (touches.length >= 2) {
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pinch',
          startDist: touchesDistance(touches[0], touches[1]),
          startZoom: zoom,
          startOffsetX: offset.x,
          startOffsetY: offset.y,
        };
        return;
      }

      if (touches.length === 1) {
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pan',
          startX: touches[0].pageX,
          startY: touches[0].pageY,
          startOffsetX: offset.x,
          startOffsetY: offset.y,
        };
      }
    },
    [offset.x, offset.y, stopCameraAnimation, zoom]
  );

  const onTouchMove = React.useCallback(
    (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      const current = gestureRef.current;

      if (current.mode === 'pinch' && touches.length >= 2) {
        const distance = touchesDistance(touches[0], touches[1]);
        if (current.startDist > 0) {
          const nextZoom = clamp(current.startZoom * (distance / current.startDist), 1, 3);
          const nextOffset = clampOffset({ x: current.startOffsetX, y: current.startOffsetY }, nextZoom);

          if (moveRafRef.current != null) {
            cancelAnimationFrame(moveRafRef.current);
          }

          moveRafRef.current = requestAnimationFrame(() => {
            setZoom(nextZoom);
            setOffset(nextOffset);
            moveRafRef.current = null;
          });
        }
        return;
      }

      if (current.mode === 'pan' && touches.length === 1) {
        const dx = touches[0].pageX - current.startX;
        const dy = touches[0].pageY - current.startY;
        const viewW = CANVAS_W / zoom;
        const viewH = CANVAS_H / zoom;
        const unitsPerPxX = viewW / Math.max(canvasLayout.width, 1);
        const unitsPerPxY = viewH / Math.max(canvasLayout.height, 1);

        const candidate = {
          x: current.startOffsetX - dx * unitsPerPxX,
          y: current.startOffsetY - dy * unitsPerPxY,
        };

        const nextOffset = clampOffset(candidate, zoom);

        if (moveRafRef.current != null) {
          cancelAnimationFrame(moveRafRef.current);
        }

        moveRafRef.current = requestAnimationFrame(() => {
          setOffset(nextOffset);
          moveRafRef.current = null;
        });
      }
    },
    [canvasLayout.height, canvasLayout.width, clampOffset, zoom]
  );

  const onTouchEnd = React.useCallback(
    (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      if (touches.length === 0) {
        if (moveRafRef.current != null) {
          cancelAnimationFrame(moveRafRef.current);
          moveRafRef.current = null;
        }
        gestureRef.current = INITIAL_GESTURE;
        return;
      }

      if (touches.length === 1) {
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pan',
          startX: touches[0].pageX,
          startY: touches[0].pageY,
          startOffsetX: offset.x,
          startOffsetY: offset.y,
        };
      }
    },
    [offset.x, offset.y]
  );

  const onNodePress = React.useCallback(
    (node: GraphNode) => {
      const canExpandMeds = activeFilter !== 'conditions';
      if (node.type === 'illness') {
        setExpandedIllnessId((prev) => (canExpandMeds ? (prev === node.id ? null : node.id) : null));
      }
      if (node.type === 'patient') {
        setExpandedIllnessId(null);
      }
      onSelectNode(node);
      focusNode(node);
    },
    [activeFilter, focusNode, onSelectNode]
  );

  const graphBg = React.useMemo(() => (isDark ? '#06080e' : theme.card), [isDark, theme.card]);
  const viewBoxRect = React.useMemo(() => {
    const viewBoxW = CANVAS_W / zoom;
    const viewBoxH = CANVAS_H / zoom;
    const minX = CX + offset.x - viewBoxW / 2;
    const minY = CANVAS_H / 2 + offset.y - viewBoxH / 2;
    return { minX, minY, width: viewBoxW, height: viewBoxH };
  }, [offset.x, offset.y, zoom]);

  const viewBox = `${viewBoxRect.minX} ${viewBoxRect.minY} ${viewBoxRect.width} ${viewBoxRect.height}`;

  const gridBounds = React.useMemo(() => {
    const pad = GRID_STEP * 4;
    return {
      minX: Math.min(graphBounds.minX, viewBoxRect.minX) - pad,
      minY: Math.min(graphBounds.minY, viewBoxRect.minY) - pad,
      maxX: Math.max(graphBounds.maxX, viewBoxRect.minX + viewBoxRect.width) + pad,
      maxY: Math.max(graphBounds.maxY, viewBoxRect.minY + viewBoxRect.height) + pad,
    };
  }, [graphBounds.maxX, graphBounds.maxY, graphBounds.minX, graphBounds.minY, viewBoxRect.height, viewBoxRect.minX, viewBoxRect.minY, viewBoxRect.width]);

  const patientNode = nodeMap.patient;

  return (
    <>
      <View style={styles.canvasSection} onLayout={onCanvasSectionLayout}>
        <View
          style={[
            styles.canvasShell,
            {
              width: canvasSize.width,
              height: canvasSize.height,
              backgroundColor: graphBg,
              borderColor: theme.border,
            },
          ]}
          onLayout={onCanvasLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={onTouchStart}
          onResponderMove={onTouchMove}
          onResponderRelease={onTouchEnd}
          onResponderTerminate={onTouchEnd}>
          <Svg width="100%" height="100%" viewBox={viewBox}>
            <Defs>
              <RadialGradient
                id="medMapCenterGlow"
                cx={patientNode?.x ?? CX}
                cy={patientNode?.y ?? CY}
                r={180}
                gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor={isDark ? '#0f2e2a' : `${theme.accent}26`} stopOpacity={isDark ? 0.34 : 0.28} />
                <Stop offset="100%" stopColor={isDark ? '#06080e' : theme.card} stopOpacity={0} />
              </RadialGradient>
            </Defs>

            <Rect
              x={gridBounds.minX}
              y={gridBounds.minY}
              width={Math.max(1, gridBounds.maxX - gridBounds.minX)}
              height={Math.max(1, gridBounds.maxY - gridBounds.minY)}
              fill="url(#medMapCenterGlow)"
            />

            <GridBackground
              isDark={isDark}
              minX={gridBounds.minX}
              minY={gridBounds.minY}
              maxX={gridBounds.maxX}
              maxY={gridBounds.maxY}
              step={GRID_STEP}
            />

            {allEdges.map((edge) => {
              const fromNode = nodeMap[edge.from];
              const toNode = nodeMap[edge.to];
              if (!fromNode || !toNode) return null;

              return (
                <Line
                  key={`${edge.from}-${edge.to}`}
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke={edge.warn ? theme.warn : isDark ? '#a1a1aa' : '#64748b'}
                  strokeWidth={edge.sub ? 1.8 : 2.5}
                  strokeDasharray={edge.sub ? '5 4' : undefined}
                  strokeOpacity={
                    !selectedNode
                      ? 1
                      : edge.from === selectedNode.id ||
                          edge.to === selectedNode.id ||
                          (selectedNode.parentId ? edge.from === selectedNode.parentId : false) ||
                          (selectedNode.parentId ? edge.to === selectedNode.parentId : false)
                        ? 1
                        : 1 - edgeFocus * 0.72
                  }
                />
              );
            })}

            {patientNode ? (
              <>
                <AnimatedCircle
                  cx={patientNode.x}
                  cy={patientNode.y}
                  r={pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [patientNode.r + 12, patientNode.r + 23] })}
                  fill={patientNode.color ?? theme.accent}
                  fillOpacity={pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.03] })}
                />
                <AnimatedCircle
                  cx={patientNode.x}
                  cy={patientNode.y}
                  r={pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [patientNode.r + 3, patientNode.r + 11] })}
                  fill={patientNode.color ?? theme.accent}
                  fillOpacity={pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.07] })}
                />
              </>
            ) : null}

            {visibleNodes.map((node) => {
              const isSelected = selectedNode?.id === node.id;
              const fillColor = node.type === 'patient' ? (isDark ? '#07332a' : '#d1fae5') : node.color ?? theme.chart1;
              const dynamicNodeRadius =
                node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
              const glowRadius = dynamicNodeRadius + (node.type === 'patient' ? 14 : isSelected ? 12 : 8);
              const glowOpacity = node.type === 'patient' ? 0.26 : isSelected ? 0.24 : 0.12;
              const strokeColor = node.type === 'patient' ? theme.accent : isSelected ? theme.foreground : theme.border;

              return (
                <G key={node.id} onPress={() => onNodePress(node)}>
                  <Circle cx={node.x} cy={node.y} r={glowRadius} fill={fillColor} fillOpacity={glowOpacity} />
                  <Circle
                    cx={node.x}
                    cy={node.y}
                    r={dynamicNodeRadius}
                    fill={fillColor}
                    stroke={strokeColor}
                    strokeWidth={2.2}
                  />
                  <SvgText
                    x={node.x}
                    y={node.y + 5}
                    fontSize={node.type === 'medSub' ? 13 : 16}
                    textAnchor="middle"
                    fill={isDark ? '#f4f4f5' : '#0f172a'}>
                    {node.icon ?? '•'}
                  </SvgText>
                  <SvgText
                    x={node.x}
                    y={node.y + dynamicNodeRadius + 14}
                    fontSize={node.type === 'medSub' ? 9 : 11}
                    fontWeight={node.type === 'illness' ? '700' : '500'}
                    textAnchor="middle"
                    fill={isDark ? '#e4e4e7' : '#0f172a'}>
                    {node.label}
                  </SvgText>
                </G>
              );
            })}
          </Svg>

          <View style={styles.zoomControls}>
            <Pressable style={[styles.zoomBtn, { borderColor: theme.border, backgroundColor: theme.card }]} onPress={() => zoomBy(1.2)}>
              <Text style={{ color: theme.foreground, fontWeight: '700' }}>+</Text>
            </Pressable>
            <Pressable
              style={[styles.zoomBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
              onPress={() => zoomBy(1 / 1.2)}>
              <Text style={{ color: theme.foreground, fontWeight: '700' }}>−</Text>
            </Pressable>
            <Pressable
              style={[styles.zoomBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
              onPress={() => animateCamera(1, { x: 0, y: 0 }, 220)}>
              <Text style={{ color: theme.foreground, fontWeight: '700' }}>Reset</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  canvasSection: {
    flex: 1,
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingBottom: 10,
    paddingHorizontal: 4,
  },
  canvasShell: { borderWidth: 1, borderRadius: 14, overflow: 'hidden', alignSelf: 'center' },
  zoomControls: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'column',
    gap: 6,
  },
  zoomBtn: {
    minWidth: 56,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
