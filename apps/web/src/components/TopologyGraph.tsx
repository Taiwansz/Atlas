'use client';

import React, { useMemo, useState } from 'react';
import type { GraphEdge, GraphNode } from './types';

interface TopologyGraphProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  surface?: 'light' | 'dark';
  loading?: boolean;
  emptyMessage?: string;
}

type TierKey = 'app' | 'engine' | 'package';

const TIER_ORDER: TierKey[] = ['app', 'engine', 'package'];

const TIER_META: Record<TierKey, { label: string; color: string; strokeLight: string; strokeDark: string }> = {
  app: {
    label: 'Apps',
    color: '#C85328',
    strokeLight: '#C85328',
    strokeDark: '#E06B3E',
  },
  engine: {
    label: 'Engines',
    color: '#C49A45',
    strokeLight: '#805F18',
    strokeDark: '#C49A45',
  },
  package: {
    label: 'Packages',
    color: '#1B7A4B',
    strokeLight: '#1B7A4B',
    strokeDark: '#3DB87A',
  },
};

function normalizeTier(rawType: string): TierKey {
  const value = (rawType || '').toLowerCase();
  if (value.includes('app') || value.includes('web') || value.includes('cli') || value.includes('api') || value.includes('service')) {
    return 'app';
  }
  if (value.includes('engine') || value.includes('core') || value.includes('auditor') || value.includes('mcp')) {
    return 'engine';
  }
  return 'package';
}

interface PositionedNode extends GraphNode {
  tier: TierKey;
  x: number;
  y: number;
  width: number;
  height: number;
}

