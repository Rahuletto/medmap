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
import { Canvas, Circle, DashPathEffect, Group, Path } from '@shopify/react-native-skia';
// ── The Text overlay is a native component, not SVG/Skia ───────────────────
import { Text } from '@/components/ui/text';
import { GridBackground } from '@/components/medmap/grid-background';
import { NodeIcon } from '@/components/medmap/node-icon';
import type { FilterKey } from '@/components/medmap/filter-pills';

const GRID_STEP = 30;
// Tap detection threshold: max canvas-pixel movement to still count as a tap
const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_MS = 300;
const ELASTIC_FACTOR = 0.28;
const INERTIA_FRICTION = 0.9;
const INERTIA_STOP_VELOCITY = 0.012;
const BOUNCE_DAMPING = 0.72;
const NODE_COLLISION_PADDING = 10;
const NODE_BOUNDS_PADDING = 18;
const PATIENT_SAFE_GAP = 24;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.2;

type GestureMode = 'none' | 'pan' | 'pinch' | 'node-drag';

type GestureState = {
  mode: GestureMode;
  startX: number;
  startY: number;
  startOffsetX: number;
  startOffsetY: number;
  startDist: number;
  startZoom: number;
  startGraphX: number;
  startGraphY: number;
  startNodeX: number;
  startNodeY: number;
  dragNodeId: string | null;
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
  startGraphX: 0,
  startGraphY: 0,
  startNodeX: 0,
  startNodeY: 0,
  dragNodeId: null,
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const touchesDistance = (touchA: NativeTouchEvent, touchB: NativeTouchEvent) => {
  const dx = touchA.pageX - touchB.pageX;
  const dy = touchA.pageY - touchB.pageY;
  return Math.hypot(dx, dy);
};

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

const toGraphPoint = (
  canvasX: number,
  canvasY: number,
  currentCanvasWidth: number,
  currentZoom: number,
  currentOffset: { x: number; y: number }
) => {
  const totalScale = (currentCanvasWidth / CANVAS_W) * currentZoom;
  return {
    x: canvasX / totalScale + (CX + currentOffset.x - CANVAS_W / (2 * currentZoom)),
    y: canvasY / totalScale + (CANVAS_H / 2 + currentOffset.y - CANVAS_H / (2 * currentZoom)),
  };
};

const resolveNodeOverlaps = (
  nodes: GraphNode[],
  anchors: Record<string, { x: number; y: number }>,
  lockedIds: Set<string>
) => {
  const draft = nodes.map((node) => ({ ...node }));
  const byId = new Map(draft.map((node) => [node.id, node]));

  for (let iteration = 0; iteration < 28; iteration += 1) {
    let moved = false;
    for (let i = 0; i < draft.length; i += 1) {
      const a = draft[i];
      for (let j = i + 1; j < draft.length; j += 1) {
        const b = draft[j];
        const minDist = a.r + b.r + NODE_COLLISION_PADDING;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        if (dist >= minDist) continue;

        moved = true;
        const overlap = minDist - dist;
        const nx = dx / dist;
        const ny = dy / dist;
        const lockA = lockedIds.has(a.id);
        const lockB = lockedIds.has(b.id);

        if (lockA && lockB) continue;
        if (lockA) {
          b.x += nx * overlap;
          b.y += ny * overlap;
          continue;
        }
        if (lockB) {
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          continue;
        }

        const half = overlap / 2;
        a.x -= nx * half;
        a.y -= ny * half;
        b.x += nx * half;
        b.y += ny * half;
      }
    }

    for (const node of draft) {
      if (lockedIds.has(node.id)) continue;
      const anchor = anchors[node.id];
      if (!anchor) continue;
      node.x += (anchor.x - node.x) * 0.032;
      node.y += (anchor.y - node.y) * 0.032;
    }

    const patient = byId.get('patient');
    if (patient) {
      for (const node of draft) {
        if (node.id === 'patient') continue;
        const minDist = patient.r + node.r + PATIENT_SAFE_GAP;
        const dx = node.x - patient.x;
        const dy = node.y - patient.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        if (dist >= minDist) continue;
        const push = minDist - dist;
        node.x += (dx / dist) * push;
        node.y += (dy / dist) * push;
      }
    }

    if (!moved) break;
  }

  return nodes.map((node) => byId.get(node.id) ?? node);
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

export const GraphCanvas = ({
  illnesses,
  activeFilter,
  isDark,
  theme,
  selectedNode,
  onSelectNode,
}: Props) => {
  const [zoom, setZoom] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [nodePositions, setNodePositions] = React.useState<
    Record<string, { x: number; y: number }>
  >({});
  const [dragNodeId, setDragNodeId] = React.useState<string | null>(null);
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
    const spread = spreadGraphNodes(base.nodes);
    const anchors = spread.reduce<Record<string, { x: number; y: number }>>((acc, node) => {
      acc[node.id] = { x: node.x, y: node.y };
      return acc;
    }, {});
    const withOverrides = spread.map((node) => {
      const point = nodePositions[node.id];
      return point ? { ...node, x: point.x, y: point.y } : node;
    });
    const resolved = resolveNodeOverlaps(
      withOverrides,
      anchors,
      new Set([...(dragNodeId ? [dragNodeId] : []), 'patient'])
    );
    return {
      edges: base.edges,
      nodes: resolved,
    };
  }, [dragNodeId, illnesses, nodePositions]);

  React.useEffect(() => {
    const validIds = new Set(graph.nodes.map((node) => node.id));
    setNodePositions((prev) => {
      let changed = false;
      const next: Record<string, { x: number; y: number }> = {};
      for (const [id, point] of Object.entries(prev)) {
        if (!validIds.has(id)) {
          changed = true;
          continue;
        }
        next[id] = point;
      }
      return changed ? next : prev;
    });
  }, [graph.nodes]);

  const visibleNodes = React.useMemo(() => {
    if (activeFilter === 'conditions') {
      return graph.nodes.filter((node) => node.type === 'patient' || node.type === 'illness');
    }
    if (activeFilter === 'medications') {
      return graph.nodes.filter((node) => node.type !== 'doctor');
    }
    return graph.nodes;
  }, [activeFilter, graph.nodes]);

  const visibleNodeIds = React.useMemo(
    () => new Set(visibleNodes.map((node) => node.id)),
    [visibleNodes]
  );
  const allEdges = React.useMemo<GraphEdge[]>(
    () =>
      graph.edges.filter((edge) => visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)),
    [graph.edges, visibleNodeIds]
  );

  const graphBounds = React.useMemo(() => {
    const EDGE_PADDING = 76;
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
      const toZoom = clamp(targetZoom, MIN_ZOOM, MAX_ZOOM);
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
      const preferredZoom =
        node.type === 'medication'
          ? 2.2
          : node.type === 'doctor' || node.type === 'illness'
            ? 1.85
            : 1.3;
      animateCamera(preferredZoom, { x: node.x - CX, y: node.y - CANVAS_H / 2 }, 230);
    },
    [animateCamera]
  );

  const zoomBy = React.useCallback(
    (factor: number) => {
      const nextZoom = clamp(zoomRef.current * factor, MIN_ZOOM, MAX_ZOOM);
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
    const scale = clamp(Math.min(maxW / CANVAS_W, maxH / CANVAS_H), 0.5, 1.25);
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
        setDragNodeId(null);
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
        const graphPoint = toGraphPoint(
          touches[0].locationX,
          touches[0].locationY,
          canvasSize.width,
          zoom,
          { x: offset.x, y: offset.y }
        );

        let dragTarget: GraphNode | null = null;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const node of visibleNodes) {
          const dist = Math.hypot(graphPoint.x - node.x, graphPoint.y - node.y);
          if (dist <= node.r + 8 && dist < bestDist) {
            bestDist = dist;
            dragTarget = node;
          }
        }

        // Record potential tap start (locationX/Y are view-local pixels)
        tapStartRef.current = {
          x: touches[0].locationX,
          y: touches[0].locationY,
          time: Date.now(),
        };
        if (dragTarget) {
          setDragNodeId(dragTarget.id);
          gestureRef.current = {
            ...gestureRef.current,
            mode: 'node-drag',
            dragNodeId: dragTarget.id,
            startGraphX: graphPoint.x,
            startGraphY: graphPoint.y,
            startNodeX: dragTarget.x,
            startNodeY: dragTarget.y,
          };
          velocityRef.current = { x: 0, y: 0 };
          lastPanSampleRef.current = null;
          return;
        }

        setDragNodeId(null);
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
    [canvasSize.width, offset.x, offset.y, stopCameraAnimation, stopInertia, visibleNodes, zoom]
  );

  const onTouchMove = React.useCallback(
    (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      const current = gestureRef.current;

      if (current.mode === 'pinch' && touches.length >= 2) {
        const distance = touchesDistance(touches[0], touches[1]);
        if (current.startDist > 0) {
          const nextZoom = clamp(
            current.startZoom * (distance / current.startDist),
            MIN_ZOOM,
            MAX_ZOOM
          );
          const nextOffset = clampOffset(
            { x: current.startOffsetX, y: current.startOffsetY },
            nextZoom
          );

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

      if (current.mode === 'node-drag' && touches.length === 1 && current.dragNodeId) {
        const graphPoint = toGraphPoint(
          touches[0].locationX,
          touches[0].locationY,
          canvasSize.width,
          zoom,
          offsetRef.current
        );
        const draggedNode = nodeMap[current.dragNodeId];
        if (!draggedNode) return;

        const deltaX = graphPoint.x - current.startGraphX;
        const deltaY = graphPoint.y - current.startGraphY;
        let nextX = current.startNodeX + deltaX;
        let nextY = current.startNodeY + deltaY;

        const minX = draggedNode.r + NODE_BOUNDS_PADDING;
        const maxX = CANVAS_W - draggedNode.r - NODE_BOUNDS_PADDING;
        const minY = draggedNode.r + NODE_BOUNDS_PADDING;
        const maxY = CANVAS_H - draggedNode.r - NODE_BOUNDS_PADDING;
        if (nextX < minX) nextX = minX - (minX - nextX) * ELASTIC_FACTOR;
        if (nextX > maxX) nextX = maxX + (nextX - maxX) * ELASTIC_FACTOR;
        if (nextY < minY) nextY = minY - (minY - nextY) * ELASTIC_FACTOR;
        if (nextY > maxY) nextY = maxY + (nextY - maxY) * ELASTIC_FACTOR;

        for (const other of visibleNodes) {
          if (other.id === current.dragNodeId) continue;
          const dx = nextX - other.x;
          const dy = nextY - other.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const minDist = draggedNode.r + other.r + NODE_COLLISION_PADDING * 0.8;
          if (dist >= minDist) continue;
          const push = minDist - dist;
          nextX += (dx / dist) * push;
          nextY += (dy / dist) * push;
        }

        const patient = nodeMap.patient;
        if (patient && current.dragNodeId !== 'patient') {
          const dx = nextX - patient.x;
          const dy = nextY - patient.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const minDist = draggedNode.r + patient.r + PATIENT_SAFE_GAP;
          if (dist < minDist) {
            const push = minDist - dist;
            nextX += (dx / dist) * push;
            nextY += (dy / dist) * push;
          }
        }

        setNodePositions((prev) => ({
          ...prev,
          [current.dragNodeId as string]: { x: nextX, y: nextY },
        }));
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
    [
      canvasLayout.height,
      canvasLayout.width,
      canvasSize.width,
      clampOffset,
      elasticOffset,
      nodeMap,
      visibleNodes,
      zoom,
    ]
  );

  const onTouchEnd = React.useCallback(
    (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      if (touches.length === 0) {
        const wasPan = gestureRef.current.mode === 'pan';
        const wasNodeDrag = gestureRef.current.mode === 'node-drag';
        const draggedId = gestureRef.current.dragNodeId;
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
            const graphX =
              endX / ts + (CX + offsetRef.current.x - CANVAS_W / (2 * zoomRef.current));
            const graphY =
              endY / ts + (CANVAS_H / 2 + offsetRef.current.y - CANVAS_H / (2 * zoomRef.current));

            // Hit-test every visible node and select the nearest match.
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
        setDragNodeId(null);
        gestureRef.current = INITIAL_GESTURE;
        if (wasNodeDrag && draggedId) {
          const draggedNode = nodeMap[draggedId];
          if (draggedNode) {
            setNodePositions((prev) => {
              const currentPos = prev[draggedId] ?? { x: draggedNode.x, y: draggedNode.y };
              const minX = draggedNode.r + NODE_BOUNDS_PADDING;
              const maxX = CANVAS_W - draggedNode.r - NODE_BOUNDS_PADDING;
              const minY = draggedNode.r + NODE_BOUNDS_PADDING;
              const maxY = CANVAS_H - draggedNode.r - NODE_BOUNDS_PADDING;
              return {
                ...prev,
                [draggedId]: {
                  x: clamp(currentPos.x, minX, maxX),
                  y: clamp(currentPos.y, minY, maxY),
                },
              };
            });
          }
        } else if (wasPan && !handledTap) {
          startInertia();
        } else {
          velocityRef.current = { x: 0, y: 0 };
        }
        return;
      }

      if (touches.length === 1) {
        tapStartRef.current = null; // multi → single transition: not a tap
        setDragNodeId(null);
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
    [offset.x, offset.y, canvasSize.width, nodeMap, startInertia, visibleNodes]
  );

  const onNodePress = React.useCallback(
    (node: GraphNode) => {
      onSelectNode(node);
      focusNode(node);
    },
    [focusNode, onSelectNode]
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
  }, [
    graphBounds.maxX,
    graphBounds.maxY,
    graphBounds.minX,
    graphBounds.minY,
    viewBoxRect.height,
    viewBoxRect.minX,
    viewBoxRect.minY,
    viewBoxRect.width,
  ]);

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
          onResponderTerminate={onTouchEnd}
        >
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
              ]}
            >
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
                      opacity={edgeOpacity}
                    >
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
                const fillColor = (() => {
                  if (node.type === 'patient') return isDark ? '#0B1324' : '#F4F4F5';
                  if (!isDark) return node.color ?? '#E5E7EB';
                  if (node.type === 'doctor') return '#102A56';
                  if (node.type === 'medication') return '#2B1D4D';
                  return '#1F2937';
                })();
                const nodeR =
                  node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
                const strokeColor = isDark
                  ? node.type === 'patient'
                    ? '#E5E7EB'
                    : node.type === 'doctor'
                      ? '#93C5FD'
                      : node.type === 'medication'
                        ? '#C4B5FD'
                        : isSelected
                          ? '#F8FAFC'
                          : '#94A3B8'
                  : node.type === 'patient'
                    ? '#52525B'
                    : isSelected
                      ? theme.foreground
                      : theme.border;

                return (
                  <Group key={node.id}>
                    <Circle cx={node.x} cy={node.y} r={nodeR} color={fillColor} style="fill" />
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
          {/* Node icons + labels are rendered as absolute-positioned native  */}
          {/* views layered over Skia for predictable cross-platform fonts.   */}
          {visibleNodes.map((node) => {
            const isSelected = selectedNode?.id === node.id;
            const nodeR =
              node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
            const { sx, sy } = toScreen(node.x, node.y);
            const iconSize = node.type === 'medication' ? 13 : 16;
            const labelSize = node.type === 'medication' ? 9 : 11;
            const labelFontWeight = node.type === 'illness' ? '700' : '500';
            const labelColor = isDark ? '#e4e4e7' : '#0f172a';
            const iconColor = isDark ? '#F8FAFC' : '#0f172a';
            const labelWidth = node.type === 'illness' ? 116 : node.type === 'doctor' ? 96 : 88;
            // Skia radius in canvas pixels for positioning the label below the circle
            const nodeRpx = nodeR * totalScale;
            // Fixed container size for centering icon components.
            const iconBoxSize = iconSize * 2.4;

            return (
              <React.Fragment key={`overlay-${node.id}`}>
                {/* Icon: fixed-size View whose center aligns with the node center. */}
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
                  }}
                >
                  <NodeIcon icon={node.icon} size={iconSize} color={iconColor} />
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
                  }}
                >
                  <Text
                    style={{
                      fontSize: labelSize,
                      lineHeight: Math.round(labelSize * 1.18),
                      fontWeight: labelFontWeight,
                      color: labelColor,
                      textAlign: 'center',
                      includeFontPadding: false,
                    }}
                    numberOfLines={2}
                  >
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
            style={[
              styles.zoomPill,
              { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' },
            ]}
          >
            <Pressable style={styles.zoomBtn} onPress={() => zoomBy(1 / 1.2)}>
              <Text style={{ color: theme.foreground, fontSize: 18, fontWeight: '500' }}>−</Text>
            </Pressable>
            <View
              style={[
                styles.zoomDivider,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' },
              ]}
            />
            <Pressable
              style={styles.zoomBtn}
              onPress={() => animateCamera(MIN_ZOOM, { x: 0, y: 0 }, 220)}
            >
              <Maximize size={14} color={theme.foreground} strokeWidth={2.2} />
            </Pressable>
            <View
              style={[
                styles.zoomDivider,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' },
              ]}
            />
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
  // Absolute-positioned native text style used for overlays.
  overlayText: {
    position: 'absolute',
    textAlign: 'center',
    includeFontPadding: false,
    backgroundColor: 'transparent',
  },
});
