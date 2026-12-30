'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Layers, ShieldCheck, FileCode2 } from 'lucide-react';
import AtlasIsometricRig from './AtlasIsometricRig';
import TopologyGraph from './TopologyGraph';
import CliWorkbench from './CliWorkbench';
import type {
  AuditResponse,
  DecisionsResponse,
  GraphNode,
  ModuleCategory,
  WorkspaceResponse,
} from './types';

type CategoryFilter = 'all' | ModuleCategory;

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Todos',
  app: 'Apps',
  engine: 'Engines',
  package: 'Packages',
};

const CATEGORY_PILL: Record<ModuleCategory, string> = {
  app: 'pill-copper-light',
  engine: 'pill-gold-light',
  package: 'pill-emerald-light',
};

function decisionStatusPill(status: string): string {
  const s = (status || '').toLowerCase();
  if (s.includes('accept') || s.includes('aprov') || s.includes('active')) {
    return 'pill-emerald-light';
  }
  if (s.includes('propos') || s.includes('draft') || s.includes('pend')) {
    return 'pill-gold-light';
  }
  if (s.includes('deprec') || s.includes('reject') || s.includes('super')) {
    return 'pill-copper-light';
  }
  return 'pill-steel-light';
}

export default function LandingClient() {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [decisions, setDecisions] = useState<DecisionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<CategoryFilter>('all');

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [wsRes, auRes, decRes] = await Promise.allSettled([
          fetch('/api/workspace'),
          fetch('/api/audit'),
          fetch('/api/decisions'),
        ]);

        if (!active) return;

        if (wsRes.status === 'fulfilled') {
          const data = (await wsRes.value.json().catch(() => null)) as Partial<WorkspaceResponse> | null;
          if (data && typeof data === 'object' && Array.isArray(data.modules)) {
            setWorkspace(data as WorkspaceResponse);
          }
        }

        if (auRes.status === 'fulfilled') {
          const data = (await auRes.value.json().catch(() => null)) as Partial<AuditResponse> | null;
          if (data && typeof data === 'object' && typeof data.engineeringScore === 'number') {
            setAudit(data as AuditResponse);
          }
        }

        if (decRes.status === 'fulfilled') {
          const data = (await decRes.value.json().catch(() => null)) as Partial<DecisionsResponse> | null;
          if (data && typeof data === 'object' && Array.isArray(data.decisions)) {
            setDecisions(data as DecisionsResponse);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadData();
    return () => {
      active = false;
    };
  }, []);

  const allModules = useMemo(() => workspace?.modules ?? [], [workspace]);

  const filteredModules = useMemo(() => {
    if (category === 'all') return allModules;
    return allModules.filter((m) => m.category === category);
  }, [allModules, category]);

  const graphNodes: GraphNode[] = useMemo(
    () =>
      filteredModules.map((m) => ({
        id: m.id,
        label: m.name,
        type: m.category,
        path: m.path,
      })),
    [filteredModules]
  );

  const graphEdges = useMemo(() => {
    const visibleIds = new Set(filteredModules.map((m) => m.id));
    return (workspace?.edges ?? []).filter(
      (e) => visibleIds.has(e.from) && visibleIds.has(e.to)
    );
  }, [workspace, filteredModules]);

  const topDecisions = useMemo(
    () => (decisions?.decisions ?? []).slice(0, 6),
    [decisions]
  );

  const scoreValue = audit ? `${audit.engineeringScore}` : loading ? '...' : '--';
  const scoreSub = audit ? `${audit.status}` : loading ? 'varrendo AST' : 'indisponível';
  const modulesCount = workspace?.counts?.totalModules ?? (loading ? '...' : 0);
  const adrsCount = decisions?.total ?? workspace?.counts?.adrs ?? (loading ? '...' : 0);
  const testsCount = audit?.metrics?.testFilesCount ?? workspace?.counts?.tests ?? (loading ? '...' : 0);

  return (
    <main>
      {/* BAND 1 — OBSIDIAN HERO STAGE */}
      <section className="stage-obsidian band-hero">
        <div className="container">
          <div className="hero-grid">
            <div>
              <span className="eyebrow eyebrow-dark">
                <span className="eyebrow-dot" aria-hidden="true" />
                Atlas Engineering OS · Control Plane
              </span>

              <h1 className="hero-title">
                Arquitetura que não sofre amnésia.
              </h1>

              <p className="hero-subtitle">
                Contratos em Blueprint YAML, auditoria AST contínua e governança constitucional para times e agentes de engenharia. Uma única superfície viva entre o código e cada decisão registrada.
              </p>

              <div className="hero-actions">
                <Link href="/dashboard" className="btn btn-copper">
                  <span>Abrir Control Plane</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link href="/device" className="btn btn-ghost-dark">
                  <span>Autenticar CLI</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>

              <div className="telemetry-strip" aria-label="Telemetria em tempo real do workspace">
                <div className="telemetry-item">
                  <span className="telemetry-label">Score</span>
                  <span className="telemetry-value tabular-nums">{scoreValue}</span>
                  <span className="telemetry-sub tabular-nums">/ 1000 · {scoreSub}</span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Módulos</span>
                  <span className="telemetry-value tabular-nums">{modulesCount}</span>
                  <span className="telemetry-sub tabular-nums">
                    {workspace ? `${workspace.counts.apps} apps · ${workspace.counts.packages} pkgs` : 'workspace scan'}
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">ADRs</span>
                  <span className="telemetry-value tabular-nums">{adrsCount}</span>
                  <span className="telemetry-sub">decisões vivas</span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Testes</span>
                  <span className="telemetry-value tabular-nums">{testsCount}</span>
                  <span className="telemetry-sub">suítes detectadas</span>
                </div>
              </div>
            </div>

            <div>
              <AtlasIsometricRig />
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2 — ALABASTER PAPER (TOPOLOGIA VIVA) */}
      <section className="stage-paper band-pad" id="topologia">
        <div className="container">
          <div className="section-header-row">
            <div>
              <span className="eyebrow eyebrow-light">
                <Layers size={13} aria-hidden="true" />
                Topologia Viva
              </span>
              <h2 className="section-heading">
                Módulos reais, dependências explícitas.
              </h2>
              <p className="section-lead text-muted-light">
                {workspace?.projectName
                  ? `Inspecionando ${workspace.projectName} (${workspace.stack || 'monorepo'}). Filtre por camada para isolar acoplamentos.`
                  : 'Grafo extraído do workspace atual, agrupado por camada arquitetural.'}
              </p>
            </div>

            <div className="filter-row" role="group" aria-label="Filtrar módulos por categoria">
              {(['all', 'app', 'engine', 'package'] as CategoryFilter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill${category === key ? ' filter-pill-active' : ''}`}
                  onClick={() => setCategory(key)}
                >
                  {CATEGORY_LABELS[key]}
                </button>
              ))}
            </div>
          </div>

          <div className="bezel-light">
            <div className="bezel-inner" style={{ padding: '12px' }}>
              <TopologyGraph
                nodes={graphNodes}
                edges={graphEdges}
                surface="light"
                loading={loading}
                emptyMessage="Nenhum módulo encontrado para o filtro selecionado."
              />
            </div>
          </div>

          {filteredModules.length > 0 ? (
            <div className="modules-grid">
              {filteredModules.map((mod) => (
                <article key={mod.id} className="card-light module-card">
                  <div className="module-card-top">
                    <span className={`pill ${CATEGORY_PILL[mod.category] ?? 'pill-neutral-light'}`}>
                      {mod.category}
                    </span>
                    <FileCode2 size={15} color="#5C5850" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="module-name">{mod.name}</h3>
                    <div className="module-path">{mod.path}</div>
                  </div>
                  <p className="module-desc">
                    {mod.description || 'Módulo estrutural mapeado pela auditoria do workspace.'}
                  </p>
                  <div className="module-metrics tabular-nums">
                    <span>{mod.loc.toLocaleString('pt-BR')} LOC</span>
                    <span>{mod.fileCount} arqs</span>
                    <span>{mod.testCount} testes</span>
                  </div>
                </article>
              ))}
            </div>
          ) : !loading ? (
            <div className="empty-state" style={{ marginTop: '24px' }}>
              Nenhum módulo disponível neste ambiente ou filtro. Abra o Control Plane para validar um Blueprint YAML personalizado.
            </div>
          ) : null}
        </div>
      </section>

      {/* BAND 3 — OBSIDIAN WORKBENCH */}
      <section className="stage-obsidian band-pad" id="cli">
        <div className="container">
          <CliWorkbench />
        </div>
      </section>

      {/* BAND 4 — ALABASTER PAPER (CONSTITUIÇÃO & ADRS REAIS) */}
      <section className="stage-paper band-pad" id="decisoes">
        <div className="container">
          <div className="section-header-row">
            <div>
              <span className="eyebrow eyebrow-light">
                <ShieldCheck size={13} aria-hidden="true" />
                Constituição & ADRs
              </span>
              <h2 className="section-heading">
                Decisões registradas no próprio repositório.
              </h2>
              <p className="section-lead text-muted-light">
                Memória arquitetural auditável lida diretamente de <span className="font-mono">/api/decisions</span>. Cada ADR atua como cláusula de contenção contra regressões estruturais.
              </p>
            </div>
            <Link href="/dashboard?tab=adrs" className="btn btn-obsidian">
              <span>Ver todos os ADRs</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {topDecisions.length > 0 ? (
            <div className="adr-grid">
              {topDecisions.map((adr) => (
                <article key={adr.id} className="card-light adr-card">
                  <div className="adr-card-head">
                    <span className="font-mono tabular-nums" style={{ fontSize: '0.72rem', color: '#5C5850', fontWeight: 600 }}>
                      {adr.id}
                    </span>
                    <span className={`pill ${decisionStatusPill(adr.status)}`}>
                      {adr.status || 'registrado'}
                    </span>
                  </div>
                  <h3 className="adr-title">{adr.title}</h3>
                  <p className="adr-summary">{adr.summary || 'Sem resumo textual disponível.'}</p>
                  <div className="adr-meta">
                    <span>{adr.date || 'sem data'}</span>
                    <span>{adr.source}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : loading ? (
            <div className="empty-state">Carregando registros de decisão (ADRs)...</div>
          ) : (
            <div className="empty-state">
              Nenhum ADR retornado ainda. Registre a primeira decisão arquitetural no Control Plane.
            </div>
          )}

          <footer className="site-footer">
            <div>
              <strong className="font-display">Atlas Engineering OS</strong> · Governança arquitetural determinística.
            </div>
            <div className="footer-links">
              <Link href="/">Visão Geral</Link>
              <Link href="/dashboard?tab=audit">Auditoria AST</Link>
              <Link href="/dashboard?tab=blueprint">Blueprint Studio</Link>
              <Link href="/dashboard?tab=discovery">Discovery</Link>
              <Link href="/device">Autenticar CLI</Link>
            </div>
          </footer>
        </div>
      </section>
    </main>
  );
}
