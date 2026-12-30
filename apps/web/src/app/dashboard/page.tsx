import React, { Suspense } from 'react';
import AtlasNav from '../../components/AtlasNav';
import DashboardClient from '../../components/dashboard/DashboardClient';

export default function DashboardPage() {
  return (
    <>
      <AtlasNav />
      <Suspense
        fallback={
          <main className="stage-obsidian band-subpage" style={{ minHeight: '100vh' }}>
            <div className="container">
              <div className="bezel-dark">
                <div className="bezel-inner" style={{ padding: '48px 24px', textAlign: 'center', color: '#A39E93' }}>
                  Carregando Atlas Control Plane...
                </div>
              </div>
            </div>
          </main>
        }
      >
        <DashboardClient />
      </Suspense>
    </>
  );
}
