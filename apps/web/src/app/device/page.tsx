'use client';

import React, { useState } from 'react';
import { Terminal, CheckCircle2, AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import AtlasNav from '../../components/AtlasNav';
import type { DeviceStatusResponse } from '../../components/types';

function formatUserCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const withoutPrefix = cleaned.startsWith('TWN') ? cleaned.slice(3) : cleaned;
  const suffix = withoutPrefix.slice(0, 4);
  if (cleaned.length === 0) return '';
  if (cleaned.length <= 3 && !cleaned.startsWith('TWN')) {
    return cleaned;
  }
  return suffix ? `TWN-${suffix}` : 'TWN-';
}

export default function DeviceAuthPage() {
  const [userCode, setUserCode] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusData, setStatusData] = useState<DeviceStatusResponse | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const checkStatus = async (codeToCheck: string) => {
    if (!codeToCheck.trim()) return;
    setChecking(true);
    try {
      const res = await fetch(
        `/api/auth/device?userCode=${encodeURIComponent(codeToCheck.trim())}`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => null)) as DeviceStatusResponse | null;
      if (data) {
        setStatusData(data);
        if (!res.ok) {
          setFeedback({ tone: 'err', text: data.error || data.message || 'Código não encontrado ou expirado.' });
        }
      }
    } catch {
      setFeedback({ tone: 'err', text: 'Falha ao consultar status do dispositivo.' });
    } finally {
      setChecking(false);
    }
  };

  const handleGenerateDemo = async () => {
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/auth/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_code' }),
      });
      const data = (await res.json().catch(() => null)) as DeviceStatusResponse | null;
      if (!res.ok || !data?.userCode) {
        throw new Error(data?.error || 'Não foi possível gerar um código de demonstração.');
      }
      setUserCode(data.userCode);
      setStatusData({ ...data, status: data.status || 'pending' });
      setFeedback({
        tone: 'info',
        text: `Código pendente gerado: ${data.userCode}. Clique em "Autorizar Terminal" para concluir o ciclo.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Erro ao solicitar código.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = userCode.trim().toUpperCase();
    if (!normalized) {
      setFeedback({ tone: 'err', text: 'Informe o código TWN-XXXX exibido no terminal.' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/auth/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_code',
          userCode: normalized,
          userEmail: userEmail.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as DeviceStatusResponse | null;
      if (!res.ok) {
        setStatusData(data);
        throw new Error(data?.error || data?.message || 'Código inválido ou expirado.');
      }
      setStatusData({ ...(data ?? {}), userCode: normalized, status: data?.status || 'authorized' });
      setFeedback({
        tone: 'ok',
        text: `Terminal autorizado para ${normalized}. Você já pode retornar ao shell.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Falha na autorização do dispositivo.',
      });
    } finally {
      setLoading(false);
    }
  };

  const statusTone =
    statusData?.status === 'authorized'
      ? 'pill-emerald-dark'
      : statusData?.status === 'pending'
      ? 'pill-gold-dark'
      : 'pill-copper-dark';

  return (
    <>
      <AtlasNav />
      <main className="stage-obsidian band-subpage" style={{ minHeight: '100vh' }}>
        <div className="container">
          <div className="device-grid">
            {/* Left Obsidian Narrative */}
            <div>
              <span className="eyebrow eyebrow-dark">
                <Terminal size={13} aria-hidden="true" />
                Device Authorization Flow · twn login
              </span>
              <h1 className="hero-title" style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)' }}>
                Vincule seu terminal ao Control Plane.
              </h1>
              <p className="hero-subtitle">
                Confirme o código exibido pela CLI <span className="font-mono">twn login</span> para autorizar sincronização de Blueprints, auditorias AST e publicação de ADRs sem expor tokens manuais.
              </p>

              <div className="device-steps">
                <div className="device-step">
                  <span className="device-step-num">01</span>
                  <div>
                    <strong className="font-display" style={{ fontSize: '0.95rem' }}>
                      Inicie no terminal
                    </strong>
                    <p className="text-muted-dark" style={{ fontSize: '0.84rem', marginTop: '2px' }}>
                      Execute <span className="font-mono">twn login</span> para receber um código no formato <span className="font-mono">TWN-XXXX</span>.
                    </p>
                  </div>
                </div>
                <div className="device-step">
                  <span className="device-step-num">02</span>
                  <div>
                    <strong className="font-display" style={{ fontSize: '0.95rem' }}>
                      Confirme neste portal
                    </strong>
                    <p className="text-muted-dark" style={{ fontSize: '0.84rem', marginTop: '2px' }}>
                      Digite o código ou gere um código de demonstração para testar o fluxo completo agora.
                    </p>
                  </div>
                </div>
                <div className="device-step">
                  <span className="device-step-num">03</span>
                  <div>
                    <strong className="font-display" style={{ fontSize: '0.95rem' }}>
                      Sessão verificada
                    </strong>
                    <p className="text-muted-dark" style={{ fontSize: '0.84rem', marginTop: '2px' }}>
                      A CLI detecta a transição de <span className="font-mono">pending</span> para <span className="font-mono">authorized</span> automaticamente.
                    </p>
                  </div>
                </div>
              </div>

              {statusData && (
                <div className="bezel-dark" style={{ marginTop: '24px' }}>
                  <div className="bezel-inner" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span className="font-mono" style={{ fontSize: '0.76rem', color: '#A39E93' }}>
                        STATUS AO VIVO
                      </span>
                      <span className={`pill ${statusTone}`}>
                        {statusData.status || 'desconhecido'}
                      </span>
                    </div>
                    <div className="font-mono" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                      {statusData.userCode || userCode || '---'}
                    </div>
                    {(statusData.userEmail || userEmail) && (
                      <div className="text-muted-dark" style={{ fontSize: '0.82rem' }}>
                        Identificação: {statusData.userEmail || userEmail}
                      </div>
                    )}
                    {statusData.expiresAt && (
                      <div className="font-mono tabular-nums" style={{ fontSize: '0.74rem', color: '#A39E93' }}>
                        Expira em: {new Date(statusData.expiresAt).toLocaleString('pt-BR')}
                      </div>
                    )}
                    {statusData.authorizedAt && (
                      <div className="font-mono tabular-nums" style={{ fontSize: '0.74rem', color: '#3DB87A' }}>
                        Autorizado em: {new Date(statusData.authorizedAt).toLocaleString('pt-BR')}
                      </div>
                    )}
                    <div>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost-dark"
                        onClick={() => checkStatus(statusData.userCode || userCode)}
                        disabled={checking}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>{checking ? 'Verificando...' : 'Reverificar status'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Alabaster Paper Authorization Card */}
            <div className="bezel-light">
              <div className="bezel-inner" style={{ padding: '28px', color: '#141311' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <ShieldCheck size={20} color="#C85328" aria-hidden="true" />
                  <h2 className="font-display" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                    Autorizar Dispositivo
                  </h2>
                </div>
                <p className="text-muted-light" style={{ fontSize: '0.9rem', marginBottom: '22px' }}>
                  Insira o código exibido no terminal para concluir o pareamento seguro com o Atlas OS.
                </p>

                <form onSubmit={handleAuthorize} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <label htmlFor="device-code" className="field-label">
                      Código do Terminal
                    </label>
                    <input
                      id="device-code"
                      type="text"
                      className="input-light device-code-input"
                      placeholder="TWN-XXXX"
                      maxLength={8}
                      value={userCode}
                      onChange={(e) => setUserCode(formatUserCode(e.target.value))}
                      autoComplete="off"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="device-email" className="field-label">
                      E-mail ou Rótulo do Operador (opcional)
                    </label>
                    <input
                      id="device-email"
                      type="email"
                      className="input-light"
                      placeholder="engenheiro@dominio.com"
                      value={userEmail}
                      onChange={(e) => setUserEmail(e.target.value)}
                    />
                  </div>

                  {feedback && (
                    <div
                      className={`alert-bar ${
                        feedback.tone === 'ok'
                          ? 'alert-success-light'
                          : feedback.tone === 'info'
                          ? 'alert-info-light'
                          : 'alert-error-light'
                      }`}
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

                  <button
                    type="submit"
                    className="btn btn-copper"
                    disabled={loading}
                    style={{ width: '100%' }}
                  >
                    {loading ? 'Autorizando...' : 'Autorizar Terminal'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost-light"
                    onClick={handleGenerateDemo}
                    disabled={generating}
                    style={{ width: '100%' }}
                  >
                    {generating ? 'Gerando código...' : 'Gerar código de demonstração'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