export default function TopologyGraph({
  nodes,
  edges,
  surface = 'light',
  loading = false,
  emptyMessage = 'Nenhum nó de topologia disponível no momento.',
}: TopologyGraphProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isDark = surface === 'dark';

  const layout = useMemo(() => {
    const safeNodes = Array.isArray(nodes) ? nodes : [];
    const safeEdges = Array.isArray(edges) ? edges : [];

    const buckets: Record<TierKey, GraphNode[]> = {
      app: [],
      engine: [],
      package: [],
    };

    safeNodes.forEach((node) => {
      buckets[normalizeTier(node.type)].push(node);
    });

    const activeTiers = TIER_ORDER.filter((t) => buckets[t].length > 0);
    const maxCols = Math.max(1, ...activeTiers.map((t) => buckets[t].length));

    const nodeW = 166;
    const nodeH = 54;
    const hGap = 30;
    const vGap = 76;
    const padX = 48;
    const padY = 50;

    const svgWidth = Math.max(760, padX * 2 + maxCols * nodeW + (maxCols - 1) * hGap);
    const svgHeight = Math.max(260, padY * 2 + activeTiers.length * nodeH + Math.max(0, activeTiers.length - 1) * vGap);

    const positioned: PositionedNode[] = [];
    const tierLabels: { tier: TierKey; y: number }[] = [];
    const posMap = new Map<string, PositionedNode>();

    activeTiers.forEach((tier, rowIdx) => {
      const items = buckets[tier];
      const rowWidth = items.length * nodeW + (items.length - 1) * hGap;
      const startX = (svgWidth - rowWidth) / 2;
      const y = padY + rowIdx * (nodeH + vGap);
      tierLabels.push({ tier, y: y - 14 });

      items.forEach((node, colIdx) => {
        const pn: PositionedNode = {
          ...node,
          tier,
          x: startX + colIdx * (nodeW + hGap),
          y,
          width: nodeW,
          height: nodeH,
        };
        positioned.push(pn);
        posMap.set(node.id, pn);
      });
    });

    const validEdges = safeEdges.filter((e) => posMap.has(e.from) && posMap.has(e.to));

    return { svgWidth, svgHeight, positioned, tierLabels, posMap, validEdges };
  }, [nodes, edges]);

  const connectedSet = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedId) return ids;
    ids.add(selectedId);
    layout.validEdges.forEach((edge) => {
      if (edge.from === selectedId) ids.add(edge.to);
      if (edge.to === selectedId) ids.add(edge.from);
    });
    return ids;
  }, [selectedId, layout.validEdges]);

  const selectedNode = selectedId ? layout.posMap.get(selectedId) ?? null : null;

  return (
    <div className={`graph-wrap${isDark ? ' graph-wrap-dark' : ''}`}>
      <div className="graph-toolbar">
        <div className="graph-legend">
          {TIER_ORDER.map((tier) => (
            <span key={tier} className="graph-legend-item">
              <span
                className="legend-swatch"
                style={{ backgroundColor: isDark ? TIER_META[tier].strokeDark : TIER_META[tier].strokeLight }}
              />
              {TIER_META[tier].label}
            </span>
          ))}
          <span className="graph-legend-item">
            <span
              className="legend-swatch"
              style={{ backgroundColor: isDark ? '#5B96F0' : '#1E64D8' }}
            />
            Dependência
          </span>
        </div>
        <span className="font-mono tabular-nums" style={{ fontSize: '0.72rem', opacity: 0.72 }}>
          {layout.positioned.length} nós · {layout.validEdges.length} arestas
        </span>
      </div>

      {loading ? (
        <div className="graph-empty">Carregando grafo de dependências do workspace...</div>
      ) : layout.positioned.length === 0 ? (
        <div className="graph-empty">{emptyMessage}</div>
      ) : (
        <div className="graph-scroll">
          <svg
            viewBox={`0 0 ${layout.svgWidth} ${layout.svgHeight}`}
            className="graph-svg"
            role="img"
            aria-label="Grafo interativo de topologia arquitetural"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedId(null);
            }}
          >
            {/* Tier horizontal guides */}
            {layout.tierLabels.map((tl) => (
              <g key={tl.tier}>
                <line
                  x1="28"
                  y1={tl.y + 4}
                  x2={layout.svgWidth - 28}
                  y2={tl.y + 4}
                  stroke={isDark ? 'rgba(245,243,238,0.08)' : 'rgba(20,19,17,0.08)'}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x="28"
                  y={tl.y - 3}
                  fill={isDark ? '#A39E93' : '#5C5850'}
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="var(--font-mono), monospace"
                >
                  {TIER_META[tl.tier].label.toUpperCase()}
                </text>
              </g>
            ))}

            {/* Bezier dependency edges */}
            <g>
              {layout.validEdges.map((edge, idx) => {
                const from = layout.posMap.get(edge.from);
                const to = layout.posMap.get(edge.to);
                if (!from || !to) return null;

                const isHighlighted =
                  selectedId !== null && (edge.from === selectedId || edge.to === selectedId);
                const isDimmed = selectedId !== null && !isHighlighted;

                const sameRow = Math.abs(from.y - to.y) < 4;
                const x1 = from.x + from.width / 2;
                const y1 = from.y + from.height;
                const x2 = to.x + to.width / 2;
                const y2 = to.y;

                const d = sameRow
                  ? `M ${x1} ${from.y + from.height} C ${x1} ${from.y + from.height + 34}, ${x2} ${to.y + to.height + 34}, ${x2} ${to.y + to.height}`
                  : `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;

                const strokeColor = isHighlighted
                  ? isDark
                    ? '#E06B3E'
                    : '#C85328'
                  : isDark
                  ? '#5B96F0'
                  : '#1E64D8';

                return (
                  <path
                    key={`${edge.from}-${edge.to}-${idx}`}
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isHighlighted ? 2.2 : 1.3}
                    opacity={isDimmed ? 0.14 : isHighlighted ? 0.96 : 0.45}
                  />
                );
              })}
            </g>

            {/* Module Nodes */}
            <g>
              {layout.positioned.map((node) => {
                const isSelected = selectedId === node.id;
                const isNeighbor = selectedId !== null && connectedSet.has(node.id);
                const isDimmed = selectedId !== null && !isNeighbor;
                const tierColor = isDark
                  ? TIER_META[node.tier].strokeDark
                  : TIER_META[node.tier].strokeLight;

                const fill = isDark
                  ? isSelected
                    ? '#23201B'
                    : '#151513'
                  : isSelected
                  ? '#FAF6EE'
                  : '#FFFFFF';

                const stroke = isSelected
                  ? tierColor
                  : isDark
                  ? 'rgba(245,243,238,0.16)'
                  : 'rgba(20,19,17,0.14)';

                const shortLabel =
                  node.label.length > 20 ? `${node.label.slice(0, 19)}…` : node.label;

                return (
                  <g
                    key={node.id}
                    opacity={isDimmed ? 0.28 : 1}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setSelectedId(node.id)}
                    onClick={() => setSelectedId((prev) => (prev === node.id ? null : node.id))}
                    role="button"
                    tabIndex={0}
                    aria-label={`Módulo ${node.label}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId((prev) => (prev === node.id ? null : node.id));
                      }
                    }}
                  >
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      rx="12"
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    <rect
                      x={node.x + 12}
                      y={node.y + 13}
                      width="4"
                      height={node.height - 26}
                      rx="2"
                      fill={tierColor}
                    />
                    <text
                      x={node.x + 24}
                      y={node.y + 24}
                      fill={isDark ? '#F5F3EE' : '#141311'}
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="var(--font-display), sans-serif"
                    >
                      {shortLabel}
                    </text>
                    <text
                      x={node.x + 24}
                      y={node.y + 40}
                      fill={isDark ? '#A39E93' : '#5C5850'}
                      fontSize="10"
                      fontFamily="var(--font-mono), monospace"
                    >
                      {node.tier.toUpperCase()}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      )}

      <div className="graph-inspector">
        {selectedNode ? (
          <>
            <span>
              <strong>{selectedNode.label}</strong>
              {selectedNode.path ? ` · ${selectedNode.path}` : ''}
            </span>
            <button
              type="button"
              className={`btn btn-sm ${isDark ? 'btn-ghost-dark' : 'btn-ghost-light'}`}
              onClick={() => setSelectedId(null)}
            >
              Limpar foco
            </button>
          </>
        ) : (
          <span>Passe o cursor ou clique em um módulo para destacar suas dependências.</span>
        )}
      </div>
    </div>
  );
}
