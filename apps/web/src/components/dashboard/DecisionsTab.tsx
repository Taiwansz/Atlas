'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { DecisionRecord } from '../types';

interface DecisionsTabProps {
  decisions: DecisionRecord[];
  loading: boolean;
  onDecisionCreated: () => void;
}

function statusPill(status: string): string {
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

export default function DecisionsTab({
  decisions,
  loading,
  onDecisionCreated,
}: DecisionsTabProps) {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('Proposed');
  const [context, setContext] = useState('');
  const [decision, setDecision] = useState('');
  const [consequence, setConsequence] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return decisions;
    return decisions.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        d.status.toLowerCase().includes(q)
    );
  }, [decisions, query]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !context.trim() || !decision.trim()) {
      setFeedback({ tone: 'err', text: 'Preencha título, contexto e decisão.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          status,
          context: context.trim(),
          decision: decision.trim(),
          consequence: consequence.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        decision?: { title?: string };
      } | null;
      if (!res.ok || !body?.success) {
        throw new Error(body?.error || 'Não foi possível registrar o ADR.');
      }
      setFeedback({ tone: 'ok', text: `ADR registrado: ${body.decision?.title || title}` });
      setTitle('');
      setContext('');
      setDecision('');
      setConsequence('');
      setShowForm(false);
      onDecisionCreated();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar decisão.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cp-main">
      <div className="cp-panel-header">
        <div>
          <h1 className="cp-title">ADRs & Governança</h1>
          <p className="cp-subtitle">
            Histórico vivo de decisões arquiteturais lidas do repositório e da constituição do workspace.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-copper"
          onClick={() => setShowForm((prev) => !prev)}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{showForm ? 'Fechar Formulário' : 'Registrar Novo ADR'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`diag-banner ${feedback.tone === 'ok' ? 'diag-ok' : 'diag-err'}`}
          role="status"
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : (
            <AlertTriangle size={18} aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showForm && (
        <section className="surface-paper-card" aria-label="Formulário de novo ADR">
          <h2 className="font-display" style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '14px' }}>
            Registrar Novo ADR
          </h2>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-grid-2">
              <div>
                <label htmlFor="adr-title" className="field-label">
                  Título da Decisão
                </label>
                <input
                  id="adr-title"
                  type="text"
                  className="input-light"
                  placeholder="ex.: Adotar fila assíncrona para webhooks"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="adr-status" className="field-label">
                  Status
                </label>
                <select
                  id="adr-status"
                  className="select-light"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="Proposed">Proposed</option>
                  <option value="Accepted">Accepted</option>
                  <option value="Superseded">Superseded</option>
                  <option value="Deprecated">Deprecated</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="adr-context" className="field-label">
                Contexto
              </label>
              <textarea
                id="adr-context"
                className="textarea-light"
                rows={3}
                placeholder="Qual problema arquitetural ou restrição motivou esta decisão?"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="adr-decision" className="field-label">
                Decisão
              </label>
              <textarea
                id="adr-decision"
                className="textarea-light"
                rows={3}
                placeholder="Qual escolha técnica foi tomada e quais fronteiras passam a valer?"
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="adr-consequence" className="field-label">
                Consequências e Trade-offs (opcional)
              </label>
              <textarea
                id="adr-consequence"
                className="textarea-light"
                rows={2}
                placeholder="Ganhos esperados, custos operacionais e riscos assumidos."
                value={consequence}
                onChange={(e) => setConsequence(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-ghost-light"
                onClick={() => setShowForm(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-obsidian" disabled={submitting}>
                {submitting ? 'Salvando...' : 'Salvar ADR'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="surface-paper-card" aria-label="Lista de ADRs">
        <div style={{ position: 'relative', maxWidth: '460px' }}>
          <Search
            size={16}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#5C5850',
              pointerEvents: 'none',
            }}
          />
          <label htmlFor="adr-search" className="sr-only">
            Buscar ADRs
          </label>
          <input
            id="adr-search"
            type="search"
            className="input-light"
            style={{ paddingLeft: '40px' }}
            placeholder="Buscar por ID, título, status ou palavra-chave..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {loading && decisions.length === 0 ? (
          <div className="empty-state" style={{ marginTop: '16px' }}>
            Carregando decisões arquiteturais...
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state" style={{ marginTop: '16px' }}>
            Nenhum ADR corresponde à busca atual.
          </div>
        ) : (
          <div>
            {filtered.map((adr) => {
              const isOpen = expandedId === adr.id;
              return (
                <article key={adr.id} className="adr-detail-card">
                  <button
                    type="button"
                    className="adr-detail-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : adr.id)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="font-mono tabular-nums" style={{ fontSize: '0.72rem', color: '#5C5850', fontWeight: 700 }}>
                          {adr.id}
                        </span>
                        <span className={`pill ${statusPill(adr.status)}`}>{adr.status || 'registrado'}</span>
                        <span className="font-mono" style={{ fontSize: '0.7rem', color: '#6E695F' }}>
                          {adr.date || 'sem data'} · {adr.source}
                        </span>
                      </div>
                      <span className="adr-title">{adr.title}</span>
                      {!isOpen && adr.summary && (
                        <span className="text-muted-light" style={{ fontSize: '0.84rem' }}>
                          {adr.summary}
                        </span>
                      )}
                    </div>
                    {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                  </button>

                  {isOpen && (
                    <div className="adr-detail-body">
                      {adr.filePath && (
                        <div style={{ marginBottom: '10px', color: '#C85328', fontWeight: 600 }}>
                          {adr.filePath}
                        </div>
                      )}
                      {adr.content || adr.summary}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
