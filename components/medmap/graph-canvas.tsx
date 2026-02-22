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
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native';
import {
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
// ── Skia imports (replaces react-native-svg) ───────────────────────────────
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Path,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
// ── The Text overlay is a native component, not SVG/Skia ───────────────────
import { Text } from '@/components/ui/text';
import { GridBackground } from '@/components/medmap/grid-background';
import type { FilterKey } from '@/components/medmap/filter-pills';

const GRID_STEP = 30;
const DEFAULT_ACCENT = '#14B8A6';
// Tap detection threshold: max canvas-pixel movement to still count as a tap
const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_MS = 300;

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
  // ── Pulse animation on UI thread via Reanimated (no JS setState) ─────────
  const pulseAnim = useSharedValue(0);
  const edgeFocusAnim = React.useRef(new Animated.Value(0)).current;
  const illnessFocusAnim = React.useRef(new Animated.Value(0)).current;
  const zoomRef = React.useRef(zoom);
  const offsetRef = React.useRef(offset);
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
    // Pulse runs entirely on the UI thread — no JS re-renders on every frame
    pulseAnim.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1200 }),
        withTiming(0, { duration: 1200 }),
      ),
      -1,
    );
    return () => {
      cancelAnimation(pulseAnim);
    };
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

        // ── Tap detection ──────────────────────────────────────────────────
        // Convert the canvas-local tap position to graph coordinates using the
        // current camera transform: graphPos = canvasPos / totalScale + vbMin
        const tapStart = tapStartRef.current;
        const changedTouch = event.nativeEvent.changedTouches?.[0];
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
            }
          }
        }
        tapStartRef.current = null;
        gestureRef.current = INITIAL_GESTURE;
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
      }
    },
    [offset.x, offset.y, canvasSize.width, visibleNodes]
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

  const graphBg = React.useMemo(() => (isDark ? '#06080e' : theme.card), [isDark, theme.card]);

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

  // ── Pulse ring values (UI-thread Reanimated DerivedValues, no JS renders) ─
  const patientRShared = useSharedValue(patientNode?.r ?? 0);
  React.useEffect(() => {
    patientRShared.value = patientNode?.r ?? 0;
  }, [patientNode?.r, patientRShared]);
  const pulseR1 = useDerivedValue(() => patientRShared.value + 12 + 11 * pulseAnim.value);
  const pulseOp1 = useDerivedValue(() => 0.2 - 0.17 * pulseAnim.value);
  const pulseR2 = useDerivedValue(() => patientRShared.value + 3 + 8 * pulseAnim.value);
  const pulseOp2 = useDerivedValue(() => 0.28 - 0.21 * pulseAnim.value);

  // Center-glow gradient colors (replaces SVG <Defs><RadialGradient>)
  const glowCenterColor = isDark ? 'rgba(15,46,42,0.34)' : `${theme.accent}47`;
  const glowEdgeColor = 'transparent';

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

              {/* Center radial glow (replaces SVG <Defs><RadialGradient>) */}
              <Rect
                x={gridBounds.minX}
                y={gridBounds.minY}
                width={Math.max(1, gridBounds.maxX - gridBounds.minX)}
                height={Math.max(1, gridBounds.maxY - gridBounds.minY)}>
                <RadialGradient
                  c={vec(patientNode?.x ?? CX, patientNode?.y ?? CY)}
                  r={180}
                  colors={[glowCenterColor, glowEdgeColor]}
                />
              </Rect>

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

              {/* Patient pulse rings (state-driven, replaces AnimatedCircle) */}
              {patientNode ? (
                <>
                  <Circle
                    cx={patientNode.x}
                    cy={patientNode.y}
                    r={pulseR1}
                    color={patientNode.color ?? theme.accent}
                    opacity={pulseOp1}
                  />
                  <Circle
                    cx={patientNode.x}
                    cy={patientNode.y}
                    r={pulseR2}
                    color={patientNode.color ?? theme.accent}
                    opacity={pulseOp2}
                  />
                </>
              ) : null}

              {/* Nodes (geometry only — labels/icons are in the native overlay below) */}
              {visibleNodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const fillColor =
                  node.type === 'patient' ? (isDark ? '#07332a' : '#d1fae5') : (node.color ?? theme.chart1);
                const nodeR =
                  node.type === 'illness' && isSelected ? node.r + 2.4 * illnessFocus : node.r;
                const glowR = nodeR + (node.type === 'patient' ? 14 : isSelected ? 12 : 8);
                const glowOp = node.type === 'patient' ? 0.26 : isSelected ? 0.24 : 0.12;
                const strokeColor =
                  node.type === 'patient' ? theme.accent : isSelected ? theme.foreground : theme.border;

                return (
                  <Group key={node.id}>
                    {/* Glow halo */}
                    <Circle cx={node.x} cy={node.y} r={glowR} color={fillColor} opacity={glowOp} />
                    {/* Main circle */}
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={nodeR}
                      color={fillColor}
                      style="fill"
                    />
                    {/* Stroke ring — drawn as a separate stroke circle */}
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
                    left: sx - 40,
                    top: sy + nodeRpx + 3,
                    width: 80,
                    alignItems: 'center',
                  }}>
                  <Text
                    style={{
                      fontSize: labelSize,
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

        {/* Zoom controls sit OUTSIDE the touch-capturing canvasShell View  */}
        {/* so that Pressable can claim the responder without the parent     */}
        {/* shell (onStartShouldSetResponder=true) stealing the touch first. */}
        <View style={styles.zoomControls}>
          <Pressable
            style={[styles.zoomBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
            onPress={() => zoomBy(1.2)}>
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
