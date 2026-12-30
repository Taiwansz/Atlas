'use client';

import React, { useState } from 'react';
import { Sparkles, ArrowRight, AlertTriangle } from 'lucide-react';
import type { CompileResponse } from '../types';

interface DiscoveryTabProps {
  onOpenInBlueprint: (yaml: string) => void;
}

const STACK_OPTIONS = [
  'Next.js + Node.js + PostgreSQL',
  'TypeScript Monorepo (Nx)',
  'Python FastAPI + React + Supabase',
  'Go Microservices + Next.js',
  'Rust Core + TypeScript SDK',
];

function renderItemLabel(item: unknown): { title: string; detail?: string; badge?: string } {
  if (typeof item === 'string') return { title: item };
  if (item && typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    const title = String(obj.title || obj.name || obj.rule || obj.phase || obj.milestone || 'Item');
    const detail = obj.description || obj.purpose || obj.goal || obj.context || obj.decision || obj.duration;
    const badge = obj.severity || obj.priority || obj.type || obj.category || obj.status;
    return {
      title,
      detail: typeof detail === 'string' ? detail : undefined,
      badge: typeof badge === 'string' ? badge : undefined,
    };
  }
  return { title: String(item) };
}

export default function DiscoveryTab({ onOpenInBlueprint }: DiscoveryTabProps) {
  const [projectName, setProjectName] = useState('');
  const [projectStack, setProjectStack] = useState(STACK_OPTIONS[0]);
  const [projectDomain, setProjectDomain] = useState('');
  const [projectDesc, setProjectDesc] = useState('');
  const [projectIdea, setProjectIdea] = useState('');
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<CompileResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) {
      setError('Informe o nome do projeto antes de compilar a arquitetura.');
      return;
    }
    if (!projectDesc.trim() && !projectIdea.trim()) {
      setError('Descreva o objetivo e as restrições principais antes de compilar.');
      return;
    }
    setCompiling(true);
    setError(null);
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: projectName.trim(),
          projectStack: projectStack.trim(),
          projectDomain: projectDomain.trim() || 'plataforma',
          projectDesc: projectDesc.trim(),
          projectIdea: projectIdea.trim() || projectDesc.trim(),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Falha ao compilar especificação.');
      }
      const data = (await res.json()) as CompileResponse;
      setCompiled(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao chamar /api/compile.');
    } finally {
      setCompiling(false);
    }
  };

  return (
    <div className="cp-main">
      <div className="cp-panel-header">
        <div>
          <h1 className="cp-title">Discovery Socrático</h1>
          <p className="cp-subtitle">
            Converta escopo, domínio e restrições em Blueprint YAML, regras constitucionais, backlog e roadmap compilados.
          </p>
        </div>
      </div>

      <section className="surface-paper-card">
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="form-grid-2">
            <div>
              <label htmlFor="disc-name" className="field-label">
                Nome do Projeto
              </label>
              <input
                id="disc-name"
                type="text"
                className="input-light"
                placeholder="ex.: Ledger Core"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="disc-domain" className="field-label">
                Domínio
              </label>
              <input
                id="disc-domain"
                type="text"
                className="input-light"
                placeholder="ex.: fintech, saas, logística, saúde"
                value={projectDomain}
                onChange={(e) => setProjectDomain(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="disc-stack" className="field-label">
              Stack Principal
            </label>
            <select
              id="disc-stack"
              className="select-light"
              value={projectStack}
              onChange={(e) => setProjectStack(e.target.value)}
            >
              {STACK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="disc-desc" className="field-label">
              Objetivo e Restrições Críticas
            </label>
            <textarea
              id="disc-desc"
              className="textarea-light"
              rows={3}
              placeholder="Descreva o problema central, usuários-alvo, requisitos de latência, segurança ou isolamento."
              value={projectDesc}
              onChange={(e) => setProjectDesc(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="disc-idea" className="field-label">
              Notas Arquiteturais Adicionais (opcional)
            </label>
            <textarea
              id="disc-idea"
              className="textarea-light"
              rows={2}
              placeholder="Eventos, integrações externas, contratos obrigatórios ou módulos já previstos."
              value={projectIdea}
              onChange={(e) => setProjectIdea(e.target.value)}
            />
          </div>

          {error && (
            <div className="alert-bar alert-error-light" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-obsidian" disabled={compiling}>
              <Sparkles size={16} aria-hidden="true" />
              <span>{compiling ? 'Compilando...' : 'Compilar Arquitetura'}</span>
            </button>
          </div>
        </form>
      </section>

      {compiled && (
        <section className="surface-paper-card" aria-label="Resultado da compilação">
          <div className="section-header-row" style={{ marginBottom: '12px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <span className={`pill ${compiled.mode === 'ai' ? 'pill-emerald-light' : 'pill-gold-light'}`}>
                  {compiled.mode === 'ai' ? 'IA Conectada' : 'Modo Determinístico'}
                </span>
                <span className="pill pill-steel-light">{compiled.stackLabel || projectStack}</span>
              </div>
              <h2 className="font-display" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {compiled.projectName}
              </h2>
              <p className="text-muted-light" style={{ fontSize: '0.9rem', marginTop: '4px' }}>
                {compiled.architecture}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-copper"
              onClick={() => onOpenInBlueprint(compiled.blueprintYaml || '')}
            >
              <span>Abrir no Blueprint Studio</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="compile-section-grid">
            <div className="card-light">
              <h3 className="font-display" style={{ fontSize: '1rem', fontWeight: 700 }}>
                Módulos Compilados ({compiled.modules?.length ?? 0})
              </h3>
              <ul className="clean-list">
                {(compiled.modules ?? []).map((mod, idx) => {
                  const info = renderItemLabel(mod);
                  return (
                    <li key={idx} className="clean-list-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                        <strong>{info.title}</strong>
                        {info.badge && <span className="pill pill-neutral-light">{info.badge}</span>}
                      </div>
                      {info.detail && (
                        <div className="text-muted-light" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                          {info.detail}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="card-light">
              <h3 className="font-display" style={{ fontSize: '1rem', fontWeight: 700 }}>
                Constituição ({compiled.constitution?.length ?? 0})
              </h3>
              <ul className="clean-list">
                {(compiled.constitution ?? []).map((rule, idx) => {
                  const info = renderItemLabel(rule);
                  return (
                    <li key={idx} className="clean-list-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                        <strong>{info.title}</strong>
                        {info.badge && (
                          <span className={`pill ${info.badge === 'CRITICAL' ? 'pill-copper-light' : 'pill-gold-light'}`}>
                            {info.badge}
                          </span>
                        )}
                      </div>
                      {info.detail && (
                        <div className="text-muted-light" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                          {info.detail}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="card-light">
              <h3 className="font-display" style={{ fontSize: '1rem', fontWeight: 700 }}>
                Backlog Prioritário ({compiled.backlog?.length ?? 0})
              </h3>
              <ul className="clean-list">
                {(compiled.backlog ?? []).map((item, idx) => {
                  const info = renderItemLabel(item);
                  return (
                    <li key={idx} className="clean-list-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                        <strong>{info.title}</strong>
                        {info.badge && <span className="pill pill-gold-light">{info.badge}</span>}
                      </div>
                      {info.detail && (
                        <div className="text-muted-light" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                          {info.detail}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="card-light">
              <h3 className="font-display" style={{ fontSize: '1rem', fontWeight: 700 }}>
                Roadmap ({compiled.roadmap?.length ?? 0})
              </h3>
              <ul className="clean-list">
                {(compiled.roadmap ?? []).map((step, idx) => {
                  const info = renderItemLabel(step);
                  return (
                    <li key={idx} className="clean-list-item">
                      <strong>{info.title}</strong>
                      {info.detail && (
                        <div className="text-muted-light" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                          {info.detail}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
