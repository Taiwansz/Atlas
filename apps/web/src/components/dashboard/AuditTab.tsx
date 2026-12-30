'use client';

import React, { useMemo, useState } from 'react';
import { RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import EngineeringScoreDial from '../EngineeringScoreDial';
import type { AuditResponse, FindingSeverity } from '../types';

interface AuditTabProps {
  audit: AuditResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type SeverityFilter = 'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM';

function severityPillClass(severity: FindingSeverity | string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'pill-copper-light';
    case 'HIGH':
      return 'pill-gold-light';
    case 'MEDIUM':
      return 'pill-steel-light';
    default:
      return 'pill-neutral-light';
  }
}

export default function AuditTab({ audit, loading, error, onRefresh }: AuditTabProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('ALL');

  const findings = useMemo(() => {
    const list = audit?.findings ?? [];
    if (severityFilter === 'ALL') return list;
    return list.filter((f) => f.severity === severityFilter);
  }, [audit, severityFilter]);

  const moduleHealth = audit?.moduleHealth ?? [];

  return (
    <div className="cp-main">
      <div className="cp-panel-header">
        <div>
          <h1 className="cp-title">Auditoria AST & Saúde Estrutural</h1>
          <p className="cp-subtitle">
            {audit
              ? `Varredura em modo ${audit.mode} · ${new Date(audit.timestamp).toLocaleString('pt-BR')}`
              : 'Métricas reais de complexidade, acoplamento e desvios arquiteturais.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-copper"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw size={16} aria-hidden="true" />
          <span>{loading ? 'Auditando...' : 'Re-auditar Workspace'}</span>
        </button>
      </div>

      {error && (
        <div className="diag-banner diag-err" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="audit-top-grid">
        <EngineeringScoreDial
          score={audit?.engineeringScore ?? 0}
          scorePercent={audit?.scorePercent ?? 0}
          status={audit?.status ?? 'FAILED_THRESHOLD'}
        />

        <div className="kpi-grid">
          <div className="card-dark kpi-card">
            <span className="kpi-label">Arquivos Escaneados</span>
            <span className="kpi-value tabular-nums">
              {audit ? audit.metrics.filesScanned.toLocaleString('pt-BR') : '--'}
            </span>
            <span className="kpi-note tabular-nums">
              {audit ? `${audit.summary.totalComponents} componentes mapeados` : 'aguardando varredura'}
            </span>
          </div>

          <div className="card-dark kpi-card">
            <span className="kpi-label">Linhas de Código (LOC)</span>
            <span className="kpi-value tabular-nums">
              {audit ? audit.metrics.totalLoc.toLocaleString('pt-BR') : '--'}
            </span>
            <span className="kpi-note tabular-nums">
              {audit ? `${audit.summary.driftCount} desvios detectados` : 'aguardando varredura'}
            </span>
          </div>

          <div className="card-dark kpi-card">
            <span className="kpi-label">Complexidade Média</span>
            <span className="kpi-value tabular-nums">
              {audit ? audit.metrics.avgComplexity.toFixed(1) : '--'}
            </span>
            <span className="kpi-note tabular-nums">
              {audit ? `máxima registrada: ${audit.metrics.maxComplexity}` : 'ciclo McCabe AST'}
            </span>
          </div>

          <div className="card-dark kpi-card">
            <span className="kpi-label">Arquivos de Teste</span>
            <span className="kpi-value tabular-nums">
              {audit ? audit.metrics.testFilesCount.toLocaleString('pt-BR') : '--'}
            </span>
            <span className="kpi-note tabular-nums">
              {audit
                ? `${audit.summary.criticalFindings} críticos · ${audit.summary.highFindings} altos`
                : 'suítes unitárias e spec'}
            </span>
          </div>
        </div>
      </div>

      {/* Findings on Alabaster Paper Surface */}
      <section className="surface-paper-card" aria-label="Achados de auditoria">
        <div className="section-header-row" style={{ marginBottom: '12px' }}>
          <div>
            <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              Achados de Auditoria
            </h2>
            <p className="text-muted-light" style={{ fontSize: '0.86rem', marginTop: '4px' }}>
              Filtre por severidade para priorizar correções arquiteturais e violações constitucionais.
            </p>
          </div>
          <div className="filter-row" role="group" aria-label="Filtrar achados por severidade">
            {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM'] as SeverityFilter[]).map((sev) => (
              <button
                key={sev}
                type="button"
                className={`filter-pill${severityFilter === sev ? ' filter-pill-active' : ''}`}
                onClick={() => setSeverityFilter(sev)}
              >
                {sev === 'ALL' ? 'Todas' : sev}
              </button>
            ))}
          </div>
        </div>

        {loading && !audit ? (
          <div className="empty-state">Executando varredura AST do workspace...</div>
        ) : findings.length === 0 ? (
          <div className="alert-bar alert-success-light">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              Nenhum achado encontrado para o filtro selecionado. A arquitetura está em conformidade com os limiares atuais.
            </span>
          </div>
        ) : (
          <div className="finding-list">
            {findings.map((finding) => (
              <article key={finding.id} className="finding-row">
                <div className="finding-row-head">
                  <span className={`pill ${severityPillClass(finding.severity)}`}>
                    {finding.severity}
                  </span>
                  <span className="finding-rule">{finding.ruleId}</span>
                  {(finding.filePath || finding.componentId) && (
                    <span className="finding-loc tabular-nums">
                      {finding.filePath || finding.componentId}
                      {typeof finding.line === 'number' ? `:${finding.line}` : ''}
                    </span>
                  )}
                </div>
                <p className="finding-message">{finding.message}</p>
                {finding.recommendation && (
                  <p className="finding-rec">
                    <strong>Recomendação:</strong> {finding.recommendation}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Module Health Breakdown */}
      <section className="surface-paper-card" aria-label="Saúde por módulo">
        <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
          Saúde por Módulo
        </h2>
        <p className="text-muted-light" style={{ fontSize: '0.86rem', marginTop: '4px' }}>
          Distribuição de volume, testes e apontamentos por pacote detectado.
        </p>

        {moduleHealth.length === 0 ? (
          <div className="empty-state" style={{ marginTop: '14px' }}>
            Nenhum módulo retornado na telemetria de saúde.
          </div>
        ) : (
          <div className="health-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Módulo</th>
                  <th>Categoria</th>
                  <th>Arquivos</th>
                  <th>Testes</th>
                  <th>LOC</th>
                  <th>Issues</th>
                </tr>
              </thead>
              <tbody>
                {moduleHealth.map((mod) => (
                  <tr key={mod.id}>
                    <td>
                      <strong style={{ color: '#141311' }}>{mod.name}</strong>
                    </td>
                    <td>
                      <span className="pill pill-neutral-light">{mod.category}</span>
                    </td>
                    <td className="tabular-nums">{mod.fileCount}</td>
                    <td className="tabular-nums">{mod.testCount}</td>
                    <td className="tabular-nums">{mod.loc.toLocaleString('pt-BR')}</td>
                    <td className="tabular-nums">
                      <span className={`pill ${mod.issues > 0 ? 'pill-copper-light' : 'pill-emerald-light'}`}>
                        {mod.issues}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
