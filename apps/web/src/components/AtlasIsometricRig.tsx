'use client';

import React, { useState } from 'react';

interface RigLayer {
  id: string;
  num: string;
  shortName: string;
  title: string;
  tag: string;
  tagTone: 'copper' | 'gold' | 'emerald' | 'steel';
  description: string;
  metric: string;
  topFill: string;
  topActive: string;
  leftFill: string;
  rightFill: string;
  stroke: string;
  yOffset: number;
  accentHex: string;
}

const LAYERS: RigLayer[] = [
  {
    id: 'blueprint',
    num: '01',
    shortName: 'Blueprint',
    title: '01 Blueprint YAML',
    tag: 'CONTRATO',
    tagTone: 'copper',
    description:
      'Fonte única da topologia do repositório. Define apps, engines, packages, camadas permitidas e fronteiras de dependência antes de qualquer código nascer.',
    metric: 'Schema Zod estrito · validação determinística',
    topFill: '#24221F',
    topActive: '#32261F',
    leftFill: '#181614',
    rightFill: '#11100E',
    stroke: '#E06B3E',
    yOffset: 76,
    accentHex: '#E06B3E',
  },
  {
    id: 'auditor',
    num: '02',
    shortName: 'AST Auditor',
    title: '02 AST Drift Auditor',
    tag: 'ANÁLISE',
    tagTone: 'gold',
    description:
      'Varre arquivos fonte e grafos de importação reais para detectar desvios arquiteturais, complexidade elevada, acoplamento indevido e cobertura ausente.',
    metric: 'Scoring 0–1000 · severidades CRITICAL a LOW',
    topFill: '#21201C',
    topActive: '#2D281D',
    leftFill: '#161512',
    rightFill: '#0F0E0C',
    stroke: '#C49A45',
    yOffset: 152,
    accentHex: '#C49A45',
  },
  {
    id: 'constitution',
    num: '03',
    shortName: 'Constitution',
    title: '03 Constitution Gate',
    tag: 'BLOQUEIO',
    tagTone: 'emerald',
    description:
      'Aplica as leis imutáveis do projeto e ADRs registrados. Impede que agentes ou pull requests violem limites de domínio e decisões consolidadas.',
    metric: 'Status: PASSED / FAILED_THRESHOLD / VIOLATION',
    topFill: '#1D221F',
    topActive: '#1E2C25',
    leftFill: '#131715',
    rightFill: '#0D100E',
    stroke: '#3DB87A',
    yOffset: 228,
    accentHex: '#3DB87A',
  },
  {
    id: 'mcp',
    num: '04',
    shortName: 'MCP Bus',
    title: '04 MCP stdio Bus',
    tag: 'RUNTIME',
    tagTone: 'steel',
    description:
      'Expõe contexto arquitetural vivo, blueprint, ADRs e telemetria de auditoria diretamente para IDEs e agentes via protocolo Model Context (stdio).',
    metric: 'Transporte local · baixa latência sem daemon',
    topFill: '#1B2026',
    topActive: '#1B2736',
    leftFill: '#12161B',
    rightFill: '#0C0E12',
    stroke: '#5B96F0',
    yOffset: 304,
    accentHex: '#5B96F0',
  },
];

const TONE_CLASS: Record<RigLayer['tagTone'], string> = {
  copper: 'pill-copper-dark',
  gold: 'pill-gold-dark',
  emerald: 'pill-emerald-dark',
  steel: 'pill-steel-dark',
};

