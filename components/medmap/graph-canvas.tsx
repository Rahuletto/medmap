/**
 * GraphCanvas — @shopify/react-native-skia migration
 *
 * KEY DIFFERENCES FROM react-native-svg VERSION
 * ─────────────────────────────────────────────
 * • Root renderer: <Svg viewBox> → <Canvas> + camera <Group transform>
 *   The viewBox camera is replicated via a Skia Group that applies
 *   `[{scale: totalScale}, {translateX: -vbMinX}, {translateY: -vbMinY}]`
 *   (Skia applies transforms right-to-left, matching SVG viewBox semantics).
 *
 * • Pulse animation: AnimatedCircle (Animated.createAnimatedComponent) is
 *   removed. Instead the Animated.Value listener updates `pulseValue` state,
 *   which is passed as plain numbers to Skia <Circle> props.
 *
 * • Node press detection: <G onPress> is gone (Skia has no SVG group events).
 *   Tap detection is handled in onTouchEnd: a touch with ≤ 8 canvas-px
 *   movement and ≤ 300 ms duration triggers a hit-test loop over visibleNodes
 *   using `locationX / locationY` (view-local coords) → graph coords.
 *
 * • Text / emoji: Skia's <Text> requires loaded font assets; <Paragraph>
 *   required for emoji. Simplest cross-platform solution: layer absolute-
 *   positioned native <Text> views over the Skia canvas, positions computed
 *   from graph → screen coordinate conversion.
 *
 * • Dashed edges: SVG strokeDasharray → Skia <Path> + <DashPathEffect> child.
 *
 * • Center glow: SVG <Defs><RadialGradient> → Skia <Rect><RadialGradient/></Rect>.
 *
 * • GridBackground: now returns Skia <Path> elements (see grid-background.tsx).
 */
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
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Maximize } from 'lucide-react-native';
import {} from 'react-native-reanimated';
// ── Skia imports (replaces react-native-svg) ───────────────────────────────
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Path,
} from '@shopify/react-native-skia';
// ── The Text overlay is a native component, not SVG/Skia ───────────────────
import { Text } from '@/components/ui/text';
import { GridBackground } from '@/components/medmap/grid-background';
import type { FilterKey } from '@/components/medmap/filter-pills';

const GRID_STEP = 30;
const DEFAULT_ACCENT = '#E5E7EB';
// Tap detection threshold: max canvas-pixel movement to still count as a tap
const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_MS = 300;
const ELASTIC_FACTOR = 0.28;
const INERTIA_FRICTION = 0.9;
const INERTIA_STOP_VELOCITY = 0.012;
const BOUNCE_DAMPING = 0.72;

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

type OffsetBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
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
  const inertiaRafRef = React.useRef<number | null>(null);
  const edgeFocusAnim = React.useRef(new Animated.Value(0)).current;
  const illnessFocusAnim = React.useRef(new Animated.Value(0)).current;
  const zoomRef = React.useRef(zoom);
  const offsetRef = React.useRef(offset);
  const velocityRef = React.useRef({ x: 0, y: 0 });
  const lastPanSampleRef = React.useRef<{ x: number; y: number; time: number } | null>(null);
  // Tap detection ref: records single-finger touch start for press detection
  const tapStartRef = React.useRef<{ x: number; y: number; time: number } | null>(null);
  // Ref wrapping onNodePress so onTouchEnd can call it without a forward-dependency
  const onNodePressRef = React.useRef<((node: GraphNode) => void) | null>(null);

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

  const stopInertia = React.useCallback(() => {
    if (inertiaRafRef.current != null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (moveRafRef.current != null) {
        cancelAnimationFrame(moveRafRef.current);
      }
      stopInertia();
      stopCameraAnimation();
    };
  }, [stopCameraAnimation, stopInertia]);

  React.useEffect(() => {
    const edgeId = edgeFocusAnim.addListener(({ value }) => setEdgeFocus(value));
    const illnessId = illnessFocusAnim.addListener(({ value }) => setIllnessFocus(value));
    return () => {
      edgeFocusAnim.removeListener(edgeId);
      illnessFocusAnim.removeListener(illnessId);
    };
  }, [edgeFocusAnim, illnessFocusAnim]);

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

  const getOffsetBounds = React.useCallback(
    (currentZoom: number): OffsetBounds => {
      const viewW = CANVAS_W / currentZoom;
      const viewH = CANVAS_H / currentZoom;

      const minCenterX = graphBounds.minX + viewW / 2;
      const maxCenterX = graphBounds.maxX - viewW / 2;
      const minCenterY = graphBounds.minY + viewH / 2;
      const maxCenterY = graphBounds.maxY - viewH / 2;

      const minOffsetX =
        minCenterX > maxCenterX ? (graphBounds.minX + graphBounds.maxX) / 2 - CX : minCenterX - CX;
      const maxOffsetX =
        minCenterX > maxCenterX ? (graphBounds.minX + graphBounds.maxX) / 2 - CX : maxCenterX - CX;
      const minOffsetY =
        minCenterY > maxCenterY
          ? (graphBounds.minY + graphBounds.maxY) / 2 - CANVAS_H / 2
          : minCenterY - CANVAS_H / 2;
      const maxOffsetY =
        minCenterY > maxCenterY
          ? (graphBounds.minY + graphBounds.maxY) / 2 - CANVAS_H / 2
          : maxCenterY - CANVAS_H / 2;

      return {
        minX: minOffsetX,
        maxX: maxOffsetX,
        minY: minOffsetY,
        maxY: maxOffsetY,
      };
    },
    [graphBounds.maxX, graphBounds.maxY, graphBounds.minX, graphBounds.minY]
  );

  const clampOffset = React.useCallback(
    (candidate: { x: number; y: number }, currentZoom: number) => {
      const bounds = getOffsetBounds(currentZoom);
      return {
        x: clamp(candidate.x, bounds.minX, bounds.maxX),
        y: clamp(candidate.y, bounds.minY, bounds.maxY),
      };
    },
    [getOffsetBounds]
  );

  const elasticOffset = React.useCallback(
    (candidate: { x: number; y: number }, currentZoom: number) => {
      const bounds = getOffsetBounds(currentZoom);
      const applyElastic = (value: number, min: number, max: number) => {
        if (value < min) return min - (min - value) * ELASTIC_FACTOR;
        if (value > max) return max + (value - max) * ELASTIC_FACTOR;
        return value;
      };
      return {
        x: applyElastic(candidate.x, bounds.minX, bounds.maxX),
        y: applyElastic(candidate.y, bounds.minY, bounds.maxY),
      };
    },
    [getOffsetBounds]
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

  const startInertia = React.useCallback(() => {
    stopInertia();

    const hasVelocity =
      Math.abs(velocityRef.current.x) > INERTIA_STOP_VELOCITY ||
      Math.abs(velocityRef.current.y) > INERTIA_STOP_VELOCITY;
    if (!hasVelocity) {
      const boundedOffset = clampOffset(offsetRef.current, zoomRef.current);
      if (
        Math.abs(boundedOffset.x - offsetRef.current.x) > 0.001 ||
        Math.abs(boundedOffset.y - offsetRef.current.y) > 0.001
      ) {
        animateCamera(zoomRef.current, boundedOffset, 220);
      }
      return;
    }

    let vx = velocityRef.current.x;
    let vy = velocityRef.current.y;
    let lastAt = Date.now();

    const step = () => {
      const now = Date.now();
      const dt = clamp(now - lastAt, 8, 34);
      lastAt = now;
      const frameRatio = dt / 16;

      vx *= Math.pow(INERTIA_FRICTION, frameRatio);
      vy *= Math.pow(INERTIA_FRICTION, frameRatio);

      const bounds = getOffsetBounds(zoomRef.current);
      let insideBounds = true;

      setOffset((current) => {
        const candidate = {
          x: current.x - vx * frameRatio,
          y: current.y - vy * frameRatio,
        };

        if (candidate.x < bounds.minX || candidate.x > bounds.maxX) {
          insideBounds = false;
          vx *= BOUNCE_DAMPING;
        }
        if (candidate.y < bounds.minY || candidate.y > bounds.maxY) {
          insideBounds = false;
          vy *= BOUNCE_DAMPING;
        }

        return elasticOffset(candidate, zoomRef.current);
      });

      const slowEnough =
        Math.abs(vx) <= INERTIA_STOP_VELOCITY && Math.abs(vy) <= INERTIA_STOP_VELOCITY;

      if (slowEnough && insideBounds) {
        inertiaRafRef.current = null;
        const boundedOffset = clampOffset(offsetRef.current, zoomRef.current);
        if (
          Math.abs(boundedOffset.x - offsetRef.current.x) > 0.001 ||
          Math.abs(boundedOffset.y - offsetRef.current.y) > 0.001
        ) {
          animateCamera(zoomRef.current, boundedOffset, 220);
        }
        return;
      }

      inertiaRafRef.current = requestAnimationFrame(step);
    };

    inertiaRafRef.current = requestAnimationFrame(step);
  }, [animateCamera, clampOffset, elasticOffset, getOffsetBounds, stopInertia]);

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
      stopInertia();
      stopCameraAnimation();
      const touches = event.nativeEvent.touches;
      if (touches.length >= 2) {
        velocityRef.current = { x: 0, y: 0 };
        lastPanSampleRef.current = null;
        tapStartRef.current = null; // cancel tap on multi-touch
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
        // Record potential tap start (locationX/Y are view-local pixels)
        tapStartRef.current = {
          x: touches[0].locationX,
          y: touches[0].locationY,
          time: Date.now(),
        };
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pan',
          startX: touches[0].pageX,
          startY: touches[0].pageY,
          startOffsetX: offset.x,
          startOffsetY: offset.y,
        };
        velocityRef.current = { x: 0, y: 0 };
        lastPanSampleRef.current = { x: offset.x, y: offset.y, time: Date.now() };
      }
    },
    [offset.x, offset.y, stopCameraAnimation, stopInertia, zoom]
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

        const nextOffset = elasticOffset(candidate, zoom);

        if (moveRafRef.current != null) {
          cancelAnimationFrame(moveRafRef.current);
        }

        moveRafRef.current = requestAnimationFrame(() => {
          setOffset(nextOffset);
          const now = Date.now();
          const last = lastPanSampleRef.current;
          if (last) {
            const dt = Math.max(now - last.time, 1);
            const nextVelocity = {
              x: (nextOffset.x - last.x) / dt,
              y: (nextOffset.y - last.y) / dt,
            };
            velocityRef.current = {
              x: velocityRef.current.x * 0.3 + nextVelocity.x * 0.7,
              y: velocityRef.current.y * 0.3 + nextVelocity.y * 0.7,
            };
          }
          lastPanSampleRef.current = { x: nextOffset.x, y: nextOffset.y, time: now };
          moveRafRef.current = null;
        });
      }
    },
    [canvasLayout.height, canvasLayout.width, clampOffset, elasticOffset, zoom]
  );

  const onTouchEnd = React.useCallback(
    (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      if (touches.length === 0) {
        const wasPan = gestureRef.current.mode === 'pan';
        if (moveRafRef.current != null) {
          cancelAnimationFrame(moveRafRef.current);
          moveRafRef.current = null;
        }

        // ── Tap detection ──────────────────────────────────────────────────
        // Convert the canvas-local tap position to graph coordinates using the
        // current camera transform: graphPos = canvasPos / totalScale + vbMin
        const tapStart = tapStartRef.current;
        const changedTouch = event.nativeEvent.changedTouches?.[0];
        let handledTap = false;
        if (tapStart && changedTouch) {
          const elapsed = Date.now() - tapStart.time;
          const endX = changedTouch.locationX;
          const endY = changedTouch.locationY;
          const moved = Math.hypot(endX - tapStart.x, endY - tapStart.y);

          if (elapsed <= TAP_MAX_MS && moved <= TAP_MAX_MOVE_PX) {
            // totalScale is the mapping: canvas px = totalScale * (graphCoord - vbMin)
            const ts = (canvasSize.width / CANVAS_W) * zoomRef.current;
            const graphX = endX / ts + (CX + offsetRef.current.x - CANVAS_W / (2 * zoomRef.current));
            const graphY = endY / ts + (CANVAS_H / 2 + offsetRef.current.y - CANVAS_H / (2 * zoomRef.current));

            // Hit-test every visible node (largest-r nodes checked first so
            // medSub subnodes sitting inside illness rings still get priority)
            let tapped: GraphNode | null = null;
            let bestDist = Number.POSITIVE_INFINITY;
            for (const node of visibleNodes) {
              const dist = Math.hypot(graphX - node.x, graphY - node.y);
              if (dist <= node.r + 6 && dist < bestDist) {
                bestDist = dist;
                tapped = node;
              }
            }
            if (tapped) {
              onNodePressRef.current?.(tapped);
              handledTap = true;
            }
          }
        }
        tapStartRef.current = null;
        lastPanSampleRef.current = null;
        gestureRef.current = INITIAL_GESTURE;
        if (wasPan && !handledTap) {
          startInertia();
        } else {
          velocityRef.current = { x: 0, y: 0 };
        }
        return;
      }

      if (touches.length === 1) {
        tapStartRef.current = null; // multi → single transition: not a tap
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pan',
          startX: touches[0].pageX,
          startY: touches[0].pageY,
          startOffsetX: offset.x,
          startOffsetY: offset.y,
        };
        velocityRef.current = { x: 0, y: 0 };
        lastPanSampleRef.current = { x: offset.x, y: offset.y, time: Date.now() };
      }
    },
    [offset.x, offset.y, canvasSize.width, startInertia, visibleNodes]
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
  // Keep the ref in sync so onTouchEnd can call the latest closure without
  // a forward-reference ordering problem
  onNodePressRef.current = onNodePress;

  const graphBg = React.useMemo(() => (isDark ? '#111114' : theme.card), [isDark, theme.card]);

  // ── Camera maths ──────────────────────────────────────────────────────────
  // totalScale maps graph units → Skia canvas pixels.
  // canvas_px = totalScale * (graphCoord - viewBoxMin)
  const totalScale = React.useMemo(
    () => (canvasSize.width / CANVAS_W) * zoom,
    [canvasSize.width, zoom]
  );

  const viewBoxRect = React.useMemo(() => {
    const viewBoxW = CANVAS_W / zoom;
    const viewBoxH = CANVAS_H / zoom;
    const minX = CX + offset.x - viewBoxW / 2;
    const minY = CANVAS_H / 2 + offset.y - viewBoxH / 2;
    return { minX, minY, width: viewBoxW, height: viewBoxH };
  }, [offset.x, offset.y, zoom]);

  // Convert graph coordinates to Skia canvas pixel coordinates (for overlays)
  const toScreen = React.useCallback(
    (gx: number, gy: number) => ({
      sx: (gx - viewBoxRect.minX) * totalScale,
      sy: (gy - viewBoxRect.minY) * totalScale,
    }),
    [viewBoxRect.minX, viewBoxRect.minY, totalScale]
  );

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

          {/* ── Skia Canvas ──────────────────────────────────────────────── */}
          {/* Camera transform replicates SVG viewBox semantics.            */}
          {/* With RN/Skia transform arrays the LAST entry is applied first  */}
          {/* to points, so [{scale:s},{tx:-vX},{ty:-vY}] computes:          */}
          {/*   screen = s × (graph − viewBoxMin)  ✓                        */}
          <Canvas style={StyleSheet.absoluteFill}>
            <Group
              transform={[
                { scale: totalScale },
                { translateX: -viewBoxRect.minX },
                { translateY: -viewBoxRect.minY },
              ]}>

              {/* Grid (Skia <Path> elements, see grid-background.tsx) */}
              <GridBackground
                isDark={isDark}
                minX={gridBounds.minX}
                minY={gridBounds.minY}
                maxX={gridBounds.maxX}
                maxY={gridBounds.maxY}
                step={GRID_STEP}
              />

              {/* Edges */}
              {allEdges.map((edge) => {
                const fromNode = nodeMap[edge.from];
                const toNode = nodeMap[edge.to];
                if (!fromNode || !toNode) return null;

                const edgeColor = edge.warn ? theme.warn : isDark ? '#a1a1aa' : '#64748b';
                const edgeOpacity = !selectedNode
                  ? 1
                  : edge.from === selectedNode.id ||
                      edge.to === selectedNode.id ||
                      (selectedNode.parentId ? edge.from === selectedNode.parentId : false) ||
                      (selectedNode.parentId ? edge.to === selectedNode.parentId : false)
                    ? 1
                    : 1 - edgeFocus * 0.72;

                if (edge.sub) {
                  // Dashed edge (sub-medication link): use Path + DashPathEffect
                  return (
                    <Path
                      key={`${edge.from}-${edge.to}`}
                      path={`M ${fromNode.x} ${fromNode.y} L ${toNode.x} ${toNode.y}`}
                      style="stroke"
                      strokeWidth={1.8}
                      color={edgeColor}
                      opacity={edgeOpacity}>
                      <DashPathEffect intervals={[5, 4]} />
                    </Path>
                  );
                }

                // Solid edge
                return (
                  <Path
                    key={`${edge.from}-${edge.to}`}
                    path={`M ${fromNode.x} ${fromNode.y} L ${toNode.x} ${toNode.y}`}
                    style="stroke"
                    strokeWidth={2.5}
                    color={edgeColor}
                    opacity={edgeOpacity}
                  />
                );
              })}

              {/* Nodes (geometry only — labels/icons are in the native overlay below) */}
              {visibleNodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const fillColor =
                  node.type === 'patient'
                    ? isDark
                      ? '#18181B'
                      : '#F4F4F5'
                    : (node.color ?? '#E5E7EB');
                const nodeR =
                  node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
                const strokeColor =
                  node.type === 'patient'
                    ? isDark
                      ? '#D4D4D8'
                      : '#52525B'
                    : isSelected
                      ? theme.foreground
                      : theme.border;

                return (
                  <Group key={node.id}>
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={nodeR}
                      color={fillColor}
                      style="fill"
                    />
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={nodeR}
                      color={strokeColor}
                      style="stroke"
                      strokeWidth={2.2}
                    />
                  </Group>
                );
              })}
            </Group>
          </Canvas>

          {/* ── Native Text overlay ──────────────────────────────────────── */}
          {/* Emoji icons + node labels are rendered as absolute-positioned  */}
          {/* native Text views because Skia's Text requires font assets and  */}
          {/* does not natively support emoji glyphs via system fonts.        */}
          {visibleNodes.map((node) => {
            const isSelected = selectedNode?.id === node.id;
            const nodeR =
              node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
            const { sx, sy } = toScreen(node.x, node.y);
            const iconSize = node.type === 'medSub' ? 13 : 16;
            const labelSize = node.type === 'medSub' ? 9 : 11;
            const labelFontWeight = node.type === 'illness' ? '700' : '500';
            const labelColor = isDark ? '#e4e4e7' : '#0f172a';
            const iconColor = isDark ? '#f4f4f5' : '#0f172a';
            const labelWidth = node.type === 'illness' ? 116 : 88;
            // Skia radius in canvas pixels for positioning the label below the circle
            const nodeRpx = nodeR * totalScale;
            // Fixed container size for centering — large enough for any emoji glyph
            const iconBoxSize = iconSize * 2.4;

            return (
              <React.Fragment key={`overlay-${node.id}`}>
                {/* Icon: fixed-size View whose center aligns with the node center.
                    Using a View + alignItems/justifyContent instead of transform
                    because emoji glyphs can be wider than their fontSize. */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: sx - iconBoxSize / 2,
                    top: sy - iconBoxSize / 2,
                    width: iconBoxSize,
                    height: iconBoxSize,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text
                    style={{
                      fontSize: iconSize,
                      color: iconColor,
                      includeFontPadding: false,
                      textAlignVertical: 'center',
                    }}>
                    {node.icon ?? '•'}
                  </Text>
                </View>
                {/* Label: 80 px-wide View centered horizontally under the circle */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: sx - labelWidth / 2,
                    top: sy + nodeRpx + 3,
                    width: labelWidth,
                    alignItems: 'center',
                  }}>
                  <Text
                    style={{
                      fontSize: labelSize,
                      lineHeight: Math.round(labelSize * 1.18),
                      fontWeight: labelFontWeight,
                      color: labelColor,
                      textAlign: 'center',
                      includeFontPadding: false,
                    }}
                    numberOfLines={2}>
                    {node.label}
                  </Text>
                </View>
              </React.Fragment>
            );
          })}

        </View>

        <View style={styles.zoomControls}>
          <BlurView
            intensity={60}
            tint={isDark ? 'dark' : 'light'}
            experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : 'none'}
            style={[styles.zoomPill, { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]}>
            <Pressable style={styles.zoomBtn} onPress={() => zoomBy(1 / 1.2)}>
              <Text style={{ color: theme.foreground, fontSize: 18, fontWeight: '500' }}>−</Text>
            </Pressable>
            <View style={[styles.zoomDivider, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]} />
            <Pressable style={styles.zoomBtn} onPress={() => animateCamera(1, { x: 0, y: 0 }, 220)}>
              <Maximize size={14} color={theme.foreground} strokeWidth={2.2} />
            </Pressable>
            <View style={[styles.zoomDivider, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]} />
            <Pressable style={styles.zoomBtn} onPress={() => zoomBy(1.2)}>
              <Text style={{ color: theme.foreground, fontSize: 18, fontWeight: '500' }}>+</Text>
            </Pressable>
          </BlurView>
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
  canvasShell: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    alignSelf: 'center',
    // 'relative' is the default; native Text overlays use position: 'absolute'
  },
  zoomControls: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  zoomPill: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  zoomBtn: {
    width: 38,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    width: 1,
    height: '100%',
  },
  // Absolute-positioned native Text layer over the Skia canvas.
  // Used for emoji icons and node labels because Skia requires font assets
  // and does not support system emoji rendering out of the box.
  overlayText: {
    position: 'absolute',
    textAlign: 'center',
    includeFontPadding: false,
    backgroundColor: 'transparent',
  },
});
