'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Download, Play } from 'lucide-react';
import TopologyGraph from '../TopologyGraph';
import type { BlueprintValidateResponse, GraphEdge, GraphNode } from '../types';

interface BlueprintTabProps {
  yaml: string;
  onYamlChange: (next: string) => void;
  initialNodes: GraphNode[];
  initialEdges: GraphEdge[];
}

export default function BlueprintTab({
  yaml,
  onYamlChange,
  initialNodes,
  initialEdges,
}: BlueprintTabProps) {
  const [validating, setValidating] = useState(false);
  const [result, setResult] = useState<BlueprintValidateResponse | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [nodes, setNodes] = useState<GraphNode[]>(initialNodes);
  const [edges, setEdges] = useState<GraphEdge[]>(initialEdges);

  useEffect(() => {
    if (!result && initialNodes.length > 0 && nodes.length === 0) {
      setNodes(initialNodes);
      setEdges(initialEdges);
    }
  }, [initialNodes, initialEdges, result, nodes.length]);

  const handleValidate = async () => {
    setValidating(true);
    setNetworkError(null);
    try {
      const res = await fetch('/api/blueprint/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ yaml }),
      });
      const data = (await res.json()) as BlueprintValidateResponse;
      setResult(data);
      if (data.graph && Array.isArray(data.graph.nodes)) {
        setNodes(data.graph.nodes);
        setEdges(Array.isArray(data.graph.edges) ? data.graph.edges : []);
      }
    } catch {
      setNetworkError('Falha ao comunicar com /api/blueprint/validate.');
    } finally {
      setValidating(false);
    }
  };

  const handleExport = () => {
    const content = result?.normalizedYaml || yaml;
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'blueprint.yaml';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="cp-main">
      <div className="cp-panel-header">
        <div>
          <h1 className="cp-title">Blueprint Studio</h1>
          <p className="cp-subtitle">
            Edite, valide contra o schema constitucional e visualize o grafo de dependências em tempo real.
          </p>
        </div>
        <div className="filter-row">
          <button
            type="button"
            className="btn btn-ghost-dark"
            onClick={handleExport}
            disabled={!yaml.trim()}
          >
            <Download size={16} aria-hidden="true" />
            <span>Exportar YAML</span>
          </button>
          <button
            type="button"
            className="btn btn-copper"
            onClick={handleValidate}
            disabled={validating}
          >
            <Play size={16} aria-hidden="true" />
            <span>{validating ? 'Validando...' : 'Validar Blueprint'}</span>
          </button>
        </div>
      </div>

      {networkError && (
        <div className="diag-banner diag-err" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{networkError}</span>
        </div>
      )}

      {result && (
        <div
          className={`diag-banner ${result.valid ? 'diag-ok' : 'diag-err'}`}
          role="status"
        >
          {result.valid ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : (
            <AlertTriangle size={18} aria-hidden="true" />
          )}
          <div style={{ flex: 1 }}>
            <strong>
              {result.valid
                ? 'Blueprint válido — grafo sincronizado com o YAML.'
                : `Blueprint com ${result.errors.length} erro(s) de validação.`}
            </strong>
            {!result.valid && result.errors.length > 0 && (
              <div className="diag-list">
                {result.errors.map((err, idx) => (
                  <div key={idx}>
                    {err.path ? `[${err.path}] ` : ''}
                    {err.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="split-grid">
        <div className="bezel-dark">
          <div className="bezel-inner" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <label htmlFor="blueprint-yaml-editor" className="field-label field-label-dark" style={{ marginBottom: 0 }}>
                blueprint.yaml
              </label>
              <span className="font-mono tabular-nums" style={{ fontSize: '0.72rem', color: '#A39E93' }}>
                {yaml.split('\n').length} linhas
              </span>
            </div>
            <textarea
              id="blueprint-yaml-editor"
              className="textarea-dark textarea-mono"
              rows={20}
              value={yaml}
              onChange={(e) => onYamlChange(e.target.value)}
              spellCheck={false}
              placeholder="Cole ou edite seu blueprint.yaml..."
            />
          </div>
        </div>

        <div className="bezel-dark">
          <div className="bezel-inner" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span className="field-label field-label-dark" style={{ marginBottom: 0 }}>
                Grafo Derivado do Blueprint
              </span>
              <span className="pill pill-steel-dark">LIVE SVG</span>
            </div>
            <TopologyGraph
              nodes={nodes}
              edges={edges}
              surface="dark"
              emptyMessage="Valide o blueprint YAML para projetar os nós e dependências."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