function renderIsoSlab(
  layer: RigLayer,
  active: boolean,
  onSelect: (id: string) => void
) {
  const cx = 290;
  const cy = layer.yOffset;
  const rx = 148;
  const ry = 44;
  const depth = 22;

  const topPoints = `${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
  const leftPoints = `${cx - rx},${cy} ${cx},${cy + ry} ${cx},${cy + ry + depth} ${cx - rx},${cy + depth}`;
  const rightPoints = `${cx},${cy + ry} ${cx + rx},${cy} ${cx + rx},${cy + depth} ${cx},${cy + ry + depth}`;
  const innerPoints = `${cx},${cy - ry + 11} ${cx + rx - 30},${cy} ${cx},${cy + ry - 11} ${cx - rx + 30},${cy}`;

  return (
    <g
      key={layer.id}
      className={`rig-slab${active ? ' rig-slab-active' : ''}`}
      onClick={() => onSelect(layer.id)}
      onMouseEnter={() => onSelect(layer.id)}
      role="button"
      tabIndex={0}
      aria-label={`Selecionar camada ${layer.title}`}
      aria-pressed={active}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(layer.id);
        }
      }}
    >
      {/* Ambient plate shadow */}
      <polygon
        points={`${cx},${cy - ry + 32} ${cx + rx + 4},${cy + 32} ${cx},${cy + ry + 32} ${cx - rx - 4},${cy + 32}`}
        fill="rgba(0,0,0,0.34)"
      />

      {/* Left vertical face */}
      <polygon
        points={leftPoints}
        fill={layer.leftFill}
        stroke={active ? layer.stroke : 'rgba(245,243,238,0.16)'}
        strokeWidth={active ? 1.25 : 0.85}
      />

      {/* Right vertical face */}
      <polygon
        points={rightPoints}
        fill={layer.rightFill}
        stroke={active ? layer.stroke : 'rgba(245,243,238,0.12)'}
        strokeWidth={active ? 1.25 : 0.85}
      />

      {/* Top deck face */}
      <polygon
        points={topPoints}
        fill={active ? layer.topActive : layer.topFill}
        stroke={active ? layer.stroke : 'rgba(245,243,238,0.22)'}
        strokeWidth={active ? 1.6 : 1}
      />

      {/* Inner recessed chassis frame */}
      <polygon
        points={innerPoints}
        fill="rgba(9,9,8,0.38)"
        stroke={active ? layer.accentHex : 'rgba(245,243,238,0.11)'}
        strokeWidth={active ? 1 : 0.75}
        strokeDasharray={layer.id === 'blueprint' ? '5 4' : undefined}
      />

      {/* Internal micro-architecture geometry per layer */}
      {layer.id === 'blueprint' && (
        <g opacity={active ? 1 : 0.78}>
          <polygon
            points={`${cx},${cy - 18} ${cx + 52},${cy - 2} ${cx},${cy + 14} ${cx - 52},${cy - 2}`}
            fill="rgba(224,107,62,0.16)"
            stroke="#E06B3E"
            strokeWidth="1"
          />
          <line x1={cx - 64} y1={cy - 2} x2={cx + 64} y2={cy - 2} stroke="rgba(245,243,238,0.22)" strokeWidth="0.8" />
          <line x1={cx} y1={cy - 20} x2={cx} y2={cy + 16} stroke="rgba(224,107,62,0.55)" strokeWidth="0.9" />
          <circle cx={cx - 52} cy={cy - 2} r="3" fill="#E06B3E" />
          <circle cx={cx} cy={cy - 2} r="3.4" fill="#F5F3EE" stroke="#E06B3E" strokeWidth="1" />
          <circle cx={cx + 52} cy={cy - 2} r="3" fill="#E06B3E" />
        </g>
      )}

      {layer.id === 'auditor' && (
        <g opacity={active ? 1 : 0.78}>
          <polyline
            points={`${cx - 66},${cy + 4} ${cx - 32},${cy - 8} ${cx - 2},${cy + 6} ${cx + 30},${cy - 12} ${cx + 66},${cy - 2}`}
            fill="none"
            stroke="#C49A45"
            strokeWidth="1.5"
          />
          <circle cx={cx - 32} cy={cy - 8} r="2.8" fill="#F5F3EE" />
          <circle cx={cx - 2} cy={cy + 6} r="2.8" fill="#C49A45" />
          <circle cx={cx + 30} cy={cy - 12} r="2.8" fill="#F5F3EE" />
          <circle cx={cx + 66} cy={cy - 2} r="2.8" fill="#C49A45" />
        </g>
      )}

      {layer.id === 'constitution' && (
        <g opacity={active ? 1 : 0.78}>
          <polygon
            points={`${cx},${cy - 16} ${cx + 44},${cy} ${cx},${cy + 16} ${cx - 44},${cy}`}
            fill="rgba(61,184,122,0.18)"
            stroke="#3DB87A"
            strokeWidth="1.15"
          />
          <line x1={cx - 22} y1={cy} x2={cx + 22} y2={cy} stroke="#3DB87A" strokeWidth="1.1" />
          <line x1={cx} y1={cy - 9} x2={cx} y2={cy + 9} stroke="#3DB87A" strokeWidth="1.1" />
          <circle cx={cx} cy={cy} r="3.4" fill="#3DB87A" />
        </g>
      )}

      {layer.id === 'mcp' && (
        <g opacity={active ? 1 : 0.78}>
          <line x1={cx - 72} y1={cy} x2={cx + 72} y2={cy} stroke="#5B96F0" strokeWidth="1.4" strokeDasharray="4 3" />
          <line x1={cx - 52} y1={cy - 10} x2={cx + 52} y2={cy + 10} stroke="rgba(91,150,240,0.45)" strokeWidth="0.9" />
          <circle cx={cx - 72} cy={cy} r="3.5" fill="#5B96F0" />
          <circle cx={cx} cy={cy} r="4.5" fill="#F5F3EE" stroke="#5B96F0" strokeWidth="1.4" />
          <circle cx={cx + 72} cy={cy} r="3.5" fill="#5B96F0" />
        </g>
      )}

      {/* Corner calibration rivets */}
      <circle cx={cx} cy={cy - ry + 6} r="1.8" fill={active ? layer.accentHex : 'rgba(245,243,238,0.35)'} />
      <circle cx={cx} cy={cy + ry - 6} r="1.8" fill={active ? layer.accentHex : 'rgba(245,243,238,0.35)'} />
      <circle cx={cx - rx + 14} cy={cy} r="1.8" fill={active ? layer.accentHex : 'rgba(245,243,238,0.35)'} />
      <circle cx={cx + rx - 14} cy={cy} r="1.8" fill={active ? layer.accentHex : 'rgba(245,243,238,0.35)'} />

      {/* Left hairline callout + label */}
      <line
        x1={cx - rx - 6}
        y1={cy + 6}
        x2={cx - rx - 58}
        y2={cy + 6}
        stroke={active ? layer.accentHex : 'rgba(245,243,238,0.2)'}
        strokeWidth={active ? 1.2 : 0.8}
      />
      <circle
        cx={cx - rx - 58}
        cy={cy + 6}
        r={active ? 3.2 : 2.2}
        fill={active ? layer.accentHex : 'rgba(245,243,238,0.35)'}
      />
      <text
        x="18"
        y={cy + 2}
        fill={active ? '#F5F3EE' : '#A39E93'}
        fontSize="11"
        fontWeight="700"
        fontFamily="var(--font-mono), monospace"
      >
        {layer.num}
      </text>
      <text
        x="18"
        y={cy + 16}
        fill={active ? layer.accentHex : '#787368'}
        fontSize="10"
        fontWeight="600"
        fontFamily="var(--font-ui), sans-serif"
      >
        {layer.shortName}
      </text>

      {/* Right telemetry notch */}
      <line
        x1={cx + rx + 6}
        y1={cy + 6}
        x2={cx + rx + 36}
        y2={cy + 6}
        stroke={active ? layer.accentHex : 'rgba(245,243,238,0.16)'}
        strokeWidth={active ? 1.1 : 0.7}
      />
      <text
        x={cx + rx + 42}
        y={cy + 9}
        fill={active ? '#F5F3EE' : '#787368'}
        fontSize="9.5"
        fontWeight="600"
        fontFamily="var(--font-mono), monospace"
      >
        {layer.tag}
      </text>
    </g>
  );
}

export default function AtlasIsometricRig() {
  const [activeId, setActiveId] = useState<string>('blueprint');
  const activeLayer = LAYERS.find((l) => l.id === activeId) ?? LAYERS[0];

  return (
    <div className="bezel-dark">
      <div className="bezel-inner rig-frame">
        <div className="rig-header">
          <span className="rig-title">FIG. 01 · PILHA ARQUITETURAL ATLAS</span>
          <span className="rig-hint">Interativo · 4 camadas</span>
        </div>

        <div className="rig-svg-wrap">
          <svg
            viewBox="0 0 560 400"
            className="rig-svg"
            role="img"
            aria-label="Diagrama isométrico das quatro camadas do Atlas Engineering OS: Blueprint YAML, AST Drift Auditor, Constitution Gate e MCP stdio Bus"
          >
            {/* Reference base grid lines */}
            <g stroke="rgba(245,243,238,0.05)" strokeWidth="1">
              <line x1="290" y1="16" x2="290" y2="386" strokeDasharray="3 5" />
              <ellipse cx="290" cy="364" rx="188" ry="26" fill="rgba(0,0,0,0.22)" stroke="rgba(245,243,238,0.08)" />
            </g>

            {/* Vertical telemetry conduit buses connecting the 4 slabs */}
            <g stroke="rgba(245,243,238,0.2)" strokeWidth="1.2">
              <line x1="205" y1="88" x2="205" y2="318" strokeDasharray="3 3" />
              <line x1="375" y1="88" x2="375" y2="318" strokeDasharray="3 3" />
            </g>

            {/* Subtle floating pulse beacon on conduit */}
            <g className="rig-float-layer">
              <circle cx="205" cy="186" r="3" fill="#E06B3E" />
              <circle cx="205" cy="186" r="6" fill="none" stroke="#E06B3E" strokeWidth="1" className="rig-pulse-dot" />
              <circle cx="375" cy="262" r="3" fill="#3DB87A" />
              <circle cx="375" cy="262" r="6" fill="none" stroke="#3DB87A" strokeWidth="1" className="rig-pulse-dot" />
            </g>

            {/* Painter's order: bottom slab first, top slab last */}
            {[...LAYERS].reverse().map((layer) =>
              renderIsoSlab(layer, layer.id === activeId, setActiveId)
            )}
          </svg>
        </div>

        <div className="rig-layer-tabs" role="tablist" aria-label="Camadas da pilha Atlas">
          {LAYERS.map((layer) => (
            <button
              key={layer.id}
              type="button"
              role="tab"
              aria-selected={layer.id === activeId}
              className={`rig-layer-btn${layer.id === activeId ? ' rig-layer-btn-active' : ''}`}
              onClick={() => setActiveId(layer.id)}
            >
              <span className="rig-layer-num">{layer.num}</span>
              <span className="rig-layer-name">{layer.shortName}</span>
            </button>
          ))}
        </div>

        <div className="rig-readout" aria-live="polite">
          <div className="rig-readout-top">
            <span className="rig-readout-title">{activeLayer.title}</span>
            <span className={`pill ${TONE_CLASS[activeLayer.tagTone]}`}>{activeLayer.tag}</span>
          </div>
          <p className="rig-readout-desc">{activeLayer.description}</p>
          <span className="rig-readout-metric">{activeLayer.metric}</span>
        </div>
      </div>
    </div>
  );
}
