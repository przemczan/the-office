import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  outsideIdsOf,
  waitGraphLineKinds,
  type WaitGraphLayout,
  type WaitGraphLineKind,
  type WaitGraphNode,
} from "./wait-graph-layout.ts";
import { edgeHighlight, type EdgeHighlight } from "./wait-graph-highlight.ts";
import {
  edgeRoom,
  routeEdges,
  type EdgeRoute,
  type NodeBox,
  type RouteEdge,
} from "./wait-graph-routes.ts";

/**
 * What a node's own root element carries, spread on it by the caller: the node's look, the mark the
 * arrows are measured by, and the hover and focus that highlight its waits.
 */
export interface WaitGraphNodeProps {
  readonly className: string;
  readonly "data-node": string;
  readonly onMouseEnter: () => void;
  readonly onMouseLeave: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
}

/**
 * A graph of waits (prototypes/app/work.js `graph`): a column per wait depth, an arrow from each
 * item waited for to the item waiting for it, green once the item waited for is Done and dashed
 * from outside the graph's own group, highlighted around the node hovered or focused, under a legend
 * of the kinds of line drawn. The caller draws each node's content.
 */
export function WaitGraph<Item>({
  graph,
  label,
  lineWords,
  renderNode,
}: {
  readonly graph: WaitGraphLayout<Item>;
  /** The graph's accessible name. */
  readonly label: string;
  /** What each kind of line means, as the legend says it. */
  readonly lineWords: Readonly<Record<WaitGraphLineKind, string>>;
  /** A node's content, whose root element spreads `nodeProps`. */
  readonly renderNode: (node: WaitGraphNode<Item>, nodeProps: WaitGraphNodeProps) => ReactNode;
}): ReactNode {
  const columns = useRef<HTMLDivElement>(null);
  const { routes, room } = useEdgeRoutes(columns, graph);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const highlighted = hovered ?? focused;
  const drawn = routes
    .map((route) => ({ route, highlight: edgeHighlight(route, highlighted) }))
    // The highlighted edges are drawn last, over the dimmed ones they cross.
    .toSorted((first, second) => drawOrder(first.highlight) - drawOrder(second.highlight));
  return (
    <>
      <GraphLegend kinds={waitGraphLineKinds(graph)} lineWords={lineWords} />
      <div
        className="wait-graph"
        role="group"
        aria-label={label}
        style={
          {
            "--wait-graph-room-above": `${room.above}px`,
            "--wait-graph-room-below": `${room.below}px`,
          } as CSSProperties
        }
      >
        <div className="wait-graph-columns" ref={columns}>
          <svg className="wait-graph-edges" aria-hidden="true">
            {drawn.map(({ route: { key, line, head, done, fromOutside }, highlight }) => (
              <g
                key={key}
                className={
                  highlight &&
                  classes(highlight !== "dimmed" && "highlighted", `highlight-${highlight}`)
                }
              >
                <path
                  d={line}
                  className={classes(
                    "wait-graph-edge",
                    done && "done",
                    fromOutside && "from-outside",
                  )}
                />
                <path d={head} className={classes("wait-graph-head", done && "done")} />
              </g>
            ))}
          </svg>
          {graph.columns.map((column) => (
            <div key={column[0]?.id} className="wait-graph-column">
              {column.map((node) => (
                <Fragment key={node.id}>
                  {renderNode(node, {
                    className: classes("wait-graph-node", node.outside && "outside"),
                    "data-node": node.id,
                    onMouseEnter: () => setHovered(node.id),
                    onMouseLeave: () => setHovered(undefined),
                    onFocus: () => setFocused(node.id),
                    onBlur: () => setFocused(undefined),
                  })}
                </Fragment>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function drawOrder(highlight: EdgeHighlight | undefined): number {
  return highlight === undefined || highlight === "dimmed" ? 0 : 1;
}

/** A sample of each kind of line the graph holds, with what it means. */
function GraphLegend({
  kinds,
  lineWords,
}: {
  readonly kinds: readonly WaitGraphLineKind[];
  readonly lineWords: Readonly<Record<WaitGraphLineKind, string>>;
}): ReactNode {
  return (
    <ul className="wait-graph-legend" aria-label="What the arrows mean">
      {kinds.map((kind) => (
        <li key={kind}>
          <svg className="wait-graph-legend-sample" viewBox="0 0 28 8" aria-hidden="true">
            <path
              d="M0 4H20"
              className={classes(
                "wait-graph-edge",
                kind === "done" && "done",
                kind === "outside" && "from-outside",
              )}
            />
            <path
              d="M20 0L28 4L20 8Z"
              className={classes("wait-graph-head", kind === "done" && "done")}
            />
          </svg>
          {lineWords[kind]}
        </li>
      ))}
    </ul>
  );
}

function classes(...names: readonly (string | false)[]): string {
  return names.filter(Boolean).join(" ");
}

/**
 * The edges' routes, measured from where the nodes were laid out in the columns, again whenever the
 * columns resize, and the room the routes need above and below them.
 */
function useEdgeRoutes(
  columns: RefObject<HTMLDivElement | null>,
  graph: WaitGraphLayout<unknown>,
): { routes: EdgeRoute[]; room: { above: number; below: number } } {
  const edges = useMemo(() => routeEdgesOf(graph), [graph]);
  const [drawn, setDrawn] = useState<{
    routes: EdgeRoute[];
    room: { above: number; below: number };
  }>({ routes: [], room: { above: 0, below: 0 } });
  useLayoutEffect(() => {
    const element = columns.current;
    if (!element) return;
    const draw = (): void => {
      const routes = routeEdges(measuredBoxes(element, graph.columns), edges);
      setDrawn({ routes, room: edgeRoom(routes, element.offsetHeight) });
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [columns, graph, edges]);
  return drawn;
}

function routeEdgesOf(graph: WaitGraphLayout<unknown>): RouteEdge[] {
  const outsideIds = outsideIdsOf(graph);
  return graph.waits.map((wait) => ({ ...wait, fromOutside: outsideIds.has(wait.from) }));
}

/**
 * Each node's box in the columns' own coordinates, which the room around them never moves; they
 * scroll sideways with the graph.
 */
function measuredBoxes(
  element: HTMLElement,
  columns: WaitGraphLayout<unknown>["columns"],
): Map<string, NodeBox> {
  const origin = element.getBoundingClientRect();
  return new Map(
    columns.flatMap((column, index) =>
      column.flatMap(({ id }): [string, NodeBox][] => {
        const node = element.querySelector(`[data-node="${CSS.escape(id)}"]`);
        if (!node) return [];
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return [
          [
            id,
            {
              left: left - origin.left,
              right: right - origin.left,
              top: top - origin.top,
              bottom: bottom - origin.top,
              column: index,
            },
          ],
        ];
      }),
    ),
  );
}
